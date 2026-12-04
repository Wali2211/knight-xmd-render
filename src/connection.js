// KNIGHT XMD - Connection - Fixed with SIMON MD Engine
const { 
  default: makeWASocket, 
  useMultiFileAuthState, 
  DisconnectReason, 
  fetchLatestWaWebVersion,
  makeCacheableSignalKeyStore,
  Browsers 
} = require('@whiskeysockets/baileys');
const pino = require('pino');
const fs = require('fs-extra');
const path = require('path');
const config = require('../config');
const { handleMessage } = require('./handler');
const { waitForPairingReady } = require('./pairingReadiness');
const { shouldClearAuthState } = require('./sessionCleanupPolicy');
const { PAIRING_CODE_WINDOW_MS, isPairingCodeReusable } = require('./pairingCodePolicy');
const { reconnectDelayMs } = require('./reconnectPolicy');
const { createCredentialSaveQueue } = require('./credentialSaveQueue');

const activeSockets = {};
const reconnectJobs = new Map();
const reconnectAttempts = new Map();
const credentialSaveQueue = createCredentialSaveQueue();
const sessionsDir = process.env.SESSION_DIR
  ? path.resolve(process.env.SESSION_DIR)
  : path.join(__dirname, '..', 'sessions');
fs.ensureDirSync(sessionsDir);

if (!global.db) global.db = { users: {}, groups: {}, settings: {}, warnings: {}, anti: {}, banned: [] };
if (!global.db.banned) global.db.banned = [];
if (!global.db.warnings) global.db.warnings = {};
if (!global.db.anti) global.db.anti = {};
if (!global.db.settings) global.db.settings = {};
if (!global.botStart) global.botStart = Date.now();

function getSessionSettingsPath(clean) {
  return path.join(sessionsDir, clean, 'settings.json');
}

function loadSessionSettings(clean) {
  try {
    const file = getSessionSettingsPath(clean);
    if (fs.existsSync(file)) {
      const data = JSON.parse(fs.readFileSync(file, 'utf8'));
      data.owner = clean;
      if (!data.prefix) data.prefix = config.prefix || '.';
      if (!data.mode) data.mode = config.mode || 'public';
      return data;
    }
  } catch {}
  const fresh = {
    owner: clean,
    prefix: config.prefix || '.',
    mode: config.mode || 'public',
    language: config.language || 'en',
    botName: config.botName || 'Knight XMD',
    creatorNumber: clean
  };
  try { fs.writeFileSync(getSessionSettingsPath(clean), JSON.stringify(fresh, null, 2)); } catch {}
  return fresh;
}

function saveSessionSettings(clean, settings) {
  try {
    settings.owner = clean;
    fs.writeFileSync(getSessionSettingsPath(clean), JSON.stringify(settings, null, 2));
  } catch {}
}

global.getSessionSettings = loadSessionSettings;
global.saveSessionSettings = saveSessionSettings;

function cancelReconnect(clean) {
  const timer = reconnectJobs.get(clean);
  if (timer) clearTimeout(timer);
  reconnectJobs.delete(clean);
  reconnectAttempts.delete(clean);
}

function scheduleReconnect(clean) {
  if (reconnectJobs.has(clean)) return;
  const attempt = (reconnectAttempts.get(clean) || 0) + 1;
  reconnectAttempts.set(clean, attempt);
  const delayMs = reconnectDelayMs(attempt);
  const timer = setTimeout(async () => {
    reconnectJobs.delete(clean);
    if (activeSockets[clean]) return;
    try {
      const result = await startBot(clean);
      if (!result?.success) {
        console.log(`[KNIGHT] Reconnect attempt ${attempt} did not start; retrying with backoff.`);
        scheduleReconnect(clean);
      }
    } catch (error) {
      console.log(`[KNIGHT] Reconnect attempt ${attempt} failed (${error?.code || error?.name || 'Error'}); retrying with backoff.`);
      scheduleReconnect(clean);
    }
  }, delayMs);
  timer.unref?.();
  reconnectJobs.set(clean, timer);
  console.log(`[KNIGHT] Scheduled WhatsApp reconnect attempt ${attempt} in ${Math.ceil(delayMs / 1000)} seconds.`);
}

