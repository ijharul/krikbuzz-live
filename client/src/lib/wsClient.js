/**
 * Auto-reconnecting WebSocket client with monotonic sequence tracking & deduplication.
 * Status values: 'connecting' | 'live' | 'replaying' | 'reconnecting' | 'offline'
 */
export function createMatchWsClient({
  matchId,
  initialSeq = 0,
  onStatus,
  onMessage,
  onReplayComplete,
  onTelemetry
}) {
  let ws = null;
  let lastSeq = Number(initialSeq) || 0;
  let lastLatencyMs = null;
  let hasConnectedOnce = false;
  let stopped = false;
  let simulatingDisconnect = false;
  let attempt = 0;
  let reconnectTimer = null;
  let simulatedReconnectTimer = null;
  let status = 'connecting';
  let seenSeqs = new Set();

  function setStatus(next) {
    if (status === next) return;
    status = next;
    onStatus?.(next, { lastSeq });
  }

  function clearReconnectTimer() {
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
  }

  function clearSimulatedReconnectTimer() {
    if (simulatedReconnectTimer) {
      clearTimeout(simulatedReconnectTimer);
      simulatedReconnectTimer = null;
    }
  }

  function buildUrl() {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const host = window.location.host;
    const params = new URLSearchParams({ matchId });
    // Omit `since` on very first fresh load (lastSeq === 0) so server sends instant `snapshot`
    if (lastSeq > 0) {
      params.set('since', String(lastSeq));
    }
    return `${proto}//${host}/ws?${params.toString()}`;
  }

  function scheduleReconnect() {
    if (stopped || simulatingDisconnect) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setStatus('offline');
      return;
    }
    clearReconnectTimer();
    const base = Math.min(1000 * Math.pow(2, attempt), 15000);
    const jitter = Math.floor(Math.random() * 450);
    attempt += 1;
    setStatus('reconnecting');
    reconnectTimer = setTimeout(() => {
      openSocket();
    }, base + jitter);
  }

  function handleMessage(event) {
    let payload;
    try {
      payload = JSON.parse(event.data);
    } catch {
      return;
    }

    if (!payload || typeof payload !== 'object') return;

    if (payload.type === 'snapshot') {
      const snapSeq = Number(payload.lastSeq ?? payload.snapshot?.lastSeq ?? 0);
      // If match reset to a lower seq, wipe seen set cleanly
      if (snapSeq < lastSeq) {
        seenSeqs = new Set();
      }
      if (snapSeq > lastSeq || snapSeq === 0) {
        lastSeq = snapSeq;
      }
      if (Array.isArray(payload.recentBalls)) {
        for (const ball of payload.recentBalls) {
          if (typeof ball?.seq === 'number') {
            seenSeqs.add(ball.seq);
            if (ball.seq > lastSeq) lastSeq = ball.seq;
          }
        }
      }
      setStatus('live');
      onMessage?.(payload, { lastSeq });
      return;
    }

    if (payload.type === 'ball') {
      const seq = Number(payload.seq);
      // Detect match reset (e.g. seq jumps back to 1)
      if (Number.isFinite(seq) && seq === 1 && lastSeq > 5) {
        seenSeqs = new Set();
        lastSeq = 0;
      }
      if (Number.isFinite(seq)) {
        if (seenSeqs.has(seq)) {
          return; // Deduplicate ball cleanly
        }
        seenSeqs.add(seq);
        if (seq > lastSeq) {
          lastSeq = seq;
        }
      }
      if (payload.replay) {
        setStatus('replaying');
      } else {
        if (payload.timestamp) {
          const parsedTs = Date.parse(payload.timestamp);
          if (Number.isFinite(parsedTs)) {
            lastLatencyMs = Math.max(0, Math.min(30000, Date.now() - parsedTs));
            onTelemetry?.({ lastLatencyMs, lastSeq });
          }
        }
        if (status !== 'live') {
          setStatus('live');
        }
      }
      onMessage?.(payload, { lastSeq });
      return;
    }

    if (payload.type === 'replay_complete') {
      const repSeq = Number(payload.lastSeq ?? lastSeq);
      if (Number.isFinite(repSeq) && repSeq > lastSeq) {
        lastSeq = repSeq;
      }
      const replayedCount = Number(payload.replayedCount ?? 0);
      const truncated = Boolean(payload.truncated);
      const earliestAvailableSeq = Number.isFinite(Number(payload.earliestAvailableSeq))
        ? Number(payload.earliestAvailableSeq)
        : null;
      setStatus('live');
      onReplayComplete?.({ replayedCount, lastSeq, truncated, earliestAvailableSeq });
      onMessage?.(payload, { lastSeq });
      return;
    }

    onMessage?.(payload, { lastSeq });
  }

  function openSocket() {
    if (stopped) return;
    clearReconnectTimer();

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setStatus('offline');
      return;
    }

    setStatus(hasConnectedOnce ? 'reconnecting' : 'connecting');

    try {
      ws = new WebSocket(buildUrl());
    } catch {
      scheduleReconnect();
      return;
    }

    ws.onopen = () => {
      attempt = 0;
      const isResume = hasConnectedOnce && lastSeq > 0;
      hasConnectedOnce = true;
      setStatus(isResume ? 'replaying' : 'live');
    };

    ws.onmessage = handleMessage;

    ws.onerror = () => {
      // onclose will trigger reconnect scheduling
    };

    ws.onclose = () => {
      ws = null;
      if (stopped || simulatingDisconnect) return;
      scheduleReconnect();
    };
  }

  function handleOnline() {
    if (stopped || simulatingDisconnect) return;
    attempt = 0;
    if (!ws || ws.readyState === WebSocket.CLOSED || ws.readyState === WebSocket.CLOSING) {
      openSocket();
    }
  }

  function handleOffline() {
    if (stopped) return;
    clearReconnectTimer();
    clearSimulatedReconnectTimer();
    simulatingDisconnect = false;
    setStatus('offline');
    if (ws) {
      try {
        ws.close();
      } catch {
        // Ignore close error
      }
    }
  }

  return {
    connect() {
      stopped = false;
      window.addEventListener('online', handleOnline);
      window.addEventListener('offline', handleOffline);
      openSocket();
    },
    disconnect() {
      stopped = true;
      simulatingDisconnect = false;
      clearReconnectTimer();
      clearSimulatedReconnectTimer();
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      if (ws) {
        ws.onopen = null;
        ws.onmessage = null;
        ws.onerror = null;
        ws.onclose = null;
        try {
          ws.close();
        } catch {
          // Ignore close error
        }
        ws = null;
      }
    },
    simulateDisconnect(durationMs = 5000) {
      if (stopped) return;
      clearReconnectTimer();
      clearSimulatedReconnectTimer();
      const ms = Math.max(1000, Math.min(10000, Number(durationMs) || 5000));
      simulatingDisconnect = true;
      setStatus('reconnecting');
      if (ws) {
        const activeWs = ws;
        ws = null;
        activeWs.onopen = null;
        activeWs.onmessage = null;
        activeWs.onerror = null;
        activeWs.onclose = null;
        try {
          activeWs.close();
        } catch {
          // Ignore close error
        }
      }
      simulatedReconnectTimer = setTimeout(() => {
        simulatedReconnectTimer = null;
        simulatingDisconnect = false;
        if (stopped) return;
        attempt = 0;
        openSocket();
      }, ms);
    },
    reconnectNow() {
      if (stopped) return;
      simulatingDisconnect = false;
      attempt = 0;
      clearReconnectTimer();
      clearSimulatedReconnectTimer();
      if (ws) {
        try {
          ws.close();
        } catch {
          // Ignore close error
        }
      } else {
        openSocket();
      }
    },
    setLastSeq(seq) {
      const next = Number(seq);
      if (Number.isFinite(next) && next >= 0) {
        lastSeq = next;
      }
    },
    resetState() {
      lastSeq = 0;
      lastLatencyMs = null;
      seenSeqs = new Set();
    },
    getLastSeq() {
      return lastSeq;
    },
    getStatus() {
      return status;
    },
    getTelemetry() {
      return { lastLatencyMs, lastSeq, status };
    }
  };
}
