package main

import (
	"bytes"
	"encoding/binary"
	"encoding/json"
	"math"
	"time"
)

const (
	factoryDeltaPlayers uint32 = 1 << 0
	factoryDeltaMachs   uint32 = 1 << 1
	factoryDeltaWorld   uint32 = 1 << 2
)

type factoryPlayerPose struct {
	ID         string
	Name       string
	X          float32
	Z          float32
	VX         float32
	VZ         float32
	RotY       float32
	Island     uint8
	CarryCount uint8
	Flags        uint8 // bit0=building, bits1..3=veh enum
	CarryKindIdx uint8 // 0xFF = none
	CarryKind    string
	LastSeen     time.Time
}

type factoryClientSync struct {
	lastPlayerSeq uint64
	lastMachRev   uint64
	lastWorldRev  uint64
	seq           uint32
}

func putBpnStr(buf *bytes.Buffer, s string) {
	if len(s) > 255 {
		s = s[:255]
	}
	buf.WriteByte(byte(len(s)))
	buf.WriteString(s)
}

func readBpnStr(p []byte, off int) (string, int, bool) {
	if off >= len(p) {
		return "", off, false
	}
	n := int(p[off])
	off++
	if off+n > len(p) {
		return "", off, false
	}
	return string(p[off : off+n]), off + n, true
}

// handleFactoryBinary processes BPN1 binary packets for BpnGameBitFactory (GameID=16).
func (h *LobbyHub) handleFactoryBinary(room *Room, sender *LobbyPlayer, raw []byte) bool {
	if room == nil || sender == nil || len(raw) < BpnHeaderLen {
		return false
	}
	hdr, payload, err := BpnDecodeHeader(raw, nil, nil)
	if err != nil || hdr.GameID != BpnGameBitFactory {
		return false
	}

	switch hdr.Opcode {
	case BpnOpFactoryPose:
		// Tiny fixed 18-byte Sky-Strike-style 40 Hz move payload (42 B total frame, zero strings)
		if len(payload) < 18 {
			return true
		}
		x := math.Float32frombits(binary.LittleEndian.Uint32(payload[0:4]))
		z := math.Float32frombits(binary.LittleEndian.Uint32(payload[4:8]))
		vx := float32(int16(binary.LittleEndian.Uint16(payload[8:10]))) / 100.0
		vz := float32(int16(binary.LittleEndian.Uint16(payload[10:12]))) / 100.0
		rotY := float32(int16(binary.LittleEndian.Uint16(payload[12:14]))) / 1000.0
		island := payload[14]
		carryCount := payload[15]
		pflags := payload[16]
		carryKindIdx := payload[17]

		var slotID uint8 = 255
		h.mu.Lock()
		for i, rp := range room.Players {
			if rp.ID == sender.ID {
				slotID = uint8(i)
				break
			}
		}
		rs := h.getOrLoadFactoryRoomLocked(room.Code)
		if rs != nil {
			if rs.Players == nil {
				rs.Players = make(map[string]*factoryPlayerPose)
			}
			_, existed := rs.Players[sender.ID]
			rs.Players[sender.ID] = &factoryPlayerPose{
				ID:           sender.ID,
				Name:         sender.Name,
				X:            x,
				Z:            z,
				VX:           vx,
				VZ:           vz,
				RotY:         rotY,
				Island:       island,
				CarryCount:   carryCount,
				Flags:        pflags,
				CarryKindIdx: carryKindIdx,
				LastSeen:     time.Now(),
			}
			if !existed {
				rs.playerSeq++
			}
			h.ensureFactorySimLocked(room.Code, rs)
		}
		h.mu.Unlock()

		// Immediate zero-tick-wait 40 Hz relay to teammates with server-stamped SlotID
		if slotID != 255 {
			relayHdr := hdr
			relayHdr.SlotID = slotID
			relayFrame := BpnEncodeFrame(relayHdr, payload[:18], true, nil, nil)
			h.broadcastBinaryRoom(room.Code, sender.ID, relayFrame)
		}
		return true

	default:
		return false
	}
}

func bitNumFromKind(k string) int {
	switch k {
	case "0", "not0", "and0", "xor0":
		return 0
	case "1", "not1", "and1", "xor1":
		return 1
	case "num2":
		return 2
	case "num4":
		return 4
	case "num8":
		return 8
	case "num16":
		return 16
	case "num32":
		return 32
	case "num64":
		return 64
	case "mux0", "mux1":
		return 128
	case "byte":
		return 255
	case "kb":
		return 1024
	case "vec4":
		return 4096
	default:
		return 0
	}
}

