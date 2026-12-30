package main

import (
	"bufio"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"flag"
	"fmt"
	"html/template"
	"log"
	"net"
	"net/http"
	"os"
	"os/exec"
	"os/signal"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"
)

const (
	natChain  = "WIFI_PORTAL_NAT"
	fwdChain  = "WIFI_PORTAL_FWD"
	fwdChain6 = "WIFI_PORTAL_FWD6"
)

type Config struct {
	ListenAddr    string
	Iface         string
	LedgerURL     string
	PollSeconds   int
	StateFile     string
	AdminPIN      string
	WalledGarden  []string
	BypassMACs    []string
	DryRun        bool
}

type UserAccount struct {
	Username      string `json:"username"`
	LastSeenTotal uint64 `json:"last_seen_total"` // monotonic counter from /api/wifi/ledger
	BankedSec     int64  `json:"banked_sec"`      // remaining usable seconds on hotspot
	PinHash       string `json:"pin_hash,omitempty"`
	UpdatedAt     int64  `json:"updated_at"`
}

type ActiveSession struct {
	Username  string `json:"username"`
	IP        string `json:"ip"`
	StartedAt int64  `json:"started_at"`
}

type PersistedState struct {
	Users map[string]*UserAccount `json:"users"`
}

type LedgerResponse struct {
	OK    bool `json:"ok"`
	Users []struct {
		UserID       uint32 `json:"user_id"`
		Username     string `json:"username"`
		TotalMinutes uint64 `json:"total_minutes"`
		UpdatedAt    int64  `json:"updated_at"`
	} `json:"users"`
}

type Portal struct {
	cfg        Config
	guestIP    string
	portalPort string
	httpClient *http.Client

	mu       sync.Mutex
	state    PersistedState
	sessions map[string]*ActiveSession // keyed by client IP
	userIP   map[string]string         // username -> active client IP (1 device per user)
	dirty    bool
}

func loadEnvFile(path string) map[string]string {
	out := make(map[string]string)
	if path == "" {
		return out
	}
	f, err := os.Open(path)
	if err != nil {
		return out
	}
	defer f.Close()
	sc := bufio.NewScanner(f)
	for sc.Scan() {
		line := strings.TrimSpace(sc.Text())
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		if strings.HasPrefix(line, "export ") {
			line = strings.TrimSpace(line[len("export "):])
		}
		eq := strings.IndexByte(line, '=')
		if eq <= 0 {
			continue
		}
		k := strings.TrimSpace(line[:eq])
		v := strings.TrimSpace(line[eq+1:])
		if len(v) >= 2 && ((v[0] == '"' && v[len(v)-1] == '"') || (v[0] == '\'' && v[len(v)-1] == '\'')) {
			v = v[1 : len(v)-1]
		}
		out[k] = v
	}
	return out
}

func envOr(m map[string]string, key, def string) string {
	if v := strings.TrimSpace(os.Getenv(key)); v != "" {
		return v
	}
	if v := strings.TrimSpace(m[key]); v != "" {
		return v
	}
	return def
}

func hashPIN(username, pin string) string {
	sum := sha256.Sum256([]byte(strings.ToLower(username) + ":" + pin))
	return hex.EncodeToString(sum[:])
}

func detectIfaceIPv4(ifaceName string) string {
	ifi, err := net.InterfaceByName(ifaceName)
	if err != nil {
		return "192.168.9.1"
	}
	addrs, err := ifi.Addrs()
	if err != nil {
		return "192.168.9.1"
	}
	for _, a := range addrs {
		if ipNet, ok := a.(*net.IPNet); ok {
			if ip4 := ipNet.IP.To4(); ip4 != nil {
				return ip4.String()
			}
		}
	}
	return "192.168.9.1"
}

func (p *Portal) runCmd(bin string, args ...string) error {
	if p.cfg.DryRun {
		log.Printf("[dry-run] %s %s", bin, strings.Join(args, " "))
		return nil
	}
	cmd := exec.Command(bin, args...)
	out, err := cmd.CombinedOutput()
	if err != nil {
		return fmt.Errorf("%s %s: %v (%s)", bin, strings.Join(args, " "), err, strings.TrimSpace(string(out)))
	}
	return nil
}

