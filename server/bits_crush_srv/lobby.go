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
	ID         string `json:"id"`
	Name       string `json:"name"`
	Ready      bool   `json:"ready"`
	Host       bool   `json:"host"`
	Score      uint32 `json:"score"`
	Level      uint32 `json:"level"`
	Shields    uint32 `json:"shields"`
	MaxShields uint32 `json:"max_shields"`
	Combo      uint32 `json:"combo"`
	Alive      bool   `json:"alive"`
	Finished   bool   `json:"finished"`
	conn       *websocket.Conn
	sendMu     sync.Mutex
}

func (p *LobbyPlayer) sendJSON(v any) {
	p.sendMu.Lock()
	defer p.sendMu.Unlock()
	_ = p.conn.SetWriteDeadline(time.Now().Add(5 * time.Second))
	_ = p.conn.WriteJSON(v)
}

type Room struct {
	Code    string         `json:"code"`
	Mode    uint32         `json:"mode"`
	Rules   string         `json:"rules"`  // "race" | "versus"
	Status  string         `json:"status"` // "waiting" | "playing"
	Seed    uint32         `json:"seed,omitempty"`
	Players []*LobbyPlayer `json:"players"`
}

type RoomSummary struct {
	Code        string `json:"code"`
	HostName    string `json:"host_name"`
	Mode        uint32 `json:"mode"`
	Rules       string `json:"rules"`
	PlayerCount int    `json:"player_count"`
}

type LobbyHub struct {
	mu    sync.Mutex
	rooms map[string]*Room
}

func NewLobbyHub() *LobbyHub {
	return &LobbyHub{rooms: make(map[string]*Room)}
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
	var currentRoom *Room

	defer func() {
		if currentRoom != nil {
			h.leaveRoom(currentRoom, player)
		}
	}()

	player.sendJSON(map[string]any{
		"type":      "welcome",
		"player_id": player.ID,
		"rooms":     h.listWaitingRooms(),
	})

	conn.SetReadLimit(16 << 10)
	for {
		_, raw, err := conn.ReadMessage()
		if err != nil {
			return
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
			if rules != "versus" {
				rules = "race"
			}
			player.Name = sanitizeName(name)
			player.Host = true
			player.Ready = true
			player.Finished = false
			player.Alive = true
			player.Score = 0
			currentRoom = h.createRoom(player, uint32(modeF)%5, rules)
			h.broadcastRoom(currentRoom, map[string]any{"type": "room_state", "room": currentRoom})

		case "join":
			if currentRoom != nil {
				h.leaveRoom(currentRoom, player)
				currentRoom = nil
			}
			code, _ := msg["code"].(string)
			name, _ := msg["name"].(string)
			player.Name = sanitizeName(name)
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
			if len(currentRoom.Players) < 2 {
				h.mu.Unlock()
				player.sendJSON(map[string]any{"type": "error", "message": "Need at least 2 players to start"})
				continue
			}
			currentRoom.Status = "playing"
			currentRoom.Seed = randSeed()
			for _, p := range currentRoom.Players {
				p.Score = 0
				p.Level = 1
				p.Combo = 0
				p.Alive = true
				p.Finished = false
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
			if v, ok := msg["alive"].(bool); ok {
				player.Alive = v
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
				"alive":       player.Alive,
			}
			h.mu.Unlock()
			h.broadcastOthers(currentRoom, player.ID, snap)

		case "attack":
			if currentRoom == nil || currentRoom.Status != "playing" || currentRoom.Rules != "versus" {
				continue
			}
			kind, _ := msg["kind"].(string)
			powerF, _ := msg["power"].(float64)
			power := int(powerF)
			if power < 1 {
				power = 1
			}
			if power > 3 {
				power = 3
			}
			h.broadcastOthers(currentRoom, player.ID, map[string]any{
				"type":  "incoming_attack",
				"from":  player.Name,
				"kind":  kind,
				"power": power,
			})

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
			allDone := true
			for _, p := range currentRoom.Players {
				if !p.Finished {
					allDone = false
					break
				}
			}
			var standings []*LobbyPlayer
			if allDone {
				currentRoom.Status = "waiting"
				for _, p := range currentRoom.Players {
					p.Ready = p.Host
				}
				standings = append([]*LobbyPlayer(nil), currentRoom.Players...)
				sort.Slice(standings, func(i, j int) bool {
					return standings[i].Score > standings[j].Score
				})
			}
			h.mu.Unlock()
			if allDone {
				h.broadcastRoom(currentRoom, map[string]any{
					"type":      "match_over",
					"standings": standings,
					"room":      currentRoom,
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
		}
	}
}

func (h *LobbyHub) createRoom(host *LobbyPlayer, mode uint32, rules string) *Room {
	h.mu.Lock()
	defer h.mu.Unlock()
	code := randCode(4)
	for h.rooms[code] != nil {
		code = randCode(4)
	}
	room := &Room{
		Code:    code,
		Mode:    mode,
		Rules:   rules,
		Status:  "waiting",
		Players: []*LobbyPlayer{host},
	}
	h.rooms[code] = room
	return room
}

func (h *LobbyHub) joinRoom(code string, p *LobbyPlayer) (*Room, string) {
	h.mu.Lock()
	defer h.mu.Unlock()
	room := h.rooms[code]
	if room == nil {
		return nil, "Room not found: " + code
	}
	if room.Status != "waiting" {
		return nil, "Match already in progress"
	}
	if len(room.Players) >= 4 {
		return nil, "Room is full (max 4 players)"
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
	h.mu.Unlock()
	h.broadcastRoom(room, map[string]any{"type": "room_state", "room": room})
}

func (h *LobbyHub) listWaitingRooms() []RoomSummary {
	h.mu.Lock()
	defer h.mu.Unlock()
	out := make([]RoomSummary, 0, len(h.rooms))
	for _, r := range h.rooms {
		if r.Status != "waiting" || len(r.Players) == 0 {
			continue
		}
		out = append(out, RoomSummary{
			Code:        r.Code,
			HostName:    r.Players[0].Name,
			Mode:        r.Mode,
			Rules:       r.Rules,
			PlayerCount: len(r.Players),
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
