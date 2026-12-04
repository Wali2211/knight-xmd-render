const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

const calls = [];
const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === './ai' && parent?.filename.endsWith('/plugins/auto.js')) {
    return { askAI: async (prompt, options) => {
      calls.push({ prompt, options });
      return 'I understand. How can I help?';
    } };
  }
  if (request === '@whiskeysockets/baileys' && parent?.filename.endsWith('/plugins/auto.js')) {
    return { downloadContentFromMessage: async () => ({}) };
  }
  return originalLoad.call(this, request, parent, isMain);
};
const autoCommands = require('../plugins/auto');
Module._load = originalLoad;
const { extractMessageContext, getMessageText } = require('../src/handler');

const settings = () => ({ autoReply: true });
function baseContext(overrides = {}) {
  global.db = { settings: settings() };
  global.autoAIReplyMap = new Map();
  global.autoAIReplyInFlight = new Set();
  global.autoAIConversationMap = new Map();
  const sent = [];
  const m = { key: { remoteJid: '2341111111111@s.whatsapp.net', id: 'message-1' }, message: { conversation: 'Hello there' } };
  const ctx = {
    from: m.key.remoteJid, sender: m.key.remoteJid, botNumber: '2349999999999',
    botJid: '2349999999999@s.whatsapp.net', body: 'Hello there', prefix: '.',
    isGroup: false, sessionMode: 'public', isOwner: false,
    ...overrides
  };
  calls.length = 0;
  return { m, ctx, sent, sock: { sendMessage: async (...args) => sent.push(args) } };
}

test('AI auto-reply is off unless the owner enables it', async () => {
  global.db = { settings: { autoReply: false } };
  const sent = [];
  const result = await autoCommands.handleAIReply({ sendMessage: async (...args) => sent.push(args) },
    { key: { remoteJid: '2341111111111@s.whatsapp.net', id: 'm' }, message: { conversation: 'hello' } },
    { from: '2341111111111@s.whatsapp.net', body: 'hello', prefix: '.', isGroup: false });
  assert.equal(result, false);
  assert.equal(sent.length, 0);
  assert.equal(calls.length, 0);
});

test('AI auto-reply answers direct text with a compact framed response and a bounded primary request', async () => {
  const { m, ctx, sent, sock } = baseContext();
  const result = await autoCommands.handleAIReply(sock, m, ctx);
  assert.equal(result, true);
  assert.equal(calls.length, 1);
  assert.match(calls[0].prompt, /Current message:\nHello there/);
  assert.equal(calls[0].options.timeoutMs, 18000);
  assert.equal(calls[0].options.primaryOnly, true);
  assert.equal(sent.length, 1);
  assert.match(sent[0][1].text, /KNIGHT AI/);
  assert.equal(sent[0][2].quoted, m);
});

test('AI auto-reply skips commands, empty text, button clicks, and private-mode non-owners', async () => {
  const cases = [
    { body: '.menu' },
    { body: '   ' },
    { body: 'x'.repeat(12001) },
    { body: 'hello', isButtonClick: true },
    { body: 'hello', sessionMode: 'private', isOwner: false }
  ];
  for (const overrides of cases) {
    const { m, ctx, sent, sock } = baseContext(overrides);
    assert.equal(await autoCommands.handleAIReply(sock, m, ctx), false);
    assert.equal(sent.length, 0);
    assert.equal(calls.length, 0);
  }
});

test('group auto-reply remains silent unless the bot is mentioned or quoted', async () => {
  const noTrigger = baseContext({ from: '120363000000000000@g.us', sender: '2341111111111@s.whatsapp.net', isGroup: true });
  noTrigger.ctx.contextInfo = { mentionedJid: ['2348888888888@s.whatsapp.net'] };
  noTrigger.ctx.botNumber = '2349999999999';
  assert.equal(await autoCommands.handleAIReply(noTrigger.sock, noTrigger.m, noTrigger.ctx), false);
  assert.equal(noTrigger.sent.length, 0);
  assert.equal(calls.length, 0);

  const mention = baseContext({ from: '120363000000000000@g.us', sender: '2341111111111@s.whatsapp.net', isGroup: true });
  mention.ctx.contextInfo = { mentionedJid: ['2349999999999@s.whatsapp.net'] };
  assert.equal(await autoCommands.handleAIReply(mention.sock, mention.m, mention.ctx), true);
  assert.equal(mention.sent.length, 1);
  assert.deepEqual(mention.sent[0][1].mentions, ['2341111111111@s.whatsapp.net']);
});

test('group reply to the bot includes the quoted message as AI context', async () => {
  const context = baseContext({ from: '120363000000000000@g.us', sender: '2341111111111@s.whatsapp.net', isGroup: true });
  context.ctx.contextInfo = {
    participant: '2349999999999@s.whatsapp.net',
    quotedMessage: { conversation: 'How are you feeling today?' }
  };
  assert.equal(await autoCommands.handleAIReply(context.sock, context.m, context.ctx), true);
  assert.match(calls[0].prompt, /Message being replied to:\nHow are you feeling today\?/);
  assert.match(calls[0].prompt, /Current message:\nHello there/);
});

test('auto-reply cooldown prevents repeated AI calls for the same chat', async () => {
  const context = baseContext();
  assert.equal(await autoCommands.handleAIReply(context.sock, context.m, context.ctx), true);
  const second = { ...context.m, key: { ...context.m.key, id: 'message-2' } };
  assert.equal(await autoCommands.handleAIReply(context.sock, second, context.ctx), false);
  assert.equal(calls.length, 1);
});

test('direct-chat AI uses bounded recent conversation context for follow-up messages', async () => {
  const context = baseContext();
  await autoCommands.handleAIReply(context.sock, context.m, context.ctx);
  global.autoAIReplyMap.clear();
  const followUp = { ...context.m, key: { ...context.m.key, id: 'message-2' } };
  context.ctx.body = 'What about tomorrow?';
  assert.equal(await autoCommands.handleAIReply(context.sock, followUp, context.ctx), true);
  assert.match(calls[1].prompt, /Recent conversation/);
  assert.match(calls[1].prompt, /User: Hello there/);
  assert.match(calls[1].prompt, /Knight XMD: I understand\. How can I help\?/);
  assert.match(calls[1].prompt, /Current message:\nWhat about tomorrow\?/);
  assert.ok(calls[1].prompt.length <= 3500);
});

test('AI auto-reply can acknowledge supported media without claiming it can view or hear it', async () => {
  const image = baseContext({ body: '', type: 'imageMessage' });
  image.m.message = { imageMessage: { mimetype: 'image/jpeg' } };
  assert.equal(await autoCommands.handleAIReply(image.sock, image.m, image.ctx), true);
  assert.match(calls[0].prompt, /shared an image without a text caption/i);
  assert.match(calls[0].prompt, /do not claim to see the image/i);
  assert.equal(image.sent.length, 1);
});

test('message context extraction reads wrapped text, mentions, and quoted text', () => {
  const m = { message: { ephemeralMessage: { message: { extendedTextMessage: {
    text: 'I need help',
    contextInfo: { mentionedJid: ['2349999999999@s.whatsapp.net'], participant: '2349999999999@s.whatsapp.net', quotedMessage: { conversation: 'Earlier question' } }
  } } } } };
  assert.equal(getMessageText(m), 'I need help');
  const info = extractMessageContext(m);
  assert.deepEqual(info.mentionedJid, ['2349999999999@s.whatsapp.net']);
  assert.equal(info.quotedParticipant, '2349999999999@s.whatsapp.net');
  assert.equal(info.quotedText, 'Earlier question');
});
