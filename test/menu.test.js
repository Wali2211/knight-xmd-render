const test = require('node:test');
const assert = require('node:assert/strict');
const axios = require('axios');
const sharp = require('sharp');
const mainMenu = require('../plugins/menu');
const commandGuide = require('../plugins/menu2');

const mainText = mainMenu.formatMainMenu('.', 'public');
const fullText = commandGuide.menuText('.', 'public');
const allMenuText = `${mainText}\n${fullText}`;

function sectionCommands(sections, name) {
  return sections.find(([section]) => section === name)?.[1] || [];
}

test('both menus use framed titles, Aura-like borders, and restrained ornaments', () => {
  for (const text of [mainText, fullText]) {
    assert.match(text, /╭━━━━━━━━/);
    assert.match(text, /╰━━━━━━━━/);
    assert.match(text, /╭┈┈/);
    assert.match(text, /╰┈┈/);
    assert.match(text, /⚔️/);
    assert.match(text, /◈/);
  }
  assert.match(fullText, /𝐂𝐎𝐌𝐌𝐀𝐍𝐃 𝐆𝐔𝐈𝐃𝐄/);
});

test('downloads contain exactly play, song as its alias, and video', () => {
  const expected = [
    'play <song name or YouTube link>',
    'song (alias of play)',
    'video <YouTube link>'
  ];
  assert.deepEqual(mainMenu.categories.DOWNLOADER, expected);
  assert.deepEqual(sectionCommands(commandGuide.sections, 'DOWNLOADS'), expected);
  const downloadSection = fullText.split('✧ DOWNLOADS ✧')[1].split('╰┈')[0];
  assert.match(downloadSection, /\.play <song name or YouTube link>/);
  assert.match(downloadSection, /\.song \(alias of play\)/);
  assert.match(downloadSection, /\.video <YouTube link>/);
  assert.doesNotMatch(downloadSection, /\.tiktok|\.instagram|\.facebook|\.mediafire/i);
  assert.doesNotMatch(downloadSection, /name or YouTube URL/i);
});

test('menus make no free, paid, pricing, or API-key claims', () => {
  assert.doesNotMatch(allMenuText, /free|paid|pricing|API\s*keys?/i);
});

test('menu text and individual lines stay within WhatsApp-safe bounds', () => {
  for (const text of [mainText, fullText]) {
    assert.ok(text.length <= 4096, `menu has ${text.length} characters`);
    const longestLine = Math.max(...text.split('\n').map(line => [...line].length));
    assert.ok(longestLine <= 100, `longest line has ${longestLine} characters`);
  }
});

test('each menu sends one text message containing the complete command listing', async () => {
  for (const [plugin, command, text] of [
    [mainMenu, 'menu', mainText],
    [commandGuide, 'menu2', fullText]
  ]) {
    const messages = [];
    const quoted = { key: { id: 'incoming' } };
    const sock = { sendMessage: async (...args) => messages.push(args) };
    const handler = plugin.find(entry => entry.command.includes(command));
    await handler.run({ sock, from: 'chat', m: quoted, prefix: '.', sessionSettings: { mode: 'public' } });
    assert.equal(messages.length, 1, `${command} must send exactly one menu message`);
    assert.equal(messages[0][1].text, text);
    assert.equal(messages[0][1].image, undefined, 'commands must remain readable text, not text embedded in an image');
    assert.deepEqual(messages[0][2].quoted, quoted);
  }
});

test('the main menu shows the bot avatar above the readable command caption in one message', async () => {
  const oldGet = axios.get;
  const avatar = await sharp({ create: { width: 32, height: 32, channels: 3, background: '#334455' } }).jpeg().toBuffer();
  axios.get = async () => ({ data: avatar });
  try {
    const messages = [];
    const quoted = { key: { id: 'incoming-avatar' } };
    const sock = {
      user: { id: '12345@s.whatsapp.net' },
      profilePictureUrl: async () => 'https://pps.whatsapp.net/avatar.jpg',
      sendMessage: async (...args) => messages.push(args)
    };
    await mainMenu.sendMenu(sock, 'chat', quoted, mainText, '⚔️ KNIGHT XMD • COMMAND MENU');
    assert.equal(messages.length, 1);
    assert.equal(messages[0][1].caption, mainText);
    assert.equal(messages[0][1].text, undefined);
    assert.ok(Buffer.isBuffer(messages[0][1].image));
    assert.deepEqual(messages[0][2].quoted, quoted);
  } finally {
    axios.get = oldGet;
  }
});

test('the long menu2 guide remains complete text with a larger bot-avatar preview in one message', async () => {
  const oldGet = axios.get;
  const avatar = await sharp({ create: { width: 32, height: 32, channels: 3, background: '#334455' } }).jpeg().toBuffer();
  axios.get = async () => ({ data: avatar });
  try {
    const messages = [];
    const sock = {
      user: { id: '12345@s.whatsapp.net' },
      profilePictureUrl: async () => 'https://pps.whatsapp.net/avatar.jpg',
      sendMessage: async (...args) => messages.push(args)
    };
    await mainMenu.sendMenu(sock, 'chat', { key: { id: 'guide' } }, fullText, '⚔️ KNIGHT XMD • FULL COMMAND GUIDE');
    assert.equal(messages.length, 1);
    assert.equal(messages[0][1].text, fullText);
    const preview = messages[0][1].contextInfo.externalAdReply;
    assert.equal(preview.title, 'KNIGHT XMD');
    assert.equal(preview.renderLargerThumbnail, true);
    assert.ok(Buffer.isBuffer(preview.thumbnail));
  } finally {
    axios.get = oldGet;
  }
});

test('the new AI memory command appears in both command lists', () => {
  assert.ok(mainMenu.categories.TOOLS.includes('aiclear'));
  assert.ok(sectionCommands(commandGuide.sections, 'AI, STICKERS & FUN').some(command => command.startsWith('aiclear')));
});

test('the TTS command appears in the main tools listing and the full guide', () => {
  assert.ok(mainMenu.categories.TOOLS.some(command => command.startsWith('tts')));
  assert.match(fullText, /\.tts <text>/);
});

test('general tools retain the repeat command and the guide documents it', () => {
  assert.ok(mainMenu.categories.TOOLS.some(command => command.startsWith('spam')));
  assert.match(fullText, /\.spam <1-100> <message>/);
});
