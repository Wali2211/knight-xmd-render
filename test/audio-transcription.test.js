const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

let apiResponse = { candidates: [{ content: { parts: [{ text: 'You dey come later?' }] } }] };
let apiError = null;
let apiCalls = [];
let audioChunks = [Buffer.from('voice-note-audio')];
let downloadCalls = [];
const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'axios' && parent?.filename.endsWith('/src/audio-transcription.js')) {
    return { post: async (...args) => {
      apiCalls.push(args);
      if (apiError) throw apiError;
      return { data: apiResponse };
    } };
  }
  if (request === '@whiskeysockets/baileys' && parent?.filename.endsWith('/src/audio-transcription.js')) {
    return { downloadContentFromMessage: async (audio, kind) => {
      downloadCalls.push({ audio, kind });
      return (async function* () { for (const chunk of audioChunks) yield chunk; })();
    } };
  }
  return originalLoad.call(this, request, parent, isMain);
};
const transcription = require('../src/audio-transcription');
Module._load = originalLoad;

function voice(mimetype = 'audio/ogg; codecs=opus') {
  return { message: { ephemeralMessage: { message: { audioMessage: { mimetype } } } } };
}
function reset() {
  apiCalls = [];
  downloadCalls = [];
  audioChunks = [Buffer.from('voice-note-audio')];
  apiError = null;
  apiResponse = { candidates: [{ content: { parts: [{ text: 'You dey come later?' }] } }] };
}

test('transcribes wrapped WhatsApp voice notes with bounded inline audio and configured Gemini model', async () => {
  reset();
  const previousKey = process.env.GEMINI_API_KEY;
  const previousModel = process.env.GEMINI_AUDIO_MODEL;
  process.env.GEMINI_API_KEY = 'test-key';
  process.env.GEMINI_AUDIO_MODEL = 'test-audio-model';
  try {
    const text = await transcription.transcribeVoiceNote(voice());
    assert.equal(text, 'You dey come later?');
    assert.equal(downloadCalls[0].kind, 'audio');
    assert.equal(apiCalls.length, 1);
    assert.equal(apiCalls[0][0], 'https://generativelanguage.googleapis.com/v1beta/models/test-audio-model:generateContent');
    const part = apiCalls[0][1].contents[0].parts[1].inlineData;
    assert.equal(part.mimeType, 'audio/ogg');
    assert.equal(Buffer.from(part.data, 'base64').toString(), 'voice-note-audio');
    assert.match(apiCalls[0][1].contents[0].parts[0].text, /Transcribe the spoken words/);
  } finally {
    if (previousKey === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = previousKey;
    if (previousModel === undefined) delete process.env.GEMINI_AUDIO_MODEL; else process.env.GEMINI_AUDIO_MODEL = previousModel;
  }
});

test('rejects unsupported, empty, and oversized audio before sending it to Gemini', async () => {
  reset();
  await assert.rejects(transcription.transcribeVoiceNote(voice('application/octet-stream')), /format is not supported/i);
  await assert.rejects(transcription.transcribeVoiceNote(voice(), { maxBytes: 5 }), /size limit/i);
  assert.equal(apiCalls.length, 0);
  audioChunks = [];
  await assert.rejects(transcription.transcribeVoiceNote(voice()), /no audio data/i);
  assert.equal(apiCalls.length, 0);
});

test('reports absent or unintelligible transcription and provider errors cleanly', async () => {
  reset();
  const previousKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  await assert.rejects(transcription.transcribeVoiceNote(voice()), /not configured/i);
  process.env.GEMINI_API_KEY = 'test-key';
  apiResponse = { candidates: [{ content: { parts: [{ text: '   ' }] } }] };
  await assert.rejects(transcription.transcribeVoiceNote(voice()), /No intelligible speech/i);
  apiError = new Error('provider unavailable');
  await assert.rejects(transcription.transcribeVoiceNote(voice()), /provider unavailable/);
  if (previousKey === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = previousKey;
});

test('local-only AI mode prevents audio download and external provider calls', async () => {
  reset();
  const previousMode = process.env.AI_LOCAL_ONLY;
  process.env.AI_LOCAL_ONLY = 'true';
  try {
    await assert.rejects(transcription.transcribeVoiceNote(voice()), /local-only AI mode/i);
    assert.equal(downloadCalls.length, 0);
    assert.equal(apiCalls.length, 0);
  } finally {
    if (previousMode === undefined) delete process.env.AI_LOCAL_ONLY;
    else process.env.AI_LOCAL_ONLY = previousMode;
  }
});
