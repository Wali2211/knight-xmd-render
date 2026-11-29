'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { waitForPairingReady } = require('../src/pairingReadiness');

function createSocket() {
  return { ev: new EventEmitter() };
}

test('pairing readiness resolves only after Baileys emits a QR update', async () => {
  const sock = createSocket();
  const ready = waitForPairingReady(sock, 100);
  sock.ev.emit('connection.update', { connection: 'connecting' });
  sock.ev.emit('connection.update', { qr: 'opaque-qr-ref' });
  await ready;
  assert.equal(sock.ev.listenerCount('connection.update'), 0);
});

test('pairing readiness rejects when the socket closes before a QR update', async () => {
  const sock = createSocket();
  const ready = waitForPairingReady(sock, 100);
  sock.ev.emit('connection.update', {
    connection: 'close',
    lastDisconnect: { error: { output: { statusCode: 401 } } }
  });
  await assert.rejects(ready, /closed before pairing was ready \(401\)/);
  assert.equal(sock.ev.listenerCount('connection.update'), 0);
});

test('pairing readiness rejects after its bounded timeout', async () => {
  const sock = createSocket();
  await assert.rejects(waitForPairingReady(sock, 10), /Timed out waiting/);
  assert.equal(sock.ev.listenerCount('connection.update'), 0);
});
