import { env } from '../config/env.js';

const modelCooldowns = new Map();
let geminiCandidates = [];
let lastActiveModel = null;
let discoveryCompleted = false;
let discoveryFailedAt = 0;
let geminiGlobalCooldownUntil = 0;
let geminiRateLimitStreak = 0;

function parseRetryAfterMs(res, fallbackMs) {
  const raw = res?.headers?.get?.('retry-after');
  if (!raw) return fallbackMs;
  const secs = Number(raw);
  if (Number.isFinite(secs) && secs > 0) {
    return Math.min(300_000, Math.max(45_000, Math.ceil(secs * 1000)));
  }
  const parsedDate = Date.parse(raw);
  if (!Number.isNaN(parsedDate)) {
    const delta = parsedDate - Date.now();
    if (delta > 0) return Math.min(300_000, Math.max(45_000, delta));
  }
  return fallbackMs;
}

export function getActiveProvider() {
  const choice = env.llmProvider;

  if (choice === 'fallback') {
    return { provider: 'fallback', model: 'deterministic', configured: false };
  }

  if (choice === 'gemini') {
    return {
      provider: 'gemini',
      model: lastActiveModel || geminiCandidates[0] || env.geminiModel,
      configured: Boolean(env.geminiApiKey)
    };
  }

  if (choice === 'groq') {
    return {
      provider: 'groq',
      model: env.groqModel,
      configured: Boolean(env.groqApiKey)
    };
  }

  if (choice === 'openrouter') {
    return {
      provider: 'openrouter',
      model: env.openrouterModel,
      configured: Boolean(env.openrouterApiKey)
    };
  }

  // Default: auto-select first provider with a configured key
  if (env.geminiApiKey) {
    return {
      provider: 'gemini',
      model: lastActiveModel || geminiCandidates[0] || env.geminiModel,
      configured: true
    };
  }
  if (env.groqApiKey) {
    return { provider: 'groq', model: env.groqModel, configured: true };
  }
  if (env.openrouterApiKey) {
    return { provider: 'openrouter', model: env.openrouterModel, configured: true };
  }
  return { provider: 'fallback', model: 'deterministic', configured: false };
}

function rankGeminiFlashModel(name) {
  if (/^gemini-3\.\d+-flash$/i.test(name)) return 500 + parseFloat(name.match(/\d+\.\d+/)?.[0] || '0');
  if (/^gemini-2\.5-flash$/i.test(name)) return 420;
  if (/^gemini-2\.0-flash$/i.test(name)) return 380;
  if (/^gemini-flash-latest$/i.test(name)) return 350;
  if (/^gemini-flash-lite-latest$/i.test(name)) return 260;
  if (/flash-lite/i.test(name)) return 240;
  return 300;
}

async function discoverGeminiFlashModels(signal) {
  if (discoveryCompleted && geminiCandidates.length > 0) return geminiCandidates;
  if (discoveryFailedAt && Date.now() - discoveryFailedAt < 60_000) return geminiCandidates;

  try {
    const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models', {
      method: 'GET',
      headers: { 'x-goog-api-key': env.geminiApiKey },
      signal
    });
    if (!res.ok) {
      discoveryFailedAt = Date.now();
      console.warn(`[llm] gemini model list HTTP ${res.status}`);
      return geminiCandidates;
    }
    const data = await res.json();
    const candidates = (data?.models || [])
      .filter((m) => Array.isArray(m?.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent'))
      .map((m) => String(m.name || '').replace(/^models\//, ''))
      .filter(
        (name) =>
          name.includes('gemini') &&
          name.includes('flash') &&
          !/(tts|image|audio|embedding|thinking|lite-preview|preview-tts|exp-image|live|native-audio|computer-use|robotics)/i.test(
            name
          )
      );

    const unique = Array.from(new Set(candidates)).sort(
      (a, b) => rankGeminiFlashModel(b) - rankGeminiFlashModel(a)
    );

    if (unique.length > 0) {
      geminiCandidates = unique.slice(0, 8);
      discoveryCompleted = true;
      console.log(`[llm] Gemini Flash candidates: ${geminiCandidates.join(', ')}`);
    } else {
      discoveryFailedAt = Date.now();
    }
    return geminiCandidates;
  } catch {
    discoveryFailedAt = Date.now();
    return geminiCandidates;
  }
}

async function sendGeminiRequest({ model, systemPrompt, userPrompt, maxTokens, temperature, signal }) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const generationConfig = {
    temperature,
    maxOutputTokens: /^gemini-3/i.test(model) ? Math.max(maxTokens, 1024) : Math.max(maxTokens, 512)
  };
  if (/^gemini-2\.5-/i.test(model)) {
    generationConfig.thinkingConfig = { thinkingBudget: 0 };
  }
  const body = {
    contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
    generationConfig
  };
  if (systemPrompt) {
    body.systemInstruction = { parts: [{ text: systemPrompt }] };
  }

  return fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': env.geminiApiKey
    },
    body: JSON.stringify(body),
    signal
  });
}

