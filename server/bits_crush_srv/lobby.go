package main

import (
	"crypto/rand"
	"encoding/binary"
	"encoding/json"
	"log"
	"net/http"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/gorilla/websocket"
)

const roomAlphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"

var wsUpgrader = websocket.Upgrader{
	ReadBufferSize:  4096,
	WriteBufferSize: 4096,
	// Allow cross-origin WebSocket connections (GitHub Pages, Android WebView, local preview)
	CheckOrigin: func(r *http.Request) bool { return true },
}

type LobbyPlayer struct {
	ID             string  `json:"id"`
	Name           string  `json:"name"`
	Authenticated  bool    `json:"authenticated"`
	AuthUserID     uint32  `json:"auth_user_id,omitempty"`
	VoiceAllowed   bool    `json:"voice_allowed"`
	VoiceDeclined  bool    `json:"voice_declined"`
	Ready          bool    `json:"ready"`
	Host           bool    `json:"host"`
	Score          uint32  `json:"score"`
	Level          uint32  `json:"level"`
	Shields        uint32  `json:"shields"`
	MaxShields     uint32  `json:"max_shields"`
	Combo          uint32  `json:"combo"`
	Heat           uint32  `json:"heat"`
	CrownSec       float64 `json:"crown_sec"`
	TargetMode     string  `json:"target_mode,omitempty"`
	TargetID       string  `json:"target_id,omitempty"`
	Alive          bool    `json:"alive"`
	Finished       bool    `json:"finished"`
	LastAttackerID string  `json:"-"`
	conn           *websocket.Conn
	sendMu         sync.Mutex
}

func (p *LobbyPlayer) sendJSON(v any) {
	p.sendMu.Lock()
	defer p.sendMu.Unlock()
	_ = p.conn.SetWriteDeadline(time.Now().Add(5 * time.Second))
	_ = p.conn.WriteJSON(v)
}

func (p *LobbyPlayer) sendBinary(data []byte) {
	p.sendMu.Lock()
	defer p.sendMu.Unlock()
	_ = p.conn.SetWriteDeadline(time.Now().Add(5 * time.Second))
	_ = p.conn.WriteMessage(websocket.BinaryMessage, data)
}

type Room struct {
	Code      string         `json:"code"`
	Mode      uint32         `json:"mode"`
	Rules        string         `json:"rules"`  // "race" | "versus" | "koth"
	Status       string         `json:"status"` // "waiting" | "playing"
	VoiceEnabled bool           `json:"voice_enabled"`
	Seed      uint32         `json:"seed,omitempty"`
	KingID    string         `json:"king_id,omitempty"`
	KingSince time.Time      `json:"-"`
	Players   []*LobbyPlayer `json:"players"`
}

func updateCrownLocked(room *Room) (changed bool, kingID string, kingName string) {
	if room == nil || room.Rules != "koth" || room.Status != "playing" {
		return false, "", ""
	}
	now := time.Now()
	if room.KingID != "" && !room.KingSince.IsZero() {
		elapsed := now.Sub(room.KingSince).Seconds()
		if elapsed > 0 && elapsed < 30 {
			for _, p := range room.Players {
				if p.ID == room.KingID && p.Alive && !p.Finished {
					p.CrownSec += elapsed
					break
				}
			}
		}
	}
	room.KingSince = now

	var best *LobbyPlayer
	for _, p := range room.Players {
		if !p.Alive || p.Finished {
			continue
		}
		if best == nil || p.Score > best.Score || (p.Score == best.Score && p.ID == room.KingID) {
			best = p
		}
	}
	newID := ""
	newName := ""
	if best != nil {
		newID = best.ID
		newName = best.Name
	}
	changed = (newID != "" && newID != room.KingID)
	room.KingID = newID
	return changed, newID, newName
}

