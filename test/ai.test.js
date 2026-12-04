const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

const calls = [];
const fakeAxios = {
  post: async (url, body, options) => {
    calls.push({ method: 'post', url, body, options });
    if (url.endsWith('/api/chat')) return { data: { message: { content: 'Local model answer' } } };
    return { data: { choices: [{ message: { content: 'Fallback answer' } }] } };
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

test('AI command uses a configured self-hosted Ollama service without an API key', async () => {
  const oldBase = process.env.OLLAMA_BASE_URL;
  const oldModel = process.env.OLLAMA_MODEL;
  process.env.OLLAMA_BASE_URL = 'http://ollama:11434/';
  process.env.OLLAMA_MODEL = 'llama3.2';
  calls.length = 0;
  try {
    const answer = await aiCommands.askAI('Explain gravity');
    assert.equal(answer, 'Local model answer');
    assert.equal(calls[0].url, 'http://ollama:11434/api/chat');
    assert.equal(calls[0].body.model, 'llama3.2');
    assert.equal(calls[0].body.stream, false);
    assert.equal(calls[0].body.messages[1].content, 'Explain gravity');
  } finally {
    if (oldBase === undefined) delete process.env.OLLAMA_BASE_URL; else process.env.OLLAMA_BASE_URL = oldBase;
    if (oldModel === undefined) delete process.env.OLLAMA_MODEL; else process.env.OLLAMA_MODEL = oldModel;
  }
});

test('AI command falls back to the no-key public provider when Ollama is not configured', async () => {
  const oldBase = process.env.OLLAMA_BASE_URL;
  delete process.env.OLLAMA_BASE_URL;
  calls.length = 0;
  try {
    const answer = await aiCommands.askAI('Hello');
    assert.equal(answer, 'Pollinations fallback answer');
    assert.equal(calls[0].method, 'get');
    assert.match(calls[0].url, /text\.pollinations\.ai/);
    const system = new URL(calls[0].url).searchParams.get('system');
    assert.match(system, /plain chat text/i);
    assert.doesNotMatch(system, /Knight XMD|KNIGHT AI/i);
  } finally {
    if (oldBase === undefined) delete process.env.OLLAMA_BASE_URL; else process.env.OLLAMA_BASE_URL = oldBase;
  }
});
