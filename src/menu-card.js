const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');

const WIDTH = 1080;
const HEADER_HEIGHT = 360;
const AVATAR_SIZE = 196;
const HERO_PATH = path.join(__dirname, '../public/assets/knight-hero.jpg');
const HERO_BUFFER = fs.readFileSync(HERO_PATH);

function escapeXml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function menuLines(text) {
  const lines = String(text || '').replace(/\r/g, '').split('\n');
  if (!lines.length || lines.length > 180 || String(text || '').length > 9000) {
    throw new Error('Menu text is outside the supported image-card bounds');
  }
  return lines.map(line => line.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' '));
}

async function makeAvatar(input) {
  let source = input;
  if (!Buffer.isBuffer(source) || source.length < 32 || source.length > 2 * 1024 * 1024) source = HERO_BUFFER;
  try {
    await sharp(source).metadata();
  } catch {
    source = HERO_BUFFER;
  }
  const mask = Buffer.from(`<svg width="${AVATAR_SIZE}" height="${AVATAR_SIZE}" xmlns="http://www.w3.org/2000/svg"><circle cx="${AVATAR_SIZE / 2}" cy="${AVATAR_SIZE / 2}" r="${AVATAR_SIZE / 2 - 2}" fill="#fff"/></svg>`);
  return sharp(source)
    .rotate()
    .resize(AVATAR_SIZE, AVATAR_SIZE, { fit: 'cover' })
    .composite([{ input: mask, blend: 'dest-in' }])
    .png()
    .toBuffer();
}

async function createMenuCard(text, avatarBuffer = null) {
  const lines = menuLines(text);
  const fontSize = lines.length > 65 ? 16 : 19;
  const lineHeight = fontSize + 7;
  const contentTop = HEADER_HEIGHT + 54;
  const height = contentTop + lines.length * lineHeight + 54;
  const lineMarkup = lines.map((line, index) => {
    const y = contentTop + fontSize + index * lineHeight;
    const accent = /^[╭╰]/u.test(line) || /𝐄𝐍𝐃|COMMAND GUIDE|COMMAND PANEL/u.test(line)
      ? '#c4b5fd'
      : '#e5e7eb';
    return `<text x="42" y="${y}" fill="${accent}" font-size="${fontSize}" font-family="DejaVu Sans, Noto Sans, Arial, sans-serif" xml:space="preserve">${escapeXml(line)}</text>`;
  }).join('');
  const svg = Buffer.from(`<svg width="${WIDTH}" height="${height}" viewBox="0 0 ${WIDTH} ${height}" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="headerShade" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#060816" stop-opacity="0.72"/><stop offset="1" stop-color="#111827" stop-opacity="0.3"/></linearGradient>
      <linearGradient id="glow" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#8b5cf6"/><stop offset="1" stop-color="#22d3ee"/></linearGradient>
    </defs>
    <rect x="0" y="0" width="${WIDTH}" height="${HEADER_HEIGHT}" fill="url(#headerShade)"/>
    <rect x="0" y="${HEADER_HEIGHT}" width="${WIDTH}" height="${height - HEADER_HEIGHT}" fill="#080d1a"/>
    <rect x="32" y="${HEADER_HEIGHT + 18}" width="${WIDTH - 64}" height="${height - HEADER_HEIGHT - 36}" rx="28" fill="#10182a" stroke="#3b315f" stroke-width="2"/>
    <circle cx="${64 + AVATAR_SIZE / 2}" cy="${78 + AVATAR_SIZE / 2}" r="${AVATAR_SIZE / 2 + 7}" fill="none" stroke="url(#glow)" stroke-width="6"/>
    <text x="300" y="154" fill="#ffffff" font-size="48" font-weight="700" font-family="DejaVu Sans, Noto Sans, Arial, sans-serif">KNIGHT XMD</text>
    <text x="304" y="204" fill="#c4b5fd" font-size="23" font-family="DejaVu Sans, Noto Sans, Arial, sans-serif">COMMAND MENU  ·  Scroll and zoom to read</text>
    <rect x="300" y="230" width="540" height="4" rx="2" fill="url(#glow)"/>
    ${lineMarkup}
  </svg>`);

  const header = await sharp(HERO_BUFFER).resize(WIDTH, HEADER_HEIGHT, { fit: 'cover', position: 'attention' }).jpeg({ quality: 88 }).toBuffer();
  const avatar = await makeAvatar(avatarBuffer);
  return sharp({ create: { width: WIDTH, height, channels: 3, background: '#070b16' } })
    .composite([
      { input: header, left: 0, top: 0 },
      { input: svg, left: 0, top: 0 },
      { input: avatar, left: 64, top: 78 }
    ])
    .png({ compressionLevel: 8 })
    .toBuffer();
}

module.exports = { createMenuCard, menuLines, escapeXml };
