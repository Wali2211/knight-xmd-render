'use strict';

function createPairingRateLimiter({
  windowMs = 10 * 60 * 1000,
  maxRequests = 5,
  maxClients = 5000,
  now = () => Date.now()
} = {}) {
  const clients = new Map();

  return function pairingRateLimiter(req, res, next) {
    const client = req.ip || req.socket?.remoteAddress || 'unknown';
    const currentTime = now();

    for (const [key, bucket] of clients) {
      if (bucket.resetAt <= currentTime) clients.delete(key);
    }

    let bucket = clients.get(client);
    if (!bucket) {
      if (clients.size >= maxClients) {
        const oldestClient = clients.keys().next().value;
        if (oldestClient !== undefined) clients.delete(oldestClient);
      }
      bucket = { count: 0, resetAt: currentTime + windowMs };
      clients.set(client, bucket);
    }

    if (bucket.count >= maxRequests) {
      const retryAfterSeconds = Math.max(1, Math.ceil((bucket.resetAt - currentTime) / 1000));
      res.set('Retry-After', String(retryAfterSeconds));
      return res.status(429).json({
        success: false,
        message: `Too many pairing attempts. Wait ${retryAfterSeconds} seconds before trying again.`
      });
    }

    bucket.count += 1;
    return next();
  };
}

module.exports = { createPairingRateLimiter };
