package main

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"hash/fnv"
	"log"
	"net/http"
	"strings"
	"time"
)

type factoryRoomTile struct {
	C    int            `json:"c"`
	R    int            `json:"r"`
	T    string         `json:"t"`
	D    int            `json:"d"`
	Rule map[string]any `json:"rule,omitempty"`
}

type factoryYardBlock struct {
	K string  `json:"k"`
	X float64 `json:"x"`
	Y float64 `json:"y"`
	Z float64 `json:"z"`
}

type factoryDronePenalty struct {
	Active      bool `json:"active"`
	Debt        int  `json:"debt"`
	Trips       int  `json:"trips"`
	MinTrips    int  `json:"minTrips"`
	MinTimeLeft int  `json:"minTimeLeft"`
	IslandID    int  `json:"islandId"`
}

type factoryMachineState struct {
	ID        string   `json:"id"`
	Type      string   `json:"type"`
	Rev       uint64   `json:"rev,omitempty"`
	Clogged   bool     `json:"clogged,omitempty"`
	InQueue   []string `json:"inQueue,omitempty"`
	SlotA     string   `json:"slotA,omitempty"`
	SlotB     string   `json:"slotB,omitempty"`
	Out       []string `json:"out,omitempty"`
	ProcTimer float64  `json:"-"`
	ClogTimer float64  `json:"-"`
}

type factoryRoomState struct {
	Code        string                          `json:"code"`
	Rev         uint64                          `json:"rev"`
	Cash        float64                         `json:"cash"`
	TotalEarned float64                         `json:"totalEarned"`
	Ground      map[string]factoryRoomTile      `json:"ground"`
	Upper       map[string]factoryRoomTile      `json:"upper"`
	Machines    map[string]*factoryMachineState `json:"machines,omitempty"`
	Spoil       []factoryYardBlock              `json:"spoil,omitempty"`
	Clogs       map[string][]string             `json:"clogs,omitempty"`
	Minions     int                        `json:"minions"`
	Forklifts   int                        `json:"forklifts"`
	Drones      int                        `json:"drones"`
	ZerosBinned int                        `json:"zerosBinned"`
	FlowElapsed float64                    `json:"flowElapsed"`
	Pads        []any                      `json:"pads,omitempty"`
	Islands     []any                      `json:"islands,omitempty"`
	Discovered     []string                       `json:"discovered,omitempty"`
	GuiltyPlayers  map[string]bool                `json:"guiltyPlayers,omitempty"`
	DronePenalties map[string]*factoryDronePenalty `json:"dronePenalties,omitempty"`
	WorldRev       uint64                         `json:"worldRev,omitempty"`
	Players     map[string]*factoryPlayerPose `json:"-"`
	playerSeq   uint64                        `json:"-"`
	clientSync  map[string]*factoryClientSync `json:"-"`
	simRunning  bool                          `json:"-"`
	dirty       bool                          `json:"-"`
	saveTimer   *time.Timer                   `json:"-"`
}

func isFactoryUpperTile(t string) bool {
	return t == "bridge" || t == "bridge_l" || t == "bridge_r"
}

func factoryTileKey(col, row int) string {
	return fmt.Sprintf("%d,%d", col, row)
}

func newFactoryRoomState(code string) *factoryRoomState {
	return &factoryRoomState{
		Code:       strings.ToUpper(strings.TrimSpace(code)),
		Rev:        1,
		WorldRev:   1,
		Ground:     make(map[string]factoryRoomTile),
		Upper:      make(map[string]factoryRoomTile),
		Machines:   make(map[string]*factoryMachineState),
		Players:    make(map[string]*factoryPlayerPose),
		clientSync: make(map[string]*factoryClientSync),
	}
}


func (rs *factoryRoomState) stateHash() string {
	h := fnv.New64a()
	_, _ = fmt.Fprintf(h, "r:%d|g:%d|u:%d|m:%d|c:%d|s:%d|cl:%d|p:%d",
		rs.Rev, len(rs.Ground), len(rs.Upper), len(rs.Machines), int64(rs.Cash),
		len(rs.Spoil), len(rs.Clogs), len(rs.Pads))
	for _, ms := range rs.Machines {
		if ms == nil {
			continue
		}
		_, _ = fmt.Fprintf(h, "|%s:%d:%s:%s:%d", ms.ID, len(ms.InQueue), ms.SlotA, ms.SlotB, len(ms.Out))
	}
	return fmt.Sprintf("%016x", h.Sum64())
}

