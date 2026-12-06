'use strict';

const { generateSpeech, MAX_TTS_CHARS } = require('../src/tts');

const cooldowns = new Map();
let inFlight = 0;
const COOLDOWN_MS = 20000;
const MAX_CONCURRENT = 2;
const COMMAND_MAX_CHARS = Math.min(800, MAX_TTS_CHARS);

module.exports = [{
  command: ['tts'],
  ownerOnly: true,
  run: async ({ sock, from, m, reply, text, sender }) => {
    const spokenText = String(text || '').trim();
    if (!spokenText) return reply('Usage: .tts <text to speak>');
    if (spokenText.length > COMMAND_MAX_CHARS) return reply(`Keep .tts text under ${COMMAND_MAX_CHARS} characters.`);
    const userKey = String(sender || from || 'owner');
    const now = Date.now();
    for (const [key, time] of cooldowns) if (now - time >= COOLDOWN_MS) cooldowns.delete(key);
    if (now - (cooldowns.get(userKey) || 0) < COOLDOWN_MS) return reply('Please wait a little before requesting another voice note.');
    if (inFlight >= MAX_CONCURRENT) return reply('Voice generation is busy right now. Try again shortly.');

    cooldowns.set(userKey, now);
    inFlight += 1;
    try {
      const voice = await generateSpeech(spokenText, { timeoutMs: 25000 });
      await sock.sendMessage(from, {
        audio: voice.buffer,
        mimetype: voice.mimetype,
        ptt: voice.ptt
      }, { quoted: m });
    } catch {
      console.log('[TTS] Voice generation or delivery failed.');
      await reply('I could not create that voice note right now. Check the server TTS configuration and try again later.');
    } finally {
      inFlight = Math.max(0, inFlight - 1);
    }
  }
}];

module.exports.cooldowns = cooldowns;
