// BURNOUT Protocol Net v1 (BPN1) — Go Binary Wire Codec.
// Byte-for-byte match with core/bpn_proto.h (CH40-style 8-byte outer tag,
// constant-time verify, and 64-packet sliding replay window) and web/bpn_proto.js.
// Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause

package main

import (
	"crypto/subtle"
	"encoding/binary"
	"errors"
	"hash/crc32"
)

const (
	BpnMagic0    = 'B'
	BpnMagic1    = 'P'
	BpnVersion   = 1
	BpnMaxMTU    = 1200
	BpnTagBytes  = 8
	BpnKeyBytes  = 32
	BpnHeaderLen = 16

	BpnFlagTagged   uint8 = 0x01
	BpnFlagHMACAuth uint8 = 0x02
	BpnFlagReliable uint8 = 0x04
	BpnFlagHost     uint8 = 0x08

	BpnGameSystem      uint8 = 0
	BpnGameBitsCrush   uint8 = 1
	BpnGameSkyStrike   uint8 = 2
	BpnGameEchoCW      uint8 = 3
	BpnGameMorseRX     uint8 = 4
	BpnGameBitsBlitz   uint8 = 5
	BpnGameBubbleCrush uint8 = 6
	BpnGameBitPuzzle   uint8 = 7
	BpnGameChains      uint8 = 8
	BpnGameBridge      uint8 = 9
	BpnGameRefresh     uint8 = 10
	BpnGameCampaign    uint8 = 11
	BpnGameASMBench    uint8 = 12
	BpnGameQuickFox    uint8 = 13
	BpnGameSystemsC    uint8 = 14
	BpnGameMorseTX     uint8 = 15
	BpnGameBitFactory  uint8 = 16
	BpnGameTimes       uint8 = 17
	BpnGameAbacus      uint8 = 18
	BpnGameHexSlime    uint8 = 19
	BpnGameBitWeave    uint8 = 20
	BpnGameOctavein    uint8 = 21
	BpnGameClockwork   uint8 = 22

	BpnOpPing         uint8 = 0x01
	BpnOpPong         uint8 = 0x02
	BpnOpHello        uint8 = 0x03
	BpnOpUserStats    uint8 = 0x10
	BpnOpBayesWeights uint8 = 0x14
	BpnOpGameComplete uint8 = 0x15
	BpnOpFactoryState uint8 = 0x16
	BpnOpInput        uint8 = 0x20
	BpnOpEvent        uint8 = 0x22
	BpnOpSkyWing      uint8 = 0x30
	BpnOpSkyWorld     uint8 = 0x31
	BpnOpSkyShot      uint8 = 0x32
	BpnOpSkyBrevity   uint8 = 0x33
	BpnOpFactoryPose  uint8 = 0x40
	BpnOpFactoryDelta uint8 = 0x41
)

var (
	ErrBpnTooShort = errors.New("bpn: packet too short")
	ErrBpnBadMagic = errors.New("bpn: invalid magic or version")
	ErrBpnBadTag   = errors.New("bpn: CRC32 or auth tag mismatch")
	ErrBpnNoKey    = errors.New("bpn: missing hop_key for authenticated packet")
	ErrBpnReplay   = errors.New("bpn: duplicate or stale sequence")
)

type BpnHeader struct {
	GameID    uint8
	Opcode    uint8
	Flags     uint8
	SlotID    uint8
	SessionID uint32
	Seq       uint32
}

// BpnReplayWindow mirrors CH40's 64-packet sliding replay window (mn_replay_accept).
// Call Accept ONLY after the outer tag has been verified in constant time.
type BpnReplayWindow struct {
	win uint64
	hi  uint32
}

func (r *BpnReplayWindow) Accept(seq uint32) bool {
	d := int32(seq - r.hi)
	if d > 0 {
		if d >= 64 {
			r.win = 1
		} else {
			r.win = (r.win << uint32(d)) | 1
		}
		r.hi = seq
		return true
	}
	back := uint32(-d)
	if back >= 64 || ((r.win>>back)&1) != 0 {
		return false
	}
	r.win |= 1 << back
	return true
}

// BpnTagFunc computes an 8-byte keyed BLAKE2b tag over frame bytes using the 32-byte hop_key
// issued by ch-auth (plug in golang.org/x/crypto/blake2b.New(8, hopKey) when wiring UDP).
type BpnTagFunc func(hopKey []byte, frame []byte) [BpnTagBytes]byte

type BpnUserStats struct {
	Score       uint32
	TotalXP     uint32
	BytesEarned uint32
	CalmAdded   uint16
	Level       uint16
	ComboBest   uint16
	Clears      uint16
	Flags       uint16
	ClientMs    uint32
}

type BpnSkyWing struct {
	X          uint16
	Y          uint16
	VX         int16
	VY         int16
	Bank       int8
	Shields    uint8
	MaxShields uint8
	WeaponTier uint8
	Alive      bool
	Fever      bool
	Morse      string
}

