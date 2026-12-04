const fs = require('node:fs/promises');
const fsSync = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');

const execFileAsync = promisify(execFile);
const MAX_DOWNLOAD_BYTES = 64 * 1024 * 1024;
const ALLOWED_HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be', 'www.youtu.be']);
const AUDIO_FORMATS = Object.freeze({
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  webm: 'audio/webm',
  weba: 'audio/webm',
  opus: 'audio/ogg; codecs=opus',
  ogg: 'audio/ogg',
  aac: 'audio/aac',
  wav: 'audio/wav',
  flac: 'audio/flac'
});

function normalizeInput(input) {
  const value = String(input || '').trim();
  if (!value) throw new Error('Enter a YouTube video name or YouTube link.');
  if (value.length > 500) throw new Error('Search text is too long.');
  if (!/^https?:\/\//i.test(value)) return `ytsearch1:${value}`;

  let url;
  try { url = new URL(value); } catch { throw new Error('That link is not a valid URL.'); }
  if (url.protocol !== 'https:' || !ALLOWED_HOSTS.has(url.hostname.toLowerCase())) {
    throw new Error('For .play/.video, use a public YouTube link or a search phrase.');
  }
  return url.toString();
}

function resolveBinary(override) {
  const configured = override || process.env.YTDLP_BIN;
  if (configured) return configured;
  const bundled = path.resolve(__dirname, '../.runtime', process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp');
  return fsSync.existsSync(bundled) ? bundled : 'yt-dlp';
}

function buildArgs(input, kind, outputTemplate, options = {}) {
  if (!['audio', 'video'].includes(kind)) throw new Error('Unsupported YouTube media type.');
  const args = [
    '--no-warnings', '--no-playlist', '--no-progress', '--no-simulate',
    '--socket-timeout', '20', '--retries', '2', '--fragment-retries', '2',
    '--max-filesize', '64M', '--restrict-filenames', '--js-runtimes', 'node', '--print', 'title',
    '--output', outputTemplate
  ];
  if (kind === 'audio') {
    if (options.audioOnlyFallback) {
      args.push('--format', 'bestaudio');
    } else {
      args.push('--format', 'bestaudio/best', '--extract-audio', '--audio-format', 'mp3', '--audio-quality', '5');
    }
  } else {
    args.push('--format', 'best[height<=720][ext=mp4]/best[height<=720]/best', '--merge-output-format', 'mp4');
  }
  args.push(normalizeInput(input));
  return args;
}

function errorDetails(error) {
  return String(error?.stderr || error?.message || 'unknown yt-dlp error')
    .trim().split(/\r?\n/).slice(-4).join(' ').slice(0, 360);
}

function isFfmpegUnavailable(error) {
  const details = String(error?.stderr || error?.message || '');
  return /(?:ffmpeg|ffprobe).{0,80}\b(?:not found|not installed|missing|unavailable)\b|\b(?:not found|not installed|missing|unavailable)\b.{0,80}(?:ffmpeg|ffprobe)/i.test(details);
}

function formatDownloadError(error) {
  const details = errorDetails(error);
  if (error?.code === 'ENOENT') {
    return 'yt-dlp is not installed. Run npm install or set YTDLP_BIN to the official yt-dlp executable.';
  }
  if (/sign in to confirm|confirm you.?re not a bot|not a bot/i.test(details)) {
    return 'YouTube blocked downloads from this server with a bot-check. This direct method cannot complete that request here; try another public video. The bot will not bypass the check.';
  }
  if (/requested format is not available/i.test(details)) {
    return 'YouTube did not offer a compatible public format for this video.';
  }
  return details || 'yt-dlp could not download that public video.';
}

async function clearDirectory(directory) {
  const names = await fs.readdir(directory).catch(() => []);
  await Promise.all(names.map(name => fs.rm(path.join(directory, name), { recursive: true, force: true })));
}

async function readMediaFile(directory, stdout, kind) {
  const names = await fs.readdir(directory);
  const files = [];
  for (const name of names) {
    if (name.endsWith('.part') || name.endsWith('.ytdl')) continue;
    const filePath = path.join(directory, name);
    const stat = await fs.stat(filePath).catch(() => null);
    if (stat?.isFile() && stat.size > 0) files.push({ filePath, size: stat.size, name });
  }
  if (!files.length) {
    const errorLine = String(stdout || '').trim().split(/\r?\n/).filter(Boolean).at(-1);
    throw new Error(errorLine || 'yt-dlp finished without a media file.');
  }
  const file = files.sort((a, b) => b.size - a.size)[0];
  if (file.size > MAX_DOWNLOAD_BYTES) throw new Error('The media is larger than the 64 MB upload limit.');
  const ext = path.extname(file.name).slice(1).toLowerCase();
  if (kind === 'audio' && !Object.prototype.hasOwnProperty.call(AUDIO_FORMATS, ext)) {
    throw new Error('yt-dlp returned an unsupported audio file type; refusing to send it as audio.');
  }
  const buffer = await fs.readFile(file.filePath);
  const title = String(stdout || '').trim().split(/\r?\n/).filter(Boolean).at(-1) || path.parse(file.name).name;
  return { buffer, title: title.slice(0, 180), ext, mimetype: kind === 'audio' ? AUDIO_FORMATS[ext] : undefined };
}

async function runYtDlp(binary, args, timeout) {
  return execFileAsync(binary, args, {
    timeout,
    maxBuffer: 2 * 1024 * 1024,
    windowsHide: true
  });
}

async function downloadYouTube(input, kind, options = {}) {
  if (!['audio', 'video'].includes(kind)) throw new Error('Unsupported YouTube media type.');
  const binary = resolveBinary(options.binary);
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'knight-xmd-ytdlp-'));
  const outputTemplate = path.join(directory, 'media.%(ext)s');
  const timeout = options.timeout || 180000;
  try {
    let result;
    try {
      result = await runYtDlp(binary, buildArgs(input, kind, outputTemplate), timeout);
    } catch (error) {
      if (kind !== 'audio' || !isFfmpegUnavailable(error)) {
        throw new Error(formatDownloadError(error));
      }
      await clearDirectory(directory);
      try {
        result = await runYtDlp(binary, buildArgs(input, kind, outputTemplate, { audioOnlyFallback: true }), timeout);
      } catch (fallbackError) {
        throw new Error(formatDownloadError(fallbackError));
      }
    }
    return await readMediaFile(directory, result.stdout, kind);
  } finally {
    await fs.rm(directory, { recursive: true, force: true }).catch(() => {});
  }
}

module.exports = {
  normalizeInput,
  resolveBinary,
  buildArgs,
  downloadYouTube,
  formatDownloadError,
  isFfmpegUnavailable,
  AUDIO_FORMATS,
  MAX_DOWNLOAD_BYTES
};
