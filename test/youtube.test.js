const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { normalizeInput, buildArgs, downloadYouTube, formatDownloadError } = require('../src/youtube');

test('YouTube search input is sent to yt-dlp search without an API key', () => {
  assert.equal(normalizeInput('Wizkid Essence'), 'ytsearch1:Wizkid Essence');
  const args = buildArgs('Wizkid Essence', 'audio', '/tmp/media.%(ext)s');
  assert.ok(args.includes('--no-simulate'));
  assert.ok(args.includes('--extract-audio'));
  assert.ok(args.includes('ytsearch1:Wizkid Essence'));
});

test('direct links are limited to HTTPS YouTube domains', () => {
  assert.equal(normalizeInput('https://youtu.be/abc123'), 'https://youtu.be/abc123');
  assert.throws(() => normalizeInput('http://youtube.com/watch?v=abc'), /public YouTube link/i);
  assert.throws(() => normalizeInput('https://example.com/video'), /public YouTube link/i);
  assert.throws(() => normalizeInput('https://127.0.0.1/private'), /public YouTube link/i);
});

test('bot-check failures are reported honestly and are not bypassed', () => {
  const message = formatDownloadError({ stderr: 'Sign in to confirm you are not a bot' });
  assert.match(message, /blocked downloads/i);
  assert.match(message, /will not bypass/i);
});

for (const kind of ['audio', 'video']) {
  test(`yt-dlp wrapper downloads and returns a ${kind} file`, async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'knight-ytdlp-test-'));
    const binary = path.join(root, 'fake-yt-dlp');
    const script = `#!/usr/bin/env node\nconst fs=require('node:fs');\nconst a=process.argv.slice(2);\nconst o=a[a.indexOf('--output')+1];\nconst audio=a.includes('--extract-audio');\nfs.writeFileSync(o.replace('%(ext)s', audio?'mp3':'mp4'), Buffer.from(audio?'FAKE-MP3':'FAKE-MP4'));\nconsole.log('Sample public YouTube media');\n`;
    await fs.writeFile(binary, script, { mode: 0o755 });
    try {
      const result = await downloadYouTube('Wizkid Essence', kind, { binary });
      assert.match(result.title, /Sample public YouTube media/);
      assert.equal(result.ext, kind === 'audio' ? 'mp3' : 'mp4');
      assert.ok(result.buffer.length > 0);
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });
}