type BpnSkyShot struct {
	FX        uint16
	FY        uint16
	TX        uint16
	TY        uint16
	TargetID  uint16
	Char      byte
	Flags     uint8
	ColorRGBA uint32
}

// BpnDecodeHeader validates magic/version, then constant-time checks the trailing 8B tag.
// If the packet carries BpnFlagHMACAuth, hopKey and tagFn must both be provided.
func BpnDecodeHeader(buf []byte, hopKey []byte, tagFn BpnTagFunc) (hdr BpnHeader, payload []byte, err error) {
	if len(buf) < BpnHeaderLen {
		return hdr, nil, ErrBpnTooShort
	}
	if buf[0] != BpnMagic0 || buf[1] != BpnMagic1 || buf[2] != BpnVersion {
		return hdr, nil, ErrBpnBadMagic
	}
	hdr = BpnHeader{
		GameID:    buf[3],
		Opcode:    buf[4],
		Flags:     buf[5],
		SlotID:    buf[6],
		SessionID: binary.LittleEndian.Uint32(buf[8:12]),
		Seq:       binary.LittleEndian.Uint32(buf[12:16]),
	}
	end := len(buf)
	if hdr.Flags&BpnFlagTagged != 0 {
		if len(buf) < BpnHeaderLen+BpnTagBytes {
			return hdr, nil, ErrBpnTooShort
		}
		end = len(buf) - BpnTagBytes
		if hdr.Flags&BpnFlagHMACAuth != 0 {
			if len(hopKey) != BpnKeyBytes || tagFn == nil {
				return hdr, nil, ErrBpnNoKey
			}
			exp := tagFn(hopKey, buf[:end])
			if subtle.ConstantTimeCompare(exp[:], buf[end:end+BpnTagBytes]) != 1 {
				return hdr, nil, ErrBpnBadTag
			}
		} else {
			got := binary.LittleEndian.Uint32(buf[end : end+4])
			exp := crc32.ChecksumIEEE(buf[:end])
			if got != exp {
				return hdr, nil, ErrBpnBadTag
			}
		}
	}
	return hdr, buf[BpnHeaderLen:end], nil
}

func BpnEncodeFrame(hdr BpnHeader, payload []byte, addCRCTag bool, hopKey []byte, tagFn BpnTagFunc) []byte {
	useMAC := len(hopKey) == BpnKeyBytes && tagFn != nil
	tagLen := 0
	if useMAC {
		tagLen = BpnTagBytes
		hdr.Flags |= BpnFlagTagged | BpnFlagHMACAuth
	} else if addCRCTag {
		tagLen = BpnTagBytes
		hdr.Flags |= BpnFlagTagged
	}
	out := make([]byte, BpnHeaderLen+len(payload)+tagLen)
	out[0] = BpnMagic0
	out[1] = BpnMagic1
	out[2] = BpnVersion
	out[3] = hdr.GameID
	out[4] = hdr.Opcode
	out[5] = hdr.Flags
	out[6] = hdr.SlotID
	out[7] = 0
	binary.LittleEndian.PutUint32(out[8:12], hdr.SessionID)
	binary.LittleEndian.PutUint32(out[12:16], hdr.Seq)
	copy(out[BpnHeaderLen:], payload)
	if useMAC {
		tag := tagFn(hopKey, out[:BpnHeaderLen+len(payload)])
		copy(out[BpnHeaderLen+len(payload):], tag[:])
	} else if addCRCTag {
		sum := crc32.ChecksumIEEE(out[:BpnHeaderLen+len(payload)])
		binary.LittleEndian.PutUint32(out[BpnHeaderLen+len(payload):], sum)
	}
	return out
}

func BpnDecodeUserStats(p []byte) (BpnUserStats, error) {
	if len(p) < 28 {
		return BpnUserStats{}, ErrBpnTooShort
	}
	return BpnUserStats{
		Score:       binary.LittleEndian.Uint32(p[0:4]),
		TotalXP:     binary.LittleEndian.Uint32(p[4:8]),
		BytesEarned: binary.LittleEndian.Uint32(p[8:12]),
		CalmAdded:   binary.LittleEndian.Uint16(p[12:14]),
		Level:       binary.LittleEndian.Uint16(p[14:16]),
		ComboBest:   binary.LittleEndian.Uint16(p[16:18]),
		Clears:      binary.LittleEndian.Uint16(p[18:20]),
		Flags:       binary.LittleEndian.Uint16(p[20:22]),
		ClientMs:    binary.LittleEndian.Uint32(p[24:28]),
	}, nil
}

func BpnDecodeSkyWing(p []byte) (BpnSkyWing, error) {
	if len(p) < 20 {
		return BpnSkyWing{}, ErrBpnTooShort
	}
	packed := p[11]
	mLen := int(p[12])
	if mLen > 7 {
		mLen = 7
	}
	return BpnSkyWing{
		X:          binary.LittleEndian.Uint16(p[0:2]),
		Y:          binary.LittleEndian.Uint16(p[2:4]),
		VX:         int16(binary.LittleEndian.Uint16(p[4:6])),
		VY:         int16(binary.LittleEndian.Uint16(p[6:8])),
		Bank:       int8(p[8]),
		Shields:    p[9],
		MaxShields: p[10],
		WeaponTier: packed & 0x07,
		Alive:      (packed & 0x08) != 0,
		Fever:      (packed & 0x10) != 0,
		Morse:      string(p[13 : 13+mLen]),
	}, nil
}

