const requests = new Map();
const REQUEST_TTL_MS = 15 * 60 * 1000;

const cleanNumber = value => String(value || '').split('@')[0].split(':')[0].replace(/[^0-9]/g, '');

function pruneRequests(now = Date.now()) {
  for (const [key, request] of requests) {
    if (request.expiresAt <= now) requests.delete(key);
  }
}

function resolveTarget(ctx) {
  const mentions = ctx.m?.message?.extendedTextMessage?.contextInfo?.mentionedJid || [];
  if (mentions[0]) {
    const jid = mentions[0];
    const participant = ctx.groupMeta?.participants?.find(p => [p.id, p.lid, p.pn].includes(jid));
    return { number: cleanNumber(participant?.pn || participant?.id || jid), jid };
  }
  const supplied = String(ctx.args?.[0] || '').trim().toLowerCase();
  if (!supplied || ['me', 'myself', 'self'].includes(supplied)) {
    return { number: cleanNumber(ctx.senderNum || ctx.sender), jid: ctx.sender };
  }
  const number = cleanNumber(supplied);
  return number.length >= 7 ? { number, jid: null } : null;
}

const commands = [
  {
    command: ['track'],
    groupOnly: true,
    run: async ctx => {
      const { from, isGroup, m, sock, reply } = ctx;
      if (!isGroup || !String(from || '').endsWith('@g.us')) return reply('Use .track in a group.');
      pruneRequests();
      const target = resolveTarget(ctx);
      if (!target?.number) return reply('Usage: .track @member — this only asks them to share a location voluntarily.');
      const key = `${ctx.botNumber || 'bot'}:${from}:${target.number}`;
      requests.set(key, {
        expiresAt: Date.now() + REQUEST_TTL_MS,
        targetNumber: target.number,
        targetJid: target.jid
      });
      try { await sock.sendMessage(from, { react: { text: '🛰️', key: m.key } }); } catch {}
      const who = target.jid ? `@${target.number}` : `+${target.number}`;
      return reply(`🛰️ *LOCATION REQUEST — WAITING FOR CONSENT*\n\n${who} can choose to share a one-time WhatsApp location in this group within 15 minutes. I cannot locate anyone from a phone number and will not monitor live location.\n\nTo share: WhatsApp attachment → Location → Send your current location. Only a location they choose to post here will be formatted with coordinates and a map link.`, target.jid ? { mentions: [target.jid] } : undefined);
    }
  }
];

async function handleIncomingLocation(sock, message, ctx = {}) {
  const from = ctx.from || message?.key?.remoteJid;
  const senderNumber = cleanNumber(ctx.senderNum || ctx.sender || message?.key?.participant || from);
  if (!from?.endsWith('@g.us') || !senderNumber || message?.key?.fromMe) return false;
  const payload = message?.message?.locationMessage;
  if (!payload) return false;

  pruneRequests();
  const key = `${ctx.botNumber || 'bot'}:${from}:${senderNumber}`;
  const request = requests.get(key);
  if (!request) return false;
  requests.delete(key);

  const lat = Number(payload.degreesLatitude);
  const lon = Number(payload.degreesLongitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) return false;

  const name = String(payload.name || '').trim().slice(0, 120);
  const address = String(payload.address || '').trim().slice(0, 180);
  const accuracy = Number(payload.accuracyInMeters);
  const mapUrl = `https://maps.google.com/?q=${encodeURIComponent(`${lat},${lon}`)}`;
  const lines = [
    '✅ *USER-SHARED LOCATION RECEIVED*',
    `👤 Shared by: @${senderNumber}`,
    ...(name ? [`📍 Name: ${name}`] : []),
    ...(address ? [`🏠 Address supplied with the shared pin: ${address}`] : []),
    `🌐 Latitude: ${lat}`,
    `🌐 Longitude: ${lon}`,
    ...(Number.isFinite(accuracy) && accuracy >= 0 ? [`🎯 Accuracy reported by WhatsApp: ${Math.round(accuracy)} m`] : []),
    `🗺️ Map: ${mapUrl}`,
    '',
    '_This is the one-time location the person chose to share in this group. It is not independently looked up or tracked._'
  ];
  await sock.sendMessage(from, { text: lines.join('\n'), mentions: [ctx.sender || message.key.participant].filter(Boolean) }, { quoted: message });
  return true;
}

module.exports = commands;
module.exports.handleIncomingLocation = handleIncomingLocation;
module.exports._requests = requests;
