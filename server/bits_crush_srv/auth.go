package main

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strings"
	"sync"
	"time"
)

const (
	sessionCookieName = "bc_sid"
	authCacheTTL      = 30 * time.Second
)

type AuthUser struct {
	ID       uint32 `json:"id"`
	Username string `json:"username"`
	IsAdmin  bool   `json:"isAdmin"`
}

type authCacheEntry struct {
	user    AuthUser
	expires time.Time
}

// AuthClient bridges browser sessions on bitcrush.dingbat.app to the local C ch-authd daemon.
// It uses ch-authd's native Bearer mode over loopback and wraps the token in an HttpOnly cookie
// so browser JS never handles raw tokens and ch-authd requires zero changes.
type AuthClient struct {
	baseURL string
	http    *http.Client
	mu      sync.RWMutex
	cache   map[[32]byte]authCacheEntry
}

func NewAuthClient(baseURL string) *AuthClient {
	return &AuthClient{
		baseURL: strings.TrimRight(baseURL, "/"),
		http:    &http.Client{Timeout: 4 * time.Second},
		cache:   make(map[[32]byte]authCacheEntry),
	}
}

func (a *AuthClient) extractToken(r *http.Request) string {
	if c, err := r.Cookie(sessionCookieName); err == nil && c.Value != "" {
		return c.Value
	}
	if hdr := r.Header.Get("Authorization"); strings.HasPrefix(hdr, "Bearer ") {
		return strings.TrimSpace(hdr[7:])
	}
	return ""
}

func (a *AuthClient) cacheEvict(token string) {
	if token == "" {
		return
	}
	h := sha256.Sum256([]byte(token))
	a.mu.Lock()
	delete(a.cache, h)
	a.mu.Unlock()
}

// VerifyToken validates a ch-authd bearer token via GET /api/me (with a 30s RAM cache).
func (a *AuthClient) VerifyToken(ctx context.Context, token string) (*AuthUser, error) {
	if token == "" || a.baseURL == "" {
		return nil, errors.New("unauthenticated")
	}
	h := sha256.Sum256([]byte(token))
	now := time.Now()

	a.mu.RLock()
	if ent, ok := a.cache[h]; ok && now.Before(ent.expires) {
		u := ent.user
		a.mu.RUnlock()
		return &u, nil
	}
	a.mu.RUnlock()

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, a.baseURL+"/api/me", nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Authorization", "Bearer "+token)

	resp, err := a.http.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		a.cacheEvict(token)
		return nil, errors.New("unauthorized")
	}

	var payload struct {
		User AuthUser `json:"user"`
	}
	if err := json.NewDecoder(io.LimitReader(resp.Body, 8192)).Decode(&payload); err != nil {
		return nil, err
	}
	if payload.User.ID == 0 || payload.User.Username == "" {
		return nil, errors.New("invalid authd user payload")
	}

	a.mu.Lock()
	if len(a.cache) > 4096 {
		a.cache = make(map[[32]byte]authCacheEntry)
	}
	a.cache[h] = authCacheEntry{user: payload.User, expires: now.Add(authCacheTTL)}
	a.mu.Unlock()

	return &payload.User, nil
}