func (rs *factoryRoomState) toSnapshotMsg() map[string]any {
	ground := make([]factoryRoomTile, 0, len(rs.Ground))
	for _, t := range rs.Ground {
		ground = append(ground, t)
	}
	upper := make([]factoryRoomTile, 0, len(rs.Upper))
	for _, t := range rs.Upper {
		upper = append(upper, t)
	}
	return map[string]any{
		"type":          "sky_sync",
		"game":          "bit_factory",
		"kind":          "snapshot",
		"authoritative": true,
		"code":          rs.Code,
		"rev":           rs.Rev,
		"hash":          rs.stateHash(),
		"cash":          rs.Cash,
		"totalEarned":   rs.TotalEarned,
		"pads":          rs.Pads,
		"islands":       rs.Islands,
		"discovered":    rs.Discovered,
		"ground":        ground,
		"upper":         upper,
		"machines":      rs.Machines,
		"spoil":         rs.Spoil,
		"clogs":         rs.Clogs,
		"minions":       rs.Minions,
		"forklifts":     rs.Forklifts,
		"drones":        rs.Drones,
		"zerosBinned":    rs.ZerosBinned,
		"flowElapsed":    rs.FlowElapsed,
		"guiltyPlayers":  rs.GuiltyPlayers,
		"dronePenalties": rs.DronePenalties,
	}
}

// GetFactoryRoom loads a persisted Bit Factory room snapshot from MySQL.
func (s *Store) GetFactoryRoom(code string) (string, uint64, bool, error) {
	if s == nil || s.db == nil {
		return "", 0, false, nil
	}
	var payload string
	var rev uint64
	err := s.db.QueryRow(
		`SELECT payload_json, rev FROM factory_rooms WHERE room_code = ?`,
		strings.ToUpper(strings.TrimSpace(code)),
	).Scan(&payload, &rev)
	if err == sql.ErrNoRows {
		return "", 0, false, nil
	}
	if err != nil {
		return "", 0, false, err
	}
	return payload, rev, true, nil
}

// SaveFactoryRoom upserts the authoritative Bit Factory room snapshot in MySQL.
func (s *Store) SaveFactoryRoom(code string, payloadJSON string, rev uint64) error {
	if s == nil || s.db == nil {
		return nil
	}
	_, err := s.db.Exec(
		`INSERT INTO factory_rooms (room_code, rev, payload_json, updated_at)
		 VALUES (?, ?, ?, ?)
		 ON DUPLICATE KEY UPDATE rev = VALUES(rev), payload_json = VALUES(payload_json), updated_at = VALUES(updated_at)`,
		strings.ToUpper(strings.TrimSpace(code)),
		rev,
		payloadJSON,
		time.Now().Unix(),
	)
	return err
}

func (h *LobbyHub) getOrLoadFactoryRoomLocked(code string) *factoryRoomState {
	code = strings.ToUpper(strings.TrimSpace(code))
	if code == "" {
		return nil
	}
	if h.factoryRooms == nil {
		h.factoryRooms = make(map[string]*factoryRoomState)
	}
	if rs, ok := h.factoryRooms[code]; ok {
		return rs
	}
	rs := newFactoryRoomState(code)
	if h.store != nil {
		if raw, rev, ok, err := h.store.GetFactoryRoom(code); err != nil {
			log.Printf("factory room load %s failed: %v", code, err)
		} else if ok && raw != "" {
			if err := json.Unmarshal([]byte(raw), rs); err != nil {
				log.Printf("factory room decode %s failed: %v", code, err)
			} else {
				if rs.Ground == nil {
					rs.Ground = make(map[string]factoryRoomTile)
				}
				if rs.Upper == nil {
					rs.Upper = make(map[string]factoryRoomTile)
				}
				if rs.Machines == nil {
					rs.Machines = make(map[string]*factoryMachineState)
				}
				if rs.Players == nil {
					rs.Players = make(map[string]*factoryPlayerPose)
				}
				if rs.clientSync == nil {
					rs.clientSync = make(map[string]*factoryClientSync)
				}
				if rs.WorldRev == 0 {
					rs.WorldRev = rs.Rev
				}
				for _, ms := range rs.Machines {
					if ms != nil && ms.Rev == 0 {
						ms.Rev = rs.Rev
					}
				}
				rs.Code = code
				if rev > rs.Rev {
					rs.Rev = rev
				}
			}
		}
	}
	h.factoryRooms[code] = rs
	return rs
}

func (h *LobbyHub) scheduleFactorySaveLocked(rs *factoryRoomState) {
	if h.store == nil || rs == nil {
		return
	}
	rs.dirty = true
	if rs.saveTimer != nil {
		return
	}
	code := rs.Code
	rs.saveTimer = time.AfterFunc(400*time.Millisecond, func() {
		h.mu.Lock()
		cur, ok := h.factoryRooms[code]
		if !ok || !cur.dirty {
			if ok {
				cur.saveTimer = nil
			}
			h.mu.Unlock()
			return
		}
		cur.dirty = false
		cur.saveTimer = nil
		rev := cur.Rev
		blob, err := json.Marshal(cur)
		st := h.store
		h.mu.Unlock()
		if err != nil {
			log.Printf("factory room encode %s failed: %v", code, err)
			return
		}
		if err := st.SaveFactoryRoom(code, string(blob), rev); err != nil {
			log.Printf("factory room save %s failed: %v", code, err)
		}
	})
}

