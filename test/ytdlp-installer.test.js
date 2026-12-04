'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { getAssetName, getAssetUrl, hasExpectedSignature } = require('../scripts/install-ytdlp');

test('yt-dlp installer selects official standalone assets for supported platforms', () => {
  assert.equal(getAssetName('linux', 'x64'), 'yt-dlp_linux');
  assert.equal(getAssetName('linux', 'arm64'), 'yt-dlp_linux_aarch64');
  assert.equal(getAssetName('darwin', 'arm64'), 'yt-dlp_macos');
  assert.equal(getAssetName('win32', 'x64'), 'yt-dlp.exe');
  assert.equal(getAssetName('freebsd', 'x64'), null);
});

test('yt-dlp installer uses the official latest-release download and validates platform signatures', () => {
  assert.equal(getAssetUrl('linux', 'x64'), 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_linux');
  assert.equal(hasExpectedSignature(Buffer.from([0x7f, 0x45, 0x4c, 0x46]), 'linux'), true);
  assert.equal(hasExpectedSignature(Buffer.from('MZ-exe'), 'win32'), true);
  assert.equal(hasExpectedSignature(Buffer.from([0xca, 0xfe, 0xba, 0xbe]), 'darwin'), true);
  assert.equal(hasExpectedSignature(Buffer.from('not-a-binary'), 'linux'), false);
});
