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
  DOWNLOADER: ['play <song name or YouTube link>', 'video <YouTube link>'],
  TOOLS: ['ai', 'weather', 'translate', 'calculate', 'shorturl', 'spam <1-100> <message>'],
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

function framed(title, lines) {
  return [
    `╭━━〔 ✧･ﾟ ${title} ﾟ･✧ 〕━━╮`,
    ...lines.map(line => line ? `┃ ${line}` : '┃'),
    '╰━━〔 ✦ A U R A ✦ 〕━━╯'
  ].join('\n');
}

function formatMainMenu(prefix, mode) {
  const total = Object.values(categories).reduce((n, cmds) => n + cmds.length, 0);
  const lines = [
    `*${config.botName}*`,
    '_Tools for your WhatsApp chats and groups._',
    '',
    `👑 Owner: *${config.creatorName}*`,
    `⌨️ Prefix: *${prefix}*  ·  🌐 ${mode}`,
    `⏱️ ${uptime()}  ·  📚 ${total} commands`,
    '',
    '┏━〔 QUICK START 〕━━━━━━',
    `✦ ${prefix}menu2  ·  command guide`,
    `✦ ${prefix}ping  ·  bot status`,
    `✦ ${prefix}owner  ·  contact`,
    '',
    '┏━〔 COMMAND GROUPS 〕━━━',
    ...Object.entries(categories).map(([name, cmds]) => `✧ ${name}  ·  ${cmds.length}`),
    '',
    `_Use ${prefix}menu2 to browse commands._`
  ];
  return framed('KNIGHT XMD', lines);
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
      const lines = Object.entries(categories).map(([name, cmds]) => `✧ ${name}  ·  ${cmds.length} commands`);
      await reply(`${framed('COMMAND GROUPS', lines)}\n\nUse ${prefix}menucategory <name>.`);
    }
  },
  {
    command: ['menucategory'],
    run: async ({ reply, args, prefix }) => {
      const name = (args || []).join(' ').trim().toUpperCase();
      const commands = categories[name];
      if (!commands) return reply(`Category not found. Use ${prefix}menulist.`);
      const lines = commands.map(command => `✦ ${prefix}${command}`);
      await reply(framed(`${name} COMMANDS`, lines));
    }
  }
];

module.exports.formatMainMenu = formatMainMenu;
module.exports.categories = categories;
module.exports.framed = framed;
