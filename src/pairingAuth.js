'use strict';

const crypto = require('node:crypto');

function requirePairingAccess(req, res, next) {
  const expected = String(process.env.PAIRING_ACCESS_KEY || '');
  if (!expected) {
    return res.status(503).json({
      success: false,
      message: 'Pairing access is not configured. Contact the service owner.'
    });
  }

  const supplied = String(req.headers?.['x-pairing-access-key'] || '');
  const expectedBuffer = Buffer.from(expected);
  const suppliedBuffer = Buffer.from(supplied);
  const matches = expectedBuffer.length === suppliedBuffer.length
    && crypto.timingSafeEqual(expectedBuffer, suppliedBuffer);

  if (!matches) {
    return res.status(401).json({ success: false, message: 'Invalid pairing access key.' });
  }

  return next();
}

module.exports = { requirePairingAccess };