func jsonInt(m map[string]any, key string) (int, bool) {
	v, ok := m[key]
	if !ok || v == nil {
		return 0, false
	}
	switch n := v.(type) {
	case float64:
		return int(n), true
	case int:
		return n, true
	case int64:
		return int(n), true
	default:
		return 0, false
	}
}

func jsonFloat(m map[string]any, key string) (float64, bool) {
	v, ok := m[key]
	if !ok || v == nil {
		return 0, false
	}
	switch n := v.(type) {
	case float64:
		return n, true
	case int:
		return float64(n), true
	default:
		return 0, false
	}
}


func bitValFromKind(kind string) int {
	if kind == "1" || kind == "not1" || kind == "and1" || kind == "xor1" {
		return 1
	}
	return 0
}

func (rs *factoryRoomState) ensureMachineLocked(id, mtype string) *factoryMachineState {
	if rs.Machines == nil {
		rs.Machines = make(map[string]*factoryMachineState)
	}
	ms, ok := rs.Machines[id]
	if !ok {
		ms = &factoryMachineState{ID: id, Type: mtype}
		rs.Machines[id] = ms
	} else if mtype != "" {
		ms.Type = mtype
	}
	return ms
}

func (ms *factoryMachineState) snapshotMsg(rev uint64) map[string]any {
	return map[string]any{
		"type":          "sky_sync",
		"game":          "bit_factory",
		"kind":          "machine_state",
		"authoritative": true,
		"rev":           rev,
		"machine":       ms,
	}
}

func decodeTileList(raw any, dst map[string]factoryRoomTile) {
	arr, ok := raw.([]any)
	if !ok {
		return
	}
	for _, item := range arr {
		m, ok := item.(map[string]any)
		if !ok {
			continue
		}
		c, okC := jsonInt(m, "c")
		r, okR := jsonInt(m, "r")
		t, _ := m["t"].(string)
		d, _ := jsonInt(m, "d")
		if !okC || !okR || t == "" {
			continue
		}
		tile := factoryRoomTile{C: c, R: r, T: t, D: d}
		if rm, ok := m["rule"].(map[string]any); ok {
			tile.Rule = rm
		}
		dst[factoryTileKey(c, r)] = tile
	}
}

