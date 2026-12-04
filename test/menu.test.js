const test = require('node:test');
const assert = require('node:assert/strict');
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

test('image menus use a short caption and send the complete menu as text', async () => {
  for (const [plugin, command, expectedText] of [
    [mainMenu, 'menu', mainText],
    [commandGuide, 'menu2', fullText]
  ]) {
    const messages = [];
    const sock = { sendMessage: async (...args) => messages.push(args) };
    const handler = plugin.find(entry => entry.command.includes(command));
    await handler.run({ sock, from: 'chat', m: {}, prefix: '.', sessionSettings: { mode: 'public' } });
    assert.equal(messages.length, 2);
    assert.ok(messages[0][1].image);
    assert.ok(messages[0][1].caption.length < 100);
    assert.deepEqual(messages[1][1], { text: expectedText });
  }
});

test('general tools retain the repeat command and the guide documents it', () => {
  assert.ok(mainMenu.categories.TOOLS.some(command => command.startsWith('spam')));
  assert.match(fullText, /\.spam <1-100> <message>/);
});
