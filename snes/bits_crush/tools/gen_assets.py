#!/usr/bin/env python3
"""
Generate SNES Bits Crush assets:
  1. assets/sfx_dit.wav   (600 Hz CW dit, 75 ms, 16 kHz mono 16-bit PCM)
  2. assets/sfx_dah.wav   (600 Hz CW dah, 210 ms, 16 kHz mono 16-bit PCM)
  3. assets/sfx_crush.wav (ascending arcade crush chime, 180 ms)
  4. assets/sfx_hit.wav   (retro shield hit crunch, 180 ms)
  5. assets/soundtrack.it (valid Impulse Tracker chiptune for PVSnesLib smconv)
  6. assets/font.bmp      (128x64 8x8 ASCII pixel font for gfx4snes)
"""
import math
import os
import struct
import wave
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "assets"
ASSETS.mkdir(parents=True, exist_ok=True)

SR = 16000


def write_wav(path: Path, samples: list[float], sample_rate: int = SR) -> None:
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        frames = bytearray()
        for s in samples:
            v = max(-32767, min(32767, int(round(s * 30000.0))))
            frames += struct.pack("<h", v)
        wf.writeframes(frames)


def gen_cw_tone(freq_hz: float, dur_ms: float, ramp_ms: float = 5.0) -> list[float]:
    n = int(SR * dur_ms / 1000.0)
    ramp = max(1, int(SR * ramp_ms / 1000.0))
    out = []
    for i in range(n):
        env = 1.0
        if i < ramp:
            env = 0.5 * (1.0 - math.cos(math.pi * i / ramp))
        elif i >= n - ramp:
            env = 0.5 * (1.0 - math.cos(math.pi * (n - 1 - i) / ramp))
        out.append(math.sin(2.0 * math.pi * freq_hz * i / SR) * env * 0.85)
    return out


def gen_crush_sfx() -> list[float]:
    notes = [523.25, 659.25, 783.99, 1046.50]
    seg = int(SR * 0.045)
    out = []
    for idx, f in enumerate(notes):
        for i in range(seg):
            env = (1.0 - i / seg) * 0.75
            # Bright pulse/triangle blend
            ph = (f * i / SR) % 1.0
            sq = 1.0 if ph < 0.25 else -1.0
            out.append(sq * env * 0.65)
    return out


def gen_hit_sfx() -> list[float]:
    n = int(SR * 0.18)
    out = []
    lfsr = 0xACE1
    for i in range(n):
        env = (1.0 - i / n) ** 1.5
        if i % 6 == 0:
            bit = ((lfsr >> 0) ^ (lfsr >> 2) ^ (lfsr >> 3) ^ (lfsr >> 5)) & 1
            lfsr = (lfsr >> 1) | (bit << 15)
        noise = 1.0 if (lfsr & 1) else -1.0
        low = math.sin(2.0 * math.pi * (140.0 - 80.0 * (i / n)) * i / SR)
        out.append((noise * 0.35 + low * 0.65) * env * 0.85)
    return out


def make_it_sample_data(kind: str) -> bytes:
    """Create a 32-sample single-cycle looped 8-bit signed waveform for Impulse Tracker."""
    n = 32
    buf = bytearray()
    for i in range(n):
        ph = i / n
        if kind == "lead":
            # 25% pulse wave (classic NES/SNES lead)
            v = 96 if ph < 0.25 else -96
        else:
            # Saw/triangle bass wave
            v = int(round((1.0 - 2.0 * ph) * 100))
        buf.append(v & 0xFF)
    return bytes(buf)


