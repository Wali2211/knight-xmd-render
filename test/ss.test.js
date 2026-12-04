const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const dns = require('node:dns/promises');

const state = { requests: [], responses: [] };
const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'axios' && parent?.filename.endsWith('/plugins/ss.js')) {
    return {
      get: async (url, options) => {
        state.requests.push({ url, options });
        if (!state.responses.length) throw new Error('No mocked screenshot response');
        const next = state.responses.shift();
        if (next instanceof Error) throw next;
        return { data: next };
      }
    };
  }
  return originalLoad.call(this, request, parent, isMain);
};
const screenshotPlugin = require('../plugins/ss');
Module._load = originalLoad;

const png = Buffer.alloc(1400);
png.set([137, 80, 78, 71, 13, 10, 26, 10], 0);
const originalLookup = dns.lookup;

function command(name) {
  return screenshotPlugin.find(entry => Array.isArray(entry.command) ? entry.command.includes(name) : entry.command === name);
}

function makeContext(text) {
  const replies = [];
  const sent = [];
  return {
    replies,
    sent,
    ctx: {
      text,
      from: 'chat',
      m: { key: { id: 'quoted' } },
      sock: { sendMessage: async (...args) => sent.push(args) },
      reply: async message => replies.push(String(message))
    }
  };
}

test.beforeEach(() => {
  state.requests = [];
  state.responses = [];
  dns.lookup = async () => [{ address: '93.184.216.34', family: 4 }];
});
test.after(() => { dns.lookup = originalLookup; });

test('`.ss` accepts a verified public URL and sends one validated image', async () => {
  state.responses = [png];
  const { ctx, replies, sent } = makeContext('example.com/path?x=1');
  await command('ss').run(ctx);
  assert.equal(replies.length, 1);
  assert.equal(sent.length, 1);
  assert.equal(sent[0][1].image.toString(), png.toString());
  assert.match(state.requests[0].url, /maxAge\/6/);
  assert.equal(new URL(state.requests[0].url).searchParams.get('url'), 'https://example.com/path?x=1');
});

test('`.ss` rejects local/private destinations before contacting screenshot providers', async () => {
  for (const url of ['http://127.0.0.1/admin', 'http://192.168.1.10/', 'http://localhost/', 'http://example.com/', 'ftp://example.com/file']) {
    const { ctx, replies, sent } = makeContext(url);
    await command('ss').run(ctx);
    assert.equal(sent.length, 0);
    assert.match(replies[0], /not allowed|Only public HTTPS/i);
  }
  assert.equal(state.requests.length, 0);
});

test('`.ss` rejects hostnames resolving to any private address', async () => {
  dns.lookup = async () => [
    { address: '93.184.216.34', family: 4 },
    { address: '127.0.0.1', family: 4 }
  ];
  const { ctx, replies, sent } = makeContext('example.com');
  await command('ss').run(ctx);
  assert.equal(sent.length, 0);
  assert.match(replies[0], /Private or reserved/);
  assert.equal(state.requests.length, 0);
});

test('public-address validation accepts global IPv6 but rejects loopback and documentation blocks', async () => {
  assert.equal(screenshotPlugin.isPublicAddress('2606:4700:4700::1111'), true);
  assert.equal(screenshotPlugin.isPublicAddress('::1'), false);
  assert.equal(screenshotPlugin.isPublicAddress('fe80::1'), false);
  assert.equal(screenshotPlugin.isPublicAddress('2001:db8::1'), false);
  const result = await screenshotPlugin.normalizePublicUrl('https://[2606:4700:4700::1111]/');
  assert.match(result, /^https:\/\/\[2606:4700:4700::1111\]/);
});

test('`.ss` falls back when the primary provider returns a non-image response', async () => {
  state.responses = [Buffer.from('<html>not an image</html>'), png];
  const { ctx, sent } = makeContext('example.com');
  await command('ss').run(ctx);
  assert.equal(state.requests.length, 2);
  assert.match(state.requests[1].url, /mini\.s-shot\.ru/);
  assert.equal(sent.length, 1);
});

test('`.ssfull` reports provider limitations without leaking upstream errors', async () => {
  state.responses = [new Error('private screenshot provider response')];
  const { ctx, replies, sent } = makeContext('example.com');
  await command('ssfull').run(ctx);
  assert.equal(sent.length, 0);
  assert.equal(replies.length, 2);
  assert.match(replies[1], /Full-page capture is unavailable/);
  assert.doesNotMatch(replies[1], /private screenshot provider/i);
});
