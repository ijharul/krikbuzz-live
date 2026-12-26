import { env } from '../config/env.js';

const DEFAULT_GROQ_MODEL = 'llama-3.3-70b-versatile';
const DISCOVERY_RETRY_MS = 60_000;
const MAX_DISCOVERED_MODELS = 16;

const GEMINI_EXCLUDE_RE =
  /(tts|image|audio|embedding|thinking|preview-tts|exp-image|live|native-audio|computer-use|robotics|nano|aqa|vision)/i;
const GROQ_EXCLUDE_RE =
  /(whisper|tts|guard|safeguard|orpheus|playai|distil-whisper|prompt-guard|compound-beta)/i;

const geminiModelCooldowns = new Map();
const groqModelCooldowns = new Map();

let geminiCandidates = [];
let groqCandidates = [];
let geminiDiscoveryCompleted = false;
let geminiDiscoveryFailedAt = 0;
let groqDiscoveryCompleted = false;
let groqDiscoveryFailedAt = 0;

let lastActiveProvider = null;
let lastActiveModel = null;
let lastActiveGeminiModel = null;
let lastActiveGroqModel = null;

export function __resetLlmStateForTests() {
  geminiModelCooldowns.clear();
  groqModelCooldowns.clear();
  geminiCandidates = [];
  groqCandidates = [];
  geminiDiscoveryCompleted = false;
  geminiDiscoveryFailedAt = 0;
  groqDiscoveryCompleted = false;
  groqDiscoveryFailedAt = 0;
  lastActiveProvider = null;
  lastActiveModel = null;
  lastActiveGeminiModel = null;
  lastActiveGroqModel = null;
}

export function stripThinkingTags(text) {
  if (typeof text !== 'string') return '';
  return text
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/<think>[\s\S]*$/gi, '')
    .trim();
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function parseRetryAfterMs(res, fallbackMs, minMs = 30_000, maxMs = 180_000) {
  const raw = res?.headers?.get?.('retry-after');
  if (!raw) return clamp(fallbackMs, minMs, maxMs);
  const secs = Number(raw);
  if (Number.isFinite(secs) && secs > 0) {
    return clamp(Math.ceil(secs * 1000), minMs, maxMs);
  }
  const parsedDate = Date.parse(raw);
  if (!Number.isNaN(parsedDate)) {
    const delta = parsedDate - Date.now();
    if (delta > 0) return clamp(delta, minMs, maxMs);
  }
  return clamp(fallbackMs, minMs, maxMs);
}

function isProviderConfigured(provider) {
  if (provider === 'gemini') return Boolean(env.geminiApiKey);
  if (provider === 'groq') return Boolean(env.groqApiKey);
  if (provider === 'openrouter') return Boolean(env.openrouterApiKey);
  return false;
}

