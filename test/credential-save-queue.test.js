'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createCredentialSaveQueue } = require('../src/credentialSaveQueue');

function deferred() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
}

test('credential writes serialize for the same WhatsApp number', async () => {
  const queue = createCredentialSaveQueue();
  const first = deferred();
  const started = deferred();
  const order = [];
  const a = queue.enqueue('12345', async () => { order.push('first-start'); started.resolve(); await first.promise; order.push('first-end'); });
  const b = queue.enqueue('12345', async () => { order.push('second'); });
  await started.promise;
  assert.deepEqual(order, ['first-start']);
  first.resolve();
  await Promise.all([a, b]);
  assert.deepEqual(order, ['first-start', 'first-end', 'second']);
});

test('drain waits for outstanding credential writes before session-directory removal', async () => {
  const queue = createCredentialSaveQueue();
  const write = deferred();
  let removed = false;
  queue.enqueue('23456', async () => { await write.promise; });
  const cleanup = (async () => { await queue.drain('23456'); removed = true; })();
  await Promise.resolve();
  assert.equal(removed, false);
  write.resolve();
  await cleanup;
  assert.equal(removed, true);
});
