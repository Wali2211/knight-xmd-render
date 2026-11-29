'use strict';

function waitForPairingReady(sock, timeoutMs = 30000) {
  return new Promise((resolve, reject) => {
    let settled = false;
    let timer;

    const cleanup = () => {
      clearTimeout(timer);
      if (typeof sock.ev.off === 'function') sock.ev.off('connection.update', onUpdate);
      else if (typeof sock.ev.removeListener === 'function') sock.ev.removeListener('connection.update', onUpdate);
    };

    const finish = (error) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (error) reject(error);
      else resolve();
    };

    const onUpdate = (update) => {
      if (update?.qr) return finish();
      if (update?.connection === 'close') {
        const code = update.lastDisconnect?.error?.output?.statusCode;
        return finish(new Error(code
          ? `WhatsApp closed before pairing was ready (${code})`
          : 'WhatsApp closed before pairing was ready'));
      }
    };

    timer = setTimeout(() => {
      finish(new Error('Timed out waiting for WhatsApp pairing readiness'));
    }, timeoutMs);
    sock.ev.on('connection.update', onUpdate);
  });
}

module.exports = { waitForPairingReady };
