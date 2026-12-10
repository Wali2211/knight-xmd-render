'use strict';

const { spawn } = require('node:child_process');
const axios = require('axios');

const MAX_TTS_CHARS = 1200;
const MAX_AUDIO_BYTES = 12 * 1024 * 1024;

function findAudioBase64(response) {
  if (typeof response?.output_audio?.data === 'string') return response.output_audio.data;
  if (typeof response?.outputAudio?.data === 'string') return response.outputAudio.data;
  const steps = Array.isArray(response?.steps) ? [...response.steps].reverse() : [];
  for (const step of steps) {
    const content = Array.isArray(step?.content) ? [...step.content].reverse() : [];
    const audio = content.find(item => {
      const contentType = String(item?.type || item?.mime_type || item?.mimeType || '');
      return typeof item?.data === 'string' && /audio/i.test(contentType);
    });
    if (audio?.data) return audio.data;
  }
  return null;
}

function isValidWav(wavBuffer) {
  if (!Buffer.isBuffer(wavBuffer) || wavBuffer.length < 44 || wavBuffer.length > MAX_AUDIO_BYTES ||
      wavBuffer.toString('ascii', 0, 4) !== 'RIFF' || wavBuffer.toString('ascii', 8, 12) !== 'WAVE') return false;
  const riffEnd = wavBuffer.readUInt32LE(4) + 8;
  if (riffEnd < 44 || riffEnd > wavBuffer.length) return false;

  let offset = 12;
  let hasFormat = false;
  let hasAudio = false;
  while (offset + 8 <= riffEnd) {
    const chunkId = wavBuffer.toString('ascii', offset, offset + 4);
    const chunkSize = wavBuffer.readUInt32LE(offset + 4);
    const chunkStart = offset + 8;
    const chunkEnd = chunkStart + chunkSize;
    if (chunkEnd > riffEnd) return false;
    if (chunkId === 'fmt ') {
      if (chunkSize < 16) return false;
      const format = wavBuffer.readUInt16LE(chunkStart);
      const channels = wavBuffer.readUInt16LE(chunkStart + 2);
      const sampleRate = wavBuffer.readUInt32LE(chunkStart + 4);
      const bitsPerSample = wavBuffer.readUInt16LE(chunkStart + 14);
      if (![1, 3, 0xfffe].includes(format) || channels < 1 || sampleRate < 1 || bitsPerSample < 1) return false;
      hasFormat = true;
    }
    if (chunkId === 'data' && chunkSize > 0) hasAudio = true;
    offset = chunkEnd + (chunkSize & 1);
  }
  return hasFormat && hasAudio;
}

function getTtsErrorSummary(error) {
  const status = Number(error?.response?.status);
  const code = String(error?.code || '').replace(/[^A-Z0-9_-]/gi, '').slice(0, 32);
  const providerMessage = String(error?.response?.data?.error?.message || error?.response?.data?.message || error?.message || '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\b(?:AIza[0-9A-Za-z_-]{20,}|gsk_[0-9A-Za-z_-]+|sk-or-v1-[0-9A-Za-z_-]+)\b/g, '[redacted credential]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 240);
  return [status ? `HTTP ${status}` : '', code, providerMessage].filter(Boolean).join(' — ') || 'unknown provider error';
}

function transcodeToOggOpus(wavBuffer, executable = process.env.FFMPEG_PATH || 'ffmpeg', timeoutMs = 15000) {
  return new Promise((resolve, reject) => {
    if (!isValidWav(wavBuffer)) {
      return reject(new Error('Invalid WAV audio'));
    }
    let child;
    try {
      child = spawn(executable, [
        '-hide_banner', '-loglevel', 'error', '-nostdin',
        '-i', 'pipe:0', '-vn', '-c:a', 'libopus', '-b:a', '32k',
        '-application', 'voip', '-f', 'ogg', 'pipe:1'
      ], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    } catch {
      return reject(new Error('ffmpeg unavailable'));
    }

    const chunks = [];
    let outputSize = 0;
    let settled = false;
    const finish = (error, result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (error) reject(error);
      else resolve(result);
    };
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      finish(new Error('Audio conversion timeout'));
    }, timeoutMs);
    timer.unref?.();
    child.stdout.on('data', chunk => {
      outputSize += chunk.length;
      if (outputSize > MAX_AUDIO_BYTES) {
        child.kill('SIGKILL');
        finish(new Error('Converted audio is too large'));
        return;
      }
      chunks.push(chunk);
    });
    child.on('error', () => finish(new Error('ffmpeg unavailable')));
    child.on('close', code => {
      if (code !== 0) return finish(new Error('Audio conversion failed'));
      const output = Buffer.concat(chunks);
      if (output.length < 64 || output.toString('ascii', 0, 4) !== 'OggS') return finish(new Error('Invalid Opus output'));
      finish(null, output);
    });
    child.stdin.on('error', () => {});
    child.stdin.end(wavBuffer);
  });
}

async function generateSpeech(input, options = {}) {
  const text = String(input || '').trim();
  if (!text || text.length > MAX_TTS_CHARS) throw new Error(`Text must be between 1 and ${MAX_TTS_CHARS} characters.`);
  const apiKey = String(process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) throw new Error('Gemini TTS is not configured. Set GEMINI_API_KEY after rotating the exposed key.');
  const model = String(process.env.GEMINI_TTS_MODEL || 'gemini-3.8-flash-lite-tts').trim();
  const gender = String(options.gender || '').toLowerCase();
  const configuredGenderVoice = gender === 'male'
    ? process.env.GEMINI_TTS_MALE_VOICE || 'Alnilam'
    : gender === 'female'
      ? process.env.GEMINI_TTS_FEMALE_VOICE || 'Aoede'
      : '';
  const voice = String(configuredGenderVoice || process.env.GEMINI_TTS_VOICE || 'Kore').trim();
  const style = String(options.style || 'natural, conversational, lightly expressive')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 300);
  const timeout = Number.isFinite(options.timeoutMs) ? Math.max(1000, Math.min(options.timeoutMs, 45000)) : 25000;

  const { data } = await axios.post('https://generativelanguage.googleapis.com/v1beta/interactions', {
    model,
    input: [{
      type: 'user_input',
      content: [{
        type: 'text',
        text,
        annotations: [{ type: 'speech_metadata', style }]
      }]
    }],
    response_format: { type: 'audio', mime_type: 'audio/wav' },
    generation_config: { speech_config: [{ voice }] }
  }, {
    timeout,
    headers: { 'x-goog-api-key': apiKey, 'Content-Type': 'application/json' },
    maxContentLength: MAX_AUDIO_BYTES * 2,
    maxBodyLength: 64 * 1024
  });

  const encoded = findAudioBase64(data);
  if (!encoded || encoded.length > MAX_AUDIO_BYTES * 2) throw new Error('TTS provider returned no usable audio.');
  const wav = Buffer.from(encoded, 'base64');
  if (!isValidWav(wav)) throw new Error('TTS provider returned an invalid WAV payload.');
  try {
    const opus = await transcodeToOggOpus(wav);
    return { buffer: opus, mimetype: 'audio/ogg; codecs=opus', ptt: true };
  } catch {
    // Still deliver spoken audio where the host does not have an Opus encoder.
    return { buffer: wav, mimetype: 'audio/wav', ptt: false };
  }
}

module.exports = { generateSpeech, findAudioBase64, isValidWav, transcodeToOggOpus, getTtsErrorSummary, MAX_TTS_CHARS };