func resolveTargetsLocked(room *Room, sender *LobbyPlayer, mode string, explicitID string) []*LobbyPlayer {
	if room == nil || sender == nil {
		return nil
	}
	aliveRivals := make([]*LobbyPlayer, 0, len(room.Players))
	for _, p := range room.Players {
		if p.ID != sender.ID && p.Alive && !p.Finished {
			aliveRivals = append(aliveRivals, p)
		}
	}
	if len(aliveRivals) == 0 {
		return nil
	}
	if explicitID != "" {
		for _, p := range aliveRivals {
			if p.ID == explicitID {
				return []*LobbyPlayer{p}
			}
		}
	}
	if room.Rules == "versus" && len(aliveRivals) == 1 {
		return aliveRivals
	}
	// King Multi-Counter: if the King attacks in KOTH, hit up to 2 challengers targeting them!
	if room.Rules == "koth" && room.KingID == sender.ID {
		attackers := make([]*LobbyPlayer, 0, 2)
		for _, p := range aliveRivals {
			if p.TargetID == sender.ID || p.ID == sender.LastAttackerID {
				attackers = append(attackers, p)
				if len(attackers) >= 2 {
					break
				}
			}
		}
		if len(attackers) > 0 {
			return attackers
		}
	}
	switch mode {
	case "counter":
		if sender.LastAttackerID != "" {
			for _, p := range aliveRivals {
				if p.ID == sender.LastAttackerID {
					return []*LobbyPlayer{p}
				}
			}
		}
	case "ko":
		best := aliveRivals[0]
		for _, p := range aliveRivals[1:] {
			if p.Heat > best.Heat || (p.Heat == best.Heat && p.Shields < best.Shields) {
				best = p
			}
		}
		return []*LobbyPlayer{best}
	default: // "king"
		if room.KingID != "" && room.KingID != sender.ID {
			for _, p := range aliveRivals {
				if p.ID == room.KingID {
					return []*LobbyPlayer{p}
				}
			}
		}
	}
	// Fallback: highest score alive rival
	best := aliveRivals[0]
	for _, p := range aliveRivals[1:] {
		if p.Score > best.Score {
			best = p
		}
	}
	return []*LobbyPlayer{best}
}

type RoomSummary struct {
	Code        string `json:"code"`
	HostName    string `json:"host_name"`
	Mode        uint32 `json:"mode"`
	Rules        string `json:"rules"`
	VoiceEnabled bool   `json:"voice_enabled"`
	PlayerCount  int    `json:"player_count"`
}

type LobbyHub struct {
	mu           sync.Mutex
	rooms        map[string]*Room
	factoryRooms map[string]*factoryRoomState
	auth         *AuthClient
	store        *Store
	bpnUDP       *BpnUDPServer
}

func NewLobbyHub(auth *AuthClient) *LobbyHub {
	return &LobbyHub{
		rooms:        make(map[string]*Room),
		factoryRooms: make(map[string]*factoryRoomState),
		auth:         auth,
	}
}

func (h *LobbyHub) SetStore(s *Store) {
	h.mu.Lock()
	h.store = s
	h.mu.Unlock()
}

func (h *LobbyHub) SetUDPServer(u *BpnUDPServer) {
	h.mu.Lock()
	h.bpnUDP = u
	h.mu.Unlock()
}

func randCode(n int) string {
	b := make([]byte, n)
	_, _ = rand.Read(b)
	out := make([]byte, n)
	for i := range b {
		out[i] = roomAlphabet[int(b[i])%len(roomAlphabet)]
	}
	return string(out)
}

func randSeed() uint32 {
	var b [4]byte
	_, _ = rand.Read(b[:])
	s := binary.LittleEndian.Uint32(b[:])
	if s == 0 {
		s = 0x51F15EED
	}
	return s
}

func sanitizeName(s string) string {
	s = strings.TrimSpace(s)
	if s == "" {
		return "Guest"
	}
	if len(s) > 20 {
		s = s[:20]
	}
	return s
}