func (p *Portal) setupFirewall() {
	iface := p.cfg.Iface
	port := p.portalPort

	// Clean any previous chains first (idempotent startup).
	p.teardownFirewall()

	// Create dedicated chains.
	_ = p.runCmd("iptables", "-t", "nat", "-N", natChain)
	_ = p.runCmd("iptables", "-t", "filter", "-N", fwdChain)

	// Allow router's own guest IP in NAT so captive portal requests don't loop.
	_ = p.runCmd("iptables", "-t", "nat", "-A", natChain, "-d", p.guestIP, "-j", "RETURN")

	// Allow DNS in FORWARD so clients can resolve walled garden + captive portal probes.
	_ = p.runCmd("iptables", "-t", "filter", "-A", fwdChain, "-p", "udp", "--dport", "53", "-j", "ACCEPT")
	_ = p.runCmd("iptables", "-t", "filter", "-A", fwdChain, "-p", "tcp", "--dport", "53", "-j", "ACCEPT")

	// Unlimited captive-portal bypass MACs (e.g. MP3 player / trusted guest devices).
	for _, mac := range p.cfg.BypassMACs {
		mac = strings.TrimSpace(mac)
		if mac == "" {
			continue
		}
		_ = p.runCmd("iptables", "-t", "nat", "-A", natChain, "-m", "mac", "--mac-source", mac, "-j", "RETURN")
		_ = p.runCmd("iptables", "-t", "filter", "-A", fwdChain, "-m", "mac", "--mac-source", mac, "-j", "ACCEPT")
	}

	// Walled garden hosts (e.g. bitcrush.dingbat.app) reachable even with 0 minutes.
	for _, host := range p.cfg.WalledGarden {
		host = strings.TrimSpace(host)
		if host == "" {
			continue
		}
		ips, err := net.LookupIP(host)
		if err != nil {
			log.Printf("[fw] walled garden lookup %s failed: %v", host, err)
			continue
		}
		for _, ip := range ips {
			if ip4 := ip.To4(); ip4 != nil {
				_ = p.runCmd("iptables", "-t", "nat", "-A", natChain, "-d", ip4.String(), "-j", "RETURN")
				_ = p.runCmd("iptables", "-t", "filter", "-A", fwdChain, "-d", ip4.String(), "-j", "ACCEPT")
			}
		}
	}

	// Unauthenticated HTTP port 80 -> redirect to local captive portal.
	_ = p.runCmd("iptables", "-t", "nat", "-A", natChain, "-p", "tcp", "--dport", "80", "-j", "REDIRECT", "--to-port", port)

	// Block all other unauthenticated forwarding from Guest Wi-Fi.
	_ = p.runCmd("iptables", "-t", "filter", "-A", fwdChain, "-j", "REJECT", "--reject-with", "icmp-port-unreachable")

	// Hook our chains at the top of PREROUTING and FORWARD for br-guest only.
	_ = p.runCmd("iptables", "-t", "nat", "-I", "PREROUTING", "1", "-i", iface, "-j", natChain)
	_ = p.runCmd("iptables", "-t", "filter", "-I", "FORWARD", "1", "-i", iface, "-j", fwdChain)

	// Ensure portal port is reachable on INPUT from br-guest.
	_ = p.runCmd("iptables", "-t", "filter", "-I", "INPUT", "1", "-i", iface, "-p", "tcp", "--dport", port, "-j", "ACCEPT")

	// Block IPv6 forwarding on br-guest so devices cannot bypass IPv4 portal via IPv6 (except bypass MACs).
	_ = p.runCmd("ip6tables", "-t", "filter", "-N", fwdChain6)
	for _, mac := range p.cfg.BypassMACs {
		mac = strings.TrimSpace(mac)
		if mac == "" {
			continue
		}
		_ = p.runCmd("ip6tables", "-t", "filter", "-A", fwdChain6, "-m", "mac", "--mac-source", mac, "-j", "ACCEPT")
	}
	_ = p.runCmd("ip6tables", "-t", "filter", "-A", fwdChain6, "-j", "DROP")
	_ = p.runCmd("ip6tables", "-t", "filter", "-I", "FORWARD", "1", "-i", iface, "-j", fwdChain6)

	log.Printf("[fw] captive portal chains active on %s (guest_ip=%s port=%s)", iface, p.guestIP, port)
}

func (p *Portal) teardownFirewall() {
	iface := p.cfg.Iface
	port := p.portalPort
	_ = p.runCmd("iptables", "-t", "nat", "-D", "PREROUTING", "-i", iface, "-j", natChain)
	_ = p.runCmd("iptables", "-t", "filter", "-D", "FORWARD", "-i", iface, "-j", fwdChain)
	_ = p.runCmd("iptables", "-t", "filter", "-D", "INPUT", "-i", iface, "-p", "tcp", "--dport", port, "-j", "ACCEPT")
	_ = p.runCmd("iptables", "-t", "nat", "-F", natChain)
	_ = p.runCmd("iptables", "-t", "nat", "-X", natChain)
	_ = p.runCmd("iptables", "-t", "filter", "-F", fwdChain)
	_ = p.runCmd("iptables", "-t", "filter", "-X", fwdChain)

	_ = p.runCmd("ip6tables", "-t", "filter", "-D", "FORWARD", "-i", iface, "-j", fwdChain6)
	_ = p.runCmd("ip6tables", "-t", "filter", "-F", fwdChain6)
	_ = p.runCmd("ip6tables", "-t", "filter", "-X", fwdChain6)
}

