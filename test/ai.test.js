const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

const calls = [];
let postOverride = null;
const fakeAxios = {
  post: async (url, body, options) => {
    calls.push({ method: 'post', url, body, options });
    if (postOverride) return postOverride(url, body, options);
    if (url.endsWith('/api/chat')) return { data: { message: { content: 'Local model answer' } } };
    if (url.includes('generativelanguage.googleapis.com')) return { data: { candidates: [{ content: { parts: [{ text: 'Gemini answer' }] } }] } };
    if (url.includes('api.x.ai')) return { data: { output: [{ type: 'message', content: [{ type: 'output_text', text: 'Grok answer' }] }] } };
    if (url.includes('api.cohere.com')) return { data: { message: { content: [{ type: 'text', text: 'Cohere answer' }] } } };
    return { data: { choices: [{ message: { content: 'Chat completions answer' } }] } };
  },
  get: async (url, options) => {
    calls.push({ method: 'get', url, options });
    return { data: 'Pollinations fallback answer' };
  }
};
const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'axios') return fakeAxios;
  return originalLoad.call(this, request, parent, isMain);
};
const aiCommands = require('../plugins/ai');
Module._load = originalLoad;

const keyVars = ['GEMINI_API_KEY', 'XAI_API_KEY', 'GROQ_API_KEY', 'SAMBANOVA_API_KEY', 'MISTRAL_API_KEY', 'COHERE_API_KEY', 'OPENROUTER_API_KEY'];
const configVars = ['AI_PROVIDER_ORDER', 'GEMINI_TEXT_MODEL', 'XAI_MODEL', 'GROQ_MODEL', 'SAMBANOVA_MODEL', 'MISTRAL_MODEL', 'COHERE_MODEL', 'OPENROUTER_CHAT_MODEL', 'OLLAMA_BASE_URL', 'OLLAMA_MODEL', 'AI_LOCAL_ONLY'];
const allVars = [...keyVars, ...configVars];
function setEnv(values = {}) {
  const previous = Object.fromEntries(allVars.map(key => [key, process.env[key]]));
  for (const key of allVars) delete process.env[key];
  Object.assign(process.env, values);
  return () => {
    for (const key of allVars) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  };
}

const adapters = [
  ['gemini', 'GEMINI_API_KEY', 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent', 'Gemini answer'],
  ['xai', 'XAI_API_KEY', 'https://api.x.ai/v1/responses', 'Grok answer'],
  ['groq', 'GROQ_API_KEY', 'https://api.groq.com/openai/v1/chat/completions', 'Chat completions answer'],
  ['sambanova', 'SAMBANOVA_API_KEY', 'https://api.sambanova.ai/v1/chat/completions', 'Chat completions answer'],
  ['mistral', 'MISTRAL_API_KEY', 'https://api.mistral.ai/v1/chat/completions', 'Chat completions answer'],
  ['cohere', 'COHERE_API_KEY', 'https://api.cohere.com/v2/chat', 'Cohere answer'],
  ['openrouter', 'OPENROUTER_API_KEY', 'https://openrouter.ai/api/v1/chat/completions', 'Chat completions answer']
];

test('configured self-hosted Ollama is used before external providers', async () => {
  const restore = setEnv({ OLLAMA_BASE_URL: 'http://ollama:11434/', OLLAMA_MODEL: 'llama3.2', GEMINI_API_KEY: 'placeholder' });
  calls.length = 0;
  try {
    const answer = await aiCommands.askAI('Explain gravity');
    assert.equal(answer, 'Local model answer');
    assert.equal(calls[0].url, 'http://ollama:11434/api/chat');
    assert.equal(calls[0].body.model, 'llama3.2');
    assert.equal(calls[0].body.stream, false);
    assert.equal(calls[0].body.messages[1].content, 'Explain gravity');
    assert.equal(calls.length, 1);
  } finally { restore(); }
});

test('each configured AI provider uses its own endpoint, key header, and response parser', async () => {
  for (const [name, keyVar, url, expected] of adapters) {
    const values = { [keyVar]: 'test-placeholder', AI_PROVIDER_ORDER: name };
    if (name === 'openrouter') values.OPENROUTER_CHAT_MODEL = 'provider/test-model';
    const restore = setEnv(values);
    calls.length = 0;
    try {
      const answer = await aiCommands.askAI('Hello');
      assert.equal(answer, expected, `${name} response parser`);
      assert.equal(calls.length, 1, `${name} should make one request`);
      assert.equal(calls[0].url, url);
      if (name === 'gemini') assert.equal(calls[0].options.headers['x-goog-api-key'], 'test-placeholder');
      else assert.equal(calls[0].options.headers.Authorization, 'Bearer test-placeholder');
      assert.match(JSON.stringify(calls[0].body), /plain chat text|Reply concisely|Hello/);
    } finally { restore(); }
  }
});

test('provider failover advances on a transient server failure but does not broadcast prompts to every API', async () => {
  const restore = setEnv({ GEMINI_API_KEY: 'test-gemini', XAI_API_KEY: 'test-xai', AI_PROVIDER_ORDER: 'gemini,xai' });
  calls.length = 0;
  postOverride = async (url, body, options) => {
    if (url.includes('generativelanguage')) {
      const error = new Error('temporary provider failure');
      error.response = { status: 503 };
      throw error;
    }
    return { data: { output: [{ type: 'message', content: [{ type: 'output_text', text: 'Grok backup answer' }] }] } };
  };
  try {
    const answer = await aiCommands.askAI('Private test prompt');
    assert.equal(answer, 'Grok backup answer');
    assert.equal(calls.length, 2);
    assert.match(calls[0].url, /generativelanguage/);
    assert.match(calls[1].url, /api\.x\.ai/);
  } finally { postOverride = null; restore(); }
});

test('authentication and billing failures stop without trying another provider or public fallback', async () => {
  const restore = setEnv({ GEMINI_API_KEY: 'test-gemini', XAI_API_KEY: 'test-xai', AI_PROVIDER_ORDER: 'gemini,xai' });
  calls.length = 0;
  postOverride = async () => {
    const error = new Error('authentication rejected');
    error.response = { status: 401 };
    throw error;
  };
  try {
    assert.equal(await aiCommands.askAI('Hello'), null);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url.includes('generativelanguage'), true);
  } finally { postOverride = null; restore(); }
});

test('AI command uses the no-key public fallback only when not configured as local-only', async () => {
  const restore = setEnv();
  calls.length = 0;
  try {
    const answer = await aiCommands.askAI('Hello');
    assert.equal(answer, 'Pollinations fallback answer');
    assert.equal(calls[0].method, 'get');
    assert.match(calls[0].url, /text\.pollinations\.ai/);
    const system = new URL(calls[0].url).searchParams.get('system');
    assert.match(system, /plain chat text/i);
    assert.doesNotMatch(system, /Knight XMD|KNIGHT AI/i);
  } finally { restore(); }
});

test('local-only mode never calls external AI providers or the public fallback', async () => {
  const restore = setEnv({ AI_LOCAL_ONLY: 'true', GEMINI_API_KEY: 'test-gemini' });
  calls.length = 0;
  try {
    assert.equal(await aiCommands.askAI('Hello'), null);
    assert.equal(calls.length, 0);
  } finally { restore(); }
});