func BpnDecodeSkyShot(p []byte) (BpnSkyShot, error) {
	if len(p) < 16 {
		return BpnSkyShot{}, ErrBpnTooShort
	}
	return BpnSkyShot{
		FX:        binary.LittleEndian.Uint16(p[0:2]),
		FY:        binary.LittleEndian.Uint16(p[2:4]),
		TX:        binary.LittleEndian.Uint16(p[4:6]),
		TY:        binary.LittleEndian.Uint16(p[6:8]),
		TargetID:  binary.LittleEndian.Uint16(p[8:10]),
		Char:      p[10],
		Flags:     p[11],
		ColorRGBA: binary.LittleEndian.Uint32(p[12:16]),
	}, nil
}

const (
	BpnBayesWeightsLen = 128
	BpnGameCompleteLen = 48
)

type BpnBayesWeights struct {
	Version          uint8
	Flags            uint8
	MorseUnlocked    uint8
	GlobalTier       uint8
	UpdatedAt        uint32
	MorsePKnow       [26]uint16
	MorseSamples     [26]uint8
	GameSkill        [16]uint16
	CompletedMask    uint32
	CrossPressureQ16 uint16
	UnlockCount      uint16
	Reserved         uint16
}

type BpnGameComplete struct {
	GameID      uint8
	Stage       uint8
	Level       uint16
	Score       uint32
	CompletedAt uint32
	Code        string
}

func BpnEncodeBayesWeights(w BpnBayesWeights) []byte {
	out := make([]byte, BpnBayesWeightsLen)
	if w.Version == 0 {
		w.Version = 1
	}
	if w.MorseUnlocked < 2 {
		w.MorseUnlocked = 2
	}
	if w.MorseUnlocked > 26 {
		w.MorseUnlocked = 26
	}
	out[0] = w.Version
	out[1] = w.Flags
	out[2] = w.MorseUnlocked
	out[3] = w.GlobalTier
	binary.LittleEndian.PutUint32(out[4:8], w.UpdatedAt)
	for i := 0; i < 26; i++ {
		binary.LittleEndian.PutUint16(out[8+i*2:10+i*2], w.MorsePKnow[i])
		out[60+i] = w.MorseSamples[i]
	}
	for i := 0; i < 16; i++ {
		binary.LittleEndian.PutUint16(out[86+i*2:88+i*2], w.GameSkill[i])
	}
	binary.LittleEndian.PutUint32(out[118:122], w.CompletedMask)
	binary.LittleEndian.PutUint16(out[122:124], w.CrossPressureQ16)
	binary.LittleEndian.PutUint16(out[124:126], w.UnlockCount)
	binary.LittleEndian.PutUint16(out[126:128], w.Reserved)
	return out
}

func BpnDecodeBayesWeights(p []byte) (BpnBayesWeights, error) {
	if len(p) < BpnBayesWeightsLen {
		return BpnBayesWeights{}, ErrBpnTooShort
	}
	var w BpnBayesWeights
	w.Version = p[0]
	w.Flags = p[1]
	w.MorseUnlocked = p[2]
	if w.MorseUnlocked < 2 {
		w.MorseUnlocked = 2
	}
	if w.MorseUnlocked > 26 {
		w.MorseUnlocked = 26
	}
	w.GlobalTier = p[3]
	w.UpdatedAt = binary.LittleEndian.Uint32(p[4:8])
	for i := 0; i < 26; i++ {
		w.MorsePKnow[i] = binary.LittleEndian.Uint16(p[8+i*2 : 10+i*2])
		w.MorseSamples[i] = p[60+i]
	}
	for i := 0; i < 16; i++ {
		w.GameSkill[i] = binary.LittleEndian.Uint16(p[86+i*2 : 88+i*2])
	}
	w.CompletedMask = binary.LittleEndian.Uint32(p[118:122])
	w.CrossPressureQ16 = binary.LittleEndian.Uint16(p[122:124])
	w.UnlockCount = binary.LittleEndian.Uint16(p[124:126])
	w.Reserved = binary.LittleEndian.Uint16(p[126:128])
	return w, nil
}

func BpnDecodeGameComplete(p []byte) (BpnGameComplete, error) {
	if len(p) < BpnGameCompleteLen {
		return BpnGameComplete{}, ErrBpnTooShort
	}
	cLen := int(p[12])
	if cLen > 31 {
		cLen = 31
	}
	return BpnGameComplete{
		GameID:      p[0],
		Stage:       p[1],
		Level:       binary.LittleEndian.Uint16(p[2:4]),
		Score:       binary.LittleEndian.Uint32(p[4:8]),
		CompletedAt: binary.LittleEndian.Uint32(p[8:12]),
		Code:        string(p[16 : 16+cLen]),
	}, nil
}