func (h *LobbyHub) HandleWS(w http.ResponseWriter, r *http.Request) {
	conn, err := wsUpgrader.Upgrade(w, r, nil)
	if err != nil {
		log.Printf("ws upgrade failed: %v", err)
		return
	}
	defer conn.Close()

	player := &LobbyPlayer{
		ID:         randCode(8),
		Name:       "Guest",
		Alive:      true,
		Shields:    3,
		MaxShields: 3,
		conn:       conn,
	}
	if h.auth != nil {
		if tok := h.auth.extractToken(r); tok != "" {
			if u, err := h.auth.VerifyToken(r.Context(), tok); err == nil && u != nil {
				player.Authenticated = true
				player.AuthUserID = u.ID
				player.Name = sanitizeName(u.Username)
			}
		}
	}
	var currentRoom *Room

	defer func() {
		if currentRoom != nil {
			h.leaveRoom(currentRoom, player)
		}
	}()

	player.sendJSON(map[string]any{
		"type":          "welcome",
		"player_id":     player.ID,
		"authenticated": player.Authenticated,
		"username":      player.Name,
		"rooms":         h.listWaitingRooms(),
	})

	conn.SetReadLimit(64 << 10)
	for {
		msgType, raw, err := conn.ReadMessage()
		if err != nil {
			return
		}
		if msgType == websocket.BinaryMessage {
			if currentRoom != nil {
				if h.handleFactoryBinary(currentRoom, player, raw) {
					continue
				}
				h.broadcastBinaryRoom(currentRoom.Code, player.ID, raw)
				if h.bpnUDP != nil {
					h.bpnUDP.relayFromWS(currentRoom.Code, raw)
				}
			}
			continue
		}
		var msg map[string]any
		if err := json.Unmarshal(raw, &msg); err != nil {
			continue
		}
		typ, _ := msg["type"].(string)

		switch typ {
		case "list_rooms":
			player.sendJSON(map[string]any{"type": "rooms_list", "rooms": h.listWaitingRooms()})

		case "create":
			if currentRoom != nil {
				h.leaveRoom(currentRoom, player)
				currentRoom = nil
			}
			name, _ := msg["name"].(string)
			modeF, _ := msg["mode"].(float64)
			rules, _ := msg["rules"].(string)
			if rules != "versus" && rules != "koth" && rules != "coop" {
				rules = "race"
			}
			if !player.Authenticated {
				player.Name = sanitizeName(name)
			}
			player.VoiceAllowed = false
			player.VoiceDeclined = false
			player.Host = true
			player.Ready = true
			player.Finished = false
			player.Alive = true
			player.Score = 0
			voiceEnabled, _ := msg["voice_enabled"].(bool)
			currentRoom = h.createRoom(player, uint32(modeF)%8, rules, voiceEnabled)
			if currentRoom != nil && (currentRoom.Mode == 7 || currentRoom.Rules == "coop") {
				h.ensureFactorySimForRoom(currentRoom.Code)
			}
			h.broadcastRoom(currentRoom, map[string]any{"type": "room_state", "room": currentRoom})

		case "join":
			if currentRoom != nil {
				h.leaveRoom(currentRoom, player)
				currentRoom = nil
			}
			code, _ := msg["code"].(string)
			name, _ := msg["name"].(string)
			if !player.Authenticated {
				player.Name = sanitizeName(name)
			}
			player.VoiceAllowed = false
			player.VoiceDeclined = false
			player.Host = false
			player.Ready = false
			player.Finished = false
			player.Alive = true
			player.Score = 0
			room, errMsg := h.joinRoom(strings.ToUpper(strings.TrimSpace(code)), player)
			if errMsg != "" {
				player.sendJSON(map[string]any{"type": "error", "message": errMsg})
				continue
			}
			currentRoom = room
			if currentRoom != nil && (currentRoom.Mode == 7 || currentRoom.Rules == "coop") {
				h.ensureFactorySimForRoom(currentRoom.Code)
			}
			h.broadcastRoom(currentRoom, map[string]any{"type": "room_state", "room": currentRoom})

		case "leave":
			if currentRoom != nil {
				h.leaveRoom(currentRoom, player)
				currentRoom = nil
			}
			player.sendJSON(map[string]any{"type": "left", "rooms": h.listWaitingRooms()})

		case "ready":
			if currentRoom == nil {
				continue
			}
			readyVal, _ := msg["ready"].(bool)
			h.mu.Lock()
			player.Ready = readyVal
			h.mu.Unlock()
			h.broadcastRoom(currentRoom, map[string]any{"type": "room_state", "room": currentRoom})

		case "start":
			if currentRoom == nil || !player.Host {
				continue
			}
			h.mu.Lock()
			minPlayers := 2
			if currentRoom.Mode == 7 && currentRoom.Rules == "coop" {
				minPlayers = 1
			}
			if len(currentRoom.Players) < minPlayers {
				h.mu.Unlock()
				player.sendJSON(map[string]any{"type": "error", "message": "Need at least 2 players to start"})
				continue
			}
			currentRoom.Status = "playing"
			currentRoom.Seed = randSeed()
			currentRoom.KingID = ""
			currentRoom.KingSince = time.Now()
			for _, p := range currentRoom.Players {
				p.Score = 0
				p.Level = 1
				p.Combo = 0
				p.Heat = 0
				p.CrownSec = 0
				p.TargetMode = "king"
				p.TargetID = ""
				p.LastAttackerID = ""
				p.Alive = true
				p.Finished = false
			}
			if currentRoom.Rules == "koth" && len(currentRoom.Players) > 0 {
				currentRoom.KingID = currentRoom.Players[0].ID
			}
			seed := currentRoom.Seed
			mode := currentRoom.Mode
			rules := currentRoom.Rules
			h.mu.Unlock()
			h.broadcastRoom(currentRoom, map[string]any{
				"type":  "match_start",
				"seed":  seed,
				"mode":  mode,
				"rules": rules,
				"room":  currentRoom,
			})

		case "state":
			if currentRoom == nil || currentRoom.Status != "playing" {
				continue
			}
			h.mu.Lock()
			if v, ok := msg["score"].(float64); ok {
				player.Score = uint32(v)
			}
			if v, ok := msg["level"].(float64); ok {
				player.Level = uint32(v)
			}
			if v, ok := msg["shields"].(float64); ok {
				player.Shields = uint32(v)
			}
			if v, ok := msg["max_shields"].(float64); ok {
				player.MaxShields = uint32(v)
			}
			if v, ok := msg["combo"].(float64); ok {
				player.Combo = uint32(v)
			}
			if v, ok := msg["heat"].(float64); ok {
				if v < 0 {
					v = 0
				} else if v > 100 {
					v = 100
				}
				player.Heat = uint32(v)
			}
			if tm, ok := msg["target_mode"].(string); ok && (tm == "king" || tm == "counter" || tm == "ko") {
				player.TargetMode = tm
			}
			if v, ok := msg["alive"].(bool); ok {
				player.Alive = v
			}
			crownChanged, kingID, kingName := updateCrownLocked(currentRoom)
			if currentRoom.Rules == "koth" || currentRoom.Rules == "versus" {
				tgts := resolveTargetsLocked(currentRoom, player, player.TargetMode, "")
				if len(tgts) > 0 {
					player.TargetID = tgts[0].ID
				} else {
					player.TargetID = ""
				}
			}
			snap := map[string]any{
				"type":        "rival_state",
				"player_id":   player.ID,
				"name":        player.Name,
				"score":       player.Score,
				"level":       player.Level,
				"shields":     player.Shields,
				"max_shields": player.MaxShields,
				"combo":       player.Combo,
				"heat":        player.Heat,
				"crown_sec":   player.CrownSec,
				"king_id":     kingID,
				"target_id":   player.TargetID,
				"target_mode": player.TargetMode,
				"alive":       player.Alive,
			}
			h.mu.Unlock()
			h.broadcastOthers(currentRoom, player.ID, snap)
			if crownChanged {
				h.broadcastRoom(currentRoom, map[string]any{
					"type":      "crown_change",
					"king_id":   kingID,
					"king_name": kingName,
				})
			}

		case "sky_sync", "factory_sync":
			if currentRoom == nil || (currentRoom.Status != "playing" && currentRoom.Mode != 7) {
				continue
			}
			if handled, rev := h.handleFactorySync(currentRoom, player, msg); handled {
				continue
			} else if rev > 0 {
				msg["rev"] = rev
			}
			msg["from_id"] = player.ID
			msg["from_name"] = player.Name
			h.broadcastOthers(currentRoom, player.ID, msg)

		case "attack":
			if currentRoom == nil || currentRoom.Status != "playing" || (currentRoom.Rules != "versus" && currentRoom.Rules != "koth") {
				continue
			}
			kind, _ := msg["kind"].(string)
			powerF, _ := msg["power"].(float64)
			parry, _ := msg["parry"].(bool)
			explicitTarget, _ := msg["target_id"].(string)
			tm, _ := msg["target_mode"].(string)
			power := int(powerF)
			if power < 1 {
				power = 1
			}
			if power > 3 {
				power = 3
			}
			h.mu.Lock()
			if tm == "king" || tm == "counter" || tm == "ko" {
				player.TargetMode = tm
			}
			targets := resolveTargetsLocked(currentRoom, player, player.TargetMode, explicitTarget)
			for _, t := range targets {
				t.LastAttackerID = player.ID
			}
			if len(targets) > 0 {
				player.TargetID = targets[0].ID
			}
			h.mu.Unlock()
			for _, t := range targets {
				t.sendJSON(map[string]any{
					"type":    "incoming_attack",
					"from_id": player.ID,
					"from":    player.Name,
					"to_id":   t.ID,
					"kind":    kind,
					"power":   power,
					"parry":   parry,
				})
			}

		case "finish":
			if currentRoom == nil || currentRoom.Status != "playing" {
				continue
			}
			h.mu.Lock()
			if v, ok := msg["score"].(float64); ok {
				player.Score = uint32(v)
			}
			player.Alive = false
			player.Finished = true
			aliveCount := 0
			for _, p := range currentRoom.Players {
				if p.Alive && !p.Finished {
					aliveCount++
				}
			}
			matchDone := aliveCount == 0 || (currentRoom.Rules != "coop" && len(currentRoom.Players) >= 2 && aliveCount <= 1)
			var standings []*LobbyPlayer
			winnerID := ""
			winnerName := ""
			if matchDone {
				updateCrownLocked(currentRoom)
				currentRoom.Status = "waiting"
				for _, p := range currentRoom.Players {
					p.Ready = p.Host
				}
				standings = append([]*LobbyPlayer(nil), currentRoom.Players...)
				sort.Slice(standings, func(i, j int) bool {
					ai := standings[i].Alive && !standings[i].Finished
					aj := standings[j].Alive && !standings[j].Finished
					if ai != aj {
						return ai
					}
					return standings[i].Score > standings[j].Score
				})
				if len(standings) > 0 {
					winnerID = standings[0].ID
					winnerName = standings[0].Name
				}
			}
			h.mu.Unlock()
			if matchDone {
				h.broadcastRoom(currentRoom, map[string]any{
					"type":        "match_over",
					"winner_id":   winnerID,
					"winner_name": winnerName,
					"reason":      "ko",
					"standings":   standings,
					"room":        currentRoom,
				})
			} else {
				h.broadcastOthers(currentRoom, player.ID, map[string]any{
					"type":      "rival_state",
					"player_id": player.ID,
					"name":      player.Name,
					"score":     player.Score,
					"shields":   0,
					"alive":     false,
				})
			}
		
		case "voice_consent":
			if currentRoom == nil || !currentRoom.VoiceEnabled {
				continue
			}
			if !player.Authenticated {
				player.sendJSON(map[string]any{"type": "error", "message": "Sign in with your radio.dingbat.app account to use voice chat"})
				continue
			}
			allow, _ := msg["allow"].(bool)
			h.mu.Lock()
			player.VoiceAllowed = allow
			player.VoiceDeclined = !allow
			h.mu.Unlock()
			h.broadcastRoom(currentRoom, map[string]any{"type": "room_state", "room": currentRoom})
			h.broadcastVoiceStatus(currentRoom)

		case "voice_signal":
			// Hard server-side gate: never relay WebRTC signaling unless BOTH players are signed in AND opted in.
			if currentRoom == nil || !currentRoom.VoiceEnabled || !player.Authenticated || !player.VoiceAllowed {
				continue
			}
			toID, _ := msg["to"].(string)
			sig, ok := msg["signal"]
			if toID == "" || !ok || toID == player.ID {
				continue
			}
			var target *LobbyPlayer
			h.mu.Lock()
			for _, p := range currentRoom.Players {
				if p.ID == toID && p.Authenticated && p.VoiceAllowed {
					target = p
					break
				}
			}
			h.mu.Unlock()
			if target != nil {
				target.sendJSON(map[string]any{
					"type":      "voice_signal",
					"from":      player.ID,
					"from_name": player.Name,
					"signal":    sig,
				})
			}
		}
	}
}

