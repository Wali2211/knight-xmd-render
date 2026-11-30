'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const page = fs.readFileSync(path.join(root, 'public', 'index.html'), 'utf8');
const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');

test('main pairing page submits without a private access-key field or header', () => {
  assert.doesNotMatch(page, /accessKey|x-pairing-access-key|Pairing access key/i);
  assert.match(page, /fetch\('\/api\/pair'/);
});

test('main POST pairing endpoint is public and rate-limited while logout remains protected', () => {
  assert.match(server, /app\.post\('\/api\/pair',\s*pairingRateLimiter,\s*async\s*\(req,\s*res\)/);
  const pairRoute = server.match(/app\.post\('\/api\/pair',[\s\S]*?\n\}\);/)?.[0] || '';
  assert.doesNotMatch(pairRoute, /requirePairingAccess/);
  assert.match(server, /maxRequests:\s*5/);
  assert.match(server, /app\.post\('\/api\/logout',\s*requirePairingAccess/);
});
