package main

import (
	"errors"
	"fmt"
	"math"
)

const (
	ReplayVersion = 1
	FixedTickMs   = 10.0
	MaxReplayTicks = 180_000 // 30 minutes at 10ms/tick
	MaxReplayEvents = 25_000
)

// Input opcodes mirrored in web/bits_crush.js
const (
	OpMorseTap       uint8 = 1
	OpMorseKeyDown   uint8 = 2
	OpMorseKeyUp     uint8 = 3
	OpMorseCommit    uint8 = 4
	OpTypeBit        uint8 = 5
	OpFlipBit        uint8 = 6
	OpSubmitEncoder  uint8 = 7
	OpBackspace      uint8 = 8
	OpTabNibble      uint8 = 9
	OpEscDelNibble   uint8 = 10
	OpClearReg       uint8 = 11
	OpUsePowerup     uint8 = 12
	OpShiftSelect    uint8 = 13
	OpShiftSlide     uint8 = 14
	OpShiftFuse      uint8 = 15
	OpMorseRxGuess   uint8 = 16
	OpMorseRxReplay  uint8 = 17
)

type InputEvent struct {
	Tick uint32 `json:"t"`
	Op   uint8  `json:"o"`
	Arg  int32  `json:"a,omitempty"`
}

type ReplayV1 struct {
	Version    int          `json:"v"`
	TickMs     float32      `json:"tick_ms"`
	Seed       uint32       `json:"seed"`
	FieldH     float32      `json:"field_h"`
	Mode       uint32       `json:"mode"`
	MorseSpeed uint32       `json:"morse_speed"`
	ItuStrict  uint32       `json:"itu_strict"`
	KeyMode    uint32       `json:"key_mode"`
	TotalTicks uint32       `json:"total_ticks"`
	PlayerName string       `json:"player_name,omitempty"`
	Events     []InputEvent `json:"events"`
}

func (r *ReplayV1) ValidateStructure() error {
	if r.Version != ReplayVersion {
		return fmt.Errorf("unsupported replay version: %d", r.Version)
	}
	if r.TickMs != FixedTickMs {
		return fmt.Errorf("unsupported tick_ms: %.2f (expected %.2f)", r.TickMs, FixedTickMs)
	}
	if r.Mode > 4 {
		return fmt.Errorf("invalid mode: %d", r.Mode)
	}
	if r.TotalTicks == 0 || r.TotalTicks > MaxReplayTicks {
		return fmt.Errorf("invalid total_ticks: %d", r.TotalTicks)
	}
	if len(r.Events) > MaxReplayEvents {
		return fmt.Errorf("too many events: %d", len(r.Events))
	}
	if r.FieldH < 260 || r.FieldH > 920 {
		return fmt.Errorf("invalid field_h: %.1f", r.FieldH)
	}
	var prev uint32
	for i, ev := range r.Events {
		if i > 0 && ev.Tick < prev {
			return errors.New("non-monotonic event ticks")
		}
		if ev.Tick > r.TotalTicks {
			return errors.New("event tick exceeds total_ticks")
		}
		prev = ev.Tick
	}
	return nil
}

// CheckAntiBot flags inhumanly fast or zero-jitter robotic input sequences.
func (r *ReplayV1) CheckAntiBot() error {
	if len(r.Events) < 20 {
		return nil
	}
	var deltas []float64
	sub20msStreak := 0
	var lastTapTick uint32
	hasLastTap := false

	for _, ev := range r.Events {
		isTap := ev.Op == OpMorseTap || ev.Op == OpMorseKeyDown || ev.Op == OpTypeBit || ev.Op == OpFlipBit
		if !isTap {
			continue
		}
		if hasLastTap {
			dt := ev.Tick - lastTapTick
			if dt < 2 { // < 20ms between keystrokes
				sub20msStreak++
				if sub20msStreak >= 8 {
					return errors.New("inhuman tap cadence detected")
				}
			} else {
				sub20msStreak = 0
			}
			if dt > 0 && dt < 200 {
				deltas = append(deltas, float64(dt))
			}
		}
		lastTapTick = ev.Tick
		hasLastTap = true
	}

	// If a run has >= 40 timed taps with near-zero timing variance, flag as macro/bot.
	if len(deltas) >= 40 {
		var sum float64
		for _, d := range deltas {
			sum += d
		}
		mean := sum / float64(len(deltas))
		var sq float64
		for _, d := range deltas {
			diff := d - mean
			sq += diff * diff
		}
		stddev := math.Sqrt(sq / float64(len(deltas)))
		if stddev < 0.25 {
			return fmt.Errorf("robotic zero-jitter cadence (stddev=%.3f ticks)", stddev)
		}
	}
	return nil
}
