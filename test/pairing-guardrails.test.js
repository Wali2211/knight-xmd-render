'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { shouldClearAuthState } = require('../src/sessionCleanupPolicy');
const { createPairingRateLimiter } = require('../src/pairingRateLimit');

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
