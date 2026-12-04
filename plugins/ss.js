const axios = require('axios');
const dns = require('node:dns/promises');
const net = require('node:net');
const { domainToASCII } = require('node:url');

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const LOOKUP_TIMEOUT_MS = 3500;
const LOCAL_SUFFIXES = ['.localhost', '.local', '.internal', '.lan', '.home', '.home.arpa', '.test', '.invalid', '.example'];

function isPrivateIpv4(address) {
  const parts = address.split('.').map(Number);
  if (parts.length !== 4 || parts.some(part => !Number.isInteger(part) || part < 0 || part > 255)) return true;
  const value = parts.reduce((result, part) => (result << 8n) | BigInt(part), 0n);
  const blocked = [
    ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8],
    ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24],
    ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24],
    ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4]
  ];
  return blocked.some(([base, prefix]) => {
    const network = base.split('.').map(Number).reduce((result, part) => (result << 8n) | BigInt(part), 0n);
    const mask = (0xffffffffn << BigInt(32 - prefix)) & 0xffffffffn;
    return (value & mask) === network;
  });
}

function ipv6ToBigInt(address) {
  if (address.includes('%')) return null;
  let normalized = address.toLowerCase();
  const embeddedV4 = normalized.match(/(\d+\.\d+\.\d+\.\d+)$/);
  if (embeddedV4) {
    const parts = embeddedV4[1].split('.').map(Number);
    if (parts.length !== 4 || parts.some(part => !Number.isInteger(part) || part < 0 || part > 255)) return null;
    const high = ((parts[0] << 8) | parts[1]).toString(16);
    const low = ((parts[2] << 8) | parts[3]).toString(16);
    normalized = normalized.slice(0, -embeddedV4[1].length) + high + ':' + low;
  }
  if ((normalized.match(/::/g) || []).length > 1) return null;
  const halves = normalized.split('::');
  const left = halves[0] ? halves[0].split(':') : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  const missing = 8 - left.length - right.length;
  if ((halves.length === 1 && missing !== 0) || (halves.length === 2 && missing < 1)) return null;
  const groups = [...left, ...Array(Math.max(0, missing)).fill('0'), ...right];
  if (groups.length !== 8 || groups.some(group => !/^[0-9a-f]{1,4}$/.test(group))) return null;
  return groups.reduce((value, group) => (value << 16n) | BigInt(parseInt(group, 16)), 0n);
}

function isPublicAddress(address) {
  const family = net.isIP(address);
  if (family === 4) return !isPrivateIpv4(address);
  if (family === 6) {
    const value = ipv6ToBigInt(address);
    if (value === null || (value >> 125n) !== 1n) return false; // Only global-unicast 2000::/3.
    if ((value >> 96n) === 0x20010db8n || (value >> 96n) === 0x20010000n) return false; // Documentation and Teredo.
    if ((value >> 112n) === 0x2002n) return false; // 6to4 transition addresses.
    return true;
  }
  return false;
}

function withTimeout(promise, milliseconds) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('DNS lookup timed out')), milliseconds); })
  ]).finally(() => clearTimeout(timer));
}

async function normalizePublicUrl(input) {
  let raw = String(input || '').trim().split(/\s+/)[0];
  if (!raw) throw new Error('Enter a webpage URL');
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) raw = `https://${raw}`;

  let url;
  try { url = new URL(raw); } catch { throw new Error('That URL is not valid'); }
  if (url.protocol !== 'https:') throw new Error('Only public HTTPS webpages can be screenshotted');
  if (url.username || url.password) throw new Error('URLs with embedded usernames or passwords are not allowed');
  if (url.port && url.port !== '443') throw new Error('Only standard HTTPS port 443 is supported');

  const rawHost = url.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '').toLowerCase();
  const host = net.isIP(rawHost) ? rawHost : domainToASCII(rawHost).toLowerCase();
  if (!host || host === 'localhost' || LOCAL_SUFFIXES.some(suffix => host.endsWith(suffix))) {
    throw new Error('Private or local destinations are not allowed');
  }

  const family = net.isIP(host);
  if (family) {
    if (!isPublicAddress(host)) throw new Error('Private, reserved, or IPv6 destinations are not allowed');
  } else {
    let addresses;
    try {
      addresses = await withTimeout(dns.lookup(host, { all: true, verbatim: true }), LOOKUP_TIMEOUT_MS);
    } catch {
      throw new Error('Could not verify that this webpage resolves to a public address');
    }
    if (!Array.isArray(addresses) || !addresses.length || addresses.some(entry => !isPublicAddress(entry.address))) {
      throw new Error('Private or reserved destinations are not allowed');
    }
  }

  url.hostname = host;
  url.hash = '';
  return url.toString();
}

function isImageBuffer(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 1000) return false;
  const png = buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  const jpeg = buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const gif = buffer.subarray(0, 6).toString('ascii').startsWith('GIF8');
  const webp = buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP';
  return png || jpeg || gif || webp;
}

async function getBuffer(url) {
  const response = await axios.get(url, {
    responseType: 'arraybuffer',
    timeout: 35000,
    maxContentLength: MAX_IMAGE_BYTES,
    maxBodyLength: MAX_IMAGE_BYTES,
    headers: { 'User-Agent': 'Knight-XMD Screenshot/1.0' }
  });
  const buffer = Buffer.from(response.data);
  if (buffer.length > MAX_IMAGE_BYTES || !isImageBuffer(buffer)) throw new Error('Screenshot provider returned no usable image');
  return buffer;
}

async function captureStandard(url) {
  const primary = `https://image.thum.io/get/width/1280/crop/900/noanimate/maxAge/6/?url=${encodeURIComponent(url)}`;
  try { return await getBuffer(primary); } catch {}
  const backup = `https://mini.s-shot.ru/1280x720/JPEG/1280/Z100/?${encodeURIComponent(url)}`;
  return getBuffer(backup);
}

module.exports = [
  {
    command: ['ss', 'screenshot', 'shot', 'webshot'],
    run: async ({ sock, from, m, text, reply }) => {
      if (!text) return reply('Usage: .ss <public webpage URL>\nExample: .ss example.com');
      let url;
      try { url = await normalizePublicUrl(text); }
      catch (error) { return reply(`⚠️ ${error.message}`); }

      await reply('📸 Taking a public webpage screenshot…');
      try {
        const image = await captureStandard(url);
        await sock.sendMessage(from, { image, caption: `📸 SCREENSHOT\n${url}` }, { quoted: m });
      } catch {
        await reply('⚠️ Screenshot unavailable. Check that the public page is reachable and try again later.');
      }
    }
  },
  {
    command: ['ssfull', 'fullshot'],
    run: async ({ sock, from, m, text, reply }) => {
      if (!text) return reply('Usage: .ssfull <public webpage URL>');
      let url;
      try { url = await normalizePublicUrl(text); }
      catch (error) { return reply(`⚠️ ${error.message}`); }

      await reply('📸 Requesting a full-page screenshot…');
      try {
        const shotUrl = `https://image.thum.io/get/width/1280/fullpage/maxAge/6/?url=${encodeURIComponent(url)}`;
        const image = await getBuffer(shotUrl);
        await sock.sendMessage(from, { image, caption: `📸 FULL-PAGE SCREENSHOT\n${url}` }, { quoted: m });
      } catch {
        await reply('⚠️ Full-page capture is unavailable from the current screenshot service. Use .ss <URL> for a standard viewport screenshot.');
      }
    }
  }
];

module.exports.normalizePublicUrl = normalizePublicUrl;
module.exports.isPublicAddress = isPublicAddress;
module.exports.isImageBuffer = isImageBuffer;