func (h *LobbyHub) createRoom(host *LobbyPlayer, mode uint32, rules string, voiceEnabled bool) *Room {
	h.mu.Lock()
	defer h.mu.Unlock()
	code := randCode(4)
	for h.rooms[code] != nil {
		code = randCode(4)
	}
	room := &Room{
		Code:         code,
		Mode:         mode,
		Rules:        rules,
		Status:       "waiting",
		VoiceEnabled: voiceEnabled,
		Players:      []*LobbyPlayer{host},
	}
	h.rooms[code] = room
	return room
}

func (h *LobbyHub) joinRoom(code string, p *LobbyPlayer) (*Room, string) {
	h.mu.Lock()
	defer h.mu.Unlock()
	room := h.rooms[code]
	if room == nil {
		// Auto-revive a previously saved Bit Factory Co-Op room from memory or MySQL
		canRevive := false
		if h.factoryRooms != nil {
			if _, ok := h.factoryRooms[code]; ok {
				canRevive = true
			}
		}
		if !canRevive && h.store != nil {
			if _, _, ok, err := h.store.GetFactoryRoom(code); err == nil && ok {
				canRevive = true
			}
		}
		if !canRevive {
			return nil, "Room not found: " + code
		}
		p.Host = true
		p.Ready = true
		room = &Room{
			Code:    code,
			Mode:    7,
			Rules:   "coop",
			Status:  "playing",
			Players: []*LobbyPlayer{p},
		}
		h.rooms[code] = room
		h.getOrLoadFactoryRoomLocked(code)
		return room, ""
	}
	if room.Status != "waiting" && !(room.Mode == 7 && room.Rules == "coop") {
		return nil, "Match already in progress"
	}
	if len(room.Players) >= 8 {
		return nil, "Room is full (max 8 players)"
	}
	room.Players = append(room.Players, p)
	return room, ""
}