async function callGemini({ model, systemPrompt, userPrompt, maxTokens, temperature, signal }) {
  const now = Date.now();
  if (now < geminiGlobalCooldownUntil) {
    return null;
  }

  if (!discoveryCompleted && (!model || model === 'gemini-2.5-flash')) {
    await discoverGeminiFlashModels(signal);
  }

  const baseList = geminiCandidates.length > 0 ? geminiCandidates : [model];
  let tryOrder = baseList.filter((m) => (modelCooldowns.get(m) || 0) <= now);

  if (tryOrder.length === 0 && !discoveryCompleted) {
    const discovered = await discoverGeminiFlashModels(signal);
    const retryNow = Date.now();
    tryOrder = discovered.filter((m) => (modelCooldowns.get(m) || 0) <= retryNow);
  }

  if (tryOrder.length === 0) return null;

  let attempts = 0;
  let rateLimitedCount = 0;
  let longestRetryMs = 60_000;
  for (const candidate of tryOrder) {
    if (attempts >= 3 || signal?.aborted) break;
    attempts += 1;

    const res = await sendGeminiRequest({
      model: candidate,
      systemPrompt,
      userPrompt,
      maxTokens,
      temperature,
      signal
    });

    if (res.ok) {
      const data = await res.json();
      const candidateObj = data?.candidates?.[0];
      if (candidateObj?.finishReason === 'MAX_TOKENS') {
        console.warn(`[llm] gemini ${candidate} hit MAX_TOKENS; falling back`);
        return null;
      }
      const text = candidateObj?.content?.parts
        ?.map((part) => part?.text || '')
        .join('')
        .trim();
      if (text) {
        lastActiveModel = candidate;
        geminiGlobalCooldownUntil = 0;
        geminiRateLimitStreak = 0;
        return { text, model: candidate };
      }
      return null;
    }

    if (res.status === 404) {
      modelCooldowns.set(candidate, Number.POSITIVE_INFINITY);
      if (lastActiveModel === candidate) lastActiveModel = null;
      console.warn(`[llm] gemini HTTP 404 for ${candidate}; discovering active models`);
      const discovered = await discoverGeminiFlashModels(signal);
      for (const d of discovered) {
        if (!tryOrder.includes(d) && (modelCooldowns.get(d) || 0) <= Date.now()) {
          tryOrder.push(d);
        }
      }
      continue;
    }

    if (res.status === 429) {
      rateLimitedCount += 1;
      const retryMs = parseRetryAfterMs(res, 60_000);
      longestRetryMs = Math.max(longestRetryMs, retryMs);
      modelCooldowns.set(candidate, Date.now() + retryMs);
      if (!discoveryCompleted) {
        const discovered = await discoverGeminiFlashModels(signal);
        for (const d of discovered) {
          if (!tryOrder.includes(d) && (modelCooldowns.get(d) || 0) <= Date.now()) {
            tryOrder.push(d);
          }
        }
      }
      // Two 429s in one call usually means the shared free-tier key quota is exhausted — back off globally
      if (rateLimitedCount >= 2) {
        geminiRateLimitStreak = Math.min(geminiRateLimitStreak + 1, 3);
        const backoffMs = Math.min(
          300_000,
          Math.max(longestRetryMs, 60_000 * 2 ** (geminiRateLimitStreak - 1))
        );
        geminiGlobalCooldownUntil = Date.now() + backoffMs;
        console.warn(
          `[llm] gemini rate limited (429 across ${rateLimitedCount} models); backing off ${Math.round(backoffMs / 1000)}s`
        );
        return null;
      }
      console.warn(`[llm] gemini ${candidate} rate limited (429); cooling ${Math.round(retryMs / 1000)}s`);
      continue;
    }

    if (res.status >= 500) {
      modelCooldowns.set(candidate, Date.now() + 60_000);
      console.warn(`[llm] gemini ${candidate} HTTP ${res.status}; cooling 60s`);
      if (!discoveryCompleted) {
        const discovered = await discoverGeminiFlashModels(signal);
        for (const d of discovered) {
          if (!tryOrder.includes(d) && (modelCooldowns.get(d) || 0) <= Date.now()) {
            tryOrder.push(d);
          }
        }
      }
      continue;
    }

    console.warn(`[llm] gemini ${candidate} HTTP ${res.status}`);
    return null;
  }

  return null;
}

