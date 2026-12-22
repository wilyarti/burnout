#!/usr/bin/env python3
"""
Generate SNES Bits Crush assets:
  1. assets/sfx_dit.wav   (600 Hz CW dit, 75 ms, 16 kHz mono 16-bit PCM)
  2. assets/sfx_dah.wav   (600 Hz CW dah, 210 ms, 16 kHz mono 16-bit PCM)
  3. assets/sfx_crush.wav (ascending arcade crush chime, 180 ms)
  4. assets/sfx_hit.wav   (retro shield hit crunch, 180 ms)
  5. assets/sfx.it        (Impulse Tracker SFX bank with DIT/DAH/CRUSH/HIT for smconv -f)
  6. assets/soundtrack.it (Impulse Tracker chiptune for PVSnesLib smconv)
"""
import math
import struct
import wave
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "assets"
ASSETS.mkdir(parents=True, exist_ok=True)

SR = 16000


def samples_to_pcm16(samples: list[float]) -> bytes:
    frames = bytearray()
    for s in samples:
        v = max(-32767, min(32767, int(round(s * 30000.0))))
        frames += struct.pack("<h", v)
    return bytes(frames)


def write_wav(path: Path, samples: list[float], sample_rate: int = SR) -> None:
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        wf.writeframes(samples_to_pcm16(samples))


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
    for f in notes:
        for i in range(seg):
            env = (1.0 - i / seg) * 0.75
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
            v = 96 if ph < 0.25 else -96
        else:
            v = int(round((1.0 - 2.0 * ph) * 100))
        buf.append(v & 0xFF)
    return bytes(buf)


def build_sfx_it(path: Path, sfx_list: list[tuple[bytes, list[float]]]) -> None:
    """
    Build an Impulse Tracker (.it) effects bank for PVSnesLib smconv -f.
    Contains one-shot 16-bit signed 16 kHz samples (0: DIT, 1: DAH, 2: CRUSH, 3: HIT).
    """
    # 1 dummy pattern referencing each sample once so smconv includes all of them
    pat_data = bytearray()
    for idx in range(len(sfx_list)):
        pat_data += bytes([0x81, 0x07, 60, idx + 1, 64, 0x00])
    for _ in range(32 - len(sfx_list)):
        pat_data.append(0x00)
    pat_chunk = struct.pack("<HH4s", len(pat_data), 32, b"\x00\x00\x00\x00") + bytes(pat_data)

    raw_samples = [samples_to_pcm16(s) for _, s in sfx_list]
    ord_num = 2
    ins_num = 0
    smp_num = len(sfx_list)
    pat_num = 1

    header_size = 192
    orders_off = header_size
    smp_ptrs_off = orders_off + ord_num
    pat_ptrs_off = smp_ptrs_off + smp_num * 4
    smp_hdrs_off = pat_ptrs_off + pat_num * 4
    pat0_off = smp_hdrs_off + smp_num * 80

    cur_off = pat0_off + len(pat_chunk)
    data_offs = []
    for raw in raw_samples:
        data_offs.append(cur_off)
        cur_off += len(raw)

    hdr = bytearray(192)
    hdr[0:4] = b"IMPM"
    title = b"BITS CRUSH SFX BANK"
    hdr[4:4 + len(title)] = title
    struct.pack_into("<HHHHHHH", hdr, 32,
                     ord_num, ins_num, smp_num, pat_num,
                     0x0214, 0x0200, 0x0001)
    struct.pack_into("<H", hdr, 46, 0x0000)
    hdr[48] = 128
    hdr[49] = 64
    hdr[50] = 6
    hdr[51] = 125
    hdr[52] = 128
    hdr[53] = 0
    for ch in range(64):
        hdr[64 + ch] = 32 if ch == 0 else 128
        hdr[128 + ch] = 64

    smp_hdrs = bytearray()
    for (name, samples), doff in zip(sfx_list, data_offs):
        sh = bytearray(80)
        sh[0:4] = b"IMPS"
        sh[4:16] = name[:12].ljust(12, b"\x00")
        sh[16] = 0
        sh[17] = 64
        sh[18] = 0x03  # Sample present (0x01) + 16-bit (0x02), no loop
        sh[19] = 64
        sh[20:46] = name[:26].ljust(26, b"\x00")
        sh[46] = 0x01  # Signed PCM
        sh[47] = 32
        struct.pack_into("<IIIIII", sh, 48,
                         len(samples),  # Length in samples (not bytes)
                         0, 0,
                         SR,            # C5Speed = 16000 Hz
                         0, 0)
        struct.pack_into("<I", sh, 72, doff)
        smp_hdrs += sh

    blob = bytearray()
    blob += hdr
    blob += bytes([0, 0xFF])
    for i in range(smp_num):
        blob += struct.pack("<I", smp_hdrs_off + i * 80)
    blob += struct.pack("<I", pat0_off)
    blob += smp_hdrs
    blob += pat_chunk
    for raw in raw_samples:
        blob += raw
    path.write_bytes(bytes(blob))