const startRequests = new Map();
const pendingSessionCleanups = new Map();
const WA_WEB_VERSION_CACHE_MS = 15 * 60 * 1000;
let cachedWaWebVersion = null;
let cachedWaWebVersionAt = 0;
let pendingWaWebVersionRequest = null;

function getCurrentWaWebVersion() {
  if (cachedWaWebVersion && Date.now() - cachedWaWebVersionAt < WA_WEB_VERSION_CACHE_MS) {
    return Promise.resolve({ version: cachedWaWebVersion, isLatest: true });
  }
  if (pendingWaWebVersionRequest) return pendingWaWebVersionRequest;

  pendingWaWebVersionRequest = fetchLatestWaWebVersion({ timeout: 45000 })
    .then((result) => {
      const valid = result?.isLatest
        && Array.isArray(result.version)
        && result.version.length === 3
        && result.version.every((part) => Number.isInteger(part) && part > 0);
      if (valid) {
        cachedWaWebVersion = result.version;
        cachedWaWebVersionAt = Date.now();
      }
      return result;
    })
    .finally(() => {
      pendingWaWebVersionRequest = null;
    });
  return pendingWaWebVersionRequest;
}

function clearSessionDirectory(clean, sessionPath) {
  cancelReconnect(clean);
  const existingCleanup = pendingSessionCleanups.get(clean);
  if (existingCleanup) return existingCleanup;

  let cleanupPromise;
  cleanupPromise = Promise.resolve()
    .then(async () => {
      await credentialSaveQueue.drain(clean);
      await fs.remove(sessionPath);
    })
    .then(() => true)
    .catch((error) => {
      console.error('[AUTH] Failed to clear stale session directory:', error?.code || error?.name || 'Error');
      return false;
    })
    .finally(() => {
      if (pendingSessionCleanups.get(clean) === cleanupPromise) pendingSessionCleanups.delete(clean);
    });
  pendingSessionCleanups.set(clean, cleanupPromise);
  return cleanupPromise;
}

async function logoutSession(number) {
  const clean = String(number).replace(/[^0-9]/g, '');
  if (clean.length < 7 || clean.length > 15) throw new Error('Use a valid phone number with country code.');
  cancelReconnect(clean);
  const sock = activeSockets[clean];
  if (sock && activeSockets[clean] === sock) delete activeSockets[clean];

  if (sock) {
    let timer;
    try {
      const logoutAttempt = Promise.resolve().then(() => sock.logout()).catch(() => {});
      await Promise.race([
        logoutAttempt,
        new Promise(resolve => {
          timer = setTimeout(resolve, 3000);
          timer.unref?.();
        })
      ]);
    } catch {}
    finally { if (timer) clearTimeout(timer); }
    try { sock.end(); } catch {}
  }

  return clearSessionDirectory(clean, path.join(sessionsDir, clean));
}

function startBot(number) {
  const clean = String(number).replace(/[^0-9]/g, '');
  if (clean.length < 7 || clean.length > 15) {
    return Promise.resolve({ success: false, message: 'Use a valid phone number with country code.' });
  }
  if (startRequests.has(clean)) return startRequests.get(clean);

  const request = startBotInternal(clean).then((result) => {
    if (!result?.success) {
      try {
        const creds = fs.readJsonSync(path.join(sessionsDir, clean, 'creds.json'));
        if (creds.registered) scheduleReconnect(clean);
      } catch {}
    }
    return result;
  });
  startRequests.set(clean, request);
  const clearRequest = () => {
    if (startRequests.get(clean) === request) startRequests.delete(clean);
  };
  request.then(clearRequest, clearRequest);
  return request;
}

