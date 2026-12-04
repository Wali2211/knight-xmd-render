'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const { Readable } = require('node:stream');

const state = { fail: false };
const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === '@whiskeysockets/baileys' && parent?.filename.endsWith('/plugins/sticker.js')) {
    return {
      downloadContentFromMessage: async () => {
        if (state.fail) throw new Error('media unavailable');
        return Readable.from([Buffer.from('image bytes')]);
      }
    };
  }
  if (request === 'wa-sticker-formatter' && parent?.filename.endsWith('/plugins/sticker.js')) {
    return {
      StickerTypes: { FULL: 'full', CROPPED: 'cropped' },
      Sticker: class {
        constructor() {}
        async toMessage() { return { sticker: Buffer.from('WEBP-STICKER') }; }
      }
    };
  }
  return originalLoad.call(this, request, parent, isMain);
};
const stickerCommands = require('../plugins/sticker');
const stickerCommand = stickerCommands.find(plugin => plugin.command.includes('sticker'));

function context() {
  const sent = [];
  return {
    sent,
    ctx: {
      sock: { sendMessage: async (...args) => sent.push(args) },
      m: { key: { id: 'source' }, message: { imageMessage: { url: 'mock://image' } } },
      from: '12345@s.whatsapp.net',
      reply: async text => sent.push({ reply: text })
    }
  };
}

test.beforeEach(() => { state.fail = false; });
test.after(() => { Module._load = originalLoad; });

test('sticker conversion sends no more than progress plus one sticker', async () => {
  const { ctx, sent } = context();
  await stickerCommand.run(ctx);
  assert.equal(sent.length, 2);
  assert.match(sent[0].reply, /Making sticker/);
  assert.equal(sent[1][1].sticker.toString(), 'WEBP-STICKER');
});

test('sticker conversion failure sends no more than progress plus one error', async () => {
  state.fail = true;
  const { ctx, sent } = context();
  await stickerCommand.run(ctx);
  assert.equal(sent.length, 2);
  assert.match(sent[0].reply, /Making sticker/);
  assert.match(sent[1].reply, /Sticker failed/);
});
