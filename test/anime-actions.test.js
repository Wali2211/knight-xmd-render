const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

const state = { requests: [], stickerBuilds: [], mediaUrl: 'https://nekos.best/api/v2/hug/example.gif' };
const gif = Buffer.alloc(1024, 0x01);
gif.write('GIF89a', 0, 'ascii');
gif.writeUInt16LE(300, 6);
gif.writeUInt16LE(150, 8);
const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'axios' && parent?.filename.endsWith('/plugins/anime.js')) {
    return {
      get: async (url, options = {}) => {
        state.requests.push({ url, options });
        if (options.responseType === 'arraybuffer') return { data: gif };
        return { data: { results: [{ url: state.mediaUrl }] } };
      },
      post: async () => ({ data: {} })
    };
  }
  if (request === 'wa-sticker-formatter' && parent?.filename.endsWith('/plugins/anime.js')) {
    return {
      StickerTypes: { FULL: 'full' },
      Sticker: class {
        constructor(input, options) { state.stickerBuilds.push({ input, options }); }
        async toMessage() { return { sticker: Buffer.from('WEBP-STICKER'), isAnimated: true, width: 512, height: 256 }; }
      }
    };
  }
  return originalLoad.call(this, request, parent, isMain);
};
const animeCommands = require('../plugins/anime');
Module._load = originalLoad;

function command(name) {
  return animeCommands.find(item => Array.isArray(item.command) ? item.command.includes(name) : item.command === name);
}
function makeContext() {
  const sent = [];
  return { sent, ctx: { sock: { sendMessage: async (...args) => sent.push(args) }, from: '120363000000000000@g.us', m: { key: { id: 'source' } } } };
}

test.beforeEach(() => {
  state.requests = [];
  state.stickerBuilds = [];
  state.mediaUrl = 'https://nekos.best/api/v2/hug/example.gif';
});

test('reaction commands are registered once, including .kill', () => {
  for (const name of ['hug', 'kiss', 'pat', 'cuddle', 'slap', 'poke', 'bite', 'dance', 'cry', 'smile', 'happy', 'wink', 'highfive', 'bonk', 'nom', 'kill']) {
    assert.equal(animeCommands.filter(item => Array.isArray(item.command) ? item.command.includes(name) : item.command === name).length, 1, `.${name} should have exactly one registration`);
  }
});

test('.hug converts the provider GIF into an animated sticker message', async () => {
  const { ctx, sent } = makeContext();
  await command('hug').run(ctx);
  assert.match(state.requests[0].url, /\/api\/v2\/hug\?amount=1$/);
  assert.equal(state.requests[1].options.responseType, 'arraybuffer');
  assert.equal(state.requests[1].options.maxContentLength, 8 * 1024 * 1024);
  assert.equal(state.stickerBuilds.length, 1);
  assert.equal(state.stickerBuilds[0].input.subarray(0, 6).toString('ascii'), 'GIF89a');
  assert.equal(state.stickerBuilds[0].options.pack, 'Knight XMD Actions');
  assert.equal(state.stickerBuilds[0].options.author, 'Lord Knight');
  assert.deepEqual(state.stickerBuilds[0].options.categories, ['🤗']);
  assert.equal(sent.length, 1);
  assert.equal(sent[0][1].sticker.toString(), 'WEBP-STICKER');
  assert.equal(sent[0][1].isAnimated, true);
  assert.equal(sent[0][2].quoted.key.id, 'source');
});

test('.kill uses the SFW bonk animation because the provider has no kill endpoint', async () => {
  const { ctx, sent } = makeContext();
  await command('kill').run(ctx);
  assert.match(state.requests[0].url, /\/api\/v2\/bonk\?amount=1$/);
  assert.equal(sent.length, 1);
  assert.equal(sent[0][1].sticker.toString(), 'WEBP-STICKER');
  assert.deepEqual(state.stickerBuilds[0].options.categories, ['💥']);
});

test('reaction command rejects an unapproved media host and reports provider failure', async () => {
  state.mediaUrl = 'https://example.com/not-a-reaction.gif';
  const { ctx, sent } = makeContext();
  const originalLog = console.log;
  console.log = () => {};
  try { await command('slap').run(ctx); }
  finally { console.log = originalLog; }
  assert.equal(state.requests.length, 1);
  assert.equal(state.stickerBuilds.length, 0);
  assert.equal(sent.length, 1);
  assert.match(sent[0][1].text, /temporarily unavailable/i);
});
