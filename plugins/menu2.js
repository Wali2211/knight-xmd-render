const fs = require('fs');
const path = require('path');
const config = require('../config');

const sections = [
  ['OWNER', ['menu', 'menu2', 'ping', 'alive', 'owner', 'runtime', 'botinfo', 'restart', 'shutdown', 'setprefix', 'setname', 'setbio']],
  ['GROUP MODERATION', ['kick @tag', 'warn @tag', 'warnings @tag', 'mute @tag', 'mutegc', 'unmutegc', 'accept all', 'delete']],
  ['ANTI & SAFETY', ['antibug on/off', 'antilink on/off', 'antibot on/off', 'antispam on/off', 'antiflood on/off', 'antitag on/off', 'antidelete on/off', 'antistatus']],
  ['DOWNLOADS', ['play <song name or YouTube link>', 'video <YouTube link>']],
  ['GROUP TOOLS', ['groupinfo', 'grouplink', 'open', 'close', 'tagall', 'hidetag', 'listmembers', 'admins']],
  ['LOCATION (OPT-IN)', ['track @member (request a one-time location share; no lookup by number)']],
  ['AI, STICKERS & FUN', ['ai <question>', 'spam <1-100> <message>', 'sticker', 'toimg', 'take', 'attp', 'smeme', 'joke', 'quote', 'meme']]
];

function menuText(prefix, mode) {
  const lines = [
    `👑 Owner: *${config.creatorName}*`,
    `🌐 Mode: *${mode || config.mode}*`,
    '',
    ...sections.flatMap(([name, commands]) => [
      `┣━━〔 ${name} 〕`,
      ...commands.map(command => `┃ ✦ ${prefix}${command}`),
      '┃'
    ]),
    `_Use ${prefix} before a command. Some group tools need admin rights._`
  ];
  return [
    `╭━━〔 ✧･ﾟ ${config.botName} ﾟ･✧ 〕━━╮`,
    '┃ *AURA COMMAND GUIDE*',
    ...lines.map(line => line ? `┃ ${line}` : '┃'),
    '╰━━〔 ✦ A U R A ✦ 〕━━╯'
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

module.exports.menuText = menuText;
module.exports.sections = sections;
