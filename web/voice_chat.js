// Mutual-Consent WebRTC Voice Chat for Bits Crush Online Multiplayer.
// Automatic centered popup appears AFTER joining a room with another player.
// Strict gate: zero microphone access and zero WebRTC signaling until BOTH signed-in
// (radio.dingbat.app / ch-authd) players explicitly confirm.
// Strict CSP compliant (zero innerHTML, zero inline styles).
// Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause

const RTC_CONFIG = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

export function createVoiceChatController({ sendSignal, onStatusChange } = {}) {
  let myId = '';
  let myAuthenticated = false;
  let roomCode = '';
  let roomVoiceEnabled = false;
  let roomPlayers = [];
  let dismissedKey = '';
  let localAllowed = false;
  let voiceActive = false;
  let muted = false;

  let localStream = null;
  let micPromise = null;
  const peers = new Map(); // peerId -> { pc, audioEl, name, pendingIce: [] }

  const $ = (id) => document.getElementById(id);

  function notify(msg, isError = false) {
    if (typeof onStatusChange === 'function') onStatusChange(msg, isError);
  }

  function send(payload) {
    if (typeof sendSignal === 'function') sendSignal(payload);
  }

  function getAuthPlayers() {
    return (roomPlayers || []).filter((p) => p && p.authenticated);
  }

  function renderUI() {
    const promptEl = $('bcx-voice-prompt');
    const promptTitle = $('bcx-voice-prompt-title');
    const promptText = $('bcx-voice-prompt-text');
    const allowBtn = $('bcx-voice-allow-btn');
    const signinLink = $('bcx-voice-signin-link');
    const barEl = $('bcx-voice-bar');
    const barLabel = $('bcx-voice-bar-label');
    const muteBtn = $('bcx-voice-mute-btn');
    const endBtn = $('bcx-voice-end-btn');

    const totalPlayers = (roomPlayers || []).length;
    const authPlayers = getAuthPlayers();
    const bothAuthed = Boolean(roomCode && myAuthenticated && authPlayers.length >= 2);
    const otherAsking = authPlayers.find((p) => p.id !== myId && p.voice_allowed);

    // Popup triggers automatically AFTER a second player joins the room (2+ players present)
    let promptState = '';
    if (roomCode && roomVoiceEnabled && totalPlayers >= 2 && !localAllowed && !voiceActive) {
      if (bothAuthed) {
        promptState = otherAsking ? `${roomCode}:invite` : `${roomCode}:ready`;
      } else if (!myAuthenticated) {
        promptState = `${roomCode}:signin`;
      }
    }

    const shouldShowPrompt = Boolean(promptState && dismissedKey !== promptState && dismissedKey !== `${roomCode}:invite`);
    if (promptEl) {
      promptEl.hidden = !shouldShowPrompt;
      if (shouldShowPrompt) {
        if (bothAuthed) {
          if (promptTitle) promptTitle.textContent = otherAsking ? '🎙️ Voice Chat Invite' : '🎙️ Voice Chat Available';
          if (promptText) {
            promptText.textContent = otherAsking
              ? `${otherAsking.name} wants to enable voice chat. Allow? Your mic stays off until you confirm.`
              : 'Voice chat is available for this room. Allow voice chat? Neither mic turns on until both players confirm.';
          }
          if (allowBtn) allowBtn.hidden = false;
          if (signinLink) signinLink.hidden = true;
        } else {
          if (promptTitle) promptTitle.textContent = '🎙️ Voice Chat Available';
          if (promptText) {
            promptText.textContent = 'Sign in with your radio.dingbat.app account to enable mutual-consent voice chat in this room.';
          }
          if (allowBtn) allowBtn.hidden = true;
          if (signinLink) {
            const next = encodeURIComponent(window.location.pathname + window.location.search);
            signinLink.href = `account.html?next=${next}`;
            signinLink.hidden = false;
          }
        }
      }
    }

    // Floating active/waiting voice bar
    if (barEl) {
      if (voiceActive) {
        barEl.hidden = false;
        barEl.classList.add('is-live');
        const names = Array.from(peers.values()).map((p) => p.name).filter(Boolean);
        if (barLabel) {
          barLabel.textContent = muted
            ? `🔇 Muted · ${names.join(', ') || 'Voice Live'}`
            : `🎙️ Voice Live · ${names.join(', ') || 'Connected'}`;
        }
        if (muteBtn) {
          muteBtn.hidden = false;
          muteBtn.textContent = muted ? '🎙️ Unmute' : '🔇 Mute';
        }
        if (endBtn) endBtn.textContent = '✕ End';
      } else if (localAllowed && bothAuthed) {
        barEl.hidden = false;
        barEl.classList.remove('is-live');
        if (barLabel) barLabel.textContent = '🎙️ Waiting for other player to allow voice…';
        if (muteBtn) muteBtn.hidden = true;
        if (endBtn) endBtn.textContent = 'Cancel';
      } else {
        barEl.hidden = true;
        barEl.classList.remove('is-live');
      }
    }
  }

  async function ensureMicrophone() {
    if (localStream) return localStream;
    if (micPromise) return micPromise;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('Browser does not support microphone audio.');
    }
    micPromise = navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
      video: false,
    }).then((stream) => {
      localStream = stream;
      for (const track of localStream.getAudioTracks()) {
        track.enabled = !muted;
      }
      return stream;
    }).finally(() => {
      micPromise = null;
    });
    return micPromise;
  }

  function closePeer(peerId) {
    const entry = peers.get(peerId);
    if (!entry) return;
    try { entry.pc.onicecandidate = null; entry.pc.ontrack = null; entry.pc.close(); } catch {}
    if (entry.audioEl) {
      try { entry.audioEl.srcObject = null; entry.audioEl.remove(); } catch {}
    }
    peers.delete(peerId);
  }

  function teardownMedia() {
    voiceActive = false;
    for (const peerId of Array.from(peers.keys())) {
      closePeer(peerId);
    }
    if (localStream) {
      for (const track of localStream.getTracks()) {
        try { track.stop(); } catch {}
      }
      localStream = null;
    }
    muted = false;
  }

  function ensurePeerConnection(peerId, peerName) {
    let entry = peers.get(peerId);
    if (entry) return entry;

    const pc = new RTCPeerConnection(RTC_CONFIG);
    const audioEl = document.createElement('audio');
    audioEl.autoplay = true;
    audioEl.playsInline = true;
    audioEl.hidden = true;
    document.body.appendChild(audioEl);

    entry = { pc, audioEl, name: peerName || 'Player', pendingIce: [] };
    peers.set(peerId, entry);

    if (localStream) {
      for (const track of localStream.getTracks()) {
        pc.addTrack(track, localStream);
      }
    }

    pc.onicecandidate = (ev) => {
      if (ev.candidate && voiceActive && localAllowed) {
        send({ type: 'voice_signal', to: peerId, signal: { candidate: ev.candidate } });
      }
    };

    pc.ontrack = (ev) => {
      if (ev.streams && ev.streams[0]) {
        entry.audioEl.srcObject = ev.streams[0];
        entry.audioEl.play().catch(() => {});
      }
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        closePeer(peerId);
        renderUI();
      }
    };

    return entry;
  }

  async function syncActivePeers(consentedPeers) {
    const others = (consentedPeers || []).filter((p) => p && p.id && p.id !== myId);
    const iAmConsented = (consentedPeers || []).some((p) => p && p.id === myId);

    if (!iAmConsented || others.length === 0) {
      teardownMedia();
      renderUI();
      return;
    }

    try {
      await ensureMicrophone();
    } catch (err) {
      teardownMedia();
      localAllowed = false;
      dismissedKey = `${roomCode}:invite`;
      send({ type: 'voice_consent', allow: false });
      const reason = err && err.name ? `${err.name}: ${err.message || ''}` : 'Microphone access denied';
      notify(`Voice unavailable (${reason.trim()})`, true);
      renderUI();
      return;
    }

    voiceActive = true;
    const activeIds = new Set(others.map((p) => p.id));
    for (const existingId of Array.from(peers.keys())) {
      if (!activeIds.has(existingId)) closePeer(existingId);
    }

    for (const peer of others) {
      const existed = peers.has(peer.id);
      const entry = ensurePeerConnection(peer.id, peer.name);
      if (!existed && myId < peer.id) {
        try {
          const offer = await entry.pc.createOffer();
          await entry.pc.setLocalDescription(offer);
          send({ type: 'voice_signal', to: peer.id, signal: { sdp: entry.pc.localDescription } });
        } catch {}
      }
    }
    renderUI();
  }

  async function handleVoiceSignal(msg) {
    if (!localAllowed || !voiceActive) return;
    const fromId = msg.from || '';
    const fromName = msg.from_name || 'Player';
    const sig = msg.signal;
    if (!fromId || !sig) return;

    try {
      await ensureMicrophone();
      const entry = ensurePeerConnection(fromId, fromName);
      if (sig.sdp) {
        const desc = new RTCSessionDescription(sig.sdp);
        await entry.pc.setRemoteDescription(desc);
        for (const cand of entry.pendingIce) {
          await entry.pc.addIceCandidate(cand).catch(() => {});
        }
        entry.pendingIce.length = 0;
        if (desc.type === 'offer') {
          const answer = await entry.pc.createAnswer();
          await entry.pc.setLocalDescription(answer);
          send({ type: 'voice_signal', to: fromId, signal: { sdp: entry.pc.localDescription } });
        }
      } else if (sig.candidate) {
        const cand = new RTCIceCandidate(sig.candidate);
        if (entry.pc.remoteDescription) {
          await entry.pc.addIceCandidate(cand).catch(() => {});
        } else {
          entry.pendingIce.push(cand);
        }
      }
      renderUI();
    } catch {}
  }

  async function allowVoice() {
    if (!roomCode || !myAuthenticated) return;
    const otherAsking = getAuthPlayers().some((p) => p.id !== myId && p.voice_allowed);
    if (otherAsking) {
      // Other player already confirmed: request mic inside the click user-gesture (required by Chrome)
      const btn = $('bcx-voice-allow-btn');
      if (btn) btn.disabled = true;
      try {
        await ensureMicrophone();
      } catch (err) {
        dismissedKey = `${roomCode}:invite`;
        localAllowed = false;
        const reason = err && err.name ? `${err.name}: ${err.message || ''}` : 'Microphone permission denied';
        notify(`Voice unavailable (${reason.trim()})`, true);
        renderUI();
        return;
      } finally {
        if (btn) btn.disabled = false;
      }
    }
    localAllowed = true;
    send({ type: 'voice_consent', allow: true });
    renderUI();
  }

  function declineOrEndVoice() {
    const authPlayers = getAuthPlayers();
    const otherAsking = authPlayers.find((p) => p.id !== myId && p.voice_allowed);
    if (!myAuthenticated) dismissedKey = `${roomCode}:signin`;
    else dismissedKey = otherAsking ? `${roomCode}:invite` : `${roomCode}:ready`;

    const wasActiveOrAllowed = localAllowed || voiceActive;
    localAllowed = false;
    teardownMedia();
    if (roomCode && myAuthenticated && (wasActiveOrAllowed || otherAsking)) {
      send({ type: 'voice_consent', allow: false });
    }
    renderUI();
  }

  function toggleMute() {
    if (!voiceActive || !localStream) return;
    muted = !muted;
    for (const track of localStream.getAudioTracks()) {
      track.enabled = !muted;
    }
    renderUI();
  }

  function wireUI() {
    $('bcx-voice-allow-btn')?.addEventListener('click', allowVoice);
    $('bcx-voice-decline-btn')?.addEventListener('click', declineOrEndVoice);
    $('bcx-voice-mute-btn')?.addEventListener('click', toggleMute);
    $('bcx-voice-end-btn')?.addEventListener('click', declineOrEndVoice);
  }

  return {
    wireUI,
    onWelcome(playerId, authenticated) {
      myId = playerId || '';
      myAuthenticated = Boolean(authenticated);
      renderUI();
    },
    onRoomState(room) {
      const nextCode = room ? (room.code || '') : '';
      if (nextCode !== roomCode) {
        teardownMedia();
        localAllowed = false;
        dismissedKey = '';
        roomCode = nextCode;
      }
      roomVoiceEnabled = Boolean(room && room.voice_enabled);
      roomPlayers = (room && Array.isArray(room.players)) ? room.players : [];
      const me = roomPlayers.find((p) => p.id === myId);
      if (me) {
        myAuthenticated = Boolean(me.authenticated);
        localAllowed = Boolean(me.voice_allowed);
      } else {
        localAllowed = false;
        teardownMedia();
      }
      renderUI();
    },
    onVoiceStatus(msg) {
      if (msg && msg.active && Array.isArray(msg.peers)) {
        syncActivePeers(msg.peers);
      } else {
        teardownMedia();
        renderUI();
      }
    },
    onVoiceSignal(msg) {
      handleVoiceSignal(msg);
    },
    reset() {
      roomCode = '';
      roomPlayers = [];
      localAllowed = false;
      dismissedKey = '';
      teardownMedia();
      renderUI();
    },
  };
}