func (p *Portal) allowClientIP(ip string) {
	// Insert at position 1 so authenticated clients bypass REDIRECT and REJECT.
	_ = p.runCmd("iptables", "-t", "nat", "-I", natChain, "1", "-s", ip, "-j", "RETURN")
	_ = p.runCmd("iptables", "-t", "filter", "-I", fwdChain, "1", "-s", ip, "-j", "ACCEPT")
	log.Printf("[fw] ALLOW %s", ip)
}

func (p *Portal) revokeClientIP(ip string) {
	_ = p.runCmd("iptables", "-t", "nat", "-D", natChain, "-s", ip, "-j", "RETURN")
	_ = p.runCmd("iptables", "-t", "filter", "-D", fwdChain, "-s", ip, "-j", "ACCEPT")
	// Flush active conntrack flows if conntrack is installed (non-fatal if absent).
	_ = p.runCmd("conntrack", "-D", "-s", ip)
	log.Printf("[fw] REVOKE %s", ip)
}

func (p *Portal) loadState() {
	p.state.Users = make(map[string]*UserAccount)
	raw, err := os.ReadFile(p.cfg.StateFile)
	if err != nil {
		return
	}
	var loaded PersistedState
	if err := json.Unmarshal(raw, &loaded); err == nil && loaded.Users != nil {
		p.state = loaded
	}
}

func (p *Portal) saveStateLocked() {
	dir := filepath.Dir(p.cfg.StateFile)
	_ = os.MkdirAll(dir, 0755)
	raw, err := json.MarshalIndent(p.state, "", "  ")
	if err != nil {
		return
	}
	tmp := p.cfg.StateFile + ".tmp"
	if err := os.WriteFile(tmp, raw, 0600); err != nil {
		log.Printf("[state] write failed: %v", err)
		return
	}
	if err := os.Rename(tmp, p.cfg.StateFile); err != nil {
		log.Printf("[state] rename failed: %v", err)
		return
	}
	p.dirty = false
}

// syncLedger polls /api/wifi/ledger and credits (new - original) minutes to each user's bank.
func (p *Portal) syncLedger() {
	resp, err := p.httpClient.Get(p.cfg.LedgerURL)
	if err != nil {
		log.Printf("[sync] ledger fetch error: %v", err)
		return
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		log.Printf("[sync] ledger HTTP %d", resp.StatusCode)
		return
	}
	var ledger LedgerResponse
	if err := json.NewDecoder(resp.Body).Decode(&ledger); err != nil {
		log.Printf("[sync] ledger JSON error: %v", err)
		return
	}

	p.mu.Lock()
	defer p.mu.Unlock()

	changed := false
	now := time.Now().Unix()
	for _, lu := range ledger.Users {
		uname := strings.ToLower(strings.TrimSpace(lu.Username))
		if uname == "" {
			continue
		}
		acc, ok := p.state.Users[uname]
		if !ok {
			acc = &UserAccount{
				Username:      uname,
				LastSeenTotal: 0,
				BankedSec:     0,
				UpdatedAt:     now,
			}
			p.state.Users[uname] = acc
			changed = true
		}
		if lu.TotalMinutes > acc.LastSeenTotal {
			deltaMin := lu.TotalMinutes - acc.LastSeenTotal
			acc.BankedSec += int64(deltaMin) * 60
			acc.LastSeenTotal = lu.TotalMinutes
			acc.UpdatedAt = now
			changed = true
			log.Printf("[sync] %s: +%dm (counter %d -> %d, bank=%dm%ds)",
				uname, deltaMin, lu.TotalMinutes-deltaMin, lu.TotalMinutes, acc.BankedSec/60, acc.BankedSec%60)
		}
	}
	if changed {
		p.saveStateLocked()
	}
}

func (p *Portal) startLoops() {
	// Immediate sync on startup
	go p.syncLedger()

	// Poll ledger every N seconds
	go func() {
		t := time.NewTicker(time.Duration(p.cfg.PollSeconds) * time.Second)
		defer t.Stop()
		for range t.C {
			p.syncLedger()
		}
	}()

	// 1-second active session countdown ticker
	go func() {
		t := time.NewTicker(time.Second)
		defer t.Stop()
		ticks := 0
		for range t.C {
			ticks++
			var expiredIPs []string
			p.mu.Lock()
			for ip, sess := range p.sessions {
				acc := p.state.Users[sess.Username]
				if acc == nil || acc.BankedSec <= 1 {
					if acc != nil {
						acc.BankedSec = 0
					}
					delete(p.sessions, ip)
					if p.userIP[sess.Username] == ip {
						delete(p.userIP, sess.Username)
					}
					expiredIPs = append(expiredIPs, ip)
					p.dirty = true
					log.Printf("[timer] %s (%s) expired -> disconnecting", sess.Username, ip)
				} else {
					acc.BankedSec--
					p.dirty = true
				}
			}
			if p.dirty && (ticks%15 == 0 || len(expiredIPs) > 0) {
				p.saveStateLocked()
			}
			p.mu.Unlock()

			for _, ip := range expiredIPs {
				p.revokeClientIP(ip)
			}
		}
	}()
}