// handleFactorySync applies authoritative room mutations under h.mu.Lock()
// and returns (handled, rev). When handled is true, lobby.go skips relaying
// duplicate client-to-client snapshot_req / snapshot messages.
func (h *LobbyHub) handleFactorySync(room *Room, sender *LobbyPlayer, msg map[string]any) (handled bool, rev uint64) {
	game, _ := msg["game"].(string)
	if game != "bit_factory" || room == nil {
		return false, 0
	}
	kind, _ := msg["kind"].(string)

	h.mu.Lock()
	rs := h.getOrLoadFactoryRoomLocked(room.Code)
	if rs == nil {
		h.mu.Unlock()
		return false, 0
	}

	switch kind {
	case "state_ping":
		clientRevF, _ := jsonFloat(msg, "clientRev")
		clientRev := uint64(clientRevF)
		clientHash, _ := msg["clientHash"].(string)
		srvHash := rs.stateHash()
		if clientRev == rs.Rev && (clientHash == "" || clientHash == srvHash) {
			h.mu.Unlock()
			return true, rs.Rev
		}
		diff := rs.toSnapshotMsg()
		diff["kind"] = "state_diff"
		rev = rs.Rev
		h.mu.Unlock()
		sender.sendJSON(diff)
		return true, rev

	case "snapshot_req":
		snap := rs.toSnapshotMsg()
		rev = rs.Rev
		h.mu.Unlock()
		sender.sendJSON(snap)
		return true, rev

	case "snapshot":
		// Only allow a client snapshot to seed the server if the server has zero tiles yet,
		// so a stale or empty browser tab can never overwrite the authoritative server build.
		if len(rs.Ground)+len(rs.Upper) > 0 {
			snap := rs.toSnapshotMsg()
			rev = rs.Rev
			h.mu.Unlock()
			sender.sendJSON(snap)
			return true, rev
		}
		decodeTileList(msg["ground"], rs.Ground)
		decodeTileList(msg["upper"], rs.Upper)
		if v, ok := jsonFloat(msg, "cash"); ok && v >= 0 {
			rs.Cash = v
		}
		if v, ok := jsonFloat(msg, "totalEarned"); ok && v > rs.TotalEarned {
			rs.TotalEarned = v
		}
		if v, ok := jsonInt(msg, "minions"); ok {
			rs.Minions = v
		}
		if v, ok := jsonInt(msg, "forklifts"); ok {
			rs.Forklifts = v
		}
		if v, ok := jsonInt(msg, "drones"); ok {
			rs.Drones = v
		}
		if v, ok := jsonInt(msg, "zerosBinned"); ok {
			rs.ZerosBinned = v
		}
		if v, ok := jsonFloat(msg, "flowElapsed"); ok {
			rs.FlowElapsed = v
		}
		if pads, ok := msg["pads"].([]any); ok {
			rs.Pads = pads
		}
		if isls, ok := msg["islands"].([]any); ok {
			rs.Islands = isls
		}
		if disc, ok := msg["discovered"].([]any); ok {
			out := make([]string, 0, len(disc))
			for _, x := range disc {
				if s, ok := x.(string); ok {
					out = append(out, s)
				}
			}
			rs.Discovered = out
		}
		rs.Rev++
		rs.WorldRev = rs.Rev
		rev = rs.Rev
		h.scheduleFactorySaveLocked(rs)
		snap := rs.toSnapshotMsg()
		h.mu.Unlock()
		h.broadcastRoom(room, snap)
		return true, rev

	case "tile_place":
		c, okC := jsonInt(msg, "col")
		r, okR := jsonInt(msg, "row")
		t, _ := msg["tileType"].(string)
		if t == "" {
			if rawT, ok := msg["type"].(string); ok && rawT != "sky_sync" && rawT != "factory_sync" {
				t = rawT
			}
		}
		d, _ := jsonInt(msg, "dir")
		if okC && okR && t != "" {
			tile := factoryRoomTile{C: c, R: r, T: t, D: d}
			if rm, ok := msg["rule"].(map[string]any); ok {
				tile.Rule = rm
			}
			if isFactoryUpperTile(t) {
				rs.Upper[factoryTileKey(c, r)] = tile
			} else {
				rs.Ground[factoryTileKey(c, r)] = tile
			}
			rs.Rev++
			rs.WorldRev = rs.Rev
			rev = rs.Rev
			h.scheduleFactorySaveLocked(rs)
		}
		h.mu.Unlock()
		return false, rev

	case "tile_remove":
		c, okC := jsonInt(msg, "col")
		r, okR := jsonInt(msg, "row")
		layer, _ := msg["layer"].(string)
		if okC && okR {
			k := factoryTileKey(c, r)
			if layer == "upper" {
				delete(rs.Upper, k)
			} else if layer == "ground" {
				delete(rs.Ground, k)
			} else if _, ok := rs.Upper[k]; ok {
				delete(rs.Upper, k)
			} else {
				delete(rs.Ground, k)
			}
			rs.Rev++
			rs.WorldRev = rs.Rev
			rev = rs.Rev
			h.scheduleFactorySaveLocked(rs)
		}
		h.mu.Unlock()
		return false, rev

	case "tile_update":
		c, okC := jsonInt(msg, "col")
		r, okR := jsonInt(msg, "row")
		layer, _ := msg["layer"].(string)
		if okC && okR {
			k := factoryTileKey(c, r)
			target := rs.Ground
			if layer == "upper" {
				target = rs.Upper
			}
			if tile, ok := target[k]; ok {
				nt, _ := msg["tileType"].(string)
				if nt == "" {
					if rawT, ok := msg["type"].(string); ok && rawT != "sky_sync" && rawT != "factory_sync" {
						nt = rawT
					}
				}
				if nt != "" {
					tile.T = nt
				}
				if d, ok := jsonInt(msg, "dir"); ok {
					tile.D = d
				}
				if rm, ok := msg["rule"].(map[string]any); ok {
					tile.Rule = rm
				}
				target[k] = tile
				rs.Rev++
				rev = rs.Rev
				h.scheduleFactorySaveLocked(rs)
			}
		}
		h.mu.Unlock()
		return false, rev

	case "yard_clear":
		rs.Ground = make(map[string]factoryRoomTile)
		rs.Upper = make(map[string]factoryRoomTile)
		rs.Rev++
		rs.WorldRev = rs.Rev
		rev = rs.Rev
		h.scheduleFactorySaveLocked(rs)
		h.mu.Unlock()
		return false, rev

	case "machine_load":
		id, _ := msg["id"].(string)
		mtype, _ := msg["mtype"].(string)
		slot, _ := msg["slot"].(string)
		itemKind, _ := msg["itemKind"].(string)
		if id == "" || itemKind == "" {
			h.mu.Unlock()
			return true, rs.Rev
		}
		ms := rs.ensureMachineLocked(id, mtype)
		switch slot {
		case "a":
			if ms.SlotA == "" {
				ms.SlotA = itemKind
			}
		case "b":
			if ms.SlotB == "" {
				ms.SlotB = itemKind
			}
		default:
			if len(ms.InQueue) < 24 {
				ms.InQueue = append(ms.InQueue, itemKind)
			}
		}
		rs.Rev++
		ms.Rev = rs.Rev
		rev = rs.Rev
		h.ensureFactorySimLocked(room.Code, rs)
		h.scheduleFactorySaveLocked(rs)
		outMsg := ms.snapshotMsg(rev)
		h.mu.Unlock()
		h.broadcastRoom(room, outMsg)
		return true, rev

	case "machine_step":
		id, _ := msg["id"].(string)
		mtype, _ := msg["mtype"].(string)
		fallbackOut, _ := msg["outKind"].(string)
		if id == "" {
			h.mu.Unlock()
			return true, rs.Rev
		}
		ms := rs.ensureMachineLocked(id, mtype)
		if len(ms.Out) >= 24 {
			h.mu.Unlock()
			return true, rs.Rev
		}
		produced := ""
		switch ms.Type {
		case "not":
			if len(ms.InQueue) > 0 {
				b := bitValFromKind(ms.InQueue[0])
				ms.InQueue = ms.InQueue[1:]
				if b == 0 {
					produced = "not1"
				} else {
					produced = "not0"
				}
			}
		case "and":
			if ms.SlotA != "" && ms.SlotB != "" {
				res := bitValFromKind(ms.SlotA) & bitValFromKind(ms.SlotB)
				ms.SlotA = ""
				ms.SlotB = ""
				if res != 0 {
					produced = "and1"
				} else {
					produced = "and0"
				}
			}
		case "xor":
			if ms.SlotA != "" && ms.SlotB != "" {
				res := bitValFromKind(ms.SlotA) ^ bitValFromKind(ms.SlotB)
				ms.SlotA = ""
				ms.SlotB = ""
				if res != 0 {
					produced = "xor1"
				} else {
					produced = "xor0"
				}
			}
		case "adder":
			if ms.SlotA != "" && ms.SlotB != "" {
				sum := bitValFromKind(ms.SlotA) + bitValFromKind(ms.SlotB)
				ms.SlotA = ""
				ms.SlotB = ""
				if sum == 2 {
					produced = "num2"
				} else if sum == 1 {
					produced = "1"
				} else {
					produced = "0"
				}
			}
		default:
			if fallbackOut != "" {
				if len(ms.InQueue) > 0 {
					ms.InQueue = ms.InQueue[1:]
				} else {
					ms.SlotA = ""
					ms.SlotB = ""
				}
				produced = fallbackOut
			}
		}
		if produced == "" {
			h.mu.Unlock()
			return true, rs.Rev
		}
		ms.Out = append(ms.Out, produced)
		rs.Rev++
		ms.Rev = rs.Rev
		rev = rs.Rev
		h.ensureFactorySimLocked(room.Code, rs)
		h.scheduleFactorySaveLocked(rs)
		outMsg := ms.snapshotMsg(rev)
		h.mu.Unlock()
		h.broadcastRoom(room, outMsg)
		return true, rev

	case "machine_take":
		id, _ := msg["id"].(string)
		wantKind, _ := msg["itemKind"].(string)
		reqID, _ := msg["reqId"].(string)
		if id == "" {
			h.mu.Unlock()
			return true, rs.Rev
		}
		ms := rs.ensureMachineLocked(id, "")
		if len(ms.Out) == 0 {
			h.mu.Unlock()
			return true, rs.Rev
		}
		takeIdx := -1
		if wantKind != "" {
			for i, k := range ms.Out {
				if k == wantKind {
					takeIdx = i
					break
				}
			}
		} else {
			takeIdx = len(ms.Out) - 1
		}
		if takeIdx < 0 {
			h.mu.Unlock()
			return true, rs.Rev
		}
		taken := ms.Out[takeIdx]
		ms.Out = append(ms.Out[:takeIdx], ms.Out[takeIdx+1:]...)
		if ms.Clogged && len(ms.Out) <= 20 {
			ms.Clogged = false
			ms.ClogTimer = 0
		}
		rs.Rev++
		ms.Rev = rs.Rev
		rev = rs.Rev
		h.ensureFactorySimLocked(room.Code, rs)
		h.scheduleFactorySaveLocked(rs)
		outMsg := ms.snapshotMsg(rev)
		h.mu.Unlock()
		sender.sendJSON(map[string]any{
			"type":          "sky_sync",
			"game":          "bit_factory",
			"kind":          "machine_take_ok",
			"authoritative": true,
			"rev":           rev,
			"id":            id,
			"itemKind":      taken,
			"reqId":         reqID,
		})
		h.broadcastRoom(room, outMsg)
		return true, rev

	case "yard_blocks_sync":
		if arr, ok := msg["spoil"].([]any); ok {
			out := make([]factoryYardBlock, 0, len(arr))
			for _, it := range arr {
				if len(out) >= 180 {
					break
				}
				m, ok := it.(map[string]any)
				if !ok {
					continue
				}
				k, _ := m["k"].(string)
				x, okX := jsonFloat(m, "x")
				y, okY := jsonFloat(m, "y")
				z, okZ := jsonFloat(m, "z")
				if k != "" && okX && okY && okZ {
					out = append(out, factoryYardBlock{K: k, X: x, Y: y, Z: z})
				}
			}
			rs.Spoil = out
		}
		if cm, ok := msg["clogs"].(map[string]any); ok {
			clogs := make(map[string][]string, len(cm))
			for key, rawList := range cm {
				arr, ok := rawList.([]any)
				if !ok {
					continue
				}
				items := make([]string, 0, len(arr))
				for _, x := range arr {
					if s, ok := x.(string); ok && s != "" {
						items = append(items, s)
					}
					if len(items) >= 64 {
						break
					}
				}
				if len(items) > 0 {
					clogs[key] = items
				}
			}
			rs.Clogs = clogs
		}
		rs.Rev++
		rs.WorldRev = rs.Rev
		rev = rs.Rev
		h.scheduleFactorySaveLocked(rs)
		outMsg := map[string]any{
			"type":          "sky_sync",
			"game":          "bit_factory",
			"kind":          "yard_blocks_state",
			"authoritative": true,
			"rev":           rev,
			"spoil":         rs.Spoil,
			"clogs":         rs.Clogs,
		}
		h.mu.Unlock()
		h.broadcastOthers(room, sender.ID, outMsg)
		return true, rev

	case "pad_fund":
		padID, _ := msg["padId"].(string)
		paidF, _ := jsonFloat(msg, "paid")
		done, _ := msg["done"].(bool)
		if padID != "" {
			updated := false
			for i, raw := range rs.Pads {
				pm, ok := raw.(map[string]any)
				if !ok {
					continue
				}
				if id, _ := pm["id"].(string); id == padID {
					oldPaid, _ := jsonFloat(pm, "paid")
					if paidF > oldPaid {
						pm["paid"] = paidF
					}
					if done {
						pm["done"] = true
					}
					rs.Pads[i] = pm
					updated = true
					break
				}
			}
			if !updated {
				rs.Pads = append(rs.Pads, map[string]any{
					"id":   padID,
					"paid": paidF,
					"done": done,
				})
			}
			rs.Rev++
			rs.WorldRev = rs.Rev
			rev = rs.Rev
			h.scheduleFactorySaveLocked(rs)
		}
		h.mu.Unlock()
		return false, rev

	case "dock_deliver":
		islID, okI := jsonInt(msg, "islandId")
		if okI && islID >= 0 {
			found := false
			for i, raw := range rs.Islands {
				im, ok := raw.(map[string]any)
				if !ok {
					continue
				}
				if id, ok := jsonInt(im, "id"); ok && id == islID {
					cp, _ := jsonInt(im, "cp")
					im["cp"] = cp + 1
					if ci, ok := jsonInt(msg, "ci"); ok && ci > 0 {
						oldCi, _ := jsonInt(im, "ci")
						if ci >= oldCi {
							im["ci"] = ci
						}
					}
					if cprog, ok := jsonInt(msg, "cp"); ok && cprog >= 0 {
						im["cp"] = cprog
					}
					if mastered, ok := msg["mastered"].(bool); ok && mastered {
						im["mastered"] = true
					}
					im["unlocked"] = true
					rs.Islands[i] = im
					found = true
					break
				}
			}
			if !found {
				ci, _ := jsonInt(msg, "ci")
				cp, _ := jsonInt(msg, "cp")
				mastered, _ := msg["mastered"].(bool)
				rs.Islands = append(rs.Islands, map[string]any{
					"id":       islID,
					"unlocked": true,
					"mastered": mastered,
					"ci":       ci,
					"cp":       cp,
				})
			}
			rs.Rev++
			rs.WorldRev = rs.Rev
			rev = rs.Rev
			h.scheduleFactorySaveLocked(rs)
		}
		h.mu.Unlock()
		return false, rev

	case "worker_sync":
		if v, ok := jsonInt(msg, "minions"); ok {
			rs.Minions = v
		}
		if v, ok := jsonInt(msg, "forklifts"); ok {
			rs.Forklifts = v
		}
		if v, ok := jsonInt(msg, "drones"); ok {
			rs.Drones = v
		}
		rs.Rev++
		rs.WorldRev = rs.Rev
		rev = rs.Rev
		h.scheduleFactorySaveLocked(rs)
		h.mu.Unlock()
		return false, rev

	case "cash_delta":
		if d, ok := jsonFloat(msg, "delta"); ok && d != 0 {
			rs.Cash += d
			if rs.Cash < 0 {
				rs.Cash = 0
			}
			if d > 0 {
				rs.TotalEarned += d
			}
			rs.Rev++
			rs.WorldRev = rs.Rev
			rev = rs.Rev
			h.scheduleFactorySaveLocked(rs)
		}
		h.mu.Unlock()
		return false, rev

	case "machine_sabotage", "machine_repair":
		id, _ := msg["id"].(string)
		if id != "" {
			if rs.Machines == nil {
				rs.Machines = make(map[string]*factoryMachineState)
			}
			ms := rs.Machines[id]
			if ms == nil {
				mtype, _ := msg["mtype"].(string)
				ms = &factoryMachineState{ID: id, Type: mtype}
				rs.Machines[id] = ms
			}
			ms.Clogged = (kind == "machine_sabotage")
			ms.ClogTimer = 0
			if kind == "machine_sabotage" {
				pname, _ := msg["playerName"].(string)
				pname = strings.ToLower(strings.TrimSpace(pname))
				if pname != "" {
					if rs.GuiltyPlayers == nil {
						rs.GuiltyPlayers = make(map[string]bool)
					}
					rs.GuiltyPlayers[pname] = true
				}
			}
			rs.Rev++
			ms.Rev = rs.Rev
			rev = rs.Rev
			h.scheduleFactorySaveLocked(rs)
		}
		h.mu.Unlock()
		return false, rev

	case "drone_penalty_sync":
		pname, _ := msg["playerName"].(string)
		pname = strings.ToLower(strings.TrimSpace(pname))
		if pname != "" {
			active, _ := msg["active"].(bool)
			if rs.DronePenalties == nil {
				rs.DronePenalties = make(map[string]*factoryDronePenalty)
			}
			if active {
				debt, _ := msg["debt"].(float64)
				trips, _ := msg["trips"].(float64)
				minTrips, _ := msg["minTrips"].(float64)
				minTime, _ := msg["minTimeLeft"].(float64)
				islID, _ := msg["islandId"].(float64)
				rs.DronePenalties[pname] = &factoryDronePenalty{
					Active:      true,
					Debt:        int(debt),
					Trips:       int(trips),
					MinTrips:    int(minTrips),
					MinTimeLeft: int(minTime),
					IslandID:    int(islID),
				}
			} else {
				delete(rs.DronePenalties, pname)
				if rs.GuiltyPlayers != nil {
					delete(rs.GuiltyPlayers, pname)
				}
			}
			rs.Rev++
			rev = rs.Rev
			h.scheduleFactorySaveLocked(rs)
		}
		h.mu.Unlock()
		return false, rev

	default:
		h.mu.Unlock()
		return false, 0
	}
}

