const test = require('node:test');
const assert = require('node:assert/strict');
const mainMenu = require('../plugins/menu');
const commandGuide = require('../plugins/menu2');

const mainText = mainMenu.formatMainMenu('.', 'public');
const fullText = commandGuide.menuText('.', 'public');

function sectionCommands(sections, name) {
  return sections.find(([section]) => section === name)?.[1] || [];
}

test('both menus use compact Unicode borders and margins', () => {
  for (const text of [mainText, fullText]) {
    assert.match(text, /╭━━/);
    assert.match(text, /╰━━/);
    assert.match(text, /┃/);
  }
  assert.match(mainText, /A U R A/);
  assert.match(fullText, /AURA COMMAND GUIDE/);
});

test('downloader menu lists only .play and .video', () => {
  assert.deepEqual(mainMenu.categories.DOWNLOADER, ['play <song name or YouTube link>', 'video <YouTube link>']);
  assert.deepEqual(sectionCommands(commandGuide.sections, 'DOWNLOADS'), ['play <song name or YouTube link>', 'video <YouTube link>']);
  assert.doesNotMatch(fullText, /\.song|\.tiktok|\.instagram|\.facebook|\.mediafire/i);
});

test('menus do not claim downloads are free or require no paid API key', () => {
  assert.doesNotMatch(`${mainText}\n${fullText}`, /free|paid|no paid API key|pricing/i);
});

test('general tools include the owner-only single-message repeat command', () => {
  assert.ok(mainMenu.categories.TOOLS.some(command => command.startsWith('spam')));
  assert.match(fullText, /\.spam <1-100> <message>/);
});
