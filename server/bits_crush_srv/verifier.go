package main

import (
	"context"
	"fmt"
	"math"
	"os"

	"github.com/tetratelabs/wazero"
	"github.com/tetratelabs/wazero/api"
)

type VerifiedResult struct {
	Score       uint32 `json:"score"`
	Level       uint32 `json:"level"`
	MaxCombo    uint32 `json:"max_combo"`
	Gatekeepers uint32 `json:"gatekeepers"`
	Phase       uint32 `json:"phase"`
	DurationMs  uint32 `json:"duration_ms"`
}

type WasmVerifier struct {
	rt       wazero.Runtime
	compiled wazero.CompiledModule
}

func NewWasmVerifier(ctx context.Context, wasmPath string) (*WasmVerifier, error) {
	wasmBytes, err := os.ReadFile(wasmPath)
	if err != nil {
		return nil, fmt.Errorf("read wasm %q: %w", wasmPath, err)
	}
	rt := wazero.NewRuntime(ctx)
	compiled, err := rt.CompileModule(ctx, wasmBytes)
	if err != nil {
		_ = rt.Close(ctx)
		return nil, fmt.Errorf("compile wasm: %w", err)
	}
	return &WasmVerifier{rt: rt, compiled: compiled}, nil
}

func (v *WasmVerifier) Close(ctx context.Context) error {
	return v.rt.Close(ctx)
}

// VerifyReplay instantiates an isolated bits_crush.wasm instance, feeds the exact
// seed + fixed 10ms ticks + recorded input events, and returns the authoritative score.
func (v *WasmVerifier) VerifyReplay(ctx context.Context, r *ReplayV1) (*VerifiedResult, error) {
	if err := r.ValidateStructure(); err != nil {
		return nil, err
	}
	if err := r.CheckAntiBot(); err != nil {
		return nil, err
	}

	mod, err := v.rt.InstantiateModule(ctx, v.compiled, wazero.NewModuleConfig().WithName(""))
	if err != nil {
		return nil, fmt.Errorf("instantiate wasm: %w", err)
	}
	defer mod.Close(ctx)

	fn := func(name string) api.Function {
		return mod.ExportedFunction(name)
	}
	callU32 := func(name string, args ...uint64) (uint32, error) {
		f := fn(name)
		if f == nil {
			return 0, fmt.Errorf("missing wasm export %q", name)
		}
		res, err := f.Call(ctx, args...)
		if err != nil {
			return 0, fmt.Errorf("call %s: %w", name, err)
		}
		if len(res) == 0 {
			return 0, nil
		}
		return uint32(res[0]), nil
	}

	// 1. Initialize deterministic C99 engine with server-issued seed & match settings
	if _, err := callU32("bcw_init", uint64(r.Seed)); err != nil {
		return nil, err
	}
	if _, err := callU32("bcw_set_field_height", uint64(math.Float32bits(r.FieldH))); err != nil {
		return nil, err
	}
	if _, err := callU32("bcw_set_game_mode", uint64(r.Mode)); err != nil {
		return nil, err
	}
	if _, err := callU32("bcw_set_morse_speed", uint64(r.MorseSpeed%3)); err != nil {
		return nil, err
	}
	if _, err := callU32("bcw_set_itu_strict", uint64(r.ItuStrict)); err != nil {
		return nil, err
	}
	// Sync morse_key_mode if non-default
	for i := uint32(0); i < (r.KeyMode % 4); i++ {
		if _, err := callU32("bcw_toggle_morse_key_mode"); err != nil {
			return nil, err
		}
	}
	if _, err := callU32("bcw_start_run"); err != nil {
		return nil, err
	}

	stepFn := fn("bcw_step")
	sfxClearFn := fn("bcw_sfx_clear")
	dtBits := uint64(math.Float32bits(FixedTickMs))

	// 2. Replay fixed 10ms ticks & dispatch each recorded input on its exact tick
	evIdx := 0
	for tick := uint32(0); tick <= r.TotalTicks; tick++ {
		for evIdx < len(r.Events) && r.Events[evIdx].Tick == tick {
			ev := r.Events[evIdx]
			evIdx++
			if err := dispatchReplayEvent(ctx, mod, ev); err != nil {
				return nil, err
			}
		}
		if tick < r.TotalTicks {
			if _, err := stepFn.Call(ctx, dtBits); err != nil {
				return nil, fmt.Errorf("bcw_step at tick %d: %w", tick, err)
			}
			if sfxClearFn != nil {
				_, _ = sfxClearFn.Call(ctx)
			}
		}
	}

	score, err := callU32("bcw_score")
	if err != nil {
		return nil, err
	}
	level, _ := callU32("bcw_level")
	maxCombo, _ := callU32("bcw_max_combo")
	gatekeepers, _ := callU32("bcw_gatekeepers_beaten")
	phase, _ := callU32("bcw_phase")

	return &VerifiedResult{
		Score:       score,
		Level:       level,
		MaxCombo:    maxCombo,
		Gatekeepers: gatekeepers,
		Phase:       phase,
		DurationMs:  r.TotalTicks * uint32(FixedTickMs),
	}, nil
}

func dispatchReplayEvent(ctx context.Context, mod api.Module, ev InputEvent) error {
	call := func(name string, args ...uint64) error {
		f := mod.ExportedFunction(name)
		if f == nil {
			return nil
		}
		_, err := f.Call(ctx, args...)
		return err
	}
	switch ev.Op {
	case OpMorseTap:
		return call("bcw_morse_tap", uint64(uint32(ev.Arg)&1))
	case OpMorseKeyDown:
		return call("bcw_morse_key_down")
	case OpMorseKeyUp:
		return call("bcw_morse_key_up")
	case OpMorseCommit:
		return call("bcw_morse_commit")
	case OpTypeBit:
		return call("bcw_type_bit", uint64(uint32(ev.Arg)&1))
	case OpFlipBit:
		return call("bcw_flip_bit", uint64(uint32(ev.Arg)&7))
	case OpSubmitEncoder:
		return call("bcw_submit_encoder")
	case OpBackspace:
		return call("bcw_backspace")
	case OpTabNibble:
		return call("bcw_tab_nibble")
	case OpEscDelNibble:
		return call("bcw_esc_delete_nibble")
	case OpClearReg:
		return call("bcw_clear_reg")
	case OpUsePowerup:
		return call("bcw_use_powerup", uint64(uint32(ev.Arg)&3))
	case OpShiftSelect:
		return call("bcw_shift_select", uint64(uint32(ev.Arg)))
	case OpShiftSlide:
		selFn := mod.ExportedFunction("bcw_shift_sel")
		if selFn == nil {
			return nil
		}
		selRes, err := selFn.Call(ctx)
		if err != nil || len(selRes) == 0 {
			return err
		}
		dir := int32(1)
		if ev.Arg < 0 {
			dir = -1
		}
		return call("bcw_shift_slide", selRes[0], uint64(uint32(dir)))
	case OpShiftFuse:
		return call("bcw_shift_fuse")
	case OpMorseRxGuess:
		return call("bcw_morse_rx_guess", uint64(uint32(ev.Arg)&0xFF))
	case OpMorseRxReplay:
		return call("bcw_morse_rx_replay")
	default:
		return nil
	}
}
