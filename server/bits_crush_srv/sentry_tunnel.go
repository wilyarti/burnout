// BURNOUT: Same-Origin Sentry Envelope Tunnel (/api/sentry-tunnel).
// Bypasses browser CORS & Enhanced Tracking Protection / ad-blocker blocks
// by forwarding envelopes strictly to our pinned Sentry project DSN.
// Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause

package main

import (
	"bytes"
	"io"
	"net/http"
	"time"
)

const (
	sentryUpstreamEnvelopeURL = "https://o813514.ingest.us.sentry.io/api/4512701539090432/envelope/?sentry_key=6b4558d280bfc27cb12f16f419643d55&sentry_version=7"
	sentryMaxEnvelopeBytes    = 4 << 20 // 4 MiB cap (screenshot + game_state.json)
)

var sentryTunnelClient = &http.Client{Timeout: 12 * time.Second}

func (s *Server) handleSentryTunnel(w http.ResponseWriter, r *http.Request) {
	if r.Body == nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "empty body"})
		return
	}
	defer r.Body.Close()

	body, err := io.ReadAll(io.LimitReader(r.Body, sentryMaxEnvelopeBytes+1))
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "failed to read envelope"})
		return
	}
	if len(body) == 0 {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "empty envelope"})
		return
	}
	if len(body) > sentryMaxEnvelopeBytes {
		writeJSON(w, http.StatusRequestEntityTooLarge, map[string]string{"error": "envelope too large"})
		return
	}

	req, err := http.NewRequestWithContext(r.Context(), http.MethodPost, sentryUpstreamEnvelopeURL, bytes.NewReader(body))
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to build upstream request"})
		return
	}
	req.Header.Set("Content-Type", "application/x-sentry-envelope")
	if ua := r.Header.Get("User-Agent"); ua != "" {
		req.Header.Set("User-Agent", ua)
	}

	resp, err := sentryTunnelClient.Do(req)
	if err != nil {
		writeJSON(w, http.StatusBadGateway, map[string]string{"error": "sentry upstream unreachable"})
		return
	}
	defer resp.Body.Close()

	respBody, _ := io.ReadAll(io.LimitReader(resp.Body, 64<<10))
	if ct := resp.Header.Get("Content-Type"); ct != "" {
		w.Header().Set("Content-Type", ct)
	} else {
		w.Header().Set("Content-Type", "application/json")
	}
	w.WriteHeader(resp.StatusCode)
	_, _ = w.Write(respBody)
}