async function callOpenAICompatible({
  url,
  apiKey,
  model,
  systemPrompt,
  userPrompt,
  maxTokens,
  temperature,
  extraHeaders = {},
  signal
}) {
  const messages = [];
  if (systemPrompt) messages.push({ role: 'system', content: systemPrompt });
  messages.push({ role: 'user', content: userPrompt });

  const isGptOss = /gpt-oss/i.test(model);
  const payload = {
    model,
    messages,
    temperature,
    max_tokens: isGptOss ? Math.max(maxTokens, 512) : maxTokens
  };
  if (isGptOss) {
    payload.reasoning_effort = 'low';
  }

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
      ...extraHeaders
    },
    body: JSON.stringify(payload),
    signal
  });

  if (!res.ok) {
    console.warn(`[llm] HTTP ${res.status} for ${model}`);
    return null;
  }
  const data = await res.json();
  const text = data?.choices?.[0]?.message?.content?.trim();
  return text || null;
}

function getProviderOrder() {
  const choice = env.llmProvider;
  if (choice === 'fallback') return [];
  if (choice === 'gemini') {
    return env.geminiApiKey ? [{ provider: 'gemini', model: lastActiveModel || geminiCandidates[0] || env.geminiModel }] : [];
  }
  if (choice === 'groq') {
    return env.groqApiKey ? [{ provider: 'groq', model: env.groqModel }] : [];
  }
  if (choice === 'openrouter') {
    return env.openrouterApiKey ? [{ provider: 'openrouter', model: env.openrouterModel }] : [];
  }

  // In auto mode, try every configured provider in order so a 429 on Gemini fails over to Groq/OpenRouter
  const order = [];
  if (env.geminiApiKey) {
    order.push({ provider: 'gemini', model: lastActiveModel || geminiCandidates[0] || env.geminiModel });
  }
  if (env.groqApiKey) {
    order.push({ provider: 'groq', model: env.groqModel });
  }
  if (env.openrouterApiKey) {
    order.push({ provider: 'openrouter', model: env.openrouterModel });
  }
  return order;
}

export async function generateText({
  systemPrompt = '',
  userPrompt = '',
  timeoutMs = env.llmTimeoutMs,
  maxTokens = 240,
  temperature = 0.2
} = {}) {
  const providers = getProviderOrder();
  if (providers.length === 0 || !userPrompt) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(200, timeoutMs));

  try {
    for (const candidate of providers) {
      if (controller.signal.aborted) break;
      let text = null;
      let usedModel = candidate.model;

      if (candidate.provider === 'gemini') {
        const gem = await callGemini({
          model: candidate.model,
          systemPrompt,
          userPrompt,
          maxTokens,
          temperature,
          signal: controller.signal
        });
        if (gem) {
          text = gem.text;
          usedModel = gem.model;
        }
      } else if (candidate.provider === 'groq') {
        text = await callOpenAICompatible({
          url: 'https://api.groq.com/openai/v1/chat/completions',
          apiKey: env.groqApiKey,
          model: candidate.model,
          systemPrompt,
          userPrompt,
          maxTokens,
          temperature,
          signal: controller.signal
        });
      } else if (candidate.provider === 'openrouter') {
        text = await callOpenAICompatible({
          url: 'https://openrouter.ai/api/v1/chat/completions',
          apiKey: env.openrouterApiKey,
          model: candidate.model,
          systemPrompt,
          userPrompt,
          maxTokens,
          temperature,
          extraHeaders: {
            'HTTP-Referer': 'https://krikbuzz.live',
            'X-Title': 'Krikbuzz Live'
          },
          signal: controller.signal
        });
      }

      if (text) {
        return { text, provider: candidate.provider, model: usedModel };
      }
    }

    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
