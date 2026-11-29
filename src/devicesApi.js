// src/devicesApi.js - NEW - API for public/index.html
// You will add 2 lines in server.js later, we no touch server.js now
'use strict';
const express = require('express');
const router = express.Router();
const deviceStatus = require('./deviceStatus');
const { pairDeviceSlot, logoutDeviceSlot, syncStatus } = require('./multiDevice');
const { requirePairingAccess } = require('./pairingAuth');

// GET /api/devices - List all 2-20
router.get('/devices', (req, res) => {
  syncStatus();
  const all = deviceStatus.getAll();
  // Pairing codes are never returned by public status/list endpoints.
  const safe = {};
  for (const slot in all) {
    const d = { ...all[slot] };
    delete d.number;
    delete d.owner;
    if (d.code) d.code = null;
    safe[slot] = d;
  }
  res.json(safe);
});

// Device status is public; pairing codes are not. Use POST /api/pair/:slot to request
// a code for the phone number supplied by that caller.
router.get('/devices/:slot', (req, res) => {
  syncStatus();
  const slot = String(req.params.slot);
  const all = deviceStatus.getAll();
  const device = all[slot];
  if (!device) return res.json({ success: false, error: 'Device not found' });

  const safeDevice = { ...device, code: null };
  delete safeDevice.number;
  delete safeDevice.owner;
  res.json(safeDevice);
});

// POST /api/pair/5  Body: { phone: "2348012345678" }
// Any number can pair with any slot
router.post('/pair/:slot', requirePairingAccess, async (req, res) => {
  try {
    const slot = parseInt(req.params.slot);
    const phone = String(req.body?.phone || '').replace(/[^0-9]/g, '');
    if (phone.length < 7 || phone.length > 15) return res.status(400).json({ success: false, error: 'Use a valid phone number with country code.' });
    const result = await pairDeviceSlot(slot, phone);
    res.json({ success: result.success, slot, phone, code: result.code || null, message: result.message, owner: phone });
  } catch (e) {
    // ✅ ADDED: Hijack attempt go come here as error from multiDevice.js
    // Example: "Device 5 already ONLINE for 23480..." - user go see am
    res.json({ success: false, error: e.message });
  }
});

// ✅ ADDED: POST /api/logout/:slot Body: { phone: "2348012345678" }
// Only owner fit logout him own device
router.post('/logout/:slot', requirePairingAccess, async (req, res) => {
  try {
    const slot = parseInt(req.params.slot);
    const { phone, owner } = req.body || {};
    const requester = phone || owner || '';
    const result = await logoutDeviceSlot(slot, requester);
    res.json(result);
  } catch (e) {
    res.json({ success: false, error: e.message });
  }
});

module.exports = router;
