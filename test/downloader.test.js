const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

const state = { calls: [], archiveCalls: [], itunesCalls: [], itunesResults: [], archiveSequence: [], failure: null, result: null, archiveResult: null, archiveFailure: null };
const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'axios' && parent?.filename.endsWith('/plugins/downloader.js')) {
    return {
      get: async (url, options) => {
        if (url === 'https://itunes.apple.com/search') {
          state.itunesCalls.push({ url, options });
          return { data: { results: state.itunesResults } };
        }
        return { data: {} };
      },
      post: async () => ({ data: {} })
    };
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
  if (request === '../src/internet-archive-audio' && parent?.filename.endsWith('/plugins/downloader.js')) {
    return {
      searchInternetArchiveAudio: async (...args) => {
        state.archiveCalls.push(args);
        if (state.archiveSequence.length) {
          const next = state.archiveSequence.shift();
          if (next instanceof Error) throw next;
          return next;
        }
        if (state.archiveFailure) throw state.archiveFailure;
        if (state.archiveResult) return state.archiveResult;
        throw new Error('No suitable Internet Archive audio with an allowed, item-level declared license was found.');
      }
    };
  }
  return originalLoad.call(this, request, parent, isMain);
};
const downloaderCommands = require('../plugins/downloader');
Module._load = originalLoad;
const originalItunesCountry = process.env.ITUNES_COUNTRY;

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
  process.env.ITUNES_COUNTRY = 'NG';
  state.calls = [];
  state.archiveCalls = [];
  state.itunesCalls = [];
  state.itunesResults = [];
  state.archiveSequence = [];
  state.failure = null;
  state.result = null;
  state.archiveResult = null;
  state.archiveFailure = null;
});

test.after(() => {
  if (originalItunesCountry === undefined) delete process.env.ITUNES_COUNTRY;
  else process.env.ITUNES_COUNTRY = originalItunesCountry;
});

for (const alias of ['play', 'song']) {
  test(`.${alias} routes a search to direct yt-dlp audio and sends audio media`, async () => {
    const { ctx, sent, replies } = makeContext('Wizkid Essence');
    await command(alias).run(ctx);
    assert.deepEqual(state.calls, [['Wizkid Essence', 'audio']]);
    assert.match(replies[0], /public audio sources/i);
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

test('.play returns a stable 306 error without exposing source errors when both audio sources fail', async () => {
  state.failure = new Error('YouTube blocked downloads from this server with a bot-check; this direct method will not bypass the check.');
  state.archiveFailure = new Error('sensitive provider response body');
  const { ctx, sent, replies } = makeContext('blocked video');
  const originalLog = console.log;
  console.log = () => {};
  try { await command('play').run(ctx); }
  finally { console.log = originalLog; }
  assert.equal(sent.length, 0);
  assert.equal(replies.length, 2);
  assert.match(replies[1], /306 Error/);
  assert.doesNotMatch(replies[1], /bot-check|sensitive provider/i);
  assert.equal(state.calls.length, 1);
  assert.equal(state.archiveCalls.length, 1);
  assert.equal(state.itunesCalls.length, 1);
});

test('.play uses iTunes metadata to refine one rights-filtered audio fallback, never forwarding its preview', async () => {
  state.failure = new Error('YouTube unavailable');
  state.archiveSequence = [new Error('No first Archive match'), {
    buffer: Buffer.from('licensed-audio'), title: 'Known Song', creator: 'Example Artist',
    license: 'CC BY 4.0', licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
    sourceUrl: 'https://archive.org/details/known-song', ext: 'mp3', mimetype: 'audio/mpeg'
  }];
  state.itunesResults = [{
    trackName: 'Known Song', artistName: 'Example Artist',
    trackViewUrl: 'https://music.apple.com/ng/song/example-song/123',
    previewUrl: 'https://audio-ssl.itunes.apple.com/promo-preview.m4a'
  }];
  const { ctx, sent, replies } = makeContext('a song I cannot find');
  await command('play').run(ctx);
  assert.equal(sent.length, 1);
  assert.equal(sent[0][1].audio.toString(), 'licensed-audio');
  assert.equal(sent[0][1].mimetype, 'audio/mpeg');
  assert.equal(replies.length, 2);
  assert.match(replies[1], /Uploader-declared license: CC BY 4\.0/);
  assert.match(replies[1], /https:\/\/archive\.org\/details\/known-song/);
  assert.deepEqual(state.archiveCalls, [['a song I cannot find'], ['Known Song']]);
  assert.doesNotMatch(JSON.stringify({ sent, replies }), /itunes\.apple\.com|music\.apple\.com|previewUrl/i);
  assert.deepEqual(state.itunesCalls[0].options.params, {
    term: 'a song I cannot find', country: 'NG', media: 'music', entity: 'song', limit: 3
  });
});

test('.play returns no Apple links or preview attachment if no licensed audio exists', async () => {
  state.failure = new Error('YouTube unavailable');
  state.archiveFailure = new Error('No licensed audio');
  state.itunesResults = [{
    trackName: 'Known Song', artistName: 'Example Artist',
    trackViewUrl: 'https://music.apple.com/ng/song/example-song/123',
    previewUrl: 'https://audio-ssl.itunes.apple.com/promo-preview.m4a'
  }];
  const { ctx, sent, replies } = makeContext('Known Song');
  await command('play').run(ctx);
  assert.equal(sent.length, 0);
  assert.equal(replies.length, 2);
  assert.match(replies[1], /306 Error/);
  assert.doesNotMatch(replies[1], /music\.apple\.com|itunes\.apple\.com|previewUrl/i);
  assert.equal(state.archiveCalls.length, 2);
});

test('.play sends separately sourced Internet Archive audio with declared-license attribution when YouTube fails', async () => {
  state.failure = new Error('YouTube bot-check');
  state.archiveResult = {
    buffer: Buffer.from('open-audio'), title: 'Open Track', creator: 'Artist',
    license: 'CC0 1.0', licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
    sourceUrl: 'https://archive.org/details/open-track', ext: 'mp3', mimetype: 'audio/mpeg'
  };
  const { ctx, sent, replies } = makeContext('Open Track');
  await command('play').run(ctx);
  assert.deepEqual(state.calls, [['Open Track', 'audio']]);
  assert.deepEqual(state.archiveCalls, [['Open Track']]);
  assert.equal(sent.length, 1);
  assert.equal(sent[0][1].audio.toString(), 'open-audio');
  assert.match(replies.at(-1), /Uploader-declared license: CC0 1\.0/);
  assert.match(replies.at(-1), /https:\/\/archive\.org\/details\/open-track/);
});

test('.song without a query returns usage without contacting yt-dlp', async () => {
  const { ctx, sent, replies } = makeContext('');
  await command('song').run(ctx);
  assert.match(replies[0], /Usage: \.play/);
  assert.equal(state.calls.length, 0);
  assert.equal(sent.length, 0);
});
