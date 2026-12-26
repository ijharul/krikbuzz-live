import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { env } from '../../src/config/env.js';
import {
  __resetLlmStateForTests,
  generateText,
  getActiveProvider,
  stripThinkingTags
} from '../../src/services/llmAdapter.js';

function makeJsonResponse(body, status = 200, headers = {}) {
  const headerMap = new Map(
    Object.entries(headers).map(([k, v]) => [k.toLowerCase(), String(v)])
  );
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get: (name) => headerMap.get(String(name).toLowerCase()) ?? null
    },
    async json() {
      return body;
    },
    async text() {
      return typeof body === 'string' ? body : JSON.stringify(body);
    }
  };
}

describe('llmAdapter unit tests', () => {
  const originalFetch = globalThis.fetch;
  const savedEnv = {
    llmProvider: env.llmProvider,
    geminiApiKey: env.geminiApiKey,
    geminiModel: env.geminiModel,
    groqApiKey: env.groqApiKey,
    groqModel: env.groqModel,
    openrouterApiKey: env.openrouterApiKey,
    openrouterModel: env.openrouterModel
  };

  beforeEach(() => {
    __resetLlmStateForTests();
    env.llmProvider = 'auto';
    env.geminiApiKey = '';
    env.geminiModel = 'gemini-2.5-flash';
    env.groqApiKey = '';
    env.groqModel = 'llama-3.3-70b-versatile';
    env.openrouterApiKey = '';
    env.openrouterModel = 'google/gemini-2.0-flash-001';
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    Object.assign(env, savedEnv);
    __resetLlmStateForTests();
  });

  it('stripThinkingTags removes <think> blocks cleanly', () => {
    assert.equal(
      stripThinkingTags('<think>checking runs and wickets\nstep 2</think>\nRohit drives through covers for 4!'),
      'Rohit drives through covers for 4!'
    );
    assert.equal(
      stripThinkingTags('<THINK>internal</THINK>{"allowed":true,"reason":"ok"}'),
      '{"allowed":true,"reason":"ok"}'
    );
    assert.equal(
      stripThinkingTags('<think>first</think> Hello <think>second</think> world!'),
      'Hello  world!'
    );
    assert.equal(stripThinkingTags('<think>truncated reasoning without closing tag'), '');
    assert.equal(stripThinkingTags('  Clean commentary line.  '), 'Clean commentary line.');
    assert.equal(stripThinkingTags(null), '');
  });

  it('Gemini rotates from a 429 Flash model to discovered gemma-3-27b-it in the same call and inlines systemPrompt', async () => {
    env.llmProvider = 'auto';
    env.geminiApiKey = 'test-gemini-key';

    const calls = [];
    let gemmaRequestBody = null;

    globalThis.fetch = async (url, init = {}) => {
      const urlStr = String(url);
      calls.push({ url: urlStr, method: init.method || 'GET' });

      if (urlStr.startsWith('https://generativelanguage.googleapis.com/v1beta/models') && !urlStr.includes(':generateContent')) {
        return makeJsonResponse({
          models: [
            { name: 'models/gemini-3.5-flash', supportedGenerationMethods: ['generateContent'] },
            { name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] },
            { name: 'models/gemini-2.5-flash-lite', supportedGenerationMethods: ['generateContent'] },
            { name: 'models/gemini-flash-lite-latest', supportedGenerationMethods: ['generateContent'] },
            { name: 'models/gemma-3-27b-it', supportedGenerationMethods: ['generateContent'] },
            { name: 'models/gemini-2.5-flash-preview-tts', supportedGenerationMethods: ['generateContent'] }
          ]
        });
      }

      if (urlStr.includes('/models/gemini-2.5-flash-lite:generateContent')) {
        return makeJsonResponse({ error: { message: 'Quota exceeded' } }, 429, { 'retry-after': '45' });
      }

      if (urlStr.includes('/models/gemma-3-27b-it:generateContent')) {
        gemmaRequestBody = JSON.parse(init.body);
        return makeJsonResponse({
          candidates: [
            {
              finishReason: 'STOP',
              content: {
                parts: [{ text: 'Rohit Sharma punches Pat Cummins through cover for 4! IND 23/1.' }]
              }
            }
          ]
        });
      }

      throw new Error(`Unexpected fetch URL: ${urlStr}`);
    };

    const res = await generateText({
      systemPrompt: 'Write one crisp broadcast commentary sentence.',
      userPrompt: '{"striker":"Rohit Sharma","runsBat":4}',
      timeoutMs: 3000,
      maxTokens: 110
    });

    assert.ok(res, 'Expected Gemini to succeed via Gemma rotation');
    assert.equal(res.provider, 'gemini');
    assert.equal(res.model, 'gemma-3-27b-it');
    assert.equal(res.text, 'Rohit Sharma punches Pat Cummins through cover for 4! IND 23/1.');

    // Verify Gemma inlined systemPrompt and omitted systemInstruction
    assert.ok(gemmaRequestBody);
    assert.equal(gemmaRequestBody.systemInstruction, undefined);
    assert.equal(
      gemmaRequestBody.contents[0].parts[0].text,
      'Write one crisp broadcast commentary sentence.\n\n{"striker":"Rohit Sharma","runsBat":4}'
    );

    // Verify diverse rotation skipped other flash-lite variant and jumped straight to gemma-3-27b-it
    const postUrls = calls.filter((c) => c.method === 'POST').map((c) => c.url);
    assert.equal(postUrls.length, 2);
    assert.match(postUrls[0], /gemini-2\.5-flash-lite:generateContent/);
    assert.match(postUrls[1], /gemma-3-27b-it:generateContent/);

    // Verify /api/health active provider reflects the working Gemma model
    assert.deepEqual(getActiveProvider(), {
      provider: 'gemini',
      model: 'gemma-3-27b-it',
      configured: true
    });

    // Follow-up call must continue working on Gemma (no global Gemini kill switch)
    const second = await generateText({
      systemPrompt: 'Write one crisp broadcast commentary sentence.',
      userPrompt: '{"striker":"Rohit Sharma","runsBat":6}',
      timeoutMs: 3000
    });
    assert.ok(second);
    assert.equal(second.provider, 'gemini');
    assert.equal(second.model, 'gemma-3-27b-it');
  });

  it('fails over from all-429 Gemini to Groq with a fresh timeout signal and rotates past a 429 Groq model', async () => {
    env.llmProvider = 'auto';
    env.geminiApiKey = 'test-gemini-key';
    env.groqApiKey = 'test-groq-key';
    env.groqModel = 'openai/gpt-oss-20b';

    const geminiSignals = [];
    const groqSignals = [];
    const groqAttemptedModels = [];
    const groqPayloads = [];

    globalThis.fetch = async (url, init = {}) => {
      const urlStr = String(url);

      if (urlStr.startsWith('https://generativelanguage.googleapis.com/v1beta/models') && !urlStr.includes(':generateContent')) {
        return makeJsonResponse({
          models: [
            { name: 'models/gemini-2.5-flash-lite', supportedGenerationMethods: ['generateContent'] },
            { name: 'models/gemma-3-27b-it', supportedGenerationMethods: ['generateContent'] }
          ]
        });
      }

      if (urlStr.includes(':generateContent')) {
        geminiSignals.push(init.signal);
        return makeJsonResponse({ error: { message: 'Resource exhausted' } }, 429, { 'retry-after': '60' });
      }

      if (urlStr === 'https://api.groq.com/openai/v1/models') {
        assert.equal(init.headers?.Authorization, 'Bearer test-groq-key');
        return makeJsonResponse({
          data: [
            { id: 'whisper-large-v3', active: true },
            { id: 'playai-tts', active: true },
            { id: 'openai/gpt-oss-20b', active: true },
            { id: 'qwen/qwen3.8-27b', active: true }
          ]
        });
      }

      if (urlStr === 'https://api.groq.com/openai/v1/chat/completions') {
        groqSignals.push(init.signal);
        const payload = JSON.parse(init.body);
        groqAttemptedModels.push(payload.model);
        groqPayloads.push(payload);

        if (payload.model === 'openai/gpt-oss-20b') {
          return makeJsonResponse({ error: { message: 'Rate limit reached' } }, 429, { 'retry-after': '30' });
        }

        if (payload.model === 'qwen/qwen3.8-27b') {
          return makeJsonResponse({
            choices: [
              {
                message: {
                  content: '<think>Verify score from JSON: IND 23/1.</think>\nIND are 23/1 in 1.1 overs.'
                }
              }
            ]
          });
        }
      }

      throw new Error(`Unexpected fetch URL: ${urlStr}`);
    };

    const res = await generateText({
      systemPrompt: 'Answer strictly from JSON facts.',
      userPrompt: 'What is the current score?',
      timeoutMs: 2500,
      maxTokens: 200
    });

    assert.ok(res, 'Expected failover to Groq to succeed');
    assert.equal(res.provider, 'groq');
    assert.equal(res.model, 'qwen/qwen3.8-27b');
    assert.equal(res.text, 'IND are 23/1 in 1.1 overs.');

    // Gemini tried both models before failing over
    assert.equal(geminiSignals.length, 2);

    // Groq got its own fresh AbortController signal, distinct from Gemini's
    assert.equal(groqSignals.length, 2);
    assert.ok(groqSignals[0]);
    assert.notEqual(groqSignals[0], geminiSignals[0]);
    assert.equal(groqSignals[0].aborted, false);

    // Groq rotated past 429 openai/gpt-oss-20b to qwen/qwen3.8-27b (and never called whisper/tts)
    assert.deepEqual(groqAttemptedModels, ['openai/gpt-oss-20b', 'qwen/qwen3.8-27b']);
    assert.equal(groqPayloads[0].reasoning_effort, 'low');
    assert.equal(groqPayloads[1].reasoning_effort, undefined);

    // Active provider now reflects the working Groq model
    assert.deepEqual(getActiveProvider(), {
      provider: 'groq',
      model: 'qwen/qwen3.8-27b',
      configured: true
    });
  });
});
