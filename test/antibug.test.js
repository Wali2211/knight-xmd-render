const test = require('node:test');
const assert = require('node:assert/strict');
const { messageBugReason } = require('../src/antibug');

test('anti-bug does not flag an ordinary sticker or normal business contact', () => {
  assert.equal(messageBugReason({ message: { stickerMessage: { mimetype: 'image/webp', fileLength: 120000, width: 512, height: 512 } } }), null);
  assert.equal(messageBugReason({ message: { contactMessage: { displayName: 'Local Shop', vcard: 'TEL;CELL:+2348000000000' } } }), null);
});

test('anti-bug flags group and channel invite links', () => {
  assert.match(messageBugReason({ message: { conversation: 'Join https://chat.whatsapp.com/example' } }, 'Join https://chat.whatsapp.com/example'), /invite link/i);
  assert.match(messageBugReason({ message: { conversation: 'https://whatsapp.com/channel/abc/1' } }, 'https://whatsapp.com/channel/abc/1'), /invite link/i);
});

test('anti-bug normalizes zero-width characters in invite links', () => {
  const text = 'Join https://chat.\u200bwhatsapp.com/example';
  assert.match(messageBugReason({ message: { conversation: text } }, text), /invite link/i);
});

test('anti-bug catches soft-hyphen and variation-selector obfuscation without blocking ordinary URLs', () => {
  for (const invisible of ['\u00ad', '\ufe0f']) {
    const text = `https://chat.whats${invisible}app.com/invite`;
    assert.match(messageBugReason({ message: { conversation: text } }, text), /invite link/i);
  }
  const ordinary = 'Please see https://example.com/docs and https://youtu.be/abc';
  assert.equal(messageBugReason({ message: { conversation: ordinary } }, ordinary), null);
});

test('anti-bug flags unusually large stickers, infinite sizes, and malformed contacts', () => {
  assert.match(messageBugReason({ message: { stickerMessage: { mimetype: 'image/webp', fileLength: 9 * 1024 * 1024 } } }), /oversized media|oversized sticker/i);
  assert.match(messageBugReason({ message: { stickerMessage: { mimetype: 'image/webp', fileLength: 'Infinity' } } }), /oversized media|oversized sticker/i);
  assert.match(messageBugReason({ message: { contactMessage: { displayName: 'x'.repeat(301) } } }), /business\/contact name/i);
  assert.match(messageBugReason({ message: { contactMessage: { vcard: 'x'.repeat(12001) } } }), /contact card/i);
  assert.match(messageBugReason({ message: { contactMessage: { phoneNumber: '2'.repeat(41) } } }), /malformed contact number/i);
});

test('anti-bug flags excessive text, control characters, and deeply nested payloads', () => {
  assert.match(messageBugReason({ message: { conversation: 'x'.repeat(12001) } }, 'x'.repeat(12001)), /oversized text/i);
  const controls = '\u202e'.repeat(60) + 'A'.repeat(120);
  assert.match(messageBugReason({ message: { conversation: controls } }, controls), /invisible\/control/i);
  let nested = { leaf: true };
  for (let i = 0; i < 20; i += 1) nested = { child: nested };
  assert.match(messageBugReason({ message: nested }), /nested message/i);
});

test('anti-bug bounds traversal of large arrays before building an unbounded stack', () => {
  const payload = { message: { nodes: new Array(3000).fill('x') } };
  assert.match(messageBugReason(payload), /excessively complex/i);
});

test('anti-bug rejects very large text before code-point allocation and accepts the exact Unicode boundary', () => {
  const tooLarge = 'x'.repeat(1_000_000);
  assert.match(messageBugReason({ message: { conversation: tooLarge } }, tooLarge), /oversized text/i);
  const exactBoundary = '🙂'.repeat(12000);
  assert.equal(messageBugReason({ message: { conversation: exactBoundary } }, exactBoundary), null);
  assert.match(messageBugReason({ message: { conversation: `${exactBoundary}🙂` } }, `${exactBoundary}🙂`), /oversized text/i);
});

test('anti-bug safely handles cyclic decoded message objects', () => {
  const cyclic = { message: { conversation: 'ordinary text' } };
  cyclic.message.loop = cyclic;
  assert.equal(messageBugReason(cyclic), null);
});

test('anti-bug bounds scans of oversized nested strings and still checks bounded nested links', () => {
  const oversizedNested = { message: { metadata: 'x'.repeat(1_000_000) } };
  assert.equal(messageBugReason(oversizedNested), null);
  const nestedInvite = { message: { metadata: 'chat.whatsapp.com/example' } };
  assert.match(messageBugReason(nestedInvite), /invite link/i);
});

test('anti-bug accepts ordinary nested sticker and contact data within conservative bounds', () => {
  const ordinary = { message: { stickerMessage: { mimetype: 'image/webp', fileLength: 120000, width: 512, height: 512 }, contactMessage: { displayName: 'Local Shop', vcard: 'TEL;CELL:+2348000000000' } } };
  assert.equal(messageBugReason(ordinary), null);
});
