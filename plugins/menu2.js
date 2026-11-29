const fs = require('fs');
const path = require('path');
const config = require('../config');

const sections = [
  ['OWNER', ['menu', 'menu2', 'ping', 'alive', 'owner', 'runtime', 'botinfo', 'restart', 'shutdown', 'setprefix', 'setname', 'setbio']],
  ['GROUP MODERATION', ['kick @tag', 'warn @tag', 'warnings @tag', 'mute @tag', 'mutegc', 'unmutegc', 'accept all', 'delete']],
  ['ANTI & SAFETY', ['antibug on/off', 'antilink on/off', 'antibot on/off', 'antispam on/off', 'antiflood on/off', 'antitag on/off', 'antidelete on/off', 'antistatus']],
  ['DOWNLOADS', ['play <song> (yt-dlp, no paid API key)', 'song <name or YouTube URL>', 'video <name or YouTube URL> (yt-dlp)', 'tiktok <URL>', 'instagram <URL>', 'facebook <URL>', 'mediafire <URL>']],
  ['GROUP TOOLS', ['groupinfo', 'grouplink', 'open', 'close', 'tagall', 'hidetag', 'listmembers', 'admins']],
  ['LOCATION (OPT-IN)', ['track @member (request a one-time location share; no lookup by number)']],
  ['AI, STICKERS & FUN', ['ai <question>', 'sticker', 'toimg', 'take', 'attp', 'smeme', 'joke', 'quote', 'meme']]
];

function menuText(prefix, mode) {
  const content = sections.map(([name, commands]) =>
    `*${name}*\n${commands.map(command => `  • ${prefix}${command}`).join('\n')}`
  ).join('\n\n');
  return [
    `⚔️ *${config.botName} — COMMAND GUIDE*`,
    `👑 Owner: *${config.creatorName}*  •  🌐 Mode: ${mode || config.mode}`,
    '',
    content,
    '',
    `_Use ${prefix} before each command. Some group tools require admin rights._`,
    '— *Lord Knight*'
  ].join('\n');
}

module.exports = [
  {
    command: ['menu2', 'bottonmenu', 'bottonhelp'],
    run: async ({ sock, m, from, prefix, sessionSettings }) => {
      const caption = menuText(prefix, sessionSettings?.mode);
      try {
        const image = fs.readFileSync(path.join(__dirname, '../public/assets/knight-hero.jpg'));
        await sock.sendMessage(from, { image, caption }, { quoted: m });
      } catch {
        await sock.sendMessage(from, { text: caption }, { quoted: m });
      }
    }
  }
];