func clientIPFromReq(r *http.Request) string {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return host
}

func (p *Portal) isAuthenticated(ip string) (*ActiveSession, int64) {
	p.mu.Lock()
	defer p.mu.Unlock()
	sess, ok := p.sessions[ip]
	if !ok {
		return nil, 0
	}
	acc := p.state.Users[sess.Username]
	if acc == nil {
		return sess, 0
	}
	return sess, acc.BankedSec
}

type pageData struct {
	ClientIP      string
	ActiveUser    string
	RemainingSec  int64
	RemainingText string
	Users         []userSummary
	Message       string
	IsError       bool
	HasAdminPIN   bool
}

type userSummary struct {
	Username string
	Minutes  int64
	HasPIN   bool
	Online   bool
}

var portalTmpl = template.Must(template.New("portal").Parse(`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Guest Wi-Fi · Bitcrush Portal</title>
<style>
  body{margin:0;background:#0b1020;color:#f1f5f9;font-family:system-ui,-apple-system,sans-serif;padding:20px 14px}
  .wrap{max-width:440px;margin:0 auto}
  .card{background:#121a30;border:1px solid rgba(148,163,184,.25);border-radius:14px;padding:18px;margin-bottom:14px}
  h1{margin:0 0 6px;font-size:1.35rem}
  p{margin:0 0 12px;color:#94a3b8;font-size:.9rem;line-height:1.45}
  label{display:block;font-size:.8rem;color:#94a3b8;margin:10px 0 4px;font-weight:700}
  input,select{width:100%;box-sizing:border-box;padding:10px 12px;border-radius:10px;border:1px solid rgba(148,163,184,.3);background:#0f172a;color:#f8fafc;font-size:1rem}
  button{width:100%;margin-top:14px;padding:11px;border-radius:10px;border:0;font-size:1rem;font-weight:800;cursor:pointer}
  .btn-go{background:linear-gradient(135deg,#0284c7,#2563eb);color:#fff}
  .btn-stop{background:#dc2626;color:#fff}
  .btn-sub{background:#1e293b;color:#e2e8f0;border:1px solid rgba(148,163,184,.3)}
  .timer{font-size:2.4rem;font-weight:900;color:#4ade80;text-align:center;margin:12px 0;font-variant-numeric:tabular-nums}
  .msg{padding:10px 12px;border-radius:10px;margin-bottom:12px;font-size:.88rem;font-weight:700}
  .ok{background:rgba(74,222,128,.15);color:#4ade80;border:1px solid rgba(74,222,128,.4)}
  .err{background:rgba(251,113,133,.15);color:#fb7185;border:1px solid rgba(251,113,133,.4)}
  details summary{cursor:pointer;color:#94a3b8;font-size:.85rem;font-weight:700}
  .tiny{font-size:.78rem;color:#64748b;text-align:center}
  a{color:#38bdf8}
</style>
</head>
<body>
<div class="wrap">
  <div class="card">
    <h1>📶 Guest Wi-Fi Portal</h1>
    <p>Sign in with your Bitcrush username to use your purchased internet minutes.</p>
    {{if .Message}}<div class="msg {{if .IsError}}err{{else}}ok{{end}}">{{.Message}}</div>{{end}}

    {{if .ActiveUser}}
      <p>Connected as <strong>{{.ActiveUser}}</strong> ({{.ClientIP}})</p>
      <div id="timer" class="timer" data-sec="{{.RemainingSec}}">{{.RemainingText}}</div>
      <p class="tiny">Timer ticks down while connected. Tap Pause to save remaining minutes.</p>
      <form method="POST" action="/logout">
        <button class="btn-stop" type="submit">⏸ Pause &amp; Disconnect</button>
      </form>
      <script>
        (function(){
          var el = document.getElementById('timer');
          var sec = parseInt(el.getAttribute('data-sec')||'0', 10);
          function fmt(s){var m=Math.floor(s/60),r=s%60;return m+':'+(r<10?'0':'')+r;}
          setInterval(function(){if(sec>0){sec--;el.textContent=fmt(sec);}},1000);
          setInterval(function(){
            fetch('/api/me').then(function(r){return r.json()}).then(function(d){
              if(!d.authenticated){location.reload();return;}
              sec = d.remaining_sec||0; el.textContent=fmt(sec);
            }).catch(function(){});
          },5000);
        })();
      </script>
    {{else}}
      <form method="POST" action="/login">
        <label for="username">Username</label>
        {{if .Users}}
          <select id="username" name="username" required>
            <option value="" disabled selected>-- Select your account --</option>
            {{range .Users}}
              <option value="{{.Username}}">{{.Username}} ({{.Minutes}} min left){{if .Online}} · active{{end}}</option>
            {{end}}
          </select>
        {{else}}
          <input id="username" name="username" placeholder="Bitcrush username" required>
        {{end}}
        <label for="pin">4-Digit PIN (first login sets your PIN)</label>
        <input id="pin" name="pin" type="password" inputmode="numeric" pattern="[0-9]{4,8}" placeholder="e.g. 1234" required>
        <button class="btn-go" type="submit">🚀 Connect to Internet</button>
      </form>
      <p class="tiny" style="margin-top:12px">Need more time? <a href="https://bitcrush.dingbat.app/exchange.html">Buy minutes on Bitcrush Exchange</a> (always free to reach).</p>
    {{end}}
  </div>

  {{if .HasAdminPIN}}
  <div class="card">
    <details>
      <summary>🔐 Parent Admin (Khan Academy Bonus / PIN Reset)</summary>
      <form method="POST" action="/admin/credit">
        <label for="admin_pin">Parent Admin PIN</label>
        <input id="admin_pin" name="admin_pin" type="password" inputmode="numeric" required>
        <label for="target_user">User</label>
        <input id="target_user" name="username" placeholder="eric or wayne" required>
        <label for="add_minutes">Add Bonus Minutes (0 to only reset PIN)</label>
        <input id="add_minutes" name="minutes" type="number" min="0" max="240" value="15">
        <label><input type="checkbox" name="reset_pin" value="1" style="width:auto"> Reset user's PIN</label>
        <button class="btn-sub" type="submit">Apply Parent Action</button>
      </form>
      <div style="margin-top:16px;padding-top:12px;border-top:1px solid rgba(148,163,184,.2)">
        <button id="admin-live-btn" class="btn-go" type="button" style="margin-top:0">📡 Load Live User Times</button>
        <div id="admin-live-box" style="margin-top:10px;font-size:.86rem"></div>
      </div>
      <script>
        (function(){
          var btn = document.getElementById('admin-live-btn');
          var box = document.getElementById('admin-live-box');
          var pinEl = document.getElementById('admin_pin');
          var state = [], pollId = null, tickId = null;
          function fmt(s){
            s = Math.max(0, s|0);
            var h = Math.floor(s/3600), m = Math.floor((s%3600)/60), r = s%60;
            return (h ? h + ':' + (m<10?'0':'') : '') + m + ':' + (r<10?'0':'') + r;
          }
          function renderLive(){
            if (!state.length) { box.innerHTML = '<p class="tiny">No users synced yet.</p>'; return; }
            var html = '<table style="width:100%;border-collapse:collapse">';
            for (var i = 0; i < state.length; i++) {
              var u = state[i];
              var dot = u.online ? '<span style="color:#4ade80">● LIVE</span>' : '<span style="color:#64748b">○ paused</span>';
              var kick = u.online ? ' <button type="button" data-kick="'+u.username+'" style="width:auto;margin:0;padding:3px 8px;font-size:.75rem;background:#dc2626;color:#fff">Pause</button>' : '';
              html += '<tr style="border-bottom:1px solid rgba(148,163,184,.15)">'
                + '<td style="padding:7px 4px"><strong>'+u.username+'</strong><br><span class="tiny">'+(u.ip||'offline')+'</span></td>'
                + '<td style="padding:7px 4px">'+dot+'</td>'
                + '<td style="padding:7px 4px;text-align:right;font-variant-numeric:tabular-nums;font-weight:800">'+fmt(u.banked_sec)+kick+'</td>'
                + '</tr>';
            }
            html += '</table>';
            box.innerHTML = html;
            var kicks = box.querySelectorAll('[data-kick]');
            for (var k = 0; k < kicks.length; k++) {
              kicks[k].onclick = function(){
                var target = this.getAttribute('data-kick');
                var body = new URLSearchParams({admin_pin: pinEl.value.trim(), username: target});
                fetch('/admin/disconnect', {method:'POST', body: body}).then(fetchLive);
              };
            }
          }
          function fetchLive(){
            var pin = (pinEl.value || '').trim();
            if (!pin) { box.innerHTML = '<div class="msg err">Enter Parent Admin PIN above first.</div>'; return; }
            fetch('/api/admin/status', {headers:{'X-Admin-Pin': pin}})
              .then(function(r){ return r.json(); })
              .then(function(d){
                if (!d.ok) { box.innerHTML = '<div class="msg err">Wrong Parent Admin PIN.</div>'; return; }
                state = d.users || [];
                renderLive();
              })
              .catch(function(){ box.innerHTML = '<div class="msg err">Could not reach portal.</div>'; });
          }
          btn.onclick = function(){
            fetchLive();
            if (!tickId) tickId = setInterval(function(){
              var any = false;
              for (var i = 0; i < state.length; i++) {
                if (state[i].online && state[i].banked_sec > 0) { state[i].banked_sec--; any = true; }
              }
              if (any) renderLive();
            }, 1000);
            if (!pollId) pollId = setInterval(fetchLive, 5000);
          };
        })();
      </script>
    </details>
  </div>
  {{end}}
  <p class="tiny">Device IP: {{.ClientIP}}</p>
</div>
</body>
</html>`))

