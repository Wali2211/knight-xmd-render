const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

const calls = [];
const order = [];
const speechCalls = [];
const visualCalls = [];
let mockAnswer = 'I understand. How can I help?';
let mockSpeech = { buffer: Buffer.from('voice-note'), mimetype: 'audio/ogg; codecs=opus', ptt: true };
let mockSpeechError = null;
let mockTranscript = 'You dey come later?';
let mockTranscriptError = null;
let mockVisualDescription = 'A sleepy cat sticker with a small blue heart.';
let mockVisualError = null;
const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === './ai' && parent?.filename.endsWith('/plugins/auto.js')) {
    return { askAI: async (prompt, options) => {
      order.push('ai');
      calls.push({ prompt, options });
      return mockAnswer;
    } };
  }
  if (request === '../src/tts' && parent?.filename.endsWith('/plugins/auto.js')) {
    return { generateSpeech: async (text, options) => {
      speechCalls.push({ text, options });
      if (mockSpeechError) throw mockSpeechError;
      return mockSpeech;
    }, getTtsErrorSummary: error => String(error?.message || 'unknown provider error') };
  }
  if (request === '../src/audio-transcription' && parent?.filename.endsWith('/plugins/auto.js')) {
    return { transcribeVoiceNote: async () => {
      order.push('transcribe');
      if (mockTranscriptError) throw mockTranscriptError;
      return mockTranscript;
    } };
  }
  if (request === '../src/image-understanding' && parent?.filename.endsWith('/plugins/auto.js')) {
    return { analyzeImageMessage: async (message, options) => {
      order.push('visual');
      visualCalls.push({ message, options });
      if (mockVisualError) throw mockVisualError;
      return mockVisualDescription;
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

const settings = () => ({ autoReply: true, autoVoiceReply: false });
function baseContext(overrides = {}) {
  global.db = { settings: settings() };
  global.autoAIReplyMap = new Map();
  global.autoAIReplyInFlight = new Set();
  global.autoAIConversationMap = new Map();
  global.autoAIBroadcastMap = new Map();
  const sent = [];
  const m = { key: { remoteJid: '2341111111111@s.whatsapp.net', id: 'message-1' }, message: { conversation: 'Hello there' } };
  const ctx = {
    from: m.key.remoteJid, sender: m.key.remoteJid, botNumber: '2349999999999',
    botJid: '2349999999999@s.whatsapp.net', body: 'Hello there', prefix: '.',
    isGroup: false, sessionMode: 'public', isOwner: false,
    ...overrides
  };
  calls.length = 0;
  order.length = 0;
  speechCalls.length = 0;
  visualCalls.length = 0;
  mockVisualError = null;
  mockVisualDescription = 'A sleepy cat sticker with a small blue heart.';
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

test('AI auto-reply answers direct text in plain conversation style with a bounded primary request', async () => {
  const { m, ctx, sent, sock } = baseContext();
  const result = await autoCommands.handleAIReply(sock, m, ctx);
  assert.equal(result, true);
  assert.equal(calls.length, 1);
  assert.match(calls[0].prompt, /Current message:\nHello there/);
  assert.equal(calls[0].options.timeoutMs, 18000);
  assert.equal(calls[0].options.primaryOnly, true);
  assert.equal(sent.length, 1);
  assert.equal(sent[0][1].text, 'I understand. How can I help?');
  assert.doesNotMatch(sent[0][1].text, /KNIGHT AI|Knight XMD|╭━━|╰━━|┃/);
  assert.equal(sent[0][2].quoted, m);
});

test('owner-enabled voice auto-reply sends one quoted audio note instead of a text message', async () => {
  const context = baseContext();
  global.db.settings.autoVoiceReply = true;
  global.db.settings.autoVoiceGender = 'male';
  const result = await autoCommands.handleAIReply(context.sock, context.m, context.ctx);
  assert.equal(result, true);
  assert.equal(speechCalls.length, 1);
  assert.equal(speechCalls[0].text, 'I understand. How can I help?');
  assert.match(calls[0].prompt, /natural Nigerian English or Nigerian Pidgin/i);
  assert.equal(speechCalls[0].options.timeoutMs, 18000);
  assert.equal(speechCalls[0].options.gender, 'male');
  assert.equal(speechCalls[0].options.style, 'composed, measured, lightly expressive');
  assert.equal(context.sent.length, 1);
  assert.equal(context.sent[0][1].audio.toString(), 'voice-note');
  assert.equal(context.sent[0][1].ptt, true);
  assert.equal(context.sent[0][1].text, undefined);
  assert.equal(context.sent[0][2].quoted, context.m);
});

test('voice synthesis failure safely falls back to the same plain conversational text reply', async () => {
  const previousError = mockSpeechError;
  mockSpeechError = new Error('provider failure');
  try {
    const context = baseContext();
    global.db.settings.autoVoiceReply = true;
    assert.equal(await autoCommands.handleAIReply(context.sock, context.m, context.ctx), true);
    assert.equal(context.sent.length, 1);
    assert.equal(context.sent[0][1].text, 'I understand. How can I help?');
    assert.equal(context.sent[0][1].audio, undefined);
  } finally { mockSpeechError = previousError; }
});

test('AI auto-reply skips commands, empty text, and button clicks', async () => {
  const cases = [
    { body: '.menu' },
    { body: '   ' },
    { body: 'x'.repeat(12001) },
    { body: 'hello', isButtonClick: true }
  ];
  for (const overrides of cases) {
    const { m, ctx, sent, sock } = baseContext(overrides);
    assert.equal(await autoCommands.handleAIReply(sock, m, ctx), false);
    assert.equal(sent.length, 0);
    assert.equal(calls.length, 0);
  }
});

test('AI auto-reply still answers non-owner direct messages in private mode when enabled', async () => {
  const context = baseContext({ body: 'Can you help me?', sessionMode: 'private', isOwner: false });
  assert.equal(await autoCommands.handleAIReply(context.sock, context.m, context.ctx), true);
  assert.equal(context.sent.length, 1);
  assert.equal(context.sent[0][1].text, 'I understand. How can I help?');
});

test('typing is sent before AI generation and cleared after the reply is sent', async () => {
  const context = baseContext();
  context.sock.sendPresenceUpdate = async state => { order.push(`presence:${state}`); };
  context.sock.sendMessage = async (...args) => { order.push('send'); context.sent.push(args); };
  assert.equal(await autoCommands.handleAIReply(context.sock, context.m, context.ctx), true);
  assert.deepEqual(order, ['presence:composing', 'ai', 'send', 'presence:paused']);
});

test('voice notes are transcribed after composing starts and transcript becomes AI context', async () => {
  const context = baseContext({ body: '', type: 'audioMessage' });
  context.m.message = { audioMessage: { mimetype: 'audio/ogg; codecs=opus' } };
  context.sock.sendPresenceUpdate = async state => { order.push(`presence:${state}`); };
  context.sock.sendMessage = async (...args) => { order.push('send'); context.sent.push(args); };
  assert.equal(await autoCommands.handleAIReply(context.sock, context.m, context.ctx), true);
  assert.deepEqual(order, ['presence:composing', 'transcribe', 'ai', 'send', 'presence:paused']);
  assert.match(calls[0].prompt, /Voice note transcript: You dey come later\?/);
  assert.equal(context.sent.length, 1);
});

test('voice-note transcription failure still receives a graceful AI response and clears presence', async () => {
  const context = baseContext({ body: '', type: 'audioMessage' });
  context.m.message = { audioMessage: { mimetype: 'audio/ogg' } };
  context.sock.sendPresenceUpdate = async state => { order.push(`presence:${state}`); };
  context.sock.sendMessage = async (...args) => { order.push('send'); context.sent.push(args); };
  mockTranscriptError = new Error('transcription unavailable');
  try {
    assert.equal(await autoCommands.handleAIReply(context.sock, context.m, context.ctx), true);
    assert.match(calls[0].prompt, /could not be transcribed/);
    assert.equal(context.sent.length, 1);
    assert.deepEqual(order, ['presence:composing', 'transcribe', 'ai', 'send', 'presence:paused']);
  } finally { mockTranscriptError = null; }
});

test('male and female autoreply commands enable voice replies and store the selected gender', async () => {
  for (const [name, gender] of [['maleautoreply', 'male'], ['femaleautoreply', 'female']]) {
    global.db = { settings: { autoReply: false, autoVoiceReply: false } };
    const command = autoCommands.find(entry => entry.command.includes(name));
    const replies = [];
    await command.run({ args: [], reply: async text => replies.push(text) });
    assert.equal(global.db.settings.autoReply, true);
    assert.equal(global.db.settings.autoVoiceReply, true);
    assert.equal(global.db.settings.autoVoiceGender, gender);
    assert.match(replies[0], /Nigerian-style English\/Pidgin is best-effort/);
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

test('admin @all triggers a reply in an open group, but not for non-admins or closed groups', async () => {
  const admin = baseContext({
    body: '@all Can everyone share an update?',
    from: '120363000000000000@g.us', sender: '2341111111111@s.whatsapp.net',
    isGroup: true, isAdmin: true, groupOpen: true
  });
  assert.equal(await autoCommands.handleAIReply(admin.sock, admin.m, admin.ctx), true);
  assert.equal(admin.sent.length, 1);

  for (const overrides of [
    { isAdmin: false, groupOpen: true },
    { isAdmin: true, groupOpen: false }
  ]) {
    const blocked = baseContext({
      body: '@all Can everyone share an update?',
      from: '120363000000000000@g.us', sender: '2341111111111@s.whatsapp.net',
      isGroup: true, ...overrides
    });
    assert.equal(await autoCommands.handleAIReply(blocked.sock, blocked.m, blocked.ctx), false);
    assert.equal(blocked.sent.length, 0);
  }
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
  assert.match(calls[1].prompt, /Assistant: I understand\. How can I help\?/);
  assert.match(calls[1].prompt, /Current message:\nWhat about tomorrow\?/);
  assert.ok(calls[1].prompt.length <= 3500);
});

test('AI auto-reply analyzes stickers and images and passes bounded visual context to the chat model', async () => {
  const image = baseContext({ body: '', type: 'imageMessage' });
  image.m.message = { imageMessage: { mimetype: 'image/jpeg' } };
  assert.equal(await autoCommands.handleAIReply(image.sock, image.m, image.ctx), true);
  assert.match(calls[0].prompt, /Attached image description: A sleepy cat sticker with a small blue heart/i);
  assert.equal(visualCalls.length, 1);
  assert.equal(visualCalls[0].options.maxBytes, 4 * 1024 * 1024);
  assert.equal(image.sent.length, 1);

  const sticker = baseContext({ body: '', type: 'stickerMessage' });
  sticker.m.message = { stickerMessage: { mimetype: 'image/webp' } };
  assert.equal(await autoCommands.handleAIReply(sticker.sock, sticker.m, sticker.ctx), true);
  assert.match(calls[0].prompt, /Attached sticker description:/i);
  assert.equal(visualCalls.length, 1);
});

test('view-once images and voice notes are not opened, analyzed, or transcribed by auto-reply', async () => {
  const image = baseContext({ body: '', type: 'imageMessage' });
  image.m.message = { viewOnceMessageV2: { message: { imageMessage: { mimetype: 'image/jpeg' } } } };
  assert.equal(await autoCommands.handleAIReply(image.sock, image.m, image.ctx), true);
  assert.match(calls[0].prompt, /view-once media\. Respect that choice/i);
  assert.equal(visualCalls.length, 0);

  const audio = baseContext({ body: '', type: 'audioMessage' });
  audio.m.message = { viewOnceMessage: { message: { audioMessage: { mimetype: 'audio/ogg' } } } };
  assert.equal(await autoCommands.handleAIReply(audio.sock, audio.m, audio.ctx), true);
  assert.match(calls[0].prompt, /view-once audio\. Respect that choice/i);
  assert.equal(order.includes('transcribe'), false);
});

test('AI provider failure still produces one short, unbranded conversational fallback', async () => {
  mockAnswer = null;
  try {
    const context = baseContext({ body: 'I had a rough day.' });
    assert.equal(await autoCommands.handleAIReply(context.sock, context.m, context.ctx), true);
    assert.equal(context.sent.length, 1);
    assert.equal(context.sent[0][1].text, 'I’m sorry it’s been a rough one. Want to tell me what happened?');
    assert.doesNotMatch(context.sent[0][1].text, /KNIGHT AI|╭━━|╰━━|┃/);
  } finally {
    mockAnswer = 'I understand. How can I help?';
  }
});

test(".aiclear clears only the invoking user's recent context and cooldown", async () => {
  const context = baseContext();
  const ownKey = '2349999999999:2341111111111@s.whatsapp.net';
  const otherKey = '2349999999999:2342222222222@s.whatsapp.net';
  global.autoAIConversationMap.set(ownKey, { items: [{ role: 'user', text: 'private context' }], updatedAt: Date.now() });
  global.autoAIConversationMap.set(otherKey, { items: [{ role: 'user', text: 'other user' }], updatedAt: Date.now() });
  global.autoAIReplyMap.set(ownKey, Date.now());
  const command = autoCommands.find(entry => entry.command.includes('aiclear'));
  const replies = [];
  await command.run({ ...context.ctx, reply: async text => replies.push(text) });
  assert.equal(global.autoAIConversationMap.has(ownKey), false);
  assert.equal(global.autoAIConversationMap.has(otherKey), true);
  assert.equal(global.autoAIReplyMap.has(ownKey), false);
  assert.equal(replies.length, 1);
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
