const test = require('node:test');
const assert = require('node:assert/strict');
const trackPlugin = require('../plugins/track');

const group = '120363000000000000@g.us';
const botNumber = '2343333333333';
const requester = '2341111111111@s.whatsapp.net';
const target = '2342222222222@s.whatsapp.net';
const targetNum = '2342222222222';
const trackCommand = trackPlugin.find(plugin => plugin.command.includes('track'));

test('track request requires voluntary location sharing and then formats only the shared pin', async () => {
  trackPlugin._requests.clear();
  const replies = [];
  const reactions = [];
  await trackCommand.run({
    from: group, isGroup: true, botNumber, sender: requester, senderNum: '2341111111111',
    groupMeta: { participants: [{ id: target, pn: target }] },
    m: { key: { id: 'cmd-1' }, message: { extendedTextMessage: { contextInfo: { mentionedJid: [target] } } } },
    sock: { sendMessage: async (_jid, content) => reactions.push(content) },
    args: [], reply: async (...args) => replies.push(args)
  });
  assert.match(replies[0][0], /waiting for consent/i);
  assert.match(replies[0][0], /cannot locate anyone from a phone number/i);
  assert.equal(reactions[0].react.text, '🛰️');

  let sent;
  const handled = await trackPlugin.handleIncomingLocation({ sendMessage: async (...args) => { sent = args; } }, {
    key: { id: 'location-1', remoteJid: group, participant: target },
    message: { locationMessage: { degreesLatitude: 6.5244, degreesLongitude: 3.3792, name: 'Lagos', address: 'Lagos, Nigeria', accuracyInMeters: 25 } }
  }, { from: group, sender: target, senderNum: targetNum, isGroup: true, botNumber });
  assert.equal(handled, true);
  assert.match(sent[1].text, /USER-SHARED LOCATION RECEIVED/);
  assert.match(sent[1].text, /Latitude: 6\.5244/);
  assert.match(sent[1].text, /Longitude: 3\.3792/);
  assert.match(sent[1].text, /https:\/\/maps\.google\.com/);
  assert.match(sent[1].text, /not independently looked up or tracked/);
});

test('unrequested location messages are ignored and not reposted', async () => {
  trackPlugin._requests.clear();
  let sends = 0;
  const handled = await trackPlugin.handleIncomingLocation({ sendMessage: async () => { sends += 1; } }, {
    key: { id: 'location-2', remoteJid: group, participant: target },
    message: { locationMessage: { degreesLatitude: 40, degreesLongitude: -70 } }
  }, { from: group, sender: target, senderNum: targetNum, isGroup: true, botNumber });
  assert.equal(handled, false);
  assert.equal(sends, 0);
});
