// BURNOUT Protocol Net v1 (BPN1) — Public-Internet UDP Relay & Session Manager.
// Mirrors CH40's drop order: addr -> magic/version/len -> constant-time 8B tag ->
// 64-packet sliding replay window -> slot stamp -> fan-out to UDP + WS room peers.
// Zero new external dependencies (uses Go stdlib crypto/hmac + crypto/sha256).
// Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause

package main

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/binary"
	"encoding/hex"
	"log"
	"net"
	"net/http"
	"sync"
	"time"
)

// bpnHMAC64 computes the 8-byte truncated HMAC-SHA256 tag over frame bytes using hopKey.
// Note: Matches BpnTagFunc so it can be swapped for BLAKE2b-64 if/when x/crypto is added.
func bpnHMAC64(hopKey []byte, frame []byte) [BpnTagBytes]byte {
	var out [BpnTagBytes]byte
	mac := hmac.New(sha256.New, hopKey)
	mac.Write(frame)
	sum := mac.Sum(nil)
	copy(out[:], sum[:BpnTagBytes])
	return out
}

type bpnUDPSession struct {
	SessionID uint32
	HopKey    [BpnKeyBytes]byte
	RoomCode  string
	SlotID    uint8
	UserID    uint32
	Username  string
	Addr      *net.UDPAddr
	Replay    BpnReplayWindow
	LastSeen  time.Time
}

type BpnUDPServer struct {
	lobby *LobbyHub
	auth  *AuthClient
	conn  *net.UDPConn

	mu       sync.RWMutex
	sessions map[uint32]*bpnUDPSession
	rooms    map[string]map[uint32]*bpnUDPSession
}

func NewBpnUDPServer(lobby *LobbyHub, auth *AuthClient) *BpnUDPServer {
	return &BpnUDPServer{
		lobby:    lobby,
		auth:     auth,
		sessions: make(map[uint32]*bpnUDPSession),
		rooms:    make(map[string]map[uint32]*bpnUDPSession),
	}
}

// HandleMintSession lets an authenticated ch-authd client (R36S / native C)
// request a short-lived BPN1 session_id + 32-byte hop_key over HTTPS.
func (u *BpnUDPServer) HandleMintSession(w http.ResponseWriter, r *http.Request) {
	if u.auth == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]any{"error": "auth unavailable"})
		return
	}
	tok := u.auth.extractToken(r)
	if tok == "" {
		writeJSON(w, http.StatusUnauthorized, map[string]any{"error": "missing auth token"})
		return
	}
	user, err := u.auth.VerifyToken(r.Context(), tok)
	if err != nil || user == nil {
		writeJSON(w, http.StatusUnauthorized, map[string]any{"error": "invalid ch-auth session"})
		return
	}
	roomCode := r.URL.Query().Get("room")
	var sidBytes [4]byte
	var key [BpnKeyBytes]byte
	_, _ = rand.Read(sidBytes[:])
	_, _ = rand.Read(key[:])
	sid := binary.LittleEndian.Uint32(sidBytes[:])
	if sid == 0 {
		sid = 1
	}

	u.mu.Lock()
	slot := uint8(0)
	if roomCode != "" {
		if rm := u.rooms[roomCode]; rm != nil {
			slot = uint8(len(rm) & 0xfe)
		} else {
			u.rooms[roomCode] = make(map[uint32]*bpnUDPSession)
		}
	}
	sess := &bpnUDPSession{
		SessionID: sid,
		HopKey:    key,
		RoomCode:  roomCode,
		SlotID:    slot,
		UserID:    user.ID,
		Username:  user.Username,
		LastSeen:  time.Now(),
	}
	u.sessions[sid] = sess
	if roomCode != "" {
		u.rooms[roomCode][sid] = sess
	}
	u.mu.Unlock()

	writeJSON(w, http.StatusOK, map[string]any{
		"session_id": sid,
		"slot_id":    slot,
		"hop_key":    hex.EncodeToString(key[:]),
		"room":       roomCode,
	})
}

func (u *BpnUDPServer) Start(addr string) error {
	udpAddr, err := net.ResolveUDPAddr("udp", addr)
	if err != nil {
		return err
	}
	conn, err := net.ListenUDP("udp", udpAddr)
	if err != nil {
		return err
	}
	u.conn = conn
	log.Printf("BPN1 UDP relay listening on %s (mtu=%d, auth=ch-authd)", addr, BpnMaxMTU)

	go u.reapLoop()
	go u.readLoop()
	return nil
}

func (u *BpnUDPServer) Close() {
	if u.conn != nil {
		_ = u.conn.Close()
	}
}

func (u *BpnUDPServer) reapLoop() {
	tk := time.NewTicker(30 * time.Second)
	defer tk.Stop()
	for range tk.C {
		cutoff := time.Now().Add(-2 * time.Minute)
		u.mu.Lock()
		for sid, s := range u.sessions {
			if s.LastSeen.Before(cutoff) {
				if s.RoomCode != "" {
					if rm := u.rooms[s.RoomCode]; rm != nil {
						delete(rm, sid)
						if len(rm) == 0 {
							delete(u.rooms, s.RoomCode)
						}
					}
				}
				delete(u.sessions, sid)
			}
		}
		u.mu.Unlock()
	}
}

