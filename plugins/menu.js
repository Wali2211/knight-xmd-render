const fs = require('fs');
const path = require('path');
const config = require('../config');

const startedAt = Date.now();
const categories = {
  OWNER: ['menu', 'menu2', 'ping', 'alive', 'owner', 'runtime', 'botinfo', 'restart', 'shutdown', 'broadcast', 'setprefix', 'setname', 'setbio', 'setpp', 'join', 'leave', 'block', 'unblock', 'ban', 'unban'],
  AUTO: ['autoread', 'autotyping', 'autoonline', 'autorecording', 'autoreact', 'autoreply', 'autosticker', 'autoview', 'autobio', 'autolikestatus'],
  ANTI: ['antibug on/off', 'antilink', 'antibot', 'antispam', 'antiflood', 'antitag', 'antidelete', 'antibadword', 'antisticker', 'antifake', 'antipromote', 'antistatus', 'antiall', 'antioff'],
  MODERATION: ['kick', 'add', 'promote', 'demote', 'warn', 'warnings', 'resetwarn', 'mute @tag', 'mutegc', 'unmutegc', 'delete', 'accept all', 'track @member (consent only)'],
  GROUP: ['groupinfo', 'grouplink', 'setname', 'setdesc', 'open', 'close', 'tagall', 'hidetag', 'listmembers', 'admins'],
  DOWNLOADER: ['play', 'song', 'video (direct YouTube via yt-dlp)', 'tiktok', 'instagram', 'facebook', 'mediafire', 'apk', 'pinterest', 'github'],
  TOOLS: ['ai', 'weather', 'translate', 'calculate', 'shorturl'],
  STICKER: ['sticker', 'toimg', 'take', 'attp', 'smeme'],
  FUN: ['joke', 'quote', 'meme', 'truth', 'dare']
};

function uptime() {
  const seconds = Math.floor((Date.now() - startedAt) / 1000);
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return days ? `${days}d ${hours}h ${minutes}m` : `${hours}h ${minutes}m ${seconds % 60}s`;
}

function formatMainMenu(prefix, mode) {
  const total = Object.values(categories).reduce((n, cmds) => n + cmds.length, 0);
  return [
    `⚔️ *${config.botName}*`,
    '_Fast, reliable tools for your WhatsApp groups and chats._',
    '',
    `👑 Owner: *${config.creatorName}*`,
    `⌨️ Prefix: *${prefix}*  •  🌐 Mode: ${mode}`,
    `⏱️ Uptime: ${uptime()}  •  📚 Commands: ${total}`,
    '',
    '*QUICK START*',
    `  ${prefix}menu2  — browse all commands`,
    `  ${prefix}ping   — check the bot`,
    `  ${prefix}owner  — contact the owner`,
    '',
    '*COMMAND GROUPS*',
    ...Object.entries(categories).map(([name, cmds]) => `  • ${name} (${cmds.length})`),
    '',
    '_Choose a command from the list or send .menu2._',
    '— *Knight XMD*'
  ].join('\n');
}

module.exports = [
  {
    command: ['menu', 'help'],
    run: async ({ sock, from, m, prefix, sessionSettings }) => {
      const caption = formatMainMenu(prefix, sessionSettings?.mode || config.mode);
      try {
        const image = fs.readFileSync(path.join(__dirname, '../public/assets/knight-hero.jpg'));
        await sock.sendMessage(from, { image, caption }, { quoted: m });
      } catch {
        await sock.sendMessage(from, { text: caption }, { quoted: m });
      }
    }
  },
  {
    command: ['menulist'],
    run: async ({ reply, prefix }) => {
      await reply(`⚔️ *${config.botName} — COMMAND GROUPS*\n\n${Object.entries(categories).map(([name, cmds]) => `• *${name}* — ${cmds.length} commands`).join('\n')}\n\nUse ${prefix}menucategory <name> to open a group.`);
    }
  },
  {
    command: ['menucategory'],
    run: async ({ reply, args, prefix }) => {
      const name = (args || []).join(' ').trim().toUpperCase();
      const commands = categories[name];
      if (!commands) return reply(`Category not found. Use ${prefix}menulist.`);
      const lines = commands.map(command => `• ${prefix}${command}`);
      await reply(`⚔️ *${name} COMMANDS*\n\n${lines.join('\n')}\n\n_Knight XMD • Lord Knight_`);
    }
  }
];
