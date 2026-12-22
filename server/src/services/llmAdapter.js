import { env } from '../config/env.js';

export function getActiveProvider() {
  const choice = env.llmProvider;

  if (choice === 'fallback') {
    return { provider: 'fallback', model: 'deterministic', configured: false };
  }

  if (choice === 'gemini') {
    return {
      provider: 'gemini',
      model: env.geminiModel,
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
    return { provider: 'gemini', model: env.geminiModel, configured: true };
  }
  if (env.groqApiKey) {
    return { provider: 'groq', model: env.groqModel, configured: true };
  }
  if (env.openrouterApiKey) {
    return { provider: 'openrouter', model: env.openrouterModel, configured: true };
  }
  return { provider: 'fallback', model: 'deterministic', configured: false };
}

let geminiCooldownUntil = 0;

async function callGemini({ model, systemPrompt, userPrompt, maxTokens, temperature, signal }) {
  if (Date.now() < geminiCooldownUntil) return null;

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const generationConfig = {
    temperature,
    maxOutputTokens: maxTokens
  };
  // Gemini 2.5 models enable thinking by default; disable it for fast short outputs
  // so thinking tokens never consume maxOutputTokens or stall commentary.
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

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': env.geminiApiKey
    },
    body: JSON.stringify(body),
    signal
  });

  if (!res.ok) {
    if (res.status === 429) {
      geminiCooldownUntil = Date.now() + 30_000;
      console.warn('[llm] gemini rate limited (429); backing off 30s');
    } else {
      console.warn(`[llm] gemini HTTP ${res.status} for model ${model}`);
    }
    return null;
  }
  const data = await res.json();
  const text = data?.candidates?.[0]?.content?.parts
    ?.map((part) => part?.text || '')
    .join('')
    .trim();
  return text || null;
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

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
      ...extraHeaders
    },
    body: JSON.stringify({
      model,
      messages,
      temperature,
      max_tokens: maxTokens
    }),
    signal
  });

  if (!res.ok) return null;
  const data = await res.json();
  const text = data?.choices?.[0]?.message?.content?.trim();
  return text || null;
}

export async function generateText({
  systemPrompt = '',
  userPrompt = '',
  timeoutMs = env.llmTimeoutMs,
  maxTokens = 240,
  temperature = 0.2
} = {}) {
  const active = getActiveProvider();
  if (!active.configured || !userPrompt) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(200, timeoutMs));

  try {
    let text = null;
    if (active.provider === 'gemini') {
      text = await callGemini({
        model: active.model,
        systemPrompt,
        userPrompt,
        maxTokens,
        temperature,
        signal: controller.signal
      });
    } else if (active.provider === 'groq') {
      text = await callOpenAICompatible({
        url: 'https://api.groq.com/openai/v1/chat/completions',
        apiKey: env.groqApiKey,
        model: active.model,
        systemPrompt,
        userPrompt,
        maxTokens,
        temperature,
        signal: controller.signal
      });
    } else if (active.provider === 'openrouter') {
      text = await callOpenAICompatible({
        url: 'https://openrouter.ai/api/v1/chat/completions',
        apiKey: env.openrouterApiKey,
        model: active.model,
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

    if (!text) return null;
    return { text, provider: active.provider, model: active.model };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