func fmtSec(sec int64) string {
	if sec < 0 {
		sec = 0
	}
	return fmt.Sprintf("%d:%02d", sec/60, sec%60)
}

func (p *Portal) renderPortal(w http.ResponseWriter, r *http.Request, msg string, isErr bool) {
	ip := clientIPFromReq(r)
	p.mu.Lock()
	sess := p.sessions[ip]
	var activeUser string
	var remSec int64
	if sess != nil {
		activeUser = sess.Username
		if acc := p.state.Users[sess.Username]; acc != nil {
			remSec = acc.BankedSec
		}
	}
	users := make([]userSummary, 0, len(p.state.Users))
	for _, acc := range p.state.Users {
		_, online := p.userIP[acc.Username]
		users = append(users, userSummary{
			Username: acc.Username,
			Minutes:  (acc.BankedSec + 59) / 60,
			HasPIN:   acc.PinHash != "",
			Online:   online,
		})
	}
	p.mu.Unlock()

	sort.Slice(users, func(i, j int) bool { return users[i].Username < users[j].Username })

	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	_ = portalTmpl.Execute(w, pageData{
		ClientIP:      ip,
		ActiveUser:    activeUser,
		RemainingSec:  remSec,
		RemainingText: fmtSec(remSec),
		Users:         users,
		Message:       msg,
		IsError:       isErr,
		HasAdminPIN:   p.cfg.AdminPIN != "",
	})
}