func (h *LobbyHub) ensureFactorySimForRoom(code string) {
	if code == "" {
		return
	}
	h.mu.Lock()
	rs := h.getOrLoadFactoryRoomLocked(code)
	if rs != nil {
		h.ensureFactorySimLocked(code, rs)
	}
	h.mu.Unlock()
}

func (h *LobbyHub) ensureFactorySimLocked(code string, rs *factoryRoomState) {
	if rs == nil || rs.simRunning {
		return
	}
	rs.simRunning = true
	go h.runFactoryRoomLoop(code)
}

func factoryMachineHasWaitingInput(ms *factoryMachineState) bool {
	switch ms.Type {
	case "not", "shift", "shifter":
		return len(ms.InQueue) > 0
	case "mux":
		if ms.ID == "mux4" {
			return ms.SlotA != "" || ms.SlotB != ""
		}
		return ms.SlotA != "" && ms.SlotB != ""
	case "and", "xor", "adder", "kb":
		return ms.SlotA != "" && ms.SlotB != ""
	default:
		return false
	}
}

func factoryMachineProcessLocked(ms *factoryMachineState, dt float64) bool {
	if ms == nil {
		return false
	}
	if ms.Clogged {
		return false
	}
	if len(ms.Out) >= 24 {
		if factoryMachineHasWaitingInput(ms) {
			ms.ClogTimer += dt
			if ms.ClogTimer >= 4.0 {
				ms.Clogged = true
				ms.ClogTimer = 0
				return true
			}
		}
		return false
	}
	ms.ClogTimer = 0
	switch ms.Type {
	case "not":
		if len(ms.InQueue) == 0 {
			ms.ProcTimer = 0
			return false
		}
		ms.ProcTimer += dt
		if ms.ProcTimer < 0.45 {
			return false
		}
		ms.ProcTimer = 0
		b := bitValFromKind(ms.InQueue[0])
		ms.InQueue = ms.InQueue[1:]
		if b == 0 {
			ms.Out = append(ms.Out, "not1")
		} else {
			ms.Out = append(ms.Out, "not0")
		}
		return true

	case "and":
		if ms.SlotA == "" || ms.SlotB == "" {
			ms.ProcTimer = 0
			return false
		}
		ms.ProcTimer += dt
		if ms.ProcTimer < 0.50 {
			return false
		}
		ms.ProcTimer = 0
		res := bitValFromKind(ms.SlotA) & bitValFromKind(ms.SlotB)
		ms.SlotA = ""
		ms.SlotB = ""
		if res != 0 {
			ms.Out = append(ms.Out, "and1")
		} else {
			ms.Out = append(ms.Out, "and0")
		}
		return true

	case "xor":
		if ms.SlotA == "" || ms.SlotB == "" {
			ms.ProcTimer = 0
			return false
		}
		ms.ProcTimer += dt
		if ms.ProcTimer < 0.50 {
			return false
		}
		ms.ProcTimer = 0
		res := bitValFromKind(ms.SlotA) ^ bitValFromKind(ms.SlotB)
		ms.SlotA = ""
		ms.SlotB = ""
		if res != 0 {
			ms.Out = append(ms.Out, "xor1")
		} else {
			ms.Out = append(ms.Out, "xor0")
		}
		return true

	case "adder":
		if ms.SlotA == "" || ms.SlotB == "" {
			ms.ProcTimer = 0
			return false
		}
		ms.ProcTimer += dt
		if ms.ProcTimer < 0.50 {
			return false
		}
		ms.ProcTimer = 0
		sum := bitValFromKind(ms.SlotA) + bitValFromKind(ms.SlotB)
		ms.SlotA = ""
		ms.SlotB = ""
		if sum == 2 {
			ms.Out = append(ms.Out, "num2")
		} else if sum == 1 {
			ms.Out = append(ms.Out, "1")
		} else {
			ms.Out = append(ms.Out, "0")
		}
		return true

	case "shift", "shifter":
		if len(ms.InQueue) == 0 {
			ms.ProcTimer = 0
			return false
		}
		ms.ProcTimer += dt
		if ms.ProcTimer < 0.45 {
			return false
		}
		ms.ProcTimer = 0
		inp := ms.InQueue[0]
		ms.InQueue = ms.InQueue[1:]
		next := map[string]string{
			"1": "num2", "not1": "num2", "and1": "num2", "xor1": "num2",
			"num2": "num4", "num4": "num8", "num8": "num16",
			"num16": "num32", "num32": "num64", "num64": "byte", "byte": "kb",
		}[inp]
		if next == "" {
			next = "num4"
		}
		ms.Out = append(ms.Out, next)
		return true

	case "mux":
		if ms.ID == "mux4" {
			// 2:1 Lane-Select MUX (LVL 4)
			if ms.SlotA == "" && ms.SlotB == "" {
				ms.ProcTimer = 0
				return false
			}
			ms.ProcTimer += dt
			if ms.ProcTimer < 0.54 {
				return false
			}
			ms.ProcTimer = 0
			if ms.SlotA != "" {
				chosen := ms.SlotA
				ms.SlotA = ""
				if bitNumFromKind(chosen) < 16 {
					ms.Out = append(ms.Out, chosen)
				} else {
					ms.Out = append(ms.Out, "mux0")
				}
				return true
			}
			chosen := ms.SlotB
			ms.SlotB = ""
			if bitNumFromKind(chosen) < 16 {
				ms.Out = append(ms.Out, chosen)
			} else {
				ms.Out = append(ms.Out, "mux1")
			}
			return true
		}
		// Byte Packer MUX (LVL 5-7: mux5, mux6, mux7): 64 + 64 -> byte (255)
		if ms.SlotA == "" || ms.SlotB == "" {
			ms.ProcTimer = 0
			return false
		}
		ms.ProcTimer += dt
		if ms.ProcTimer < 0.54 {
			return false
		}
		ms.ProcTimer = 0
		a, b := ms.SlotA, ms.SlotB
		ms.SlotA = ""
		ms.SlotB = ""
		if bitNumFromKind(a) >= 64 && bitNumFromKind(b) >= 64 {
			ms.Out = append(ms.Out, "byte")
		} else if bitNumFromKind(a) < 64 {
			ms.Out = append(ms.Out, a)
		} else {
			ms.Out = append(ms.Out, b)
		}
		return true

	case "kb":
		if ms.SlotA == "" || ms.SlotB == "" {
			ms.ProcTimer = 0
			return false
		}
		ms.ProcTimer += dt
		if ms.ProcTimer < 0.60 {
			return false
		}
		ms.ProcTimer = 0
		a, b := ms.SlotA, ms.SlotB
		ms.SlotA = ""
		ms.SlotB = ""
		valid := false
		if ms.ID == "kb8" {
			valid = (a == "num32" && b == "num64") || (a == "num64" && b == "num32")
		} else {
			valid = a == "byte" && b == "byte"
		}
		if valid {
			ms.Out = append(ms.Out, "kb")
		} else {
			ms.Out = append(ms.Out, a)
		}
		return true

	default:
		return false
	}
}

