'use strict';

const PAIRING_CODE_WINDOW_MS = 5 * 60 * 1000;

function isPairingCodeReusable(code, issuedAt, now = Date.now()) {
  if (typeof code !== 'string' || code.length === 0) return false;
  if (!Number.isFinite(issuedAt) || !Number.isFinite(now) || issuedAt > now) return false;
  return now - issuedAt < PAIRING_CODE_WINDOW_MS;
}

module.exports = { PAIRING_CODE_WINDOW_MS, isPairingCodeReusable };