func (p *Portal) handleLogin(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Redirect(w, r, "/", http.StatusSeeOther)
		return
	}
	_ = r.ParseForm()
	uname := strings.ToLower(strings.TrimSpace(r.FormValue("username")))
	pin := strings.TrimSpace(r.FormValue("pin"))
	ip := clientIPFromReq(r)

	if uname == "" || len(pin) < 4 {
		p.renderPortal(w, r, "Enter a username and 4+ digit PIN.", true)
		return
	}

	var prevIPToRevoke string
	p.mu.Lock()
	acc, ok := p.state.Users[uname]
	if !ok {
		p.mu.Unlock()
		p.renderPortal(w, r, "User not found yet. Buy minutes on exchange.html and wait 30s.", true)
		return
	}
	if acc.PinHash == "" {
		acc.PinHash = hashPIN(uname, pin)
		p.dirty = true
	} else if acc.PinHash != hashPIN(uname, pin) {
		p.mu.Unlock()
		p.renderPortal(w, r, "Incorrect PIN.", true)
		return
	}
	if acc.BankedSec <= 0 {
		p.mu.Unlock()
		p.renderPortal(w, r, "0 minutes left! Buy more on bitcrush.dingbat.app/exchange.html.", true)
		return
	}

	// Enforce 1 active device per user: boot any old IP for this user.
	if oldIP, exists := p.userIP[uname]; exists && oldIP != ip {
		delete(p.sessions, oldIP)
		prevIPToRevoke = oldIP
	}
	// If this IP was logged in as someone else, clean old mapping.
	if oldSess, exists := p.sessions[ip]; exists && oldSess.Username != uname {
		if p.userIP[oldSess.Username] == ip {
			delete(p.userIP, oldSess.Username)
		}
	}

	p.sessions[ip] = &ActiveSession{
		Username:  uname,
		IP:        ip,
		StartedAt: time.Now().Unix(),
	}
	p.userIP[uname] = ip
	p.saveStateLocked()
	p.mu.Unlock()

	if prevIPToRevoke != "" {
		p.revokeClientIP(prevIPToRevoke)
	}
	p.allowClientIP(ip)
	p.renderPortal(w, r, "Connected! Internet unlocked.", false)
}

func (p *Portal) handleLogout(w http.ResponseWriter, r *http.Request) {
	ip := clientIPFromReq(r)
	p.mu.Lock()
	if sess, ok := p.sessions[ip]; ok {
		delete(p.sessions, ip)
		if p.userIP[sess.Username] == ip {
			delete(p.userIP, sess.Username)
		}
		p.saveStateLocked()
	}
	p.mu.Unlock()
	p.revokeClientIP(ip)
	p.renderPortal(w, r, "Paused and disconnected. Your remaining minutes are saved!", false)
}

func (p *Portal) handleAdminCredit(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost || p.cfg.AdminPIN == "" {
		http.Redirect(w, r, "/", http.StatusSeeOther)
		return
	}
	_ = r.ParseForm()
	if strings.TrimSpace(r.FormValue("admin_pin")) != p.cfg.AdminPIN {
		p.renderPortal(w, r, "Wrong Parent Admin PIN.", true)
		return
	}
	uname := strings.ToLower(strings.TrimSpace(r.FormValue("username")))
	mins, _ := strconv.Atoi(strings.TrimSpace(r.FormValue("minutes")))
	resetPIN := r.FormValue("reset_pin") == "1"
	if uname == "" || mins < 0 || mins > 600 {
		p.renderPortal(w, r, "Invalid user or minutes.", true)
		return
	}

	p.mu.Lock()
	acc, ok := p.state.Users[uname]
	if !ok {
		acc = &UserAccount{Username: uname, UpdatedAt: time.Now().Unix()}
		p.state.Users[uname] = acc
	}
	if mins > 0 {
		acc.BankedSec += int64(mins) * 60
	}
	if resetPIN {
		acc.PinHash = ""
	}
	acc.UpdatedAt = time.Now().Unix()
	p.saveStateLocked()
	p.mu.Unlock()

	msg := fmt.Sprintf("Updated %s: +%d min", uname, mins)
	if resetPIN {
		msg += " + PIN reset"
	}
	p.renderPortal(w, r, msg, false)
}

