'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { Readable, Transform } = require('node:stream');
const { pipeline } = require('node:stream/promises');

const MAX_BINARY_BYTES = 100 * 1024 * 1024;
const MIN_BINARY_BYTES = 1024 * 1024;
const DOWNLOAD_TIMEOUT_MS = 120000;
const RELEASE_BASE = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/';
const ASSETS = Object.freeze({
  'linux:x64': 'yt-dlp_linux',
  'linux:arm64': 'yt-dlp_linux_aarch64',
  'darwin:x64': 'yt-dlp_macos',
  'darwin:arm64': 'yt-dlp_macos',
  'win32:x64': 'yt-dlp.exe',
  'win32:arm64': 'yt-dlp_arm64.exe'
});

function getAssetName(platform = process.platform, arch = process.arch) {
  return ASSETS[`${platform}:${arch}`] || null;
}

function getAssetUrl(platform = process.platform, arch = process.arch) {
  const asset = getAssetName(platform, arch);
  return asset ? new URL(asset, RELEASE_BASE).toString() : null;
}

function hasExpectedSignature(buffer, platform) {
  if (platform === 'linux') return buffer.subarray(0, 4).equals(Buffer.from([0x7f, 0x45, 0x4c, 0x46]));
  if (platform === 'win32') return buffer.subarray(0, 2).toString('ascii') === 'MZ';
  if (platform === 'darwin') {
    const magic = buffer.subarray(0, 4).toString('hex').toLowerCase();
    return ['cafebabe', 'cafebabf', 'feedface', 'feedfacf', 'cefaedfe', 'cffaedfe'].includes(magic);
  }
  return false;
}

async function installYtDlp(options = {}) {
  const platform = options.platform || process.platform;
  const arch = options.arch || process.arch;
  const asset = getAssetName(platform, arch);
  if (!asset) {
    console.warn(`[yt-dlp] No official standalone binary configured for ${platform}/${arch}; set YTDLP_BIN to an installed executable.`);
    return { installed: false, reason: 'unsupported-platform' };
  }
  if (String(options.ytdlpBin ?? process.env.YTDLP_BIN ?? '').trim()) {
    console.log('[yt-dlp] Using the configured YTDLP_BIN; bundled download skipped.');
    return { installed: false, reason: 'configured-binary' };
  }

  const root = options.root || path.resolve(__dirname, '..');
  const destinationDir = path.join(root, '.runtime');
  const fileName = platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp';
  const destination = path.join(destinationDir, fileName);
  const temporary = `${destination}.download-${process.pid}`;
  const fetchImpl = options.fetchImpl || fetch;
  await fs.mkdir(destinationDir, { recursive: true });
  await fs.rm(temporary, { force: true });

  try {
    const response = await fetchImpl(getAssetUrl(platform, arch), {
      redirect: 'follow',
      signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
      headers: { 'User-Agent': 'Knight-XMD yt-dlp installer' }
    });
    if (!response.ok || !response.body) throw new Error(`Official release download failed (HTTP ${response.status || 'unknown'}).`);

    const advertisedLength = Number(response.headers?.get?.('content-length'));
    if (Number.isFinite(advertisedLength) && advertisedLength > MAX_BINARY_BYTES) {
      throw new Error('Official release binary exceeds the configured size limit.');
    }

    let bytes = 0;
    const limiter = new Transform({
      transform(chunk, encoding, callback) {
        bytes += chunk.length;
        if (bytes > MAX_BINARY_BYTES) return callback(new Error('Official release binary exceeds the configured size limit.'));
        callback(null, chunk);
      }
    });
    await pipeline(Readable.fromWeb(response.body), limiter, require('node:fs').createWriteStream(temporary, { mode: 0o755 }));

    if (bytes < MIN_BINARY_BYTES) throw new Error('Official release binary is unexpectedly small.');
    const signature = Buffer.alloc(8);
    const handle = await fs.open(temporary, 'r');
    try { await handle.read(signature, 0, signature.length, 0); }
    finally { await handle.close(); }
    if (!hasExpectedSignature(signature, platform)) throw new Error('Official release download did not have the expected executable signature.');

    if (platform !== 'win32') await fs.chmod(temporary, 0o755);
    await fs.rename(temporary, destination);
    console.log(`[yt-dlp] Installed official standalone ${asset} (${(bytes / 1024 / 1024).toFixed(1)} MiB).`);
    return { installed: true, asset, path: destination, bytes };
  } catch (error) {
    await fs.rm(temporary, { force: true }).catch(() => {});
    throw error;
  }
}

if (require.main === module) {
  installYtDlp().catch(error => {
    console.error('[yt-dlp] Standalone install failed:', error.message);
    process.exitCode = 1;
  });
}

module.exports = { getAssetName, getAssetUrl, hasExpectedSignature, installYtDlp, MAX_BINARY_BYTES, MIN_BINARY_BYTES };
