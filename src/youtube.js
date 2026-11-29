const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');

const execFileAsync = promisify(execFile);
const MAX_DOWNLOAD_BYTES = 64 * 1024 * 1024;
const ALLOWED_HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be', 'www.youtu.be']);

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

function buildArgs(input, kind, outputTemplate) {
  if (!['audio', 'video'].includes(kind)) throw new Error('Unsupported YouTube media type.');
  const args = [
    '--no-warnings', '--no-playlist', '--no-progress', '--no-simulate',
    '--socket-timeout', '20', '--retries', '2', '--fragment-retries', '2',
    '--max-filesize', '64M', '--restrict-filenames', '--print', 'title',
    '--output', outputTemplate
  ];
  if (kind === 'audio') {
    args.push('--format', 'bestaudio/best', '--extract-audio', '--audio-format', 'mp3', '--audio-quality', '5');
  } else {
    args.push('--format', 'best[height<=720][ext=mp4]/best[height<=720]/best', '--merge-output-format', 'mp4');
  }
  args.push(normalizeInput(input));
  return args;
}

function formatDownloadError(error) {
  const details = String(error?.stderr || error?.message || 'unknown yt-dlp error')
    .trim().split(/\r?\n/).slice(-4).join(' ').slice(0, 360);
  if (error?.code === 'ENOENT') {
    return 'yt-dlp is not installed. Deploy with the included Railway/Nixpacks packages (yt-dlp and ffmpeg).';
  }
  if (/sign in to confirm|confirm you.?re not a bot|not a bot/i.test(details)) {
    return 'YouTube blocked downloads from this server with a bot-check. This direct, no-key method cannot complete that request here; try another public video or a deployment with authorized access. The bot will not bypass the check.';
  }
  if (/requested format is not available/i.test(details)) {
    return 'YouTube did not offer a compatible public format for this video.';
  }
  return details || 'yt-dlp could not download that public video.';
}

async function downloadYouTube(input, kind, options = {}) {
  const binary = options.binary || process.env.YTDLP_BIN || 'yt-dlp';
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'knight-xmd-ytdlp-'));
  const outputTemplate = path.join(directory, 'media.%(ext)s');
  try {
    let result;
    try {
      result = await execFileAsync(binary, buildArgs(input, kind, outputTemplate), {
        timeout: options.timeout || 180000,
        maxBuffer: 2 * 1024 * 1024,
        windowsHide: true
      });
    } catch (error) {
      throw new Error(formatDownloadError(error));
    }

    const names = await fs.readdir(directory);
    const files = [];
    for (const name of names) {
      if (name.endsWith('.part') || name.endsWith('.ytdl')) continue;
      const filePath = path.join(directory, name);
      const stat = await fs.stat(filePath).catch(() => null);
      if (stat?.isFile() && stat.size > 0) files.push({ filePath, size: stat.size, name });
    }
    if (!files.length) {
      const errorLine = String(result.stdout || '').trim().split(/\r?\n/).filter(Boolean).at(-1);
      throw new Error(errorLine || 'yt-dlp finished without a media file.');
    }
    const file = files.sort((a, b) => b.size - a.size)[0];
    if (file.size > MAX_DOWNLOAD_BYTES) throw new Error('The media is larger than the 64 MB upload limit.');
    const buffer = await fs.readFile(file.filePath);
    const title = String(result.stdout || '').trim().split(/\r?\n/).filter(Boolean).at(-1) || path.parse(file.name).name;
    return { buffer, title: title.slice(0, 180), ext: path.extname(file.name).slice(1).toLowerCase() };
  } finally {
    await fs.rm(directory, { recursive: true, force: true }).catch(() => {});
  }
}

module.exports = { normalizeInput, buildArgs, downloadYouTube, formatDownloadError, MAX_DOWNLOAD_BYTES };
