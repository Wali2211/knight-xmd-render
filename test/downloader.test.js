const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

const state = { calls: [], failure: null, result: null };
const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'axios' && parent?.filename.endsWith('/plugins/downloader.js')) {
    return { get: async () => ({ data: {} }), post: async () => ({ data: {} }) };
  }
  if (request === '../src/youtube' && parent?.filename.endsWith('/plugins/downloader.js')) {
    return {
      downloadYouTube: async (...args) => {
        state.calls.push(args);
        if (state.failure) throw state.failure;
        return state.result || {
          buffer: Buffer.from('fake-media'), title: 'Sample title',
          ext: args[1] === 'audio' ? 'mp3' : 'mp4',
          mimetype: args[1] === 'audio' ? 'audio/mpeg' : undefined
        };
      }
    };
  }
  return originalLoad.call(this, request, parent, isMain);
};
const downloaderCommands = require('../plugins/downloader');
Module._load = originalLoad;

function command(name) {
  return downloaderCommands.find(item => Array.isArray(item.command) ? item.command.includes(name) : item.command === name);
}
function makeContext(text) {
  const sent = [];
  const replies = [];
  return {
    sent,
    replies,
    ctx: {
      sock: { sendMessage: async (...args) => sent.push(args) },
      from: '120363000000000000@g.us',
      m: { key: { id: 'quoted-message' } },
      reply: async message => replies.push(String(message)),
      text
    }
  };
}

test.beforeEach(() => {
  state.calls = [];
  state.failure = null;
  state.result = null;
});

for (const alias of ['play', 'song']) {
  test(`.${alias} routes a search to direct yt-dlp audio and sends audio media`, async () => {
    const { ctx, sent, replies } = makeContext('Wizkid Essence');
    await command(alias).run(ctx);
    assert.deepEqual(state.calls, [['Wizkid Essence', 'audio']]);
    assert.match(replies[0], /public YouTube audio/i);
    assert.doesNotMatch(replies[0], /free|paid|API key/i);
    assert.equal(sent.length, 1);
    assert.equal(sent[0][1].audio.toString(), 'fake-media');
    assert.equal(sent[0][1].mimetype, 'audio/mpeg');
    assert.match(sent[0][1].fileName, /\.mp3$/);
  });
}

test('.video routes a search to direct yt-dlp video and sends video media', async () => {
  const { ctx, sent, replies } = makeContext('public video');
  await command('video').run(ctx);
  assert.deepEqual(state.calls, [['public video', 'video']]);
  assert.match(replies[0], /public YouTube video/i);
  assert.doesNotMatch(replies[0], /free|paid|API key/i);
  assert.equal(sent.length, 1);
  assert.equal(sent[0][1].video.toString(), 'fake-media');
});

test('.play sends audio-only fallback media with its real extension and MIME type', async () => {
  state.result = { buffer: Buffer.from('fake-webm-audio'), title: 'Sample title', ext: 'webm', mimetype: 'audio/webm' };
  const { ctx, sent } = makeContext('public audio');
  await command('play').run(ctx);
  assert.equal(sent.length, 1);
  assert.equal(sent[0][1].audio.toString(), 'fake-webm-audio');
  assert.equal(sent[0][1].mimetype, 'audio/webm');
  assert.match(sent[0][1].fileName, /\.webm$/);
});

test('.play reports the explicit YouTube bot-check limitation and does not retry in the command layer', async () => {
  state.failure = new Error('YouTube blocked downloads from this server with a bot-check; this direct method will not bypass the check.');
  const { ctx, sent, replies } = makeContext('blocked video');
  const originalLog = console.log;
  console.log = () => {};
  try { await command('play').run(ctx); }
  finally { console.log = originalLog; }
  assert.equal(sent.length, 0);
  assert.match(replies[1], /bot-check/i);
  assert.equal(state.calls.length, 1);
});

test('.song without a query returns usage without contacting yt-dlp', async () => {
  const { ctx, sent, replies } = makeContext('');
  await command('song').run(ctx);
  assert.match(replies[0], /Usage: \.play/);
  assert.equal(state.calls.length, 0);
  assert.equal(sent.length, 0);
});