func (p *Portal) handleAPIMe(w http.ResponseWriter, r *http.Request) {
	ip := clientIPFromReq(r)
	sess, rem := p.isAuthenticated(ip)
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	if sess == nil {
		_ = json.NewEncoder(w).Encode(map[string]any{"authenticated": false, "ip": ip})
		return
	}
	_ = json.NewEncoder(w).Encode(map[string]any{
		"authenticated": true,
		"username":      sess.Username,
		"ip":            ip,
		"remaining_sec": rem,
	})
}

type adminUserStatus struct {
	Username      string `json:"username"`
	Online        bool   `json:"online"`
	IP            string `json:"ip,omitempty"`
	StartedAt     int64  `json:"started_at,omitempty"`
	BankedSec     int64  `json:"banked_sec"`
	RemainingText string `json:"remaining_text"`
	LastSeenTotal uint64 `json:"last_seen_total"`
	HasPIN        bool   `json:"has_pin"`
	UpdatedAt     int64  `json:"updated_at"`
}

func (p *Portal) checkAdminPIN(r *http.Request) bool {
	if p.cfg.AdminPIN == "" {
		return false
	}
	pin := strings.TrimSpace(r.Header.Get("X-Admin-Pin"))
	if pin == "" {
		pin = strings.TrimSpace(r.URL.Query().Get("pin"))
	}
	if pin == "" && r.Method == http.MethodPost {
		_ = r.ParseForm()
		pin = strings.TrimSpace(r.FormValue("admin_pin"))
	}
	return pin == p.cfg.AdminPIN
}

func (p *Portal) handleAPIAdminStatus(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	if !p.checkAdminPIN(r) {
		w.WriteHeader(http.StatusUnauthorized)
		_ = json.NewEncoder(w).Encode(map[string]any{"ok": false, "error": "unauthorized"})
		return
	}
	p.mu.Lock()
	users := make([]adminUserStatus, 0, len(p.state.Users))
	activeCount := 0
	for _, acc := range p.state.Users {
		ip, online := p.userIP[acc.Username]
		var startedAt int64
		if online {
			activeCount++
			if sess := p.sessions[ip]; sess != nil {
				startedAt = sess.StartedAt
			}
		}
		users = append(users, adminUserStatus{
			Username:      acc.Username,
			Online:        online,
			IP:            ip,
			StartedAt:     startedAt,
			BankedSec:     acc.BankedSec,
			RemainingText: fmtSec(acc.BankedSec),
			LastSeenTotal: acc.LastSeenTotal,
			HasPIN:        acc.PinHash != "",
			UpdatedAt:     acc.UpdatedAt,
		})
	}
	p.mu.Unlock()
	sort.Slice(users, func(i, j int) bool {
		if users[i].Online != users[j].Online {
			return users[i].Online
		}
		return users[i].Username < users[j].Username
	})
	_ = json.NewEncoder(w).Encode(map[string]any{
		"ok":           true,
		"server_time":  time.Now().Unix(),
		"active_count": activeCount,
		"users":        users,
	})
}

func (p *Portal) handleAdminDisconnect(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	if r.Method != http.MethodPost || !p.checkAdminPIN(r) {
		w.WriteHeader(http.StatusUnauthorized)
		_ = json.NewEncoder(w).Encode(map[string]any{"ok": false, "error": "unauthorized"})
		return
	}
	uname := strings.ToLower(strings.TrimSpace(r.FormValue("username")))
	var ipToRevoke string
	p.mu.Lock()
	if ip, ok := p.userIP[uname]; ok {
		delete(p.userIP, uname)
		delete(p.sessions, ip)
		ipToRevoke = ip
		p.saveStateLocked()
	}
	p.mu.Unlock()
	if ipToRevoke != "" {
		p.revokeClientIP(ipToRevoke)
		log.Printf("[admin] disconnected %s (%s)", uname, ipToRevoke)
	}
	_ = json.NewEncoder(w).Encode(map[string]any{
		"ok":           true,
		"username":     uname,
		"disconnected": ipToRevoke != "",
	})
}

