const test = require('node:test');
const assert = require('node:assert/strict');
const moderation = require('../plugins/moderator');
const groupCommands = require('../plugins/group');

const groupJid = '120363000000000000@g.us';
const admin = '2341111111111@s.whatsapp.net';
const target = '2342222222222@s.whatsapp.net';
const bot = '2343333333333@s.whatsapp.net';
const metadata = {
  participants: [
    { id: admin, pn: admin, admin: 'admin' },
    { id: target, pn: target, admin: null },
    { id: bot, pn: bot, admin: 'admin' }
  ]
};

function command(commands, name) {
  return commands.find(item => Array.isArray(item.command) ? item.command.includes(name) : item.command === name);
}

test('mute @tag stores a per-user mute rule in the session database', async () => {
  const sessionDB = { groups: {} };
  const replies = [];
  const mute = command(moderation, 'mute');
  await mute.run({
    sock: { groupMetadata: async () => metadata },
    from: groupJid,
    m: { message: { extendedTextMessage: { contextInfo: { mentionedJid: [target] } } } },
    args: [], sender: admin, botNumber: bot, isGroup: true, groupMeta: metadata, sessionDB,
    reply: async (...args) => replies.push(args)
  });
  assert.equal(sessionDB.groups[groupJid].mutedUsers['2342222222222'].violations, 0);
  assert.equal(sessionDB.groups[groupJid].mutedUsers['2342222222222'].jid, target);
  assert.equal(replies.length, 1);
});

test('targeted mute deletes messages and tries to remove the member after the sixth deletion', async () => {
  const sessionDB = { groups: { [groupJid]: { mutedUsers: { '2342222222222': { jid: target, violations: 0 } } } } };
  let deleted = 0;
  const removals = [];
  const sock = {
    sendMessage: async (_jid, content) => { if (content.delete) deleted += 1; },
    groupParticipantsUpdate: async (...args) => removals.push(args)
  };
  for (let i = 0; i < 6; i += 1) {
    const blocked = await moderation.handleMutedMessage(sock, { key: { id: String(i), remoteJid: groupJid, participant: target } }, {
      from: groupJid, sender: target, senderNum: '2342222222222', isGroup: true,
      isAdmin: false, isOwner: false, isBotAdmin: true, groupMeta: metadata, sessionDB
    });
    assert.equal(blocked, true);
  }
  assert.equal(deleted, 6);
  assert.equal(removals.length, 1);
  assert.deepEqual(removals[0], [groupJid, [target], 'remove']);
  assert.equal(sessionDB.groups[groupJid].mutedUsers['2342222222222'], undefined);
});

test('mutegc and unmutegc update the group announcement setting', async () => {
  const updates = [];
  const sock = { groupSettingUpdate: async (...args) => updates.push(args) };
  for (const name of ['mutegc', 'unmutegc']) {
    await command(moderation, name).run({ sock, from: groupJid, isGroup: true, reply: async () => {} });
  }
  assert.deepEqual(updates, [[groupJid, 'announcement'], [groupJid, 'not_announcement']]);
});

test('.accept all approves every pending request returned by Baileys', async () => {
  let updateArgs;
  const replies = [];
  const sock = {
    groupRequestParticipantsList: async () => [{ jid: '2344444444444@s.whatsapp.net' }, { jid: '2345555555555@s.whatsapp.net' }],
    groupRequestParticipantsUpdate: async (...args) => {
      updateArgs = args;
      return [{ status: '200' }, { status: '200' }];
    }
  };
  await command(groupCommands, 'accept').run({
    sock, from: groupJid, isGroup: true, args: ['all'], reply: async message => replies.push(message)
  });
  assert.deepEqual(updateArgs, [groupJid, ['2344444444444@s.whatsapp.net', '2345555555555@s.whatsapp.net'], 'approve']);
  assert.match(replies[0], /2 accepted/);
});


test('.acceptall approves all pending requests without an argument', async () => {
  let updateArgs;
  const replies = [];
  const sock = {
    groupRequestParticipantsList: async () => ['2344444444444@s.whatsapp.net'],
    groupRequestParticipantsUpdate: async (...args) => {
      updateArgs = args;
      return [{ status: '200' }];
    }
  };
  await command(groupCommands, 'acceptall').run({
    sock, from: groupJid, isGroup: true, args: [], command: 'acceptall', reply: async message => replies.push(message)
  });
  assert.deepEqual(updateArgs, [groupJid, ['2344444444444@s.whatsapp.net'], 'approve']);
  assert.match(replies[0], /1 accepted/);
});

test('.rejectall rejects all pending requests', async () => {
  let updateArgs;
  const replies = [];
  const sock = {
    groupRequestParticipantsList: async () => [{ jid: '2344444444444@s.whatsapp.net' }, { jid: '2345555555555@s.whatsapp.net' }],
    groupRequestParticipantsUpdate: async (...args) => {
      updateArgs = args;
      return [{ status: '200' }, { status: '200' }];
    }
  };
  await command(groupCommands, 'rejectall').run({
    sock, from: groupJid, isGroup: true, args: [], command: 'rejectall', reply: async message => replies.push(message)
  });
  assert.deepEqual(updateArgs, [groupJid, ['2344444444444@s.whatsapp.net', '2345555555555@s.whatsapp.net'], 'reject']);
  assert.match(replies[0], /2 rejected/);
});

test('.acceptall and .rejectall report when no requests are pending', async () => {
  let updates = 0;
  const replies = [];
  const sock = {
    groupRequestParticipantsList: async () => [],
    groupRequestParticipantsUpdate: async () => { updates += 1; }
  };
  for (const name of ['acceptall', 'rejectall']) {
    await command(groupCommands, name).run({
      sock, from: groupJid, isGroup: true, args: [], command: name, reply: async message => replies.push(message)
    });
  }
  assert.equal(updates, 0);
  assert.equal(replies.length, 2);
  assert.ok(replies.every(message => /no pending join requests/i.test(message)));
});

test('join-request command aliases retain group, admin, and bot-admin restrictions', () => {
  const plugin = command(groupCommands, 'acceptall');
  assert.deepEqual(plugin.command, ['accept', 'acceptall', 'rejectall']);
  assert.equal(plugin.adminOnly, true);
  assert.equal(plugin.botAdminOnly, true);
  assert.equal(plugin.groupOnly, true);
});