async function startBotInternal(clean) {
  const sessionPath = path.join(sessionsDir, clean);
  const pendingCleanup = pendingSessionCleanups.get(clean);
  if (pendingCleanup && !await pendingCleanup) {
    return { success: false, message: 'Could not reset the previous WhatsApp session. Try again later.' };
  }

  const old = activeSockets[clean];
  if (old) {
    if (old.user) {
      return { success: true, message: 'Already connected', code: null, alreadyConnected: true };
    }
    if (old.pairingPromise) return old.pairingPromise;
    if (old.registered) {
      return { success: true, code: null, message: 'WhatsApp is finishing device registration. Wait for it to connect.' };
    }
    if (isPairingCodeReusable(old.pairingCode, old.pairingCodeAt)) {
      return { success: true, code: old.pairingCode, message: 'Use the current pairing code; do not request another yet.' };
    }
    const oldWasRegistered = Boolean(old.registered || old.user);
    if (activeSockets[clean] === old) delete activeSockets[clean];
    try { old.end(); } catch {}
    if (!oldWasRegistered && !await clearSessionDirectory(clean, sessionPath)) {
      return { success: false, message: 'Could not reset the previous WhatsApp pairing attempt. Try again later.' };
    }
  }

  let versionResult;
  try {
    versionResult = await getCurrentWaWebVersion();
  } catch (error) {
    console.error('[PAIR] Live WhatsApp Web version lookup failed:', error?.code || error?.name || 'Error');
  }
  if (!versionResult?.isLatest || !Array.isArray(versionResult.version) || versionResult.version.length !== 3 || !versionResult.version.every((part) => Number.isInteger(part) && part > 0)) {
    console.error('[PAIR] No current WhatsApp Web version was available.');
    return { success: false, message: 'Could not check WhatsApp compatibility right now. Wait briefly and try again.' };
  }
  const version = versionResult.version;
  console.log('[PAIR] Using live WhatsApp Web version:', version.join('.'));

  await fs.ensureDir(sessionPath);
  const sessionSettings = loadSessionSettings(clean);
  const { state, saveCreds } = await useMultiFileAuthState(sessionPath);

  const sock = makeWASocket({
    version,
    logger: pino({ level: 'silent' }),
    browser: Browsers.macOS('Chrome'),
    auth: {
      creds: state.creds,
      keys: makeCacheableSignalKeyStore(state.keys, pino({ level: 'silent' }))
    },
    markOnlineOnConnect: config.autoOnline || false,
    syncFullHistory: false,
    qrTimeout: PAIRING_CODE_WINDOW_MS,
    connectTimeoutMs: 60000,
    keepAliveIntervalMs: 30000,
    retryRequestDelayMs: 2000
  });

  activeSockets[clean] = sock;
  sock.pairingCode = null;
  sock.sessionOwner = clean;
  sock.sessionSettings = sessionSettings;
  sock.sessionNumber = clean;
  sock.registered = state.creds.registered;
  sock.pairingCodeAt = 0;
  sock.pairingPromise = null;

  sock.ev.on('creds.update', (...args) => {
    if (activeSockets[clean] !== sock) return;
    sock.registered = Boolean(state.creds.registered);
    credentialSaveQueue.enqueue(clean, () => {
      if (activeSockets[clean] !== sock) return;
      return saveCreds(...args);
    }).catch((error) => {
      console.error('[AUTH] Failed to save session credentials:', error?.code || error?.name || 'Error');
    });
  });

  sock.ev.on('connection.update', async (u) => {
    const { connection, lastDisconnect } = u;
    if (connection === 'open') {
      cancelReconnect(clean);
      console.log(`✅ Knight XMD ONLINE | Prefix: ${sessionSettings.prefix}`);
      sock.pairingCode = null;
      sock.registered = true;
      try {
        await sock.updateProfileStatus(`Knight XMD | By ${config.creatorName} | Prefix ${sessionSettings.prefix} | Type ${sessionSettings.prefix}menu`).catch(() => {});
      } catch {}
    }
    if (connection === 'close') {
      const ownsSocket = activeSockets[clean] === sock;
      sock.pairingCode = null;
      const code = lastDisconnect?.error?.output?.statusCode;
      const registered = Boolean(state.creds.registered || sock.registered);
      const clearAuth = shouldClearAuthState({
        ownsSocket,
        registered,
        statusCode: code,
        loggedOutCodes: [DisconnectReason.loggedOut, 401, 440, 405]
      });
      if (ownsSocket) delete activeSockets[clean];
      console.log('[KNIGHT] WhatsApp connection closed:', code || 'unknown');
      if (clearAuth) {
        const cleared = await clearSessionDirectory(clean, sessionPath);
        if (cleared) {
          console.log(registered
            ? '[KNIGHT] Logged-out WhatsApp session cleared; request a fresh pairing code.'
            : '[KNIGHT] Unregistered pairing session cleared; request a fresh code.');
        }
      } else if (ownsSocket && registered) {
        scheduleReconnect(clean);
      } else if (ownsSocket) {
        console.log('[KNIGHT] Stale socket ended; a newer session remains active.');
      }
    }
  });

  sock.ev.on('messages.upsert', async (up) => {
    try {
      const liveSettings = loadSessionSettings(clean);
      sock.sessionSettings = liveSettings;
      if (config.autoViewStatus || global.db.settings?.autoView) {
        for (const m of up.messages) {
          if (m.key.remoteJid === 'status@broadcast') {
            try {
              await sock.readMessages([m.key]);
              if (global.db.settings?.autoLikeStatus) {
                await sock.sendMessage('status@broadcast', { react: { text: '❤️', key: m.key } }).catch(() => {});
              }
            } catch {}
          }
        }
      }
      await handleMessage(sock, up, clean, liveSettings);
    } catch (e) { console.log('[UP ERROR]', e.message); }
  });

  sock.ev.on('messages.update', async (updates) => {
    try {
      for (const u of updates) {
        if (u.update?.message === null && global.db.anti?.[u.key.remoteJid]?.antidelete) {
          console.log(`[ANTI-DELETE] Deleted in ${u.key.remoteJid}`);
        }
      }
    } catch {}
  });

  if (!state.creds.registered) {
    const pairingPromise = (async () => {
      try {
        await waitForPairingReady(sock);
        if (activeSockets[clean] !== sock) throw new Error('WhatsApp connection closed; request a fresh code.');
        const code = await sock.requestPairingCode(clean);
        if (activeSockets[clean] !== sock) throw new Error('WhatsApp connection closed; request a fresh code.');
        sock.pairingCode = String(code);
        sock.pairingCodeAt = Date.now();
        console.log('[PAIR] Pairing code issued.');
        return { success: true, code: String(code), message: 'Enter this code promptly in WhatsApp → Linked devices → Link with phone number.' };
      } catch (error) {
        console.error('[PAIR] Pairing request failed:', error?.output?.statusCode || error?.code || error?.name || 'Error');
        if (activeSockets[clean] === sock) {
          delete activeSockets[clean];
          try { sock.end(); } catch {}
          if (!state.creds.registered && !sock.registered) {
            await clearSessionDirectory(clean, sessionPath);
          }
        }
        return { success: false, message: error.message || 'Pairing failed. Please request a fresh code.' };
      }
    })();
    sock.pairingPromise = pairingPromise;
    pairingPromise.then(() => {
      if (sock.pairingPromise === pairingPromise) sock.pairingPromise = null;
    }, () => {
      if (sock.pairingPromise === pairingPromise) sock.pairingPromise = null;
    });
    return pairingPromise;
  }

  return { success: true, message: 'Bot connected / waiting', code: null };
}

module.exports = { startBot, activeSockets, sessionsDir, loadSessionSettings, saveSessionSettings, clearSessionDirectory, logoutSession, scheduleReconnect, cancelReconnect };
