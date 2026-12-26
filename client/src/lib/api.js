import { getToken } from './storage.js';

export class ApiError extends Error {
  constructor(message, { status = 0, code = null, data = null, retryAfter = 0 } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.data = data;
    this.retryAfter = retryAfter;
  }
}

function parseRetryAfter(response, data) {
  const fromBody =
    data?.retryAfterSeconds ?? data?.retryAfter ?? data?.cooldownSeconds ?? data?.waitSeconds;
  if (typeof fromBody === 'number' && Number.isFinite(fromBody) && fromBody > 0) {
    return Math.ceil(fromBody);
  }
  const fromBodyMs = data?.retryAfterMs;
  if (typeof fromBodyMs === 'number' && Number.isFinite(fromBodyMs) && fromBodyMs > 0) {
    return Math.ceil(fromBodyMs / 1000);
  }
  const header = response.headers.get('Retry-After');
  if (header) {
    const secs = Number(header);
    if (Number.isFinite(secs) && secs > 0) return Math.ceil(secs);
    const parsedDate = Date.parse(header);
    if (!Number.isNaN(parsedDate)) {
      return Math.max(1, Math.ceil((parsedDate - Date.now()) / 1000));
    }
  }
  return 0;
}

export async function apiRequest(path, { method = 'GET', body, auth = false, signal } = {}) {
  const headers = {
    Accept: 'application/json'
  };

  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const token = getToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  let response;
  try {
    response = await fetch(path, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal
    });
  } catch (err) {
    if (err?.name === 'AbortError') throw err;
    throw new ApiError('Network unavailable. Showing offline state if cached.', {
      status: 0,
      code: 'NETWORK_ERROR'
    });
  }

  const contentType = response.headers.get('content-type') || '';
  let data = null;
  if (contentType.includes('application/json')) {
    try {
      data = await response.json();
    } catch {
      data = null;
    }
  } else {
    const text = await response.text().catch(() => '');
    data = text ? { message: text } : null;
  }

  if (!response.ok) {
    const message =
      data?.error ||
      data?.message ||
      data?.reason ||
      `Request failed (${response.status})`;
    const retryAfter = parseRetryAfter(response, data);
    throw new ApiError(message, {
      status: response.status,
      code: data?.code || null,
      data,
      retryAfter
    });
  }

  if (
    response.headers.get('X-Krikbuzz-Cache') === 'offline' &&
    data &&
    typeof data === 'object'
  ) {
    Object.defineProperty(data, '__offlineCache', {
      value: true,
      enumerable: false,
      configurable: true
    });
  }

  return data;
}

export function fetchMatches() {
  return apiRequest('/api/matches');
}

export function fetchMatch(id) {
  return apiRequest(`/api/matches/${encodeURIComponent(id)}`);
}

export function fetchBallsSince(id, since = 0) {
  return apiRequest(`/api/matches/${encodeURIComponent(id)}/balls?since=${encodeURIComponent(since)}`);
}

export function fetchLeaderboard(id) {
  return apiRequest(`/api/matches/${encodeURIComponent(id)}/leaderboard`);
}

export function fetchChat(id, limit = 50) {
  return apiRequest(`/api/matches/${encodeURIComponent(id)}/chat?limit=${encodeURIComponent(limit)}`);
}

export function postChat(id, text) {
  return apiRequest(`/api/matches/${encodeURIComponent(id)}/chat`, {
    method: 'POST',
    auth: true,
    body: { text }
  });
}

export function submitPrediction(id, { innings, over, bucket }) {
  return apiRequest(`/api/matches/${encodeURIComponent(id)}/predictions`, {
    method: 'POST',
    auth: true,
    body: { innings, over, bucket }
  });
}

export function fetchMyPredictions(id) {
  return apiRequest(`/api/matches/${encodeURIComponent(id)}/predictions/me`, {
    auth: true
  });
}

export function askMatch(id, question) {
  return apiRequest(`/api/matches/${encodeURIComponent(id)}/ask`, {
    method: 'POST',
    body: { question }
  });
}

export function signup({ email, password, name }) {
  return apiRequest('/api/auth/signup', {
    method: 'POST',
    body: { email, password, name }
  });
}

export function login({ email, password }) {
  return apiRequest('/api/auth/login', {
    method: 'POST',
    body: { email, password }
  });
}

export async function demoLogin() {
  return apiRequest('/api/auth/demo', { method: 'POST' });
}

export function fetchMe() {
  return apiRequest('/api/auth/me', { auth: true });
}

export function simulateMatch(id, payload = {}) {
  return apiRequest(`/api/matches/${encodeURIComponent(id)}/simulate`, {
    method: 'POST',
    auth: true,
    body: payload
  });
}

export function createMatch(payload) {
  return apiRequest('/api/matches', {
    method: 'POST',
    auth: true,
    body: payload
  });
}

export function fetchPushPublicKey() {
  return apiRequest('/api/push/public-key');
}

export function subscribePush(subscription, matchId) {
  return apiRequest('/api/push/subscribe', {
    method: 'POST',
    auth: true,
    body: {
      endpoint: subscription?.endpoint,
      keys: subscription?.keys,
      matchId
    }
  });
}

export function unsubscribePush(endpoint) {
  return apiRequest('/api/push/unsubscribe', {
    method: 'POST',
    body: { endpoint }
  });
}