func (p *Portal) handleCatchAll(w http.ResponseWriter, r *http.Request) {
	ip := clientIPFromReq(r)
	sess, _ := p.isAuthenticated(ip)

	// Handle Android / iOS / Windows captive portal detection probes
	path := r.URL.Path
	switch path {
	case "/generate_204", "/gen_204":
		if sess != nil {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		http.Redirect(w, r, fmt.Sprintf("http://%s:%s/", p.guestIP, p.portalPort), http.StatusFound)
		return
	case "/hotspot-detect.html", "/library/test/success.html", "/success.txt":
		if sess != nil {
			w.Header().Set("Content-Type", "text/html")
			_, _ = w.Write([]byte("<HTML><HEAD><TITLE>Success</TITLE></HEAD><BODY>Success</BODY></HTML>"))
			return
		}
		http.Redirect(w, r, fmt.Sprintf("http://%s:%s/", p.guestIP, p.portalPort), http.StatusFound)
		return
	case "/connecttest.txt", "/ncsi.txt":
		if sess != nil {
			_, _ = w.Write([]byte("Microsoft Connect Test"))
			return
		}
		http.Redirect(w, r, fmt.Sprintf("http://%s:%s/", p.guestIP, p.portalPort), http.StatusFound)
		return
	}

	if path == "/" {
		p.renderPortal(w, r, "", false)
		return
	}
	http.Redirect(w, r, fmt.Sprintf("http://%s:%s/", p.guestIP, p.portalPort), http.StatusFound)
}

func main() {
	envPath := flag.String("env", "/etc/wifi_portal/portal.env", "Path to portal .env file")
	flag.Parse()

	em := loadEnvFile(*envPath)
	pollSec, err := strconv.Atoi(envOr(em, "PORTAL_POLL_SECONDS", "30"))
	if err != nil || pollSec < 10 {
		pollSec = 30
	}
	wgRaw := envOr(em, "PORTAL_WALLED_GARDEN_HOSTS", "bitcrush.dingbat.app")
	var wg []string
	for _, h := range strings.Split(wgRaw, ",") {
		if h = strings.TrimSpace(h); h != "" {
			wg = append(wg, h)
		}
	}
	macRaw := envOr(em, "PORTAL_BYPASS_MACS", "00:08:22:50:fe:56")
	var bypassMACs []string
	for _, m := range strings.Split(macRaw, ",") {
		if m = strings.TrimSpace(m); m != "" {
			bypassMACs = append(bypassMACs, m)
		}
	}

	cfg := Config{
		ListenAddr:   envOr(em, "PORTAL_LISTEN", ":2050"),
		Iface:        envOr(em, "PORTAL_IFACE", "br-guest"),
		LedgerURL:    envOr(em, "PORTAL_LEDGER_URL", "https://bitcrush.dingbat.app/api/wifi/ledger"),
		PollSeconds:  pollSec,
		StateFile:    envOr(em, "PORTAL_STATE_FILE", "/etc/wifi_portal/state.json"),
		AdminPIN:     envOr(em, "PORTAL_ADMIN_PIN", ""),
		WalledGarden: wg,
		BypassMACs:   bypassMACs,
		DryRun:       strings.EqualFold(envOr(em, "PORTAL_DRY_RUN", "false"), "true"),
	}

	_, port, err := net.SplitHostPort(cfg.ListenAddr)
	if err != nil || port == "" {
		port = "2050"
	}

	p := &Portal{
		cfg:        cfg,
		guestIP:    detectIfaceIPv4(cfg.Iface),
		portalPort: port,
		httpClient: &http.Client{Timeout: 8 * time.Second},
		sessions:   make(map[string]*ActiveSession),
		userIP:     make(map[string]string),
	}
	p.loadState()
	p.setupFirewall()
	p.startLoops()

	// Graceful teardown on SIGINT / SIGTERM
	sigCh := make(chan os.Signal, 1)
	signal.Notify(sigCh, syscall.SIGINT, syscall.SIGTERM)
	go func() {
		<-sigCh
		log.Println("[portal] shutting down, cleaning firewall chains...")
		p.mu.Lock()
		p.saveStateLocked()
		p.mu.Unlock()
		p.teardownFirewall()
		os.Exit(0)
	}()

	mux := http.NewServeMux()
	mux.HandleFunc("/login", p.handleLogin)
	mux.HandleFunc("/logout", p.handleLogout)
	mux.HandleFunc("/admin/credit", p.handleAdminCredit)
	mux.HandleFunc("/admin/disconnect", p.handleAdminDisconnect)
	mux.HandleFunc("/api/admin/status", p.handleAPIAdminStatus)
	mux.HandleFunc("/api/me", p.handleAPIMe)
	mux.HandleFunc("/", p.handleCatchAll)

	log.Printf("[portal] listening on %s (iface=%s ledger=%s poll=%ds dry_run=%v)",
		cfg.ListenAddr, cfg.Iface, cfg.LedgerURL, cfg.PollSeconds, cfg.DryRun)
	if err := http.ListenAndServe(cfg.ListenAddr, mux); err != nil {
		log.Fatal(err)
	}
}