func (a *AuthClient) callAuthdJSON(ctx context.Context, path string, body any, bearer string) (int, []byte, error) {
	raw, err := json.Marshal(body)
	if err != nil {
		return 0, nil, err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, a.baseURL+path, bytes.NewReader(raw))
	if err != nil {
		return 0, nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	if bearer != "" {
		req.Header.Set("Authorization", "Bearer "+bearer)
	}
	resp, err := a.http.Do(req)
	if err != nil {
		return 0, nil, err
	}
	defer resp.Body.Close()
	respBody, err := io.ReadAll(io.LimitReader(resp.Body, 16384))
	return resp.StatusCode, respBody, err
}


// Reauthenticate verifies a user's password directly against ch-authd for step-up protected actions
// (such as destructive cloud save resets) and immediately revokes the ephemeral verification token.
func (a *AuthClient) Reauthenticate(ctx context.Context, username, password string) (int, []byte, error) {
	if username == "" || password == "" || a.baseURL == "" {
		return http.StatusUnauthorized, []byte(`{"error":"password required"}`), nil
	}
	payload := map[string]string{
		"username": username,
		"password": password,
		"client":   "native",
	}
	status, body, err := a.callAuthdJSON(ctx, "/api/login", payload, "")
	if err != nil {
		return 0, nil, err
	}
	if status == http.StatusOK {
		var loginResp struct {
			Token string `json:"token"`
		}
		if err := json.Unmarshal(body, &loginResp); err == nil && loginResp.Token != "" {
			_, _, _ = a.callAuthdJSON(ctx, "/api/logout", map[string]any{}, loginResp.Token)
		}
	}
	return status, body, nil
}

func setSessionCookie(w http.ResponseWriter, r *http.Request, token string) {
	isHTTPS := r.TLS != nil || strings.EqualFold(r.Header.Get("X-Forwarded-Proto"), "https")
	http.SetCookie(w, &http.Cookie{
		Name:     sessionCookieName,
		Value:    token,
		Path:     "/",
		HttpOnly: true,
		Secure:   isHTTPS,
		SameSite: http.SameSiteLaxMode,
		MaxAge:   30 * 24 * 3600,
	})
}

func clearSessionCookie(w http.ResponseWriter, r *http.Request) {
	isHTTPS := r.TLS != nil || strings.EqualFold(r.Header.Get("X-Forwarded-Proto"), "https")
	http.SetCookie(w, &http.Cookie{
		Name:     sessionCookieName,
		Value:    "",
		Path:     "/",
		HttpOnly: true,
		Secure:   isHTTPS,
		SameSite: http.SameSiteLaxMode,
		MaxAge:   -1,
	})
}

func (s *Server) currentUser(r *http.Request) (*AuthUser, string) {
	tok := s.auth.extractToken(r)
	if tok == "" {
		return nil, ""
	}
	u, err := s.auth.VerifyToken(r.Context(), tok)
	if err != nil {
		return nil, ""
	}
	return u, tok
}

func (s *Server) handleAuthMe(w http.ResponseWriter, r *http.Request) {
	u, _ := s.currentUser(r)
	if u == nil {
		writeJSON(w, http.StatusOK, map[string]any{"authenticated": false, "user": nil})
		return
	}
	if s.store != nil {
		s.store.TouchUsername(u.ID, u.Username)
	}
	out := *u
	out.IsAdmin = isAdminUser(u)
	writeJSON(w, http.StatusOK, map[string]any{"authenticated": true, "user": out})
}

func (s *Server) handleAuthRegister(w http.ResponseWriter, r *http.Request) {
	if !s.allowBucket("auth_register", clientIP(r), 15) {
		writeJSON(w, http.StatusTooManyRequests, map[string]string{"error": "rate limit exceeded"})
		return
	}
	var req struct {
		Username string `json:"username"`
		Password string `json:"password"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid payload"})
		return
	}
	payload := map[string]string{
		"username": strings.TrimSpace(req.Username),
		"password": req.Password,
		"client":   "native",
	}
	status, body, err := s.auth.callAuthdJSON(r.Context(), "/api/register", payload, "")
	if err != nil {
		writeJSON(w, http.StatusBadGateway, map[string]string{"error": "auth server unavailable"})
		return
	}
	if status < 200 || status >= 300 {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(status)
		_, _ = w.Write(body)
		return
	}

	// Auto-login immediately after registration so the browser gets its HttpOnly session cookie
	lStatus, lBody, err := s.auth.callAuthdJSON(r.Context(), "/api/login", payload, "")
	if err != nil || lStatus != http.StatusOK {
		writeJSON(w, http.StatusCreated, map[string]any{"ok": true, "authenticated": false})
		return
	}
	var loginResp struct {
		Token string   `json:"token"`
		User  AuthUser `json:"user"`
	}
	_ = json.Unmarshal(lBody, &loginResp)
	if loginResp.Token != "" {
		setSessionCookie(w, r, loginResp.Token)
		if loginResp.User.ID == 0 {
			if u, err := s.auth.VerifyToken(r.Context(), loginResp.Token); err == nil && u != nil {
				loginResp.User = *u
			}
		}
	}
	if s.store != nil && loginResp.User.ID > 0 {
		s.store.TouchUsername(loginResp.User.ID, loginResp.User.Username)
	}
	writeJSON(w, http.StatusCreated, map[string]any{
		"ok":            true,
		"authenticated": loginResp.Token != "",
		"user":          loginResp.User,
	})
}

func (s *Server) handleAuthLogin(w http.ResponseWriter, r *http.Request) {
	if !s.allowBucket("auth_login", clientIP(r), 30) {
		writeJSON(w, http.StatusTooManyRequests, map[string]string{"error": "rate limit exceeded"})
		return
	}
	var req struct {
		Username string `json:"username"`
		Password string `json:"password"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid payload"})
		return
	}
	payload := map[string]string{
		"username": strings.TrimSpace(req.Username),
		"password": req.Password,
		"client":   "native",
	}
	status, body, err := s.auth.callAuthdJSON(r.Context(), "/api/login", payload, "")
	if err != nil {
		writeJSON(w, http.StatusBadGateway, map[string]string{"error": "auth server unavailable"})
		return
	}
	if status != http.StatusOK {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(status)
		_, _ = w.Write(body)
		return
	}
	var loginResp struct {
		Token string   `json:"token"`
		User  AuthUser `json:"user"`
	}
	if err := json.Unmarshal(body, &loginResp); err != nil || loginResp.Token == "" {
		writeJSON(w, http.StatusBadGateway, map[string]string{"error": "unexpected auth server response"})
		return
	}
	setSessionCookie(w, r, loginResp.Token)
	if loginResp.User.ID == 0 {
		if u, err := s.auth.VerifyToken(r.Context(), loginResp.Token); err == nil && u != nil {
			loginResp.User = *u
		}
	}
	if s.store != nil && loginResp.User.ID > 0 {
		s.store.TouchUsername(loginResp.User.ID, loginResp.User.Username)
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":            true,
		"authenticated": true,
		"user":          loginResp.User,
	})
}

func (s *Server) handleAuthLogout(w http.ResponseWriter, r *http.Request) {
	tok := s.auth.extractToken(r)
	if tok != "" {
		_, _, _ = s.auth.callAuthdJSON(r.Context(), "/api/logout", map[string]any{}, tok)
		s.auth.cacheEvict(tok)
	}
	clearSessionCookie(w, r)
	writeJSON(w, http.StatusOK, map[string]any{"ok": true})
}
