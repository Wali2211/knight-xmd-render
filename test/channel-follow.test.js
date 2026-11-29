const test = require('node:test');
const assert = require('node:assert/strict');
const reactionCommands = require('../plugins/reaction');

test('channel reaction does not automatically follow a channel', async () => {
  let followed = 0;
  let replyText = '';
  const cmd = reactionCommands.find(plugin => plugin.command.includes('creact'));
  const sock = {
    newsletterMetadata: async () => ({ id: '123@newsletter' }),
    newsletterFollow: async () => { followed += 1; },
    newsletterReactMessage: async () => { throw new Error('not following'); }
  };
  await cmd.run({
    sock, from: '2341111111111@s.whatsapp.net', m: { key: { id: 'cmd' } },
    text: 'https://whatsapp.com/channel/abc/123 ❤️ 1',
    reply: async text => { replyText = String(text); }
  });
  assert.equal(followed, 0);
  assert.match(replyText, /will not follow channels automatically/i);
});