func (h *LobbyHub) leaveRoom(room *Room, p *LobbyPlayer) {
	h.mu.Lock()
	next := room.Players[:0]
	for _, m := range room.Players {
		if m.ID != p.ID {
			next = append(next, m)
		}
	}
	room.Players = next
	if len(room.Players) == 0 {
		delete(h.rooms, room.Code)
		h.mu.Unlock()
		return
	}
	if p.Host {
		room.Players[0].Host = true
		room.Players[0].Ready = true
	}
	var matchOverStandings []*LobbyPlayer
	winnerID := ""
	winnerName := ""
	if room.Status == "playing" && !(room.Mode == 7 && room.Rules == "coop") {
		aliveCount := 0
		for _, m := range room.Players {
			if m.Alive && !m.Finished {
				aliveCount++
			}
		}
		if aliveCount <= 1 {
			room.Status = "waiting"
			for _, m := range room.Players {
				m.Ready = m.Host
			}
			matchOverStandings = append([]*LobbyPlayer(nil), room.Players...)
			sort.Slice(matchOverStandings, func(i, j int) bool {
				ai := matchOverStandings[i].Alive && !matchOverStandings[i].Finished
				aj := matchOverStandings[j].Alive && !matchOverStandings[j].Finished
				if ai != aj {
					return ai
				}
				return matchOverStandings[i].Score > matchOverStandings[j].Score
			})
			if len(matchOverStandings) > 0 {
				winnerID = matchOverStandings[0].ID
				winnerName = matchOverStandings[0].Name
			}
		}
	}
	h.mu.Unlock()
	if matchOverStandings != nil {
		h.broadcastRoom(room, map[string]any{
			"type":        "match_over",
			"winner_id":   winnerID,
			"winner_name": winnerName,
			"reason":      "disconnect",
			"loser_name":  p.Name,
			"standings":   matchOverStandings,
			"room":        room,
		})
	} else {
		h.broadcastRoom(room, map[string]any{"type": "room_state", "room": room})
	}
	h.broadcastVoiceStatus(room)
}