func (u *BpnUDPServer) readLoop() {
	buf := make([]byte, BpnMaxMTU+64)
	for {
		n, remote, err := u.conn.ReadFromUDP(buf)
		if err != nil {
			return
		}
		if n < BpnHeaderLen || n > BpnMaxMTU {
			continue
		}
		// Peek session_id at bytes 8..12 only after checking magic/version
		if buf[0] != BpnMagic0 || buf[1] != BpnMagic1 || buf[2] != BpnVersion {
			continue
		}
		sid := binary.LittleEndian.Uint32(buf[8:12])
		u.mu.RLock()
		sess := u.sessions[sid]
		u.mu.RUnlock()
		if sess == nil {
			continue
		}
		// Require auth tag on public internet UDP packets
		if buf[5]&BpnFlagHMACAuth == 0 {
			continue
		}
		hdr, payload, err := BpnDecodeHeader(buf[:n], sess.HopKey[:], bpnHMAC64)
		if err != nil {
			continue
		}
		// Replay check ONLY after constant-time tag verified (CH40 drop order)
		u.mu.Lock()
		if !sess.Replay.Accept(hdr.Seq) {
			u.mu.Unlock()
			continue
		}
		sess.Addr = remote
		sess.LastSeen = time.Now()
		u.mu.Unlock()

		// Handle control/stats opcodes locally
		switch hdr.Opcode {
		case BpnOpPing:
			pong := BpnEncodeFrame(BpnHeader{
				GameID:    hdr.GameID,
				Opcode:    BpnOpPong,
				SlotID:    sess.SlotID,
				SessionID: sess.SessionID,
				Seq:       hdr.Seq,
			}, payload, false, sess.HopKey[:], bpnHMAC64)
			_, _ = u.conn.WriteToUDP(pong, remote)
			continue

		case BpnOpUserStats:
			if st, err := BpnDecodeUserStats(payload); err == nil {
				log.Printf("bpn stats user=%s game=%d score=%d xp=%d bytes=%d calm=%d lvl=%d",
					sess.Username, hdr.GameID, st.Score, st.TotalXP, st.BytesEarned, st.CalmAdded, st.Level)
			}
			continue
		}

		// Hot-path relay: stamp authoritative slot_id, strip auth tag for WS peers, re-tag per UDP peer
		rawNoTag := make([]byte, BpnHeaderLen+len(payload))
		copy(rawNoTag, buf[:BpnHeaderLen+len(payload)])
		rawNoTag[5] &^= BpnFlagTagged | BpnFlagHMACAuth
		rawNoTag[6] = sess.SlotID

		if sess.RoomCode != "" {
			u.relayToRoom(sess.RoomCode, sess.SessionID, rawNoTag)
		}
	}
}

func (u *BpnUDPServer) relayToRoom(roomCode string, excludeSID uint32, rawNoTag []byte) {
	// 1. Fan out to UDP peers in same room (each sealed with its own hop_key)
	u.mu.RLock()
	rm := u.rooms[roomCode]
	var peers []*bpnUDPSession
	for sid, p := range rm {
		if sid != excludeSID && p.Addr != nil {
			peers = append(peers, p)
		}
	}
	u.mu.RUnlock()

	hdr := BpnHeader{
		GameID: rawNoTag[3],
		Opcode: rawNoTag[4],
		Flags:  rawNoTag[5],
		SlotID: rawNoTag[6],
		Seq:    binary.LittleEndian.Uint32(rawNoTag[12:16]),
	}
	payload := rawNoTag[BpnHeaderLen:]
	for _, p := range peers {
		hdr.SessionID = p.SessionID
		pkt := BpnEncodeFrame(hdr, payload, false, p.HopKey[:], bpnHMAC64)
		_, _ = u.conn.WriteToUDP(pkt, p.Addr)
	}

	// 2. Fan out to browser WebSocket peers in same room (exact same raw BPN1 bytes)
	if u.lobby != nil {
		u.lobby.broadcastBinaryRoom(roomCode, "", rawNoTag)
	}
}

// relayFromWS forwards a validated BPN1 BinaryMessage from a browser WS client
// to all native UDP peers in the same room (re-tagged with each peer's hop_key).
func (u *BpnUDPServer) relayFromWS(roomCode string, raw []byte) {
	if u == nil || u.conn == nil || roomCode == "" || len(raw) < BpnHeaderLen || len(raw) > BpnMaxMTU {
		return
	}
	if raw[0] != BpnMagic0 || raw[1] != BpnMagic1 || raw[2] != BpnVersion {
		return
	}
	end := len(raw)
	flags := raw[5]
	if flags&BpnFlagTagged != 0 {
		if len(raw) < BpnHeaderLen+BpnTagBytes {
			return
		}
		end = len(raw) - BpnTagBytes
		flags &^= BpnFlagTagged | BpnFlagHMACAuth
	}
	hdr := BpnHeader{
		GameID: raw[3],
		Opcode: raw[4],
		Flags:  flags,
		SlotID: raw[6],
		Seq:    binary.LittleEndian.Uint32(raw[12:16]),
	}
	payload := raw[BpnHeaderLen:end]

	u.mu.RLock()
	rm := u.rooms[roomCode]
	var peers []*bpnUDPSession
	for _, p := range rm {
		if p.Addr != nil {
			peers = append(peers, p)
		}
	}
	u.mu.RUnlock()

	for _, p := range peers {
		hdr.SessionID = p.SessionID
		pkt := BpnEncodeFrame(hdr, payload, false, p.HopKey[:], bpnHMAC64)
		_, _ = u.conn.WriteToUDP(pkt, p.Addr)
	}
}
