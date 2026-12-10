const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');

const botNumber = `${process.pid}${Date.now().toString().slice(-5)}`;
const sessionDir = path.join(__dirname, '..', 'sessions', botNumber);
const sessionDbPath = path.join(sessionDir, 'db.json');
const calls = [];
const fakeAuto = {
  handleAuto: async () => {},
  handleAIReply: async (sock, message, context) => {
    calls.push({ message, context, setting: global.db?.settings?.autoReply });
    return true;
  },
  restoreAuto: () => {}
};
const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === '../plugins/auto' && parent?.filename.endsWith('/src/handler.js')) return fakeAuto;
  return originalLoad.call(this, request, parent, isMain);
};
const handler = require('../src/handler');
Module._load = originalLoad;

test('message handler routes an eligible direct message to the auto-reply engine', async () => {
  fs.mkdirSync(sessionDir, { recursive: true });
  fs.writeFileSync(sessionDbPath, JSON.stringify({ settings: { autoReply: true }, banned: [], warnings: {}, anti: {} }));
  calls.length = 0;
  const sock = { user: { id: `${botNumber}@s.whatsapp.net` }, sendMessage: async () => {} };
  const message = {
    key: { remoteJid: '2341111111111@s.whatsapp.net', id: `auto-test-${process.pid}`, fromMe: false },
    message: { conversation: 'Hello, how are you?' }
  };
  try {
    await handler.handleMessage(sock, { type: 'notify', messages: [message] }, botNumber, {
      prefix: '.', mode: 'public', owner: botNumber
    });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].setting, true);
    assert.equal(calls[0].context.body, 'Hello, how are you?');
    assert.equal(calls[0].context.isGroup, false);
  } finally {
    fs.rmSync(sessionDir, { recursive: true, force: true });
  }
});

test('private-mode message handling still dispatches an enabled auto-reply for a non-owner', async () => {
  fs.mkdirSync(sessionDir, { recursive: true });
  fs.writeFileSync(sessionDbPath, JSON.stringify({ settings: { autoReply: true }, banned: [], warnings: {}, anti: {} }));
  calls.length = 0;
  const sock = { user: { id: `${botNumber}@s.whatsapp.net` }, sendMessage: async () => {} };
  const message = {
    key: { remoteJid: '2341111111111@s.whatsapp.net', id: `private-auto-test-${process.pid}`, fromMe: false },
    message: { conversation: 'Hello from private mode' }
  };
  try {
    await handler.handleMessage(sock, { type: 'notify', messages: [message] }, botNumber, {
      prefix: '.', mode: 'private', owner: botNumber
    });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].context.sessionMode, 'private');
    assert.equal(calls[0].context.isOwner, false);
    assert.equal(calls[0].setting, true);
  } finally {
    fs.rmSync(sessionDir, { recursive: true, force: true });
  }
});
