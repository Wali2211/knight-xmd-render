function reconnectDelayMs(attempt) {
  const count = Number.isFinite(Number(attempt)) ? Math.max(1, Math.floor(Number(attempt))) : 1;
  return Math.min(60000, 5000 * (2 ** Math.min(count - 1, 4)));
}

module.exports = { reconnectDelayMs };
