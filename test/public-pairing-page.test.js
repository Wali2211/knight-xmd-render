'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const page = fs.readFileSync(path.join(root, 'public', 'index.html'), 'utf8');
const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
const connection = fs.readFileSync(path.join(root, 'src', 'connection.js'), 'utf8');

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
  assert.match(server, /const cleared = await logoutSession\(clean\)/);
});

test('pairing uses the live WhatsApp Web version and a five-minute QR-reference timeout', () => {
  assert.match(connection, /fetchLatestWaWebVersion/);
  assert.match(connection, /fetchLatestWaWebVersion\(\{ timeout: 45000 \}\)/);
  assert.match(connection, /WA_WEB_VERSION_CACHE_MS = 15 \* 60 \* 1000/);
  assert.doesNotMatch(connection, /fetchLatestBaileysVersion/);
  assert.match(connection, /qrTimeout:\s*PAIRING_CODE_WINDOW_MS/);
  assert.match(server, /requestedPairingActive:/);
  assert.match(page, /PAIRING_CODE_WINDOW_MS\s*=\s*5\s*\*\s*60\s*\*\s*1000/);
  assert.match(page, /codeCountdown/);
  assert.match(page, /const totalSeconds = Math\.ceil\(remaining \/ 1000\)/);
  assert.match(page, /const seconds = String\(totalSeconds % 60\)/);
});
