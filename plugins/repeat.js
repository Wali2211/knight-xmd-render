const MAX_REPEATS = 100;
const MAX_OUTPUT_CHARS = 3500;

function makeRepeatedText(count, message) {
  const n = Number(count);
  const text = String(message || '').trim();
  if (!Number.isInteger(n) || n < 1 || n > MAX_REPEATS) {
    throw new Error(`Choose a whole number from 1 to ${MAX_REPEATS}.`);
  }
  if (!text) throw new Error('Add the message to repeat.');
  const outputLength = n * text.length + (n - 1);
  if (outputLength > MAX_OUTPUT_CHARS) {
    throw new Error(`That would be too long for one WhatsApp message. Keep the total under ${MAX_OUTPUT_CHARS} characters.`);
  }
  return Array(n).fill(text).join('\n');
}

module.exports = [
  {
    command: ['spam'],
    ownerOnly: true,
    run: async ({ sock, from, m, args, reply }) => {
      const [count, ...messageParts] = args || [];
      if (count === undefined || messageParts.length === 0) {
        return reply('Usage: .spam <1-100> <message>\nCopies are sent together as one message, not as separate chat messages.');
      }
      let text;
      try { text = makeRepeatedText(count, messageParts.join(' ')); }
      catch (error) { return reply(`❌ ${error.message}`); }
      await sock.sendMessage(from, { text }, { quoted: m });
    }
  }
];

module.exports.makeRepeatedText = makeRepeatedText;
module.exports.MAX_REPEATS = MAX_REPEATS;
module.exports.MAX_OUTPUT_CHARS = MAX_OUTPUT_CHARS;
