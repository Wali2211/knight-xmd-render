const test = require('node:test');
const assert = require('node:assert/strict');
const vvCommands = require('../plugins/vv');

function command(name) {
  return vvCommands.find(entry => Array.isArray(entry.command) && entry.command.includes(name));
}

test('`.vv` gives a clear protocol-limit message when WhatsApp omits the media key', async () => {
  const replies = [];
  const message = {
    key: { fromMe: true, remoteJid: '2349999999999@s.whatsapp.net' },
    message: {
      extendedTextMessage: {
        contextInfo: {
          quotedMessage: {
            viewOnceMessageV2: { message: { imageMessage: { mimetype: 'image/jpeg', url: 'https://mmg.whatsapp.net/example' } } }
          }
        }
      }
    }
  };
  const sock = { user: { id: '2349999999999@s.whatsapp.net' } };
  await command('vv').run({ sock, m: message, from: message.key.remoteJid, reply: async value => replies.push(String(value)) });
  assert.equal(replies.length, 1);
  assert.match(replies[0], /did not provide the complete view-once media/i);
  assert.match(replies[0], /no current \.vv2 workaround has been verified/i);
});

test('view-once plugin does not auto-forward incoming media and does not advertise `.vv2`', () => {
  assert.equal(vvCommands.attachEngine, undefined);
  assert.equal(vvCommands.some(entry => entry.command.includes('vv2')), false);
});
