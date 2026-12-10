const axios = require('axios');
const config = require('../config');
const sharp = require('sharp');

const startedAt = Date.now();
const categories = {
  OWNER: ['menu', 'menu2', 'ping', 'alive', 'owner', 'runtime', 'botinfo', 'restart', 'shutdown', 'broadcast', 'setprefix', 'setname', 'setbio', 'setpp', 'join', 'leave', 'block', 'unblock', 'ban', 'unban'],
  AUTO: ['autoread', 'autotyping', 'autoonline', 'autorecording', 'autoreact', 'autoreply', 'autovoice on/off', 'autosticker', 'autoview', 'autobio', 'autolikestatus'],
  ANTI: ['antibug on/off', 'antilink', 'antibot', 'antispam', 'antiflood', 'antitag', 'antidelete', 'antibadword', 'antisticker', 'antifake', 'antipromote', 'antistatus', 'antiall', 'antioff'],
  MODERATION: ['kick', 'add', 'promote', 'demote', 'warn', 'warnings', 'resetwarn', 'mute @tag', 'mutegc', 'unmutegc', 'delete', 'accept all', 'track @member (consent only)'],
  GROUP: ['groupinfo', 'grouplink', 'setname', 'setdesc', 'open', 'close', 'tagall', 'hidetag', 'listmembers', 'admins'],
  DOWNLOADER: ['play <song name or YouTube link>', 'song (alias of play)', 'video <YouTube link>'],
  TOOLS: ['ai', 'aiclear', 'tts <text>', 'weather', 'translate', 'calculate', 'shorturl', 'spam <1-100> <message>'],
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
    '╭━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━╮',
    '┃       ⚔️ 𝑲𝑵𝑰𝑮𝑯𝑻 𝑿𝑴𝑫 ⚔️       ┃',
    `┃          ◈ ${title} ◈          ┃`,
    '╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━╯',
    ...lines.map(line => line ? `┃ ${line}` : '┃'),
    '╭┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈╮',
    '┊  ⦿ 𝐄𝐍𝐃 𝐎𝐅 𝐂𝐎𝐌𝐌𝐀𝐍𝐃 𝐈𝐍𝐃𝐄𝐗 ⦿',
    '╰┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈╯'
  ].join('\n');
}

function formatMainMenu(prefix, mode) {
  const total = Object.values(categories).reduce((n, cmds) => n + cmds.length, 0);
  const lines = [
    '╭━━〔 👑 𝐒𝐘𝐒𝐓𝐄𝐌 𝐎𝐖𝐍𝐄𝐑 〕━━╮',
    `│ ${config.creatorName}`,
    `│ 🌐 MODE • ${(mode || config.mode).toUpperCase()}`,
    '│ ⚡ STATUS • ONLINE',
    '╰━━━━━━━━━━━━━━━━━━━━━━━━━━╯',
    '',
    `👑 Owner: *${config.creatorName}*`,
    `⌨️ Prefix: *${prefix}*  ·  🌐 ${(mode || config.mode).toUpperCase()}`,
    `⏱️ ${uptime()}  ·  📚 ${total} commands`,
    '',
    '╭┈┈┈┈〔 ◈ 𝐌𝐀𝐈𝐍 𝐈𝐍𝐃𝐄𝐗 〕',
    '┊',
    `┊  ◈ ${prefix}menu2  ·  command guide`,
    `┊  ◈ ${prefix}ping  ·  bot status`,
    `┊  ◈ ${prefix}owner  ·  contact`,
    '╰┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈',
    '',
    '╭┈┈┈┈〔 ◈ 𝐂𝐎𝐌𝐌𝐀𝐍𝐃 𝐆𝐑𝐎𝐔𝐏𝐒 〕',
    '┊',
    ...Object.entries(categories).map(([name, cmds]) => `┊  ◈ ${name}  ·  ${cmds.length}`),
    '╰┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈',
    '',
    `◈ Use the “${prefix}” prefix before every command.`,
    `◈ Use ${prefix}menu2 to browse the command guide.`
  ];
  return framed('𝐂𝐎𝐌𝐌𝐀𝐍𝐃 𝐏𝐀𝐍𝐄𝐋', lines);
}

async function getBotAvatar(sock) {
  if (typeof sock?.profilePictureUrl !== 'function' || !sock?.user?.id) return null;
  try {
    const raw = await sock.profilePictureUrl(sock.user.id, 'image');
    const url = new URL(raw);
    const trustedHost = url.protocol === 'https:' && (url.hostname.endsWith('.whatsapp.net') || url.hostname.endsWith('.fbcdn.net'));
    if (!trustedHost) return null;
    const response = await axios.get(url.toString(), {
      responseType: 'arraybuffer',
      timeout: 3500,
      maxContentLength: 2 * 1024 * 1024,
      maxBodyLength: 2 * 1024 * 1024
    });
    const image = Buffer.from(response.data);
    return image.length <= 2 * 1024 * 1024 ? image : null;
  } catch {
    return null;
  }
}

async function sendMenu(sock, from, m, text, caption = '⚔️ KNIGHT XMD • COMMAND MENU') {
  const message = { text };
  try {
    const avatar = await getBotAvatar(sock);
    if (avatar) {
      if (text.length <= 1024) {
        message.image = avatar;
        message.caption = text;
        delete message.text;
      } else {
        const thumbnail = await sharp(avatar)
          .resize(256, 256, { fit: 'cover' })
          .jpeg({ quality: 72, mozjpeg: true })
          .toBuffer();
        message.contextInfo = {
          externalAdReply: {
            title: 'KNIGHT XMD',
            body: caption.replace(/KNIGHT XMD\s*[•|·-]?\s*/i, '').trim() || 'COMMAND MENU',
            mediaType: 1,
            thumbnail,
            renderLargerThumbnail: true,
            sourceUrl: 'https://knight-xmd-jln5.onrender.com/'
          }
        };
      }
    }
  } catch {
    // Text listing remains available if avatar retrieval or conversion fails.
  }
  try {
    await sock.sendMessage(from, message, { quoted: m });
  } catch (error) {
    if (!message.image) throw error;
    await sock.sendMessage(from, { text }, { quoted: m });
  }
}

module.exports = [
  {
    command: ['menu', 'help'],
    run: async ({ sock, from, m, prefix, sessionSettings }) => {
      await sendMenu(sock, from, m, formatMainMenu(prefix, sessionSettings?.mode || config.mode));
    }
  },
  {
    command: ['menulist'],
    run: async ({ reply, prefix }) => {
      const lines = Object.entries(categories).map(([name, cmds]) => `✧ ${name}  ·  ${cmds.length} commands`);
      await reply(`${framed('𝐂𝐎𝐌𝐌𝐀𝐍𝐃 𝐆𝐑𝐎𝐔𝐏𝐒', lines)}\n\nUse ${prefix}menucategory <name>.`);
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
module.exports.sendMenu = sendMenu;
