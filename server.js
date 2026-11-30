// KNIGHT XMD - Dashboard Server - Fixed with SIMON Engine + 20 DEVICES
const express = require('express');
const path = require('path');
const fs = require('fs-extra');
const config = require('./config');
const { startBot, activeSockets, sessionsDir, clearSessionDirectory } = require('./src/connection');
const devicesApi = require('./src/devicesApi'); // <-- 20 DEVICES - NEW
const { requirePairingAccess } = require('./src/pairingAuth');
const { createPairingRateLimiter } = require('./src/pairingRateLimit');

const app = express();
app.set('trust proxy', 1);
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));
app.use('/api', devicesApi); // <-- 20 DEVICES API - NEW - GET /api/devices , POST /api/pair/:slot
const pairingRateLimiter = createPairingRateLimiter({ windowMs: 10 * 60 * 1000, maxRequests: 5 });

// Public, keyless pairing route. startBot coalesces duplicate requests and reuses a recent code.
app.post('/api/pair', pairingRateLimiter, async (req, res) => {
  try {
    const number = String(req.body?.number || '');
    if (!number) return res.status(400).json({ success: false, message: 'Number required. Example: 2348071569915' });

    const clean = number.replace(/[^0-9]/g, '');
    if (clean.length < 7 || clean.length > 15) {
      return res.status(400).json({ success: false, message: 'Invalid number. Use full number with country code, e.g. 2348071569915' });
    }

    const result = await startBot(clean);
    res.status(result.success ? 200 : 502).json({ ...result, number: clean });
  } catch (e) {
    console.error('[PAIR ERROR]', e?.code || e?.name || 'Error');
    res.status(500).json({ success: false, message: 'Pairing request failed. Wait briefly, then request a fresh code.' });
  }
});

// ========== GETCODE - SIMON STYLE - for browser link ==========
app.get('/getcode', requirePairingAccess, async (req, res) => {
  try {
    let phone = String(req.query.number || req.query.phone || '').replace(/[^0-9]/g, '');
    if (!phone) return res.json({ success: false, message: 'Add ?number=2348071569915' });
    if (phone.length < 7 || phone.length > 15) return res.json({ success: false, message: 'Use a valid phone number with country code.' });
    const result = await startBot(phone);
    if (result.code) {
      return res.json({ success: true, code: result.code, phone, codeFormatted: result.code.match(/.{1,4}/g)?.join("-") });
    }
    res.json(result);
  } catch (e) {
    res.json({ success: false, message: e.message });
  }
});

// ========== STATUS - FIXED, REAL DATA ==========
app.get('/api/status', (req, res) => {
  const bots = Object.keys(activeSockets);
  // Never list phone numbers or pairing codes in this public endpoint.
  // The pairing code is returned only by the explicit pairing request for that number.
  const requestedNumber = String(req.query.number || '').replace(/[^0-9]/g, '');
  res.json({
    success: true,
    online: bots.filter(b => activeSockets[b]?.user).length,
    waiting: bots.filter(b => !activeSockets[b]?.user).length,
    requestedConnected: requestedNumber ? !!activeSockets[requestedNumber]?.user : undefined,
    requestedPairingActive: requestedNumber ? !!activeSockets[requestedNumber]?.pairingCode : undefined,
    uptime: Math.floor((Date.now() - (global.botStart || Date.now())) / 1000),
    prefix: config.prefix,
    mode: config.mode,
    botName: config.botName,
  });
});

// ========== LOGOUT / STOP BOT ==========
app.post('/api/logout', requirePairingAccess, async (req, res) => {
  try {
    const clean = String(req.body?.number || '').replace(/[^0-9]/g, '');
    if (!clean) return res.status(400).json({ success: false, message: 'Number required.' });
    const sock = activeSockets[clean];
    if (sock) {
      try { await sock.logout(); } catch {}
      try { sock.end(); } catch {}
      delete activeSockets[clean];
    }
    const cleared = await clearSessionDirectory(clean, path.join(sessionsDir, clean));
    if (!cleared) return res.status(500).json({ success: false, message: 'Could not clear the WhatsApp session. Try again later.' });
    res.json({ success: true, message: 'Logged out, session cleared. Get new code now.' });
  } catch (e) { res.json({ success: false, message: e.message }); }
});

app.get('/health', (req, res) => res.json({ status: 'ok', time: new Date().toISOString() }));
app.get('/api/ping', (req, res) => res.json({ success: true, message: 'pong' }));

app.get('/', (req, res) => {
  const file = path.join(__dirname, 'public/index.html');
  if (fs.existsSync(file)) return res.sendFile(file);
  res.send(`
    <h1>⚔️ Knight XMD Dashboard</h1>
    <p>Bot is running. Use /api/pair to pair.</p>
    <p>Prefix: ${config.prefix} | Mode: ${config.mode}</p>
    <p>Online bots: ${Object.keys(activeSockets).length}</p>
  `);
});

// ========== FIX: AUTO-START SAVED BOTS ON PANEL RESTART - PANEL + DIRECT + 20 USERS ==========
async function autoRestoreBots() {
  try {
    if (!await fs.pathExists(sessionsDir)) return;
    const folders = await fs.readdir(sessionsDir);
    for (const folder of folders) {
      const clean = String(folder).replace(/[^0-9]/g, '');
      if (!clean) continue;
      const credsPath = path.join(sessionsDir, folder, 'creds.json');
      if (!await fs.pathExists(credsPath)) continue;
      console.log('[RESTORE] Auto-starting a saved WhatsApp session.');
      try {
        await startBot(clean);
      } catch (e) {
        console.log('[RESTORE] Failed to start a saved WhatsApp session:', e.message);
      }
      await new Promise(r => setTimeout(r, 1000));
    }
  } catch (e) {
    console.log('[RESTORE] Error:', e.message);
  }
}

const PORT = process.env.PORT || config.port || 3000;
app.listen(PORT, () => {
  console.log(`⚔️ Knight XMD Dashboard running on port ${PORT}`);
  console.log(`🌐 Open: http://localhost:${PORT}`);
  setTimeout(() => autoRestoreBots(), 2000);
});

process.on('uncaughtException', (e) => console.log('[UNCAUGHT]', e.message, e.stack?.split('\n')[1] || ''));
process.on('unhandledRejection', (e) => console.log('[REJECTION]', e?.message || e));