func encodeFactoryDeltaLocked(rs *factoryRoomState, cs *factoryClientSync, sendPlayers, sendMachs, sendWorld bool) []byte {
	var flags uint32
	if sendPlayers {
		flags |= factoryDeltaPlayers
	}
	if sendMachs {
		flags |= factoryDeltaMachs
	}
	if sendWorld {
		flags |= factoryDeltaWorld
	}
	if flags == 0 {
		return nil
	}

	var buf bytes.Buffer
	var tmp8 [8]byte
	var tmp4 [4]byte

	binary.LittleEndian.PutUint64(tmp8[:], rs.Rev)
	buf.Write(tmp8[:])
	binary.LittleEndian.PutUint32(tmp4[:], flags)
	buf.Write(tmp4[:])

	if sendPlayers {
		count := len(rs.Players)
		if count > 255 {
			count = 255
		}
		buf.WriteByte(byte(count))
		written := 0
		for _, pp := range rs.Players {
			if written >= count {
				break
			}
			putBpnStr(&buf, pp.ID)
			putBpnStr(&buf, pp.Name)
			binary.LittleEndian.PutUint32(tmp4[:], math.Float32bits(pp.X))
			buf.Write(tmp4[:])
			binary.LittleEndian.PutUint32(tmp4[:], math.Float32bits(pp.Z))
			buf.Write(tmp4[:])
			binary.LittleEndian.PutUint32(tmp4[:], math.Float32bits(pp.VX))
			buf.Write(tmp4[:])
			binary.LittleEndian.PutUint32(tmp4[:], math.Float32bits(pp.VZ))
			buf.Write(tmp4[:])
			binary.LittleEndian.PutUint32(tmp4[:], math.Float32bits(pp.RotY))
			buf.Write(tmp4[:])
			buf.WriteByte(pp.Island)
			buf.WriteByte(pp.CarryCount)
			buf.WriteByte(pp.Flags)
			buf.WriteByte(pp.CarryKindIdx)
			written++
		}
	}

	if sendMachs {
		dirty := make([]*factoryMachineState, 0, len(rs.Machines))
		for _, ms := range rs.Machines {
			if ms != nil && ms.Rev > cs.lastMachRev {
				dirty = append(dirty, ms)
			}
		}
		if len(dirty) > 255 {
			dirty = dirty[:255]
		}
		buf.WriteByte(byte(len(dirty)))
		for _, ms := range dirty {
			putBpnStr(&buf, ms.ID)
			putBpnStr(&buf, ms.Type)
			if ms.Clogged {
				buf.WriteByte(1)
			} else {
				buf.WriteByte(0)
			}
			putBpnStr(&buf, ms.SlotA)
			putBpnStr(&buf, ms.SlotB)
			inN := len(ms.InQueue)
			if inN > 255 {
				inN = 255
			}
			buf.WriteByte(byte(inN))
			for i := 0; i < inN; i++ {
				putBpnStr(&buf, ms.InQueue[i])
			}
			outN := len(ms.Out)
			if outN > 255 {
				outN = 255
			}
			buf.WriteByte(byte(outN))
			for i := 0; i < outN; i++ {
				putBpnStr(&buf, ms.Out[i])
			}
		}
	}

	if sendWorld {
		snap := rs.toSnapshotMsg()
		blob, _ := json.Marshal(snap)
		binary.LittleEndian.PutUint32(tmp4[:], uint32(len(blob)))
		buf.Write(tmp4[:])
		buf.Write(blob)
	}

	cs.seq++
	hdr := BpnHeader{
		GameID: BpnGameBitFactory,
		Opcode: BpnOpFactoryDelta,
		Flags:  BpnFlagHost,
		Seq:    cs.seq,
	}
	return BpnEncodeFrame(hdr, buf.Bytes(), true, nil, nil)
}

