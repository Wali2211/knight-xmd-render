'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const packageJson = require(path.join(root, 'package.json'));
const socketPath = path.join(root, 'node_modules', '@whiskeysockets', 'baileys', 'lib', 'Socket', 'socket.js');
const patchPath = path.join(root, 'patches', '@whiskeysockets+baileys+6.7.24.patch');

test('Baileys pairing code is returned only after the server IQ acknowledgement', () => {
  assert.equal(packageJson.dependencies['@whiskeysockets/baileys'], '6.7.24');
  assert.match(packageJson.scripts.postinstall, /^patch-package\b/);
  assert.equal(fs.existsSync(patchPath), true);

  const socketSource = fs.readFileSync(socketPath, 'utf8');
  const start = socketSource.indexOf('const requestPairingCode = async (phoneNumber, customPairingCode) => {');
  const end = socketSource.indexOf('async function generatePairingKey()', start);
  assert.ok(start >= 0 && end > start, 'expected Baileys pairing method to be present');

  const method = socketSource.slice(start, end);
  const queryIndex = method.indexOf('await query(');
  const saveCredsIndex = method.indexOf('authState.creds.me =');
  const credsUpdateIndex = method.indexOf("ev.emit('creds.update', authState.creds)");
  assert.ok(queryIndex >= 0, 'pairing must await WhatsApp’s IQ response');
  assert.equal(method.includes('await sendNode('), false, 'fire-and-forget pairing requests must not return a code');
  assert.ok(saveCredsIndex > queryIndex, 'credentials are saved only after server acceptance');
  assert.ok(credsUpdateIndex > saveCredsIndex, 'credential updates follow server acceptance');
  assert.match(method, /authState\.creds\.pairingCode = undefined/);
});
