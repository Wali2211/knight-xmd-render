'use strict';

const axios = require('axios');
const { downloadContentFromMessage } = require('@whiskeysockets/baileys');

const MAX_AUDIO_BYTES = 8 * 1024 * 1024;
const MAX_TRANSCRIPT_CHARS = 2500;
const ALLOWED_AUDIO_MIME = new Set([
  'audio/ogg', 'audio/opus', 'audio/mpeg', 'audio/mp3', 'audio/mp4',
  'audio/m4a', 'audio/aac', 'audio/wav', 'audio/webm', 'audio/flac'
]);

function unwrap(content) {
  let current = content || {};
  const wrappers = ['ephemeralMessage', 'viewOnceMessage', 'viewOnceMessageV2', 'viewOnceMessageV2Extension', 'documentWithCaptionMessage'];
  for (let i = 0; i < 8; i += 1) {
    const key = wrappers.find(name => current?.[name]?.message);
    if (!key) break;
    current = current[key].message;
  }
  return current;
}

async function readBoundedStream(stream, limit = MAX_AUDIO_BYTES) {
  const chunks = [];
  let size = 0;
  for await (const chunk of stream) {
    const part = Buffer.from(chunk);
    size += part.length;
    if (size > limit) throw new Error('Voice note exceeds the transcription size limit.');
    chunks.push(part);
  }
  if (!size) throw new Error('Voice note has no audio data.');
  return Buffer.concat(chunks, size);
}

function extractText(data) {
  return (data?.candidates?.[0]?.content?.parts || [])
    .filter(part => typeof part?.text === 'string')
    .map(part => part.text).join('\n').trim().slice(0, MAX_TRANSCRIPT_CHARS);
}

async function transcribeVoiceNote(message, options = {}) {
  const content = unwrap(message?.message || message);
  const audio = content?.audioMessage;
  if (!audio || typeof audio !== 'object') throw new Error('No supported voice note was found.');
  const rawMime = String(audio.mimetype || 'audio/ogg').split(';')[0].trim().toLowerCase();
  const mimeType = rawMime === 'audio/x-wav' ? 'audio/wav' : rawMime;
  if (!ALLOWED_AUDIO_MIME.has(mimeType)) throw new Error('This voice-note audio format is not supported.');

  if (String(process.env.AI_LOCAL_ONLY || '').toLowerCase() === 'true') {
    throw new Error('Voice-note transcription is disabled while local-only AI mode is enabled.');
  }
  const stream = await (options.downloadContentFromMessage || downloadContentFromMessage)(audio, 'audio');
  const bytes = await readBoundedStream(stream, options.maxBytes || MAX_AUDIO_BYTES);
  const apiKey = String(process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) throw new Error('Gemini audio understanding is not configured.');
  const model = String(process.env.GEMINI_AUDIO_MODEL || process.env.GEMINI_TEXT_MODEL || 'gemini-3.5-flash-lite').trim();
  const timeout = Number.isFinite(options.timeoutMs) ? Math.min(Math.max(options.timeoutMs, 1000), 30000) : 18000;
  const { data } = await (options.post || axios.post)(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    {
      contents: [{ role: 'user', parts: [
        { text: 'Transcribe the spoken words in this short WhatsApp voice note faithfully. Keep Nigerian English, Nigerian Pidgin, and code-switching as spoken. Return only the transcript; if there is no intelligible speech, return an empty response.' },
        { inlineData: { mimeType, data: bytes.toString('base64') } }
      ] }],
      generationConfig: { temperature: 0, maxOutputTokens: 700 }
    },
    { timeout, headers: { 'x-goog-api-key': apiKey, 'Content-Type': 'application/json' }, maxContentLength: 1024 * 1024 }
  );
  const transcript = extractText(data).replace(/\u0000/g, '').trim();
  if (!transcript) throw new Error('No intelligible speech was transcribed.');
  return transcript;
}

module.exports = { transcribeVoiceNote, readBoundedStream, extractText, MAX_AUDIO_BYTES, MAX_TRANSCRIPT_CHARS };