// HandleGetFactoryRoom serves GET /api/factory/room/{code} for inspection or initial HTTP hydration.
func (h *LobbyHub) HandleGetFactoryRoom(w http.ResponseWriter, r *http.Request) {
	code := strings.ToUpper(strings.TrimSpace(r.PathValue("code")))
	if code == "" {
		http.Error(w, `{"error":"missing room code"}`, http.StatusBadRequest)
		return
	}
	h.mu.Lock()
	rs := h.getOrLoadFactoryRoomLocked(code)
	snap := rs.toSnapshotMsg()
	h.mu.Unlock()
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(snap)
}


type factoryRoomSummary struct {
	Code      string `json:"code"`
	Rev       uint64 `json:"rev"`
	TileCount int    `json:"tile_count"`
	Cash      int64  `json:"cash"`
	UpdatedAt int64  `json:"updated_at"`
}

// ListFactoryRooms returns saved Bit Factory rooms from MySQL ordered by most recently updated.
func (s *Store) ListFactoryRooms(limit int) ([]factoryRoomSummary, error) {
	if s == nil || s.db == nil {
		return nil, nil
	}
	if limit <= 0 || limit > 50 {
		limit = 25
	}
	rows, err := s.db.Query(
		`SELECT room_code, rev, payload_json, updated_at FROM factory_rooms ORDER BY updated_at DESC LIMIT ?`,
		limit,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]factoryRoomSummary, 0)
	for rows.Next() {
		var code, raw string
		var rev uint64
		var upd int64
		if err := rows.Scan(&code, &rev, &raw, &upd); err != nil {
			return nil, err
		}
		var rs factoryRoomState
		_ = json.Unmarshal([]byte(raw), &rs)
		out = append(out, factoryRoomSummary{
			Code:      code,
			Rev:       rev,
			TileCount: len(rs.Ground) + len(rs.Upper),
			Cash:      int64(rs.Cash),
			UpdatedAt: upd,
		})
	}
	return out, rows.Err()
}