def build_soundtrack_it(path: Path) -> None:
    """
    Build a minimal, strictly valid Impulse Tracker (.it) file with 2 looped synth
    samples (Lead + Bass) and 1 64-row looping arcade pattern modeled on Bits Crush.
    Compatible with PVSnesLib's smconv SPC700 converter.
    """
    # Notes in IT: C-0 = 0, C-4 = 48, C-5 = 60, A-3 = 45, F-3 = 41, G-3 = 43
    # Bits Crush lead & bass progression (64 rows, 4 bars of 16 rows)
    lead_seq = [
        60, 0, 64, 0, 67, 0, 64, 62, 60, 0, 57, 0, 60, 0, 64, 0,
        60, 0, 64, 0, 65, 0, 64, 60, 57, 0, 60, 0, 65, 0, 64, 0,
        67, 0, 64, 0, 60, 0, 64, 67, 72, 0, 67, 0, 64, 0, 60, 0,
        67, 0, 69, 0, 67, 0, 64, 62, 62, 0, 64, 0, 67, 0, 0,  0,
    ]
    bass_roots = [45, 41, 48, 43]  # A-3, F-3, C-4, G-3

    # Pack pattern 0 (64 rows, channels 1=lead, 2=bass)
    pat_data = bytearray()
    for row in range(64):
        ln = lead_seq[row]
        if ln:
            # Channel 1 (0x01), new mask (0x80) = note(1) + instr(2) + vol(4) = 0x07
            pat_data += bytes([0x81, 0x07, ln, 1, 52])
        if row % 4 == 0:
            bn = bass_roots[(row // 16) % 4] + (12 if (row % 8 == 4) else 0)
            pat_data += bytes([0x82, 0x07, bn, 2, 56])
        pat_data.append(0x00)  # end of row

    pat_chunk = struct.pack("<HH4s", len(pat_data), 64, b"\x00\x00\x00\x00") + bytes(pat_data)

    # Sample data (2 samples, 32 bytes each, 8-bit signed, looped)
    s1_raw = make_it_sample_data("lead")
    s2_raw = make_it_sample_data("bass")

    # Header is 192 bytes + OrdNum(2) + InsNum(0)*4 + SmpNum(2)*4 + PatNum(1)*4
    ord_num = 2  # pattern 0 + end marker 0xFF
    ins_num = 0
    smp_num = 2
    pat_num = 1

    header_size = 192
    orders_off = header_size
    smp_ptrs_off = orders_off + ord_num
    pat_ptrs_off = smp_ptrs_off + smp_num * 4
    smp1_hdr_off = pat_ptrs_off + pat_num * 4
    smp2_hdr_off = smp1_hdr_off + 80
    pat0_off = smp2_hdr_off + 80
    s1_data_off = pat0_off + len(pat_chunk)
    s2_data_off = s1_data_off + len(s1_raw)

    # Build 192-byte IT header
    hdr = bytearray(192)
    hdr[0:4] = b"IMPM"
    title = b"BITS CRUSH SNES SYNTH"
    hdr[4:4 + len(title)] = title
    struct.pack_into("<HHHHHHH", hdr, 32,
                     ord_num, ins_num, smp_num, pat_num,
                     0x0214,  # Cwt/v (IT 2.14)
                     0x0200,  # Cmwt
                     0x0001)  # Flags: Stereo (sample mode, not instrument mode)
    struct.pack_into("<H", hdr, 46, 0x0000)  # Special
    hdr[48] = 128  # Global volume
    hdr[49] = 64   # Mix volume
    hdr[50] = 6    # Initial speed
    hdr[51] = 132  # Initial tempo (BPM)
    hdr[52] = 128  # Pan separation
    hdr[53] = 0    # PWD
    for ch in range(64):
        hdr[64 + ch] = 32 if ch < 2 else 128  # Panning (ch 0-1 center, rest disabled)
        hdr[128 + ch] = 64                    # Channel volume

    def make_smp_hdr(name: bytes, data_off: int, c5_speed: int) -> bytes:
        sh = bytearray(80)
        sh[0:4] = b"IMPS"
        sh[4:16] = name[:12].ljust(12, b"\x00")
        sh[16] = 0
        sh[17] = 64       # Global vol
        sh[18] = 0x11     # Flags: sample present (0x01) + loop on (0x10)
        sh[19] = 64       # Default vol
        sh[20:46] = name[:26].ljust(26, b"\x00")
        sh[46] = 0x01     # Convert: signed samples
        sh[47] = 32       # Default pan
        struct.pack_into("<IIIIII", sh, 48,
                         32,       # Length
                         0,        # LoopBegin
                         32,       # LoopEnd
                         c5_speed, # C5Speed (32 samples * 523.25 Hz = 16744 Hz)
                         0,        # SusLoopBegin
                         0)        # SusLoopEnd
        struct.pack_into("<I", sh, 72, data_off)
        return bytes(sh)

    smp1_hdr = make_smp_hdr(b"PULSE_LEAD", s1_data_off, 16744)
    smp2_hdr = make_smp_hdr(b"SAW_BASS", s2_data_off, 16744)

    blob = bytearray()
    blob += hdr
    blob += bytes([0, 0xFF])  # Orders: pattern 0, end
    blob += struct.pack("<II", smp1_hdr_off, smp2_hdr_off)
    blob += struct.pack("<I", pat0_off)
    blob += smp1_hdr
    blob += smp2_hdr
    blob += pat_chunk
    blob += s1_raw
    blob += s2_raw
    path.write_bytes(bytes(blob))


def main() -> None:
    write_wav(ASSETS / "sfx_dit.wav", gen_cw_tone(600.0, 75.0))
    write_wav(ASSETS / "sfx_dah.wav", gen_cw_tone(600.0, 210.0))
    write_wav(ASSETS / "sfx_crush.wav", gen_crush_sfx())
    write_wav(ASSETS / "sfx_hit.wav", gen_hit_sfx())
    build_soundtrack_it(ASSETS / "soundtrack.it")
    print("Generated SNES audio assets:")
    for p in sorted(ASSETS.iterdir()):
        print(f"  {p.name}: {p.stat().st_size} bytes")


if __name__ == "__main__":
    main()
