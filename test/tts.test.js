const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

let apiResponse = {};
let apiFailure = null;
const apiRequests = [];
const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'axios' && parent?.filename.endsWith('/src/tts.js')) {
    return { post: async (...args) => { apiRequests.push(args); if (apiFailure) throw apiFailure; return { data: apiResponse }; } };
  }
  return originalLoad.call(this, request, parent, isMain);
};
const tts = require('../src/tts');
Module._load = originalLoad;

function makeWav() {
  const pcm = Buffer.alloc(8000);
  const format = Buffer.alloc(16);
  format.writeUInt16LE(1, 0); // PCM
  format.writeUInt16LE(1, 2); // mono
  format.writeUInt32LE(8000, 4);
  format.writeUInt32LE(16000, 8);
  format.writeUInt16LE(2, 12);
  format.writeUInt16LE(16, 14);
  const fmtChunk = Buffer.concat([Buffer.from('fmt '), Buffer.from([16, 0, 0, 0]), format]);
  const dataChunk = Buffer.concat([Buffer.from('data'), Buffer.from([pcm.length & 255, (pcm.length >> 8) & 255, (pcm.length >> 16) & 255, (pcm.length >> 24) & 255]), pcm]);
  const body = Buffer.concat([Buffer.from('WAVE'), fmtChunk, dataChunk]);
  const header = Buffer.alloc(8);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(body.length, 4);
  return Buffer.concat([header, body]);
}

test('TTS audio extraction accepts documented audio fields and ignores untyped data', () => {
  assert.equal(tts.findAudioBase64({ output_audio: { data: 'encoded' } }), 'encoded');
  assert.equal(tts.findAudioBase64({ steps: [{ content: [{ type: 'audio', data: 'audio-data' }] }] }), 'audio-data');
  assert.equal(tts.findAudioBase64({ steps: [{ content: [{ type: 'text', data: 'not-audio' }] }] }), null);
});

test('WAV validation requires a bounded RIFF/WAVE file with format and non-empty audio chunks', () => {
  const wav = makeWav();
  assert.equal(tts.isValidWav(wav), true);
  assert.equal(tts.isValidWav(Buffer.from('RIFF----WAVE')), false);
  const truncated = Buffer.from(wav);
  truncated.writeUInt32LE(0xffffffff, 4);
  assert.equal(tts.isValidWav(truncated), false);
});

test('valid WAV audio transcodes locally to Ogg Opus', async () => {
  const result = await tts.transcodeToOggOpus(makeWav(), 'ffmpeg', 10000);
  assert.ok(result.length > 64);
  assert.equal(result.toString('ascii', 0, 4), 'OggS');
});

test('TTS rejects malformed provider data instead of returning it as a WAV voice note', async () => {
  const previousKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = 'test-placeholder';
  apiResponse = { output_audio: { data: Buffer.from('not audio').toString('base64') } };
  try {
    await assert.rejects(tts.generateSpeech('Hello'), /invalid WAV/i);
  } finally {
    if (previousKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = previousKey;
    apiResponse = {};
  }
});

test('male and female autoreply modes request distinct supported studio voices', async () => {
  const previousKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = 'test-placeholder';
  apiResponse = { output_audio: { data: makeWav().toString('base64') } };
  apiRequests.length = 0;
  try {
    await tts.generateSpeech('All good, how you dey?', { gender: 'male' });
    await tts.generateSpeech('All good, how you dey?', { gender: 'female' });
    assert.equal(apiRequests.length, 2);
    assert.equal(apiRequests[0][1].generation_config.speech_config[0].voice, 'Alnilam');
    assert.equal(apiRequests[1][1].generation_config.speech_config[0].voice, 'Aoede');
  } finally {
    if (previousKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = previousKey;
    apiResponse = {};
  }
});

test('TTS preserves Nigerian Pidgin wording and uses concise conversational delivery cues', async () => {
  const previousKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = 'test-placeholder';
  apiResponse = { output_audio: { data: makeWav().toString('base64') } };
  apiRequests.length = 0;
  try {
    await tts.generateSpeech('Wetin dey happen? You go fit help me?', { gender: 'male' });
    const request = apiRequests[0][1];
    assert.equal(request.input[0].content[0].text, 'Wetin dey happen? You go fit help me?');
    assert.equal(request.input[0].content[0].annotations[0].style, 'natural, conversational, lightly expressive');
    assert.equal(request.input[0].content[0].text, 'Wetin dey happen? You go fit help me?');
  } finally {
    if (previousKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = previousKey;
    apiResponse = {};
  }
});

test('TTS provider diagnostics include status while redacting API credentials', () => {
  const summary = tts.getTtsErrorSummary({
    code: 'ERR_BAD_REQUEST',
    response: { status: 401, data: { error: { message: 'Invalid key AIzaSyA123456789012345678901234567890' } } }
  });
  assert.match(summary, /HTTP 401/);
  assert.match(summary, /ERR_BAD_REQUEST/);
  assert.doesNotMatch(summary, /AIzaSyA123456789012345678901234567890/);
  assert.match(summary, /redacted credential/);
});
