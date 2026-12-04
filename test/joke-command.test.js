'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

const state = { fail: false };
const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'axios' && parent?.filename.endsWith('/plugins/fun.js')) {
    return {
      get: async () => {
        if (state.fail) throw new Error('provider unavailable');
        return { data: { setup: 'Why did the code pass?', punchline: 'Because it had tests.' } };
      }
    };
  }
  return originalLoad.call(this, request, parent, isMain);
};
const funCommands = require('../plugins/fun');
Module._load = originalLoad;
const jokeCommand = funCommands.find(plugin => Array.isArray(plugin.command) && plugin.command.includes('joke'));

test.beforeEach(() => { state.fail = false; });

test('`.joke` and `.jokes` alias one handler and each invocation sends exactly one response', async () => {
  assert.ok(jokeCommand.command.includes('jokes'));
  for (const alias of ['joke', 'jokes']) {
    const sent = [];
    await jokeCommand.run({ reply: async text => sent.push(text), command: alias });
    assert.equal(sent.length, 1);
    assert.match(sent[0], /JOKE/);
  }
});

test('the joke fallback also sends only one response', async () => {
  state.fail = true;
  const sent = [];
  await jokeCommand.run({ reply: async text => sent.push(text) });
  assert.equal(sent.length, 1);
  assert.match(sent[0], /JOKE/);
});
