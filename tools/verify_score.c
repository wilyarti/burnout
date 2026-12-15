/* BURNOUT: Deterministic replay verifier for leaderboard submissions (Issue #58).
 * Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
 *
 * Links directly against the real C99 core (core/machine.c + core/isa*.c).
 * Zero heap allocation, flat C99, -Wall -Wextra -Wpedantic.
 *
 * Usage:
 *   tools/verify_score --level <id> --cycles <c> --size <s> --replay <base64>
 *
 * Replay binary layout (little-endian):
 *   byte 0: 'B' (0x42)
 *   byte 1: version (1)
 *   byte 2: kind (0 = main puzzle)
 *   byte 3: flags (0)
 *   bytes 4..5: u16 level_id
 *   bytes 6..7: u16 nwords (1..32)
 *   bytes 8..8+4*nwords-1: u32 RV32I machine words
 */
#include "../core/machine.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#define MAX_REPLAY_BYTES 512u

static int b64_val(unsigned char c) {
    if (c >= 'A' && c <= 'Z') return (int)(c - 'A');
    if (c >= 'a' && c <= 'z') return (int)(c - 'a') + 26;
    if (c >= '0' && c <= '9') return (int)(c - '0') + 52;
    if (c == '+' || c == '-') return 62;
    if (c == '/' || c == '_') return 63;
    return -1;
}

static int b64_decode(const char *in, u8 *out, u32 cap, u32 *out_len) {
    u32 n = 0;
    u32 acc = 0;
    int bits = 0;
    for (const char *p = in; *p; ++p) {
        unsigned char c = (unsigned char)*p;
        if (c == '=' || c == '\r' || c == '\n' || c == ' ' || c == '\t') continue;
        int v = b64_val(c);
        if (v < 0) return 0;
        acc = (acc << 6) | (u32)v;
        bits += 6;
        if (bits >= 8) {
            bits -= 8;
            if (n >= cap) return 0;
            out[n++] = (u8)((acc >> bits) & 0xFFu);
        }
    }
    *out_len = n;
    return 1;
}

static u16 rd_u16(const u8 *p) {
    return (u16)((u16)p[0] | ((u16)p[1] << 8));
}

static u32 rd_u32(const u8 *p) {
    return (u32)p[0] | ((u32)p[1] << 8) | ((u32)p[2] << 16) | ((u32)p[3] << 24);
}

static int parse_u32_strict(const char *s, u32 *out) {
    if (!s || !*s) return 0;
    char *end = NULL;
    unsigned long v = strtoul(s, &end, 10);
    if (!end || *end != '\0' || v > 0xFFFFFFFFul) return 0;
    *out = (u32)v;
    return 1;
}

int main(int argc, char **argv) {
    const char *level_s = NULL;
    const char *cycles_s = NULL;
    const char *size_s = NULL;
    const char *replay_s = NULL;

    for (int i = 1; i < argc; ++i) {
        if (strcmp(argv[i], "--level") == 0 && i + 1 < argc) level_s = argv[++i];
        else if (strcmp(argv[i], "--cycles") == 0 && i + 1 < argc) cycles_s = argv[++i];
        else if (strcmp(argv[i], "--size") == 0 && i + 1 < argc) size_s = argv[++i];
        else if (strcmp(argv[i], "--replay") == 0 && i + 1 < argc) replay_s = argv[++i];
        else {
            fprintf(stderr, "FAIL unknown arg: %s\n", argv[i]);
            return 2;
        }
    }

    u32 want_level = 0, want_cycles = 0, want_size = 0;
    if (!parse_u32_strict(level_s, &want_level) ||
        !parse_u32_strict(cycles_s, &want_cycles) ||
        !parse_u32_strict(size_s, &want_size) ||
        !replay_s || !*replay_s) {
        fprintf(stderr, "FAIL missing or invalid arguments\n");
        return 2;
    }

    u8 raw[MAX_REPLAY_BYTES];
    u32 raw_len = 0;
    if (!b64_decode(replay_s, raw, MAX_REPLAY_BYTES, &raw_len)) {
        fprintf(stderr, "FAIL invalid base64\n");
        return 1;
    }
    if (raw_len < 8u) {
        fprintf(stderr, "FAIL truncated header\n");
        return 1;
    }
    if (raw[0] != 'B' || raw[1] != 1u || raw[2] != 0u) {
        fprintf(stderr, "FAIL unsupported replay header\n");
        return 1;
    }

    u32 rep_level = (u32)rd_u16(raw + 4);
    u32 nwords    = (u32)rd_u16(raw + 6);
    if (rep_level != want_level) {
        fprintf(stderr, "FAIL level mismatch (replay=%u claimed=%u)\n", rep_level, want_level);
        return 1;
    }
    if (nwords == 0u || nwords > 32u) {
        fprintf(stderr, "FAIL invalid word count %u\n", nwords);
        return 1;
    }
    if (raw_len != 8u + nwords * 4u) {
        fprintf(stderr, "FAIL truncated payload (got=%u want=%u)\n", raw_len, 8u + nwords * 4u);
        return 1;
    }

    u32 words[32];
    for (u32 i = 0; i < nwords; ++i) words[i] = rd_u32(raw + 8u + i * 4u);

    u32 got_cycles = 0, got_size = 0;
    if (!verify_replay_words(rep_level, words, nwords, &got_cycles, &got_size)) {
        fprintf(stderr, "FAIL replay did not solve level %u\n", rep_level);
        return 1;
    }
    if (got_cycles != want_cycles || got_size != want_size) {
        fprintf(stderr, "FAIL score mismatch (got cycles=%u size=%u, claimed cycles=%u size=%u)\n",
                got_cycles, got_size, want_cycles, want_size);
        return 1;
    }

    printf("OK level=%u cycles=%u size=%u\n", rep_level, got_cycles, got_size);
    return 0;
}
