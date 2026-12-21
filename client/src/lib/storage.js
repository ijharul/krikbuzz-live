const TOKEN_KEY = 'krikbuzz_auth_token';
const MATCH_CACHE_PREFIX = 'krikbuzz_match_cache_';
const LAST_MATCH_KEY = 'krikbuzz_last_match_id';
const PUSH_PREF_KEY = 'krikbuzz_push_enabled';

function safeRead(key) {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeWrite(key, value) {
  try {
    window.localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function safeRemove(key) {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function getToken() {
  return safeRead(TOKEN_KEY);
}

export function setToken(token) {
  if (!token) {
    safeRemove(TOKEN_KEY);
    return;
  }
  safeWrite(TOKEN_KEY, token);
}

export function clearToken() {
  safeRemove(TOKEN_KEY);
}

export function getLastMatchId() {
  return safeRead(LAST_MATCH_KEY);
}

export function saveLastMatchId(matchId) {
  if (matchId) safeWrite(LAST_MATCH_KEY, String(matchId));
}

export function getPushPref() {
  return safeRead(PUSH_PREF_KEY) === 'true';
}

export function savePushPref(enabled) {
  safeWrite(PUSH_PREF_KEY, enabled ? 'true' : 'false');
}

export function saveCachedMatchState(matchId, payload) {
  if (!matchId || !payload) return;
  const wrapped = {
    savedAt: new Date().toISOString(),
    ...payload
  };
  try {
    safeWrite(`${MATCH_CACHE_PREFIX}${matchId}`, JSON.stringify(wrapped));
  } catch {
    // Trim balls list if storage quota is tight
    const trimmed = {
      ...wrapped,
      balls: Array.isArray(wrapped.balls) ? wrapped.balls.slice(0, 30) : []
    };
    safeWrite(`${MATCH_CACHE_PREFIX}${matchId}`, JSON.stringify(trimmed));
  }
}

export function getCachedMatchState(matchId) {
  if (!matchId) return null;
  const raw = safeRead(`${MATCH_CACHE_PREFIX}${matchId}`);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function clearCachedMatchState(matchId) {
  if (matchId) safeRemove(`${MATCH_CACHE_PREFIX}${matchId}`);
}