func (h *LobbyHub) runFactoryRoomLoop(code string) {
	ticker := time.NewTicker(50 * time.Millisecond) // 20 Hz server simulation & binary diff broadcast
	defer ticker.Stop()
	emptyTicks := 0

	for range ticker.C {
		type sendItem struct {
			p    *LobbyPlayer
			data []byte
		}
		var batch []sendItem

		h.mu.Lock()
		room := h.rooms[code]
		rs := h.factoryRooms[code]
		if rs == nil {
			h.mu.Unlock()
			return
		}
		if room == nil || len(room.Players) == 0 {
			emptyTicks++
			if emptyTicks >= 100 { // 5s grace after last player leaves
				rs.simRunning = false
				h.mu.Unlock()
				return
			}
			h.mu.Unlock()
			continue
		}
		emptyTicks = 0

		// 1. Prune departed players from authoritative pose table
		activeIDs := make(map[string]bool, len(room.Players))
		for _, p := range room.Players {
			activeIDs[p.ID] = true
		}
		for pid := range rs.Players {
			if !activeIDs[pid] {
				delete(rs.Players, pid)
				rs.playerSeq++
			}
		}
		for pid := range rs.clientSync {
			if !activeIDs[pid] {
				delete(rs.clientSync, pid)
			}
		}

		// 2. Authoritative server machine simulation tick (dt = 0.05s)
		machChanged := false
		for _, ms := range rs.Machines {
			if factoryMachineProcessLocked(ms, 0.05) {
				rs.Rev++
				ms.Rev = rs.Rev
				machChanged = true
			}
		}
		if machChanged {
			h.scheduleFactorySaveLocked(rs)
		}

		// 3. Build per-client BPN1 binary diff frames (only what changed since client's last rev!)
		if rs.clientSync == nil {
			rs.clientSync = make(map[string]*factoryClientSync)
		}
		maxMachRev := uint64(0)
		for _, ms := range rs.Machines {
			if ms != nil && ms.Rev > maxMachRev {
				maxMachRev = ms.Rev
			}
		}

		for _, p := range room.Players {
			cs, ok := rs.clientSync[p.ID]
			if !ok {
				cs = &factoryClientSync{}
				rs.clientSync[p.ID] = cs
			}
			sendPlayers := rs.playerSeq > cs.lastPlayerSeq && len(rs.Players) > 0
			sendMachs := maxMachRev > cs.lastMachRev
			sendWorld := rs.WorldRev > cs.lastWorldRev
			if !sendPlayers && !sendMachs && !sendWorld {
				continue
			}
			frame := encodeFactoryDeltaLocked(rs, cs, sendPlayers, sendMachs, sendWorld)
			if len(frame) > 0 {
				if sendPlayers {
					cs.lastPlayerSeq = rs.playerSeq
				}
				if sendMachs {
					cs.lastMachRev = maxMachRev
				}
				if sendWorld {
					cs.lastWorldRev = rs.WorldRev
				}
				batch = append(batch, sendItem{p: p, data: frame})
			}
		}
		h.mu.Unlock()

		for _, item := range batch {
			item.p.sendBinary(item.data)
		}
	}
}
