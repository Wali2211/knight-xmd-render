'use strict';

function createCredentialSaveQueue() {
  const pending = new Map();

  function enqueue(key, write) {
    if (typeof write !== 'function') throw new TypeError('Credential write must be a function');
    const previous = pending.get(key) || Promise.resolve();
    let current;
    current = previous
      .catch(() => {})
      .then(write)
      .finally(() => {
        if (pending.get(key) === current) pending.delete(key);
      });
    pending.set(key, current);
    return current;
  }

  async function drain(key) {
    const current = pending.get(key);
    if (current) await current.catch(() => {});
  }

  return { enqueue, drain };
}

module.exports = { createCredentialSaveQueue };
