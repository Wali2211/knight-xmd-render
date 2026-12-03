const test = require('node:test');
const assert = require('node:assert/strict');
const repeatCommands = require('../plugins/repeat');

const spam = repeatCommands.find(command => command.command.includes('spam'));

test('.spam repeats text inside one message instead of sending a flood of messages', async () => {
  const sent = [];
  const replies = [];
  await spam.run({
    sock: { sendMessage: async (...args) => sent.push(args) },
    from: '2341234567890@s.whatsapp.net',
    m: { key: { id: 'quoted' } },
    args: ['100', 'I love you'],
    reply: async text => replies.push(text)
  });
  assert.equal(spam.ownerOnly, true);
  assert.equal(sent.length, 1);
  assert.equal(sent[0][1].text.split('\n').length, 100);
  assert.ok(sent[0][1].text.startsWith('I love you'));
  assert.equal(replies.length, 0);
});

test('.spam rejects invalid counts and empty messages without sending', async () => {
  const sent = [];
  const replies = [];
  for (const args of [['0', 'Hello'], ['101', 'Hello'], ['2.5', 'Hello'], ['3']]) {
    await spam.run({
      sock: { sendMessage: async (...call) => sent.push(call) },
      from: '2341234567890@s.whatsapp.net',
      m: { key: { id: 'quoted' } },
      args,
      reply: async text => replies.push(text)
    });
  }
  assert.equal(sent.length, 0);
  assert.equal(replies.length, 4);
});

test('.spam refuses output that would exceed one WhatsApp-sized message', async () => {
  const sent = [];
  const replies = [];
  await spam.run({
    sock: { sendMessage: async (...args) => sent.push(args) },
    from: '2341234567890@s.whatsapp.net',
    m: { key: { id: 'quoted' } },
    args: ['100', 'x'.repeat(40)],
    reply: async text => replies.push(text)
  });
  assert.equal(sent.length, 0);
  assert.match(replies[0], /too long for one WhatsApp message/i);
});

test('.spam does not create a stream of separate outbound messages', async () => {
  const sent = [];
  const replies = [];
  await spam.run({
    sock: { sendMessage: async (...args) => sent.push(args) },
    from: '120363000000000000@g.us',
    m: { key: { id: 'quoted' } },
    args: ['5', 'hello'],
    reply: async text => replies.push(text)
  });
  assert.equal(sent.length, 1);
  assert.equal(sent[0][1].text, 'hello\nhello\nhello\nhello\nhello');
  assert.equal(replies.length, 0);
});
