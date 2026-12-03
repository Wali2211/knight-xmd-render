const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === '@whiskeysockets/baileys') return { downloadContentFromMessage: async () => ({}) };
  return originalLoad.call(this, request, parent, isMain);
};
const antiCommands = require('../plugins/anti');
Module._load = originalLoad;

const group = '120363000000000000@g.us';
function command(name) {
  return antiCommands.find(item => Array.isArray(item.command) ? item.command.includes(name) : item.command === name);
}
function makeMessage(text) {
  return { key: { id: 'msg-1', remoteJid: group, participant: '2342222222222@s.whatsapp.net' }, message: { conversation: text } };
}

test('Anti-Bug is enabled by default and removes WhatsApp group invite links', async () => {
  global.db = {};
  global.dbSave = () => {};
  const sent = [];
  const blocked = await antiCommands.handleAnti({ sendMessage: async (...args) => sent.push(args) }, makeMessage('Join https://chat.whatsapp.com/example'), {
    from: group, sender: '2342222222222@s.whatsapp.net', senderNum: '2342222222222',
    isGroup: true, isOwner: false, isAdmin: false, isBotAdmin: true,
    body: 'Join https://chat.whatsapp.com/example', type: 'conversation', msg: { conversation: 'Join https://chat.whatsapp.com/example' }
  });
  assert.equal(blocked, true);
  assert.equal(sent.length, 2);
  assert.ok(sent.some(([, content]) => content.delete));
  assert.match(sent[1][1].text, /Anti-Bug/i);
});

test('group admin can disable and re-enable Anti-Bug', async () => {
  global.db = {};
  global.dbSave = () => {};
  const replies = [];
  await command('antibug').run({ from: group, isGroup: true, isBotAdmin: true, args: ['off'], reply: async text => replies.push(text) });
  assert.match(replies[0], /OFF/);
  assert.equal(global.db.anti[group].antibug, false);

  const sent = [];
  const text = 'https://whatsapp.com/channel/abc/12';
  const resultWhenOff = await antiCommands.handleAnti({ sendMessage: async (...args) => sent.push(args) }, makeMessage(text), {
    from: group, sender: '2342222222222@s.whatsapp.net', senderNum: '2342222222222',
    isGroup: true, isOwner: false, isAdmin: false, isBotAdmin: true,
    body: text, type: 'conversation', msg: { conversation: text }
  });
  assert.equal(resultWhenOff, false);
  assert.equal(sent.length, 0);

  await command('antibug').run({ from: group, isGroup: true, isBotAdmin: true, args: ['on'], reply: async text => replies.push(text) });
  assert.equal(global.db.anti[group].antibug, true);
});

test('Anti-Bug status is available in a group and the command is admin-restricted', async () => {
  global.db = {};
  global.dbSave = () => {};
  assert.equal(command('antibug').adminOnly, true);
  const replies = [];
  await command('antibug').run({ from: group, isGroup: true, isBotAdmin: true, args: [], reply: async text => replies.push(text) });
  assert.match(replies[0], /ANTI-BUG/i);
  assert.match(replies[0], /ON/);
  await command('antibug').run({ from: '2341111111111@s.whatsapp.net', isGroup: false, args: ['off'], reply: async text => replies.push(text) });
  assert.match(replies[1], /only work in a group/i);
});

test('Anti-Bug deletes an oversized sticker but allows a normal sticker', async () => {
  global.db = {};
  global.dbSave = () => {};
  global.bugWarningMap = new Map();
  const oversized = {
    key: { id: 'large-sticker', remoteJid: group, participant: '2342222222222@s.whatsapp.net' },
    message: { stickerMessage: { mimetype: 'image/webp', fileLength: 9 * 1024 * 1024, width: 512, height: 512 } }
  };
  const sent = [];
  const sock = { sendMessage: async (...args) => sent.push(args) };
  const ctx = { from: group, sender: oversized.key.participant, senderNum: '2342222222222', isGroup: true, isOwner: false, isAdmin: false, isBotAdmin: true, body: '', type: 'stickerMessage', msg: oversized.message };
  assert.equal(await antiCommands.handleAnti(sock, oversized, ctx), true);
  assert.ok(sent.some(([, content]) => content.delete));
  const sentAfterDelete = sent.length;

  const ordinary = {
    key: { id: 'normal-sticker', remoteJid: group, participant: '2343333333333@s.whatsapp.net' },
    message: { stickerMessage: { mimetype: 'image/webp', fileLength: 120000, width: 512, height: 512 } }
  };
  const ordinaryResult = await antiCommands.handleAnti(sock, ordinary, { ...ctx, sender: ordinary.key.participant, senderNum: '2343333333333', msg: ordinary.message });
  assert.equal(ordinaryResult, false);
  assert.equal(sent.length, sentAfterDelete);
});

test('Anti-Bug cannot be enabled when the bot is not a group admin', async () => {
  global.db = { anti: { [group]: { antibug: false } } };
  global.dbSave = () => {};
  const replies = [];
  await command('antibug').run({ from: group, isGroup: true, isBotAdmin: false, args: ['on'], reply: async text => replies.push(text) });
  assert.equal(global.db.anti[group].antibug, false);
  assert.match(replies[0], /Make Knight XMD a group admin/i);
});


test('Anti-Bug still blocks malformed payloads from admins and owners', async () => {
  global.db = { anti: { [group]: { antibug: true } } };
  global.dbSave = () => {};
  global.bugWarningMap = new Map();
  const text = 'x'.repeat(12001);
  const message = {
    key: { id: 'admin-large-message', remoteJid: group, participant: '2342222222222@s.whatsapp.net' },
    message: { conversation: text }
  };
  const sent = [];
  const blocked = await antiCommands.handleAnti({ sendMessage: async (...args) => sent.push(args) }, message, {
    from: group, sender: message.key.participant, senderNum: '2342222222222',
    isGroup: true, isOwner: true, isAdmin: true, isBotAdmin: true,
    body: text, type: 'conversation', msg: message.message
  });
  assert.equal(blocked, true);
  assert.ok(sent.some(([, content]) => content.delete));
});

test('Anti-Bug permits only the current group’s valid invite URL', async () => {
  global.db = { anti: { [group]: { antibug: true } } };
  global.dbSave = () => {};
  const text = 'Join https://chat.whatsapp.com/owncode';
  const message = {
    key: { id: 'own-group-link', remoteJid: group, participant: '2342222222222@s.whatsapp.net' },
    message: { conversation: text }
  };
  const sent = [];
  const blocked = await antiCommands.handleAnti({
    sendMessage: async (...args) => sent.push(args),
    groupInviteCode: async () => 'owncode'
  }, message, {
    from: group, sender: message.key.participant, senderNum: '2342222222222',
    isGroup: true, isOwner: true, isAdmin: true, isBotAdmin: true,
    body: text, type: 'conversation', msg: message.message
  });
  assert.equal(blocked, false);
  assert.equal(sent.length, 0);
});
