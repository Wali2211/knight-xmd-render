'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { isDuplicateMessage, shouldProcessUpsert } = require('../src/messageDeduplication');

function message(id, overrides = {}) {
  return { key: { id, remoteJid: '12345@s.whatsapp.net', ...overrides }, message: { conversation: '.joke' } };
}

test('only fresh notify upserts are eligible for command handling', () => {
  assert.equal(shouldProcessUpsert({ type: 'notify' }), true);
  assert.equal(shouldProcessUpsert({ type: 'append' }), false);
  assert.equal(shouldProcessUpsert({}), true);
});

test('duplicate message IDs from repeated upserts are ignored per socket', () => {
  const sock = {};
  const first = message('msg-1');
  assert.equal(isDuplicateMessage(sock, first, 1000), false);
  assert.equal(isDuplicateMessage(sock, { ...first }, 1001), true);
});

test('message deduplication is isolated across chats, senders, and bot sockets', () => {
  const firstSocket = {};
  const secondSocket = {};
  assert.equal(isDuplicateMessage(firstSocket, message('same-id'), 1000), false);
  assert.equal(isDuplicateMessage(firstSocket, message('same-id', { remoteJid: 'group@g.us' }), 1001), false);
  assert.equal(isDuplicateMessage(firstSocket, message('same-id', { participant: '67890@s.whatsapp.net' }), 1002), false);
  assert.equal(isDuplicateMessage(secondSocket, message('same-id'), 1003), false);
});

test('deduplication expires entries and bounds its per-socket cache', () => {
  const sock = {};
  assert.equal(isDuplicateMessage(sock, message('expired'), 1000, { ttlMs: 5, maxEntries: 2 }), false);
  assert.equal(isDuplicateMessage(sock, message('expired'), 1005, { ttlMs: 5, maxEntries: 2 }), false);
  assert.equal(isDuplicateMessage(sock, message('a'), 2000, { ttlMs: 1000, maxEntries: 2 }), false);
  assert.equal(isDuplicateMessage(sock, message('b'), 2001, { ttlMs: 1000, maxEntries: 2 }), false);
  assert.equal(isDuplicateMessage(sock, message('c'), 2002, { ttlMs: 1000, maxEntries: 2 }), false);
  assert.equal(isDuplicateMessage(sock, message('a'), 2003, { ttlMs: 1000, maxEntries: 2 }), false);
});
