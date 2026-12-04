const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

const state = { response: null, failure: null };
const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'axios' && parent?.filename.endsWith('/plugins/fun.js')) {
    return {
      get: async () => {
        if (state.failure) throw state.failure;
        return { data: state.response };
      }
    };
  }
  return originalLoad.call(this, request, parent, isMain);
};
const funCommands = require('../plugins/fun');
Module._load = originalLoad;

function jokeCommand(name) {
  return funCommands.find(entry => Array.isArray(entry.command) && entry.command.includes(name));
}
async function runJoke(name) {
  const replies = [];
  await jokeCommand(name).run({ reply: async value => replies.push(String(value)) });
  return replies;
}

test('`.joke` validates the API payload and returns one formatted result', async () => {
  state.failure = null;
  state.response = { setup: 'Why test a bot?', punchline: 'To catch the bugs.' };
  const replies = await runJoke('joke');
  assert.equal(replies.length, 1);
  assert.match(replies[0], /Why test a bot\?/);
  assert.match(replies[0], /To catch the bugs\./);
});

test('`.joke` uses the larger local pool for malformed API responses', async () => {
  state.failure = null;
  state.response = { setup: '', punchline: undefined };
  const replies = await runJoke('joke');
  assert.equal(replies.length, 1);
  assert.match(replies[0], /😂 JOKE/);
  assert.doesNotMatch(replies[0], /undefined|\[object Object\]/);
  assert.ok(replies[0].split('\n').length >= 5);
});

test('`.jokes` returns one local joke on network failure without duplicate replies', async () => {
  state.failure = new Error('offline');
  const replies = await runJoke('jokes');
  state.failure = null;
  assert.equal(replies.length, 1);
  assert.match(replies[0], /😂 JOKE/);
  assert.doesNotMatch(replies[0], /offline/);
});
