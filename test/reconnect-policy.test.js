const test = require('node:test');
const assert = require('node:assert/strict');
const { reconnectDelayMs } = require('../src/reconnectPolicy');

test('transient reconnect attempts use exponential delays up to one minute', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6, 12].map(reconnectDelayMs), [5000, 10000, 20000, 40000, 60000, 60000, 60000]);
});

test('invalid or sub-one attempt numbers use the first retry delay', () => {
  for (const attempt of [undefined, null, 0, -1, NaN, 'not-a-number']) {
    assert.equal(reconnectDelayMs(attempt), 5000);
  }
});