func (h *LobbyHub) broadcastVoiceStatus(room *Room) {
	h.mu.Lock()
	peers := make([]map[string]string, 0, len(room.Players))
	for _, p := range room.Players {
		if p.Authenticated && p.VoiceAllowed {
			peers = append(peers, map[string]string{"id": p.ID, "name": p.Name})
		}
	}
	targets := append([]*LobbyPlayer(nil), room.Players...)
	h.mu.Unlock()

	active := len(peers) >= 2
	payload := map[string]any{
		"type":   "voice_status",
		"active": active,
		"peers":  peers,
	}
	for _, p := range targets {
		p.sendJSON(payload)
	}
}

func (h *LobbyHub) listWaitingRooms() []RoomSummary {
	h.mu.Lock()
	defer h.mu.Unlock()
	out := make([]RoomSummary, 0, len(h.rooms))
	for _, r := range h.rooms {
		isDropInCoop := r.Mode == 7 && r.Rules == "coop" && len(r.Players) < 8
		if (r.Status != "waiting" && !isDropInCoop) || len(r.Players) == 0 {
			continue
		}
		out = append(out, RoomSummary{
			Code:        r.Code,
			HostName:    r.Players[0].Name,
			Mode:        r.Mode,
			Rules:        r.Rules,
			VoiceEnabled: r.VoiceEnabled,
			PlayerCount:  len(r.Players),
		})
	}
	return out
}

func (h *LobbyHub) broadcastRoom(room *Room, payload any) {
	h.mu.Lock()
	targets := append([]*LobbyPlayer(nil), room.Players...)
	h.mu.Unlock()
	for _, p := range targets {
		p.sendJSON(payload)
	}
}

func (h *LobbyHub) broadcastOthers(room *Room, skipID string, payload any) {
	h.mu.Lock()
	targets := append([]*LobbyPlayer(nil), room.Players...)
	h.mu.Unlock()
	for _, p := range targets {
		if p.ID != skipID {
			p.sendJSON(payload)
		}
	}
}

func (h *LobbyHub) broadcastBinaryRoom(roomCode, excludePlayerID string, data []byte) {
	if roomCode == "" || len(data) == 0 {
		return
	}
	h.mu.Lock()
	room := h.rooms[roomCode]
	if room == nil {
		h.mu.Unlock()
		return
	}
	targets := append([]*LobbyPlayer(nil), room.Players...)
	h.mu.Unlock()
	for _, p := range targets {
		if excludePlayerID == "" || p.ID != excludePlayerID {
			p.sendBinary(data)
		}
	}
}