def build_soundtrack_it(path: Path) -> None:
    """
    Build a minimal, strictly valid Impulse Tracker (.it) file with 2 looped synth
    samples (Lead + Bass) and 1 64-row looping arcade pattern modeled on Bits Crush.
    """
    lead_seq = [
        60, 0, 64, 0, 67, 0, 64, 62, 60, 0, 57, 0, 60, 0, 64, 0,
        60, 0, 64, 0, 65, 0, 64, 60, 57, 0, 60, 0, 65, 0, 64, 0,
        67, 0, 64, 0, 60, 0, 64, 67, 72, 0, 67, 0, 64, 0, 60, 0,
        67, 0, 69, 0, 67, 0, 64, 62, 62, 0, 64, 0, 67, 0, 0,  0,
    ]
    bass_roots = [45, 41, 48, 43]  # A-3, F-3, C-4, G-3

    pat_data = bytearray()
    for row in range(64):
        ln = lead_seq[row]
        if ln:
            pat_data += bytes([0x81, 0x07, ln, 1, 44])
        if row % 4 == 0:
            bn = bass_roots[(row // 16) % 4] + (12 if (row % 8 == 4) else 0)
            pat_data += bytes([0x82, 0x07, bn, 2, 48])
        pat_data.append(0x00)

    pat_chunk = struct.pack("<HH4s", len(pat_data), 64, b"\x00\x00\x00\x00") + bytes(pat_data)

    s1_raw = make_it_sample_data("lead")
    s2_raw = make_it_sample_data("bass")

    ord_num = 2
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

    hdr = bytearray(192)
    hdr[0:4] = b"IMPM"
    title = b"BITS CRUSH SNES SYNTH"
    hdr[4:4 + len(title)] = title
    struct.pack_into("<HHHHHHH", hdr, 32,
                     ord_num, ins_num, smp_num, pat_num,
                     0x0214, 0x0200, 0x0001)
    struct.pack_into("<H", hdr, 46, 0x0000)
    hdr[48] = 128
    hdr[49] = 64
    hdr[50] = 6
    hdr[51] = 132
    hdr[52] = 128
    hdr[53] = 0
    for ch in range(64):
        hdr[64 + ch] = 32 if ch < 2 else 128
        hdr[128 + ch] = 64

    def make_smp_hdr(name: bytes, data_off: int, c5_speed: int) -> bytes:
        sh = bytearray(80)
        sh[0:4] = b"IMPS"
        sh[4:16] = name[:12].ljust(12, b"\x00")
        sh[16] = 0
        sh[17] = 64
        sh[18] = 0x11
        sh[19] = 64
        sh[20:46] = name[:26].ljust(26, b"\x00")
        sh[46] = 0x01
        sh[47] = 32
        struct.pack_into("<IIIIII", sh, 48,
                         32, 0, 32, c5_speed, 0, 0)
        struct.pack_into("<I", sh, 72, data_off)
        return bytes(sh)

    smp1_hdr = make_smp_hdr(b"PULSE_LEAD", s1_data_off, 16744)
    smp2_hdr = make_smp_hdr(b"SAW_BASS", s2_data_off, 16744)

    blob = bytearray()
    blob += hdr
    blob += bytes([0, 0xFF])
    blob += struct.pack("<II", smp1_hdr_off, smp2_hdr_off)
    blob += struct.pack("<I", pat0_off)
    blob += smp1_hdr
    blob += smp2_hdr
    blob += pat_chunk
    blob += s1_raw
    blob += s2_raw
    path.write_bytes(bytes(blob))


def main() -> None:
    dit = gen_cw_tone(600.0, 75.0)
    dah = gen_cw_tone(600.0, 210.0)
    crush = gen_crush_sfx()
    hit = gen_hit_sfx()

    write_wav(ASSETS / "sfx_dit.wav", dit)
    write_wav(ASSETS / "sfx_dah.wav", dah)
    write_wav(ASSETS / "sfx_crush.wav", crush)
    write_wav(ASSETS / "sfx_hit.wav", hit)

    build_sfx_it(ASSETS / "sfx.it", [
        (b"SFX_DIT", dit),
        (b"SFX_DAH", dah),
        (b"SFX_CRUSH", crush),
        (b"SFX_HIT", hit),
    ])
    build_soundtrack_it(ASSETS / "soundtrack.it")
    print("Generated SNES audio assets:")
    for p in sorted(ASSETS.iterdir()):
        print(f"  {p.name}: {p.stat().st_size} bytes")


if __name__ == "__main__":
    main()