export function getActiveProvider() {
  const choice = env.llmProvider;

  if (choice === 'fallback') {
    return { provider: 'fallback', model: 'deterministic', configured: false };
  }

  if (choice === 'gemini') {
    return {
      provider: 'gemini',
      model: lastActiveGeminiModel || geminiCandidates[0] || env.geminiModel,
      configured: Boolean(env.geminiApiKey)
    };
  }

  if (choice === 'groq') {
    return {
      provider: 'groq',
      model: lastActiveGroqModel || groqCandidates[0] || env.groqModel,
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

  // In auto mode, report the last working provider if it is still configured
  if (lastActiveProvider && isProviderConfigured(lastActiveProvider)) {
    const fallbackModel =
      lastActiveProvider === 'gemini'
        ? lastActiveGeminiModel || geminiCandidates[0] || env.geminiModel
        : lastActiveProvider === 'groq'
          ? lastActiveGroqModel || groqCandidates[0] || env.groqModel
          : env.openrouterModel;
    return {
      provider: lastActiveProvider,
      model: lastActiveModel || fallbackModel,
      configured: true
    };
  }

  if (env.geminiApiKey) {
    return {
      provider: 'gemini',
      model: lastActiveGeminiModel || geminiCandidates[0] || env.geminiModel,
      configured: true
    };
  }
  if (env.groqApiKey) {
    return {
      provider: 'groq',
      model: lastActiveGroqModel || groqCandidates[0] || env.groqModel,
      configured: true
    };
  }
  if (env.openrouterApiKey) {
    return { provider: 'openrouter', model: env.openrouterModel, configured: true };
  }
  return { provider: 'fallback', model: 'deterministic', configured: false };
}

function isEligibleGeminiModel(name) {
  if (!name || GEMINI_EXCLUDE_RE.test(name)) return false;
  const isGeminiFlash = /^gemini/i.test(name) && /flash/i.test(name);
  const isGemmaChat = /^gemma-[34]/i.test(name);
  return isGeminiFlash || isGemmaChat;
}

function rankGeminiModel(name) {
  // High-quota fast Flash-Lite models first
  if (/^gemini-2\.5-flash-lite$/i.test(name)) return 690;
  if (/^gemini-flash-lite-latest$/i.test(name)) return 680;
  if (/^gemini-2\.5-flash-lite/i.test(name)) return 670;
  if (/^gemini-2\.0-flash-lite/i.test(name)) return 650;
  if (/^gemini.*flash-lite/i.test(name)) return 630;

  // High-RPD Gemma 3/4 models next so free-tier quota lasts all day
  if (/^gemma-3-27b-it$/i.test(name)) return 585;
  if (/^gemma-4-/i.test(name)) {
    const size = parseFloat(name.match(/(\d+(?:\.\d+)?)b/i)?.[1] || '0');
    return 570 + Math.min(12, size / 4);
  }
  if (/^gemma-3-12b-it$/i.test(name)) return 560;
  if (/^gemma-3-4b-it$/i.test(name)) return 540;
  if (/^gemma-3n-e4b/i.test(name)) return 520;
  if (/^gemma-3(?:-1b|n-e2b)/i.test(name)) return 200;
  if (/^gemma-[34]/i.test(name)) return 510;

  // Standard Gemini 2.5 / latest Flash
  if (/^gemini-2\.5-flash$/i.test(name)) return 450;
  if (/^gemini-flash-latest$/i.test(name)) return 440;
  if (/^gemini-2\.5-flash/i.test(name)) return 420;

  // Gemini 2.0 Flash
  if (/^gemini-2\.0-flash$/i.test(name)) return 380;
  if (/^gemini-2\.0-flash/i.test(name)) return 360;

  // Gemini 3.x Flash (tighter free-tier RPD/RPM, keep as lower-priority fallback)
  if (/^gemini-3(?:\.\d+)?-flash$/i.test(name)) {
    return 250 + parseFloat(name.match(/\d+(?:\.\d+)?/)?.[0] || '0');
  }
  if (/^gemini-3/i.test(name)) return 220;

  return 300;
}

function getGeminiFamily(name) {
  if (/^gemma/i.test(name)) return 'gemma';
  if (/^gemini.*flash-lite/i.test(name)) return 'flash-lite';
  if (/^gemini-(?:2\.5-flash|flash-latest)/i.test(name)) return 'flash-2.5';
  if (/^gemini-2\.0-flash/i.test(name)) return 'flash-2.0';
  if (/^gemini-3/i.test(name)) return 'flash-3';
  return 'other';
}

function pickNextGeminiCandidate(remaining, rateLimitedFamilies) {
  if (remaining.length === 0) return null;
  const diverseIdx = remaining.findIndex((m) => !rateLimitedFamilies.has(getGeminiFamily(m)));
  const idx = diverseIdx !== -1 ? diverseIdx : 0;
  return remaining.splice(idx, 1)[0];
}

async function discoverGeminiModels(signal) {
  if (!env.geminiApiKey) return [];
  if (geminiDiscoveryCompleted && geminiCandidates.length > 0) return geminiCandidates;
  if (geminiDiscoveryFailedAt && Date.now() - geminiDiscoveryFailedAt < DISCOVERY_RETRY_MS) {
    return geminiCandidates;
  }

  try {
    const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', {
      method: 'GET',
      headers: { 'x-goog-api-key': env.geminiApiKey },
      signal
    });
    if (!res.ok) {
      geminiDiscoveryFailedAt = Date.now();
      console.warn(`[llm] gemini model list HTTP ${res.status}`);
      return geminiCandidates;
    }
    const data = await res.json();
    const candidates = (data?.models || [])
      .filter(
        (m) =>
          Array.isArray(m?.supportedGenerationMethods) &&
          m.supportedGenerationMethods.includes('generateContent')
      )
      .map((m) => String(m.name || '').replace(/^models\//, '').trim())
      .filter(isEligibleGeminiModel);

    const unique = Array.from(new Set(candidates)).sort(
      (a, b) => rankGeminiModel(b) - rankGeminiModel(a)
    );

    if (unique.length > 0) {
      geminiCandidates = unique.slice(0, MAX_DISCOVERED_MODELS);
      geminiDiscoveryCompleted = true;
      geminiDiscoveryFailedAt = 0;
      console.log(`[llm] Gemini candidates: ${geminiCandidates.join(', ')}`);
    } else {
      geminiDiscoveryFailedAt = Date.now();
    }
    return geminiCandidates;
  } catch {
    if (!signal?.aborted) {
      geminiDiscoveryFailedAt = Date.now();
    }
    return geminiCandidates;
  }
}

async function sendGeminiRequest({ model, systemPrompt, userPrompt, maxTokens, temperature, signal }) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const isGemma = /^gemma/i.test(model);
  const generationConfig = {
    temperature,
    maxOutputTokens: /^gemini-3/i.test(model) ? Math.max(maxTokens, 1024) : Math.max(maxTokens, 512)
  };
  if (/^gemini-2\.5-/i.test(model)) {
    generationConfig.thinkingConfig = { thinkingBudget: 0 };
  }

  const promptText = isGemma && systemPrompt ? `${systemPrompt}\n\n${userPrompt}` : userPrompt;
  const body = {
    contents: [{ role: 'user', parts: [{ text: promptText }] }],
    generationConfig
  };
  if (!isGemma && systemPrompt) {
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
  if (!geminiDiscoveryCompleted) {
    await discoverGeminiModels(signal);
  }
  if (signal?.aborted) return null;

  const now = Date.now();
  const baseList = geminiCandidates.length > 0 ? geminiCandidates : [model || env.geminiModel];
  const remaining = baseList.filter((m) => Boolean(m) && (geminiModelCooldowns.get(m) || 0) <= now);
  if (remaining.length === 0) return null;

  const topCandidate = baseList[0];
  const topCandidateCooled = Boolean(topCandidate && (geminiModelCooldowns.get(topCandidate) || 0) > now);
  if (topCandidateCooled && lastActiveGeminiModel) {
    const activeIdx = remaining.indexOf(lastActiveGeminiModel);
    if (activeIdx > 0) {
      remaining.splice(activeIdx, 1);
      remaining.unshift(lastActiveGeminiModel);
    }
  }

  const tried = new Set();
  const rateLimitedFamilies = new Set();
  let attempts = 0;

  while (attempts < 4 && remaining.length > 0 && !signal?.aborted) {
    const candidate = pickNextGeminiCandidate(remaining, rateLimitedFamilies);
    if (!candidate || tried.has(candidate)) continue;
    tried.add(candidate);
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
        console.warn(`[llm] gemini ${candidate} hit MAX_TOKENS; trying next candidate`);
        continue;
      }
      const rawText = candidateObj?.content?.parts
        ?.filter((part) => !part?.thought)
        ?.map((part) => part?.text || '')
        .join('');
      const text = stripThinkingTags(rawText);
      if (text) {
        lastActiveProvider = 'gemini';
        lastActiveModel = candidate;
        lastActiveGeminiModel = candidate;
        return { text, model: candidate };
      }
      console.warn(`[llm] gemini ${candidate} returned empty text; trying next candidate`);
      continue;
    }

    if (res.status === 404) {
      geminiModelCooldowns.set(candidate, Number.POSITIVE_INFINITY);
      if (lastActiveGeminiModel === candidate) lastActiveGeminiModel = null;
      if (lastActiveModel === candidate) lastActiveModel = null;
      console.warn(`[llm] gemini HTTP 404 for ${candidate}; cooling permanently`);
      if (!geminiDiscoveryCompleted) {
        const discovered = await discoverGeminiModels(signal);
        for (const d of discovered) {
          if (!tried.has(d) && !remaining.includes(d) && (geminiModelCooldowns.get(d) || 0) <= Date.now()) {
            remaining.push(d);
          }
        }
      }
      continue;
    }

    if (res.status === 400) {
      geminiModelCooldowns.set(candidate, Date.now() + 300_000);
      if (lastActiveGeminiModel === candidate) lastActiveGeminiModel = null;
      if (lastActiveModel === candidate) lastActiveModel = null;
      const errText = (await res.text?.().catch?.(() => '')) || '';
      const snippet = errText.slice(0, 140).replace(/\s+/g, ' ');
      console.warn(
        `[llm] gemini HTTP 400 for ${candidate}; cooling 300s${snippet ? ` (${snippet})` : ''}`
      );
      continue;
    }

    if (res.status === 429) {
      const retryMs = parseRetryAfterMs(res, 60_000, 30_000, 180_000);
      geminiModelCooldowns.set(candidate, Date.now() + retryMs);
      rateLimitedFamilies.add(getGeminiFamily(candidate));
      if (lastActiveGeminiModel === candidate) lastActiveGeminiModel = null;
      if (lastActiveModel === candidate) lastActiveModel = null;
      console.warn(`[llm] gemini HTTP 429 for ${candidate}; cooling ${Math.round(retryMs / 1000)}s`);
      if (!geminiDiscoveryCompleted) {
        const discovered = await discoverGeminiModels(signal);
        for (const d of discovered) {
          if (!tried.has(d) && !remaining.includes(d) && (geminiModelCooldowns.get(d) || 0) <= Date.now()) {
            remaining.push(d);
          }
        }
      }
      continue;
    }

    if (res.status >= 500) {
      geminiModelCooldowns.set(candidate, Date.now() + 60_000);
      console.warn(`[llm] gemini HTTP ${res.status} for ${candidate}; cooling 60s`);
      if (!geminiDiscoveryCompleted) {
        const discovered = await discoverGeminiModels(signal);
        for (const d of discovered) {
          if (!tried.has(d) && !remaining.includes(d) && (geminiModelCooldowns.get(d) || 0) <= Date.now()) {
            remaining.push(d);
          }
        }
      }
      continue;
    }

    console.warn(`[llm] gemini HTTP ${res.status} for ${candidate}`);
    return null;
  }

  return null;
}

