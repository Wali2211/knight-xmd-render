'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { requirePairingAccess } = require('../src/pairingAuth');

function callMiddleware(header) {
  let statusCode = 200;
  let body;
  let continued = false;
  const req = { headers: header ? { 'x-pairing-access-key': header } : {} };
  const res = {
    status(code) { statusCode = code; return this; },
    json(value) { body = value; return this; }
  };
  requirePairingAccess(req, res, () => { continued = true; });
  return { statusCode, body, continued };
}

test('pairing access fails closed when no key is configured', () => {
  const previous = process.env.PAIRING_ACCESS_KEY;
  delete process.env.PAIRING_ACCESS_KEY;
  try {
    const result = callMiddleware('anything');
    assert.equal(result.statusCode, 503);
    assert.equal(result.continued, false);
  } finally {
    if (previous === undefined) delete process.env.PAIRING_ACCESS_KEY;
    else process.env.PAIRING_ACCESS_KEY = previous;
  }
});

test('pairing access rejects an incorrect key', () => {
  const previous = process.env.PAIRING_ACCESS_KEY;
  process.env.PAIRING_ACCESS_KEY = 'correct-secret';
  try {
    const result = callMiddleware('wrong-secret');
    assert.equal(result.statusCode, 401);
    assert.equal(result.continued, false);
  } finally {
    if (previous === undefined) delete process.env.PAIRING_ACCESS_KEY;
    else process.env.PAIRING_ACCESS_KEY = previous;
  }
});

test('pairing access accepts the configured key', () => {
  const previous = process.env.PAIRING_ACCESS_KEY;
  process.env.PAIRING_ACCESS_KEY = 'correct-secret';
  try {
    const result = callMiddleware('correct-secret');
    assert.equal(result.statusCode, 200);
    assert.equal(result.continued, true);
  } finally {
    if (previous === undefined) delete process.env.PAIRING_ACCESS_KEY;
    else process.env.PAIRING_ACCESS_KEY = previous;
  }
});