// HandleListFactoryRooms serves GET /api/factory/rooms.
func (h *LobbyHub) HandleListFactoryRooms(w http.ResponseWriter, r *http.Request) {
	var out []factoryRoomSummary
	if h.store != nil {
		var err error
		out, err = h.store.ListFactoryRooms(30)
		if err != nil {
			log.Printf("list factory rooms failed: %v", err)
			http.Error(w, `{"error":"db error"}`, http.StatusInternalServerError)
			return
		}
	}
	if out == nil {
		out = []factoryRoomSummary{}
	}
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]any{"rooms": out})
}

// HandleSaveFactoryRoom serves POST /api/factory/room/{code}/save.
// Immediately writes the authoritative room state to MySQL and returns the saved revision.
func (h *LobbyHub) HandleSaveFactoryRoom(w http.ResponseWriter, r *http.Request) {
	code := strings.ToUpper(strings.TrimSpace(r.PathValue("code")))
	if code == "" || len(code) > 16 {
		http.Error(w, `{"error":"invalid room code"}`, http.StatusBadRequest)
		return
	}
	var body map[string]any
	if r.Body != nil {
		_ = json.NewDecoder(http.MaxBytesReader(w, r.Body, 2<<20)).Decode(&body)
	}

	h.mu.Lock()
	rs := h.getOrLoadFactoryRoomLocked(code)
	if body != nil {
		if _, hasG := body["ground"]; hasG {
			newG := make(map[string]factoryRoomTile)
			decodeTileList(body["ground"], newG)
			rs.Ground = newG
		}
		if _, hasU := body["upper"]; hasU {
			newU := make(map[string]factoryRoomTile)
			decodeTileList(body["upper"], newU)
			rs.Upper = newU
		}
		if v, ok := jsonFloat(body, "cash"); ok && v >= 0 {
			rs.Cash = v
		}
		if v, ok := jsonFloat(body, "totalEarned"); ok && v > rs.TotalEarned {
			rs.TotalEarned = v
		}
		if v, ok := jsonInt(body, "minions"); ok {
			rs.Minions = v
		}
		if v, ok := jsonInt(body, "forklifts"); ok {
			rs.Forklifts = v
		}
		if v, ok := jsonInt(body, "drones"); ok {
			rs.Drones = v
		}
		if arr, ok := body["spoil"].([]any); ok {
			spoil := make([]factoryYardBlock, 0, len(arr))
			for _, it := range arr {
				if len(spoil) >= 180 {
					break
				}
				m, ok := it.(map[string]any)
				if !ok {
					continue
				}
				k, _ := m["k"].(string)
				x, okX := jsonFloat(m, "x")
				y, okY := jsonFloat(m, "y")
				z, okZ := jsonFloat(m, "z")
				if k != "" && okX && okY && okZ {
					spoil = append(spoil, factoryYardBlock{K: k, X: x, Y: y, Z: z})
				}
			}
			rs.Spoil = spoil
		}
		if cm, ok := body["clogs"].(map[string]any); ok {
			clogs := make(map[string][]string, len(cm))
			for key, rawList := range cm {
				arr, ok := rawList.([]any)
				if !ok {
					continue
				}
				items := make([]string, 0, len(arr))
				for _, x := range arr {
					if s, ok := x.(string); ok && s != "" {
						items = append(items, s)
					}
					if len(items) >= 64 {
						break
					}
				}
				if len(items) > 0 {
					clogs[key] = items
				}
			}
			rs.Clogs = clogs
		}
		if pads, ok := body["pads"].([]any); ok {
			rs.Pads = pads
		}
		if isls, ok := body["islands"].([]any); ok {
			rs.Islands = isls
		}
		if disc, ok := body["discovered"].([]any); ok {
			out := make([]string, 0, len(disc))
			for _, x := range disc {
				if s, ok := x.(string); ok {
					out = append(out, s)
				}
			}
			rs.Discovered = out
		}
	}
	rs.Rev++
	rs.WorldRev = rs.Rev
	rev := rs.Rev
	rs.dirty = false
	if rs.saveTimer != nil {
		rs.saveTimer.Stop()
		rs.saveTimer = nil
	}
	blob, err := json.Marshal(rs)
	st := h.store
	liveRoom := h.rooms[code]
	snap := rs.toSnapshotMsg()
	h.mu.Unlock()

	if err != nil {
		http.Error(w, `{"error":"encode failed"}`, http.StatusInternalServerError)
		return
	}
	if st != nil {
		if err := st.SaveFactoryRoom(code, string(blob), rev); err != nil {
			log.Printf("explicit save factory room %s failed: %v", code, err)
			http.Error(w, `{"error":"save failed"}`, http.StatusInternalServerError)
			return
		}
	}
	if liveRoom != nil {
		h.broadcastRoom(liveRoom, snap)
	}
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]any{
		"ok":         true,
		"code":       code,
		"rev":        rev,
		"tile_count": len(rs.Ground) + len(rs.Upper),
	})
}