function rankGroqModel(id) {
  if (/^llama-3\.1-8b-instant$/i.test(id)) return 600;
  if (/^llama-3\.3-70b-versatile$/i.test(id)) return 560;
  if (/^meta-llama\/llama-4-scout/i.test(id)) return 530;
  if (/^meta-llama\/llama-4-maverick/i.test(id)) return 510;
  if (/^qwen\//i.test(id)) return 480;
  if (/^llama-3/i.test(id)) return 450;
  if (/^openai\/gpt-oss-20b$/i.test(id)) return 420;
  if (/^openai\/gpt-oss-120b$/i.test(id)) return 400;
  if (/^openai\/gpt-oss/i.test(id)) return 390;
  if (/^(?:gemma|deepseek|moonshotai)/i.test(id)) return 360;
  return 300;
}

async function discoverGroqModels(signal) {
  if (!env.groqApiKey) return [];
  if (groqDiscoveryCompleted && groqCandidates.length > 0) return groqCandidates;
  if (groqDiscoveryFailedAt && Date.now() - groqDiscoveryFailedAt < DISCOVERY_RETRY_MS) {
    return groqCandidates;
  }

  try {
    const res = await fetch('https://api.groq.com/openai/v1/models', {
      method: 'GET',
      headers: { Authorization: `Bearer ${env.groqApiKey}` },
      signal
    });
    if (!res.ok) {
      groqDiscoveryFailedAt = Date.now();
      console.warn(`[llm] groq model list HTTP ${res.status}`);
      return groqCandidates;
    }
    const data = await res.json();
    const candidates = (data?.data || [])
      .filter((m) => m?.active !== false)
      .map((m) => String(m?.id || '').trim())
      .filter((id) => Boolean(id) && !GROQ_EXCLUDE_RE.test(id));

    const unique = Array.from(new Set(candidates)).sort(
      (a, b) => rankGroqModel(b) - rankGroqModel(a)
    );

    if (unique.length > 0) {
      groqCandidates = unique.slice(0, MAX_DISCOVERED_MODELS);
      groqDiscoveryCompleted = true;
      groqDiscoveryFailedAt = 0;
      console.log(`[llm] Groq candidates: ${groqCandidates.join(', ')}`);
    } else {
      groqDiscoveryFailedAt = Date.now();
    }
    return groqCandidates;
  } catch {
    if (!signal?.aborted) {
      groqDiscoveryFailedAt = Date.now();
    }
    return groqCandidates;
  }
}

async function sendGroqRequest({ model, systemPrompt, userPrompt, maxTokens, temperature, signal }) {
  const messages = [];
  if (systemPrompt) messages.push({ role: 'system', content: systemPrompt });
  messages.push({ role: 'user', content: userPrompt });

  const isGptOss = /gpt-oss/i.test(model);
  const isQwen = /qwen/i.test(model);
  const payload = {
    model,
    messages,
    temperature,
    max_tokens: isGptOss || isQwen ? Math.max(maxTokens, 512) : maxTokens
  };
  if (isGptOss) {
    payload.reasoning_effort = 'low';
  }

  return fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${env.groqApiKey}`
    },
    body: JSON.stringify(payload),
    signal
  });
}

async function callGroq({ model, systemPrompt, userPrompt, maxTokens, temperature, signal }) {
  if (!groqDiscoveryCompleted) {
    await discoverGroqModels(signal);
  }
  if (signal?.aborted) return null;

  const now = Date.now();
  const baseList = [];
  const pushUnique = (id) => {
    if (id && !baseList.includes(id)) baseList.push(id);
  };

  if (lastActiveGroqModel && (groqModelCooldowns.get(lastActiveGroqModel) || 0) <= now) {
    pushUnique(lastActiveGroqModel);
  }

  const configuredModel = model || env.groqModel;
  const isCustomGroqModel = Boolean(configuredModel && configuredModel !== DEFAULT_GROQ_MODEL);
  if (
    isCustomGroqModel &&
    (groqCandidates.length === 0 || groqCandidates.includes(configuredModel))
  ) {
    pushUnique(configuredModel);
  }

  for (const candidate of groqCandidates) {
    pushUnique(candidate);
  }

  if (baseList.length === 0 && configuredModel) {
    pushUnique(configuredModel);
  }

  const tryOrder = baseList.filter((m) => (groqModelCooldowns.get(m) || 0) <= now);
  if (tryOrder.length === 0) return null;

  let attempts = 0;
  for (const candidate of tryOrder) {
    if (attempts >= 3 || signal?.aborted) break;
    attempts += 1;

    const res = await sendGroqRequest({
      model: candidate,
      systemPrompt,
      userPrompt,
      maxTokens,
      temperature,
      signal
    });

    if (res.ok) {
      const data = await res.json();
      const text = stripThinkingTags(data?.choices?.[0]?.message?.content);
      if (text) {
        lastActiveProvider = 'groq';
        lastActiveModel = candidate;
        lastActiveGroqModel = candidate;
        return { text, model: candidate };
      }
      console.warn(`[llm] groq ${candidate} returned empty text; trying next candidate`);
      continue;
    }

    if (res.status === 404) {
      groqModelCooldowns.set(candidate, Number.POSITIVE_INFINITY);
      if (lastActiveGroqModel === candidate) lastActiveGroqModel = null;
      if (lastActiveModel === candidate) lastActiveModel = null;
      console.warn(`[llm] groq HTTP 404 for ${candidate}; cooling permanently`);
      continue;
    }

    if (res.status === 400) {
      groqModelCooldowns.set(candidate, Date.now() + 300_000);
      if (lastActiveGroqModel === candidate) lastActiveGroqModel = null;
      if (lastActiveModel === candidate) lastActiveModel = null;
      const errText = (await res.text?.().catch?.(() => '')) || '';
      const snippet = errText.slice(0, 140).replace(/\s+/g, ' ');
      console.warn(
        `[llm] groq HTTP 400 for ${candidate}; cooling 300s${snippet ? ` (${snippet})` : ''}`
      );
      continue;
    }

    if (res.status === 429) {
      const retryMs = parseRetryAfterMs(res, 45_000, 15_000, 120_000);
      groqModelCooldowns.set(candidate, Date.now() + retryMs);
      if (lastActiveGroqModel === candidate) lastActiveGroqModel = null;
      if (lastActiveModel === candidate) lastActiveModel = null;
      console.warn(`[llm] groq HTTP 429 for ${candidate}; cooling ${Math.round(retryMs / 1000)}s`);
      continue;
    }

    if (res.status >= 500) {
      groqModelCooldowns.set(candidate, Date.now() + 60_000);
      console.warn(`[llm] groq HTTP ${res.status} for ${candidate}; cooling 60s`);
      continue;
    }

    console.warn(`[llm] groq HTTP ${res.status} for ${candidate}`);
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
  const text = stripThinkingTags(data?.choices?.[0]?.message?.content);
  return text || null;
}

function getProviderOrder() {
  const choice = env.llmProvider;
  if (choice === 'fallback') return [];
  if (choice === 'gemini') {
    return env.geminiApiKey
      ? [{ provider: 'gemini', model: lastActiveGeminiModel || geminiCandidates[0] || env.geminiModel }]
      : [];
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
    order.push({
      provider: 'gemini',
      model: lastActiveGeminiModel || geminiCandidates[0] || env.geminiModel
    });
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

  const perProviderTimeout = Math.max(1500, timeoutMs);

  for (const candidate of providers) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), perProviderTimeout);

    try {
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
        const groq = await callGroq({
          model: candidate.model,
          systemPrompt,
          userPrompt,
          maxTokens,
          temperature,
          signal: controller.signal
        });
        if (groq) {
          text = groq.text;
          usedModel = groq.model;
        }
      } else if (candidate.provider === 'openrouter') {
        const orText = await callOpenAICompatible({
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
        if (orText) {
          text = orText;
          lastActiveProvider = 'openrouter';
          lastActiveModel = usedModel;
        }
      }

      if (text) {
        return { text, provider: candidate.provider, model: usedModel };
      }
    } catch (err) {
      if (controller.signal.aborted) {
        console.warn(`[llm] ${candidate.provider} timed out after ${perProviderTimeout}ms`);
      } else {
        console.warn(`[llm] ${candidate.provider} error: ${err?.message || err}`);
      }
    } finally {
      clearTimeout(timer);
    }
  }

  return null;
}
