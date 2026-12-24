// BURNOUT Protocol Net v1 (BPN1) — Go Binary Wire Codec.
// Byte-for-byte match with core/bpn_proto.h and web/bpn_proto.js.
// Zero reflection, little-endian, safe for both UDP (R36S) and WebSocket BinaryMessage (WASM/JS).
// Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause

package main

import (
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

	BpnOpPing       uint8 = 0x01
	BpnOpPong       uint8 = 0x02
	BpnOpHello      uint8 = 0x03
	BpnOpUserStats  uint8 = 0x10
	BpnOpInput      uint8 = 0x20
	BpnOpEvent      uint8 = 0x22
	BpnOpSkyWing    uint8 = 0x30
	BpnOpSkyWorld   uint8 = 0x31
	BpnOpSkyShot    uint8 = 0x32
	BpnOpSkyBrevity uint8 = 0x33
)

var (
	ErrBpnTooShort = errors.New("bpn: packet too short")
	ErrBpnBadMagic = errors.New("bpn: invalid magic or version")
	ErrBpnBadCRC   = errors.New("bpn: CRC32 mismatch")
)

type BpnHeader struct {
	GameID    uint8
	Opcode    uint8
	Flags     uint8
	SlotID    uint8
	SessionID uint32
	Seq       uint32
}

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
	X           uint16
	Y           uint16
	VX          int16
	VY          int16
	Bank        int8
	Shields     uint8
	MaxShields  uint8
	WeaponTier  uint8
	Alive       bool
	Fever       bool
	Morse       string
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

func BpnSeqNewer(incoming, last uint32) bool {
	return int32(incoming-last) > 0
}

func BpnDecodeHeader(buf []byte) (hdr BpnHeader, payload []byte, err error) {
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
		if hdr.Flags&BpnFlagHMACAuth == 0 {
			got := binary.LittleEndian.Uint32(buf[end : end+4])
			exp := crc32.ChecksumIEEE(buf[:end])
			if got != exp {
				return hdr, nil, ErrBpnBadCRC
			}
		}
	}
	return hdr, buf[BpnHeaderLen:end], nil
}

func BpnEncodeFrame(hdr BpnHeader, payload []byte, addCRCTag bool) []byte {
	tagLen := 0
	if addCRCTag {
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
	if addCRCTag {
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
