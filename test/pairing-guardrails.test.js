'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { shouldClearAuthState } = require('../src/sessionCleanupPolicy');
const { createPairingRateLimiter } = require('../src/pairingRateLimit');
const { PAIRING_CODE_WINDOW_MS, isPairingCodeReusable } = require('../src/pairingCodePolicy');

test('clears auth state after an unregistered pairing socket closes', () => {
  assert.equal(shouldClearAuthState({ ownsSocket: true, registered: false, statusCode: 408 }), true);
});

test('does not clear auth state for a stale socket that no longer owns the session', () => {
  assert.equal(shouldClearAuthState({ ownsSocket: false, registered: false, statusCode: 408 }), false);
});

test('preserves registered auth after a transient close but clears a logged-out session', () => {
  const loggedOutCodes = [401, 440, 405];
  assert.equal(shouldClearAuthState({ ownsSocket: true, registered: true, statusCode: 408, loggedOutCodes }), false);
  assert.equal(shouldClearAuthState({ ownsSocket: true, registered: true, statusCode: 401, loggedOutCodes }), true);
  assert.equal(shouldClearAuthState({ ownsSocket: true, registered: true, statusCode: '401', loggedOutCodes }), true);
});

test('reuses a pairing code for up to five minutes, but not at or after the expiry boundary', () => {
  const issuedAt = 10_000;
  assert.equal(PAIRING_CODE_WINDOW_MS, 300_000);
  assert.equal(isPairingCodeReusable('ABCD1234', issuedAt, issuedAt), true);
  assert.equal(isPairingCodeReusable('ABCD1234', issuedAt, issuedAt + PAIRING_CODE_WINDOW_MS - 1), true);
  assert.equal(isPairingCodeReusable('ABCD1234', issuedAt, issuedAt + PAIRING_CODE_WINDOW_MS), false);
});

test('does not reuse a missing, empty, or future-dated pairing code', () => {
  assert.equal(isPairingCodeReusable('', 10_000, 10_001), false);
  assert.equal(isPairingCodeReusable(null, 10_000, 10_001), false);
  assert.equal(isPairingCodeReusable('ABCD1234', 10_001, 10_000), false);
});

function invokeLimiter(limiter, ip) {
  const result = { status: 200, headers: {}, body: null, nextCalled: false };
  const req = { ip };
  const res = {
    set(name, value) { result.headers[name] = value; return this; },
    status(status) { result.status = status; return this; },
    json(body) { result.body = body; return this; }
  };
  limiter(req, res, () => { result.nextCalled = true; });
  return result;
}

test('keyless public pairing limiter allows the configured number of attempts and then returns 429', () => {
  let now = 1000;
  const limiter = createPairingRateLimiter({ windowMs: 60_000, maxRequests: 2, now: () => now });
  assert.equal(invokeLimiter(limiter, 'client-a').nextCalled, true);
  assert.equal(invokeLimiter(limiter, 'client-a').nextCalled, true);
  const blocked = invokeLimiter(limiter, 'client-a');
  assert.equal(blocked.nextCalled, false);
  assert.equal(blocked.status, 429);
  assert.equal(blocked.headers['Retry-After'], '60');
  assert.match(blocked.body.message, /Too many pairing attempts/);
  now += 60_000;
  assert.equal(invokeLimiter(limiter, 'client-a').nextCalled, true);
});

test('pairing limiter tracks clients independently', () => {
  const limiter = createPairingRateLimiter({ maxRequests: 1 });
  assert.equal(invokeLimiter(limiter, 'client-a').nextCalled, true);
  assert.equal(invokeLimiter(limiter, 'client-b').nextCalled, true);
});
