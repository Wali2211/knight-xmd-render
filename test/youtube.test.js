const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { normalizeInput, resolveBinary, buildArgs, downloadYouTube, formatDownloadError, isFfmpegUnavailable } = require('../src/youtube');

function fakeYtDlp(root, source) {
  const binary = path.join(root, 'fake-yt-dlp');
  return fs.writeFile(binary, `#!/usr/bin/env node\n${source}\n`, { mode: 0o755 }).then(() => binary);
}

test('YouTube search input is sent to yt-dlp search without an API key', () => {
  assert.equal(normalizeInput('Wizkid Essence'), 'ytsearch1:Wizkid Essence');
  const args = buildArgs('Wizkid Essence', 'audio', '/tmp/media.%(ext)s');
  assert.ok(args.includes('--no-simulate'));
  assert.ok(args.includes('--js-runtimes'));
  assert.ok(args.includes('node'));
  assert.ok(args.includes('--extract-audio'));
  assert.ok(args.includes('ytsearch1:Wizkid Essence'));
});

test('direct links are limited to HTTPS YouTube domains', () => {
  assert.equal(normalizeInput('https://youtu.be/abc123'), 'https://youtu.be/abc123');
  assert.throws(() => normalizeInput('http://youtube.com/watch?v=abc'), /public YouTube link/i);
  assert.throws(() => normalizeInput('https://example.com/video'), /public YouTube link/i);
  assert.throws(() => normalizeInput('https://127.0.0.1/private'), /public YouTube link/i);
});

test('bundled yt-dlp is preferred and an explicit YTDLP_BIN remains supported', () => {
  const old = process.env.YTDLP_BIN;
  try {
    delete process.env.YTDLP_BIN;
    assert.match(resolveBinary(), /node_modules[\\/]youtube-dl-exec[\\/]bin[\\/]yt-dlp$|^yt-dlp$/);
    process.env.YTDLP_BIN = '/custom/yt-dlp';
    assert.equal(resolveBinary(), '/custom/yt-dlp');
  } finally {
    if (old === undefined) delete process.env.YTDLP_BIN; else process.env.YTDLP_BIN = old;
  }
});

test('audio-only fallback selects an audio stream without running FFmpeg extraction', () => {
  const args = buildArgs('Wizkid Essence', 'audio', '/tmp/media.%(ext)s', { audioOnlyFallback: true });
  assert.ok(args.includes('--format'));
  assert.ok(args.includes('bestaudio'));
  assert.ok(!args.includes('--extract-audio'));
  assert.ok(!args.includes('--merge-output-format'));
});

test('bot-check failures are reported honestly and are not classified as FFmpeg failures', () => {
  const error = { stderr: 'Sign in to confirm you are not a bot' };
  const message = formatDownloadError(error);
  assert.match(message, /blocked downloads/i);
  assert.match(message, /will not bypass/i);
  assert.equal(isFfmpegUnavailable(error), false);
});

test('FFmpeg missing is eligible for audio-only retry, but generic errors are not', () => {
  assert.equal(isFfmpegUnavailable({ stderr: 'ffmpeg and ffprobe not found' }), true);
  assert.equal(isFfmpegUnavailable({ stderr: 'ffmpeg failed while muxing corrupt media' }), false);
  assert.equal(isFfmpegUnavailable({ stderr: 'Sign in to confirm you are not a bot' }), false);
});

for (const kind of ['audio', 'video']) {
  test(`yt-dlp wrapper downloads and returns a ${kind} file`, async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'knight-ytdlp-test-'));
    const binary = await fakeYtDlp(root, `const fs=require('node:fs');
const a=process.argv.slice(2);
const o=a[a.indexOf('--output')+1];
const audio=a.includes('--extract-audio');
fs.writeFileSync(o.replace('%(ext)s', audio?'mp3':'mp4'), Buffer.from(audio?'FAKE-MP3':'FAKE-MP4'));
console.log('Sample public YouTube media');`);
    try {
      const result = await downloadYouTube('Wizkid Essence', kind, { binary });
      assert.match(result.title, /Sample public YouTube media/);
      assert.equal(result.ext, kind === 'audio' ? 'mp3' : 'mp4');
      assert.equal(result.mimetype, kind === 'audio' ? 'audio/mpeg' : undefined);
      assert.ok(result.buffer.length > 0);
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });
}

test('FFmpeg-missing audio extraction retries with audio-only format after clearing partial output', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'knight-ytdlp-fallback-'));
  const marker = path.join(root, 'cleanup-check');
  const oldMarker = process.env.YTDLP_CLEANUP_MARKER;
  process.env.YTDLP_CLEANUP_MARKER = marker;
  const binary = await fakeYtDlp(root, `const fs=require('node:fs');
const path=require('node:path');
const a=process.argv.slice(2);
const o=a[a.indexOf('--output')+1];
if(a.includes('--extract-audio')) {
  fs.writeFileSync(o.replace('%(ext)s','mp3.part'), 'partial');
  process.stderr.write('ERROR: ffmpeg and ffprobe not found');
  process.exit(1);
}
fs.writeFileSync(process.env.YTDLP_CLEANUP_MARKER, fs.readdirSync(path.dirname(o)).join(','));
fs.writeFileSync(o.replace('%(ext)s','webm'), Buffer.from('FAKE-WEBM-AUDIO'));
console.log('Sample public YouTube media');`);
  try {
    const result = await downloadYouTube('Wizkid Essence', 'audio', { binary });
    assert.equal(result.ext, 'webm');
    assert.equal(result.mimetype, 'audio/webm');
    assert.equal(result.buffer.toString(), 'FAKE-WEBM-AUDIO');
    assert.equal(await fs.readFile(marker, 'utf8'), '');
  } finally {
    if (oldMarker === undefined) delete process.env.YTDLP_CLEANUP_MARKER; else process.env.YTDLP_CLEANUP_MARKER = oldMarker;
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('bot-check failure does not retry yt-dlp', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'knight-ytdlp-botcheck-'));
  const countFile = path.join(root, 'calls');
  const oldCount = process.env.YTDLP_CALL_COUNT;
  process.env.YTDLP_CALL_COUNT = countFile;
  const binary = await fakeYtDlp(root, `const fs=require('node:fs');
const p=process.env.YTDLP_CALL_COUNT;
const n=Number(fs.readFileSync(p,'utf8')||'0')+1;
fs.writeFileSync(p,String(n));
process.stderr.write('Sign in to confirm you are not a bot');
process.exit(1);`);
  await fs.writeFile(countFile, '0');
  try {
    await assert.rejects(downloadYouTube('blocked public video', 'audio', { binary }), /bot-check/i);
    assert.equal(await fs.readFile(countFile, 'utf8'), '1');
  } finally {
    if (oldCount === undefined) delete process.env.YTDLP_CALL_COUNT; else process.env.YTDLP_CALL_COUNT = oldCount;
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('audio mode rejects an unexpected video-container extension rather than mislabeling it', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'knight-ytdlp-invalid-audio-'));
  const binary = await fakeYtDlp(root, `const fs=require('node:fs');
const a=process.argv.slice(2);
const o=a[a.indexOf('--output')+1];
fs.writeFileSync(o.replace('%(ext)s','mp4'), Buffer.from('VIDEO-CONTENT'));
console.log('Unexpected video file');`);
  try {
    await assert.rejects(downloadYouTube('Wizkid Essence', 'audio', { binary }), /unsupported audio file type/i);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});
