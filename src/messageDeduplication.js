'use strict';

const DEFAULT_TTL_MS = 10 * 60 * 1000;
const DEFAULT_MAX_ENTRIES = 5000;
const seenBySocket = new WeakMap();

function shouldProcessUpsert(update) {
  return !update?.type || update.type === 'notify';
}

function messageKey(message) {
  const key = message?.key;
  if (!key?.id || !key?.remoteJid) return null;
  return [key.remoteJid, key.participant || key.participantPn || '', key.id].join('\u0000');
}

function isDuplicateMessage(sock, message, now = Date.now(), options = {}) {
  const key = messageKey(message);
  if (!sock || typeof sock !== 'object' || !key) return false;

  let seen = seenBySocket.get(sock);
  if (!seen) {
    seen = new Map();
    seenBySocket.set(sock, seen);
  }

  const ttlMs = Number.isFinite(options.ttlMs) ? Math.max(0, options.ttlMs) : DEFAULT_TTL_MS;
  const maxEntries = Number.isInteger(options.maxEntries) ? Math.max(1, options.maxEntries) : DEFAULT_MAX_ENTRIES;
  const expiresAt = seen.get(key);
  if (expiresAt !== undefined && expiresAt > now) return true;
  if (expiresAt !== undefined) seen.delete(key);

  seen.set(key, now + ttlMs);
  if (seen.size > maxEntries) {
    for (const [entry, expiry] of seen) {
      if (expiry <= now) seen.delete(entry);
    }
    while (seen.size > maxEntries) seen.delete(seen.keys().next().value);
  }
  return false;
}

module.exports = { shouldProcessUpsert, isDuplicateMessage, DEFAULT_TTL_MS, DEFAULT_MAX_ENTRIES };
