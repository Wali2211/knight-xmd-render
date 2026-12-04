const test = require('node:test');
const assert = require('node:assert/strict');
const {
  MAX_AUDIO_BYTES,
  normalizeLicense,
  safeTitleQuery,
  buildSearchQuery,
  selectAudioFile,
  searchInternetArchiveAudio
} = require('../src/internet-archive-audio');

const CC0 = 'https://creativecommons.org/publicdomain/zero/1.0/';

function fakeMp3() {
  const buffer = Buffer.alloc(10000);
  buffer.write('ID3', 0, 'ascii');
  buffer[3] = 3;
  buffer[10] = 0xff;
  buffer[11] = 0xfb;
  buffer[12] = 0x90;
  buffer[13] = 0x64;
  return buffer;
}

test('only an explicit allowlist of CC0, Public Domain Mark, and CC BY licenses is accepted', () => {
  assert.equal(normalizeLicense(CC0).label, 'CC0 1.0');
  assert.equal(normalizeLicense('http://creativecommons.org/licenses/by/4.0/').label, 'CC BY 4.0');
  assert.equal(normalizeLicense('https://creativecommons.org/licenses/by-nc/4.0/'), null);
  assert.equal(normalizeLicense('https://example.org/publicdomain/zero/1.0/'), null);
  assert.equal(normalizeLicense('javascript:alert(1)'), null);
});

test('search query strips Lucene syntax and rejects URLs', () => {
  assert.equal(safeTitleQuery('Moonlight") OR mediatype:*'), 'Moonlight OR mediatype');
  assert.equal(safeTitleQuery('https://youtube.com/watch?v=abc'), '');
  const query = buildSearchQuery('A Song');
  assert.match(query, /mediatype:audio AND/);
  assert.match(query, /title:"A Song"/);
});

test('audio file selection requires a bounded original audio file and prefers MP3', () => {
  const selected = selectAudioFile([
    { name: 'preview.wav', source: 'original', size: '5000' },
    { name: 'song.mp3', source: 'original', size: '6000' },
    { name: 'large.mp3', source: 'original', size: String(MAX_AUDIO_BYTES + 1) },
    { name: 'thumbnail.mp3', source: 'derivative', size: '5000' },
    { name: '../escape.mp3', source: 'original', size: '5000' }
  ]);
  assert.equal(selected.file.name, 'song.mp3');
  assert.equal(selectAudioFile([{ name: 'large.mp3', source: 'original', size: String(MAX_AUDIO_BYTES + 1) }]), null);
});

test('item metadata license is rechecked before downloading and attribution is returned', async () => {
  const media = fakeMp3();
  const calls = [];
  const httpGet = async (url, options = {}) => {
    calls.push({ url, options });
    if (url.includes('advancedsearch.php')) {
      return { data: { response: { docs: [{ identifier: 'open-track-1', title: 'Open Track', creator: 'Artist', licenseurl: CC0, mediatype: 'audio' }] } } };
    }
    if (url.includes('/metadata/')) {
      return { data: { metadata: { mediatype: 'audio', licenseurl: CC0, title: 'Open Track', creator: 'Artist' }, files: [{ name: 'open-track.mp3', source: 'original', size: String(media.length) }] } };
    }
    return { data: media };
  };
  const result = await searchInternetArchiveAudio('Open Track', { httpGet });
  assert.equal(result.title, 'Open Track');
  assert.equal(result.creator, 'Artist');
  assert.equal(result.license, 'CC0 1.0');
  assert.equal(result.sourceUrl, 'https://archive.org/details/open-track-1');
  assert.equal(result.ext, 'mp3');
  assert.equal(result.mimetype, 'audio/mpeg');
  assert.equal(result.buffer.length, media.length);
  assert.equal(calls.length, 3);
  assert.equal(calls[2].options.maxContentLength, MAX_AUDIO_BYTES);
});

test('search metadata cannot override a missing or different item-level license', async () => {
  let downloadAttempted = false;
  const httpGet = async url => {
    if (url.includes('advancedsearch.php')) return { data: { response: { docs: [{ identifier: 'mislabelled', title: 'Open Track', licenseurl: CC0, mediatype: 'audio' }] } } };
    if (url.includes('/metadata/')) return { data: { metadata: { mediatype: 'audio', licenseurl: 'https://creativecommons.org/licenses/by-nc/4.0/' }, files: [{ name: 'track.mp3', source: 'original', size: '8000' }] } };
    downloadAttempted = true;
    return { data: fakeMp3() };
  };
  await assert.rejects(searchInternetArchiveAudio('Open Track', { httpGet }), /No suitable Internet Archive audio/);
  assert.equal(downloadAttempted, false);
});

test('a file with an audio-looking name is not sent when its byte signature is not audio', async () => {
  const httpGet = async url => {
    if (url.includes('advancedsearch.php')) return { data: { response: { docs: [{ identifier: 'bad-bytes', title: 'Open Track', licenseurl: CC0, mediatype: 'audio' }] } } };
    if (url.includes('/metadata/')) return { data: { metadata: { mediatype: 'audio', licenseurl: CC0 }, files: [{ name: 'track.mp3', source: 'original', size: '9000' }] } };
    return { data: Buffer.from('this is not an audio file') };
  };
  await assert.rejects(searchInternetArchiveAudio('Open Track', { httpGet }), /No suitable Internet Archive audio/);
});

test('redirects outside Internet Archive are rejected', async () => {
  const httpGet = async () => ({
    data: { response: { docs: [] } },
    request: { res: { responseUrl: 'https://attacker.invalid/results' } }
  });
  await assert.rejects(searchInternetArchiveAudio('Open Track', { httpGet }), /redirected outside its domain/);
});
