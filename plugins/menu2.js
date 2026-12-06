const config = require('../config');
const { sendMenu } = require('./menu');

const sections = [
  ['OWNER', ['menu', 'menu2', 'ping', 'alive', 'owner', 'runtime', 'botinfo', 'restart', 'shutdown', 'setprefix', 'setname', 'setbio']],
  ['GROUP MODERATION', ['kick @tag', 'warn @tag', 'warnings @tag', 'mute @tag', 'mutegc', 'unmutegc', 'accept all', 'delete']],
  ['ANTI & SAFETY', ['antibug on/off', 'antilink on/off', 'antibot on/off', 'antispam on/off', 'antiflood on/off', 'antitag on/off', 'antidelete on/off', 'antistatus']],
  ['DOWNLOADS', ['play <song name or YouTube link>', 'song (alias of play)', 'video <YouTube link>']],
  ['GROUP TOOLS', ['groupinfo', 'grouplink', 'open', 'close', 'tagall', 'hidetag', 'listmembers', 'admins']],
  ['LOCATION (OPT-IN)', ['track @member (request a one-time location share; no lookup by number)']],
  ['AI, STICKERS & FUN', ['ai <question>', 'aiclear (clear your recent AI chat context)', 'tts <text> (owner)', 'autovoice on/off (owner)', 'spam <1-100> <message>', 'sticker', 'toimg', 'take', 'attp', 'smeme', 'joke', 'quote', 'meme']]
];

function menuText(prefix, mode) {
  const lines = [
    `👑 Owner: *${config.creatorName}*`,
    `🌐 Mode: *${mode || config.mode}*`,
    '',
    ...sections.flatMap(([name, commands]) => [
      `╭┈┈┈┈〔 ✧ ${name} ✧ 〕`,
      '┊',
      ...commands.map(command => `┊  ◈ ${prefix}${command}`),
      '╰┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈'
    ]),
    '',
    `◈ Use the “${prefix}” prefix before every command.`,
    '◈ Some group tools need admin rights.',
    '◈ Location sharing requires the member’s consent.'
  ];
  return [
    '╭━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━╮',
    '┃       ⚔️ 𝑲𝑵𝑰𝑮𝑯𝑻 𝑿𝑴𝑫 ⚔️       ┃',
    '┃        ◈ 𝐂𝐎𝐌𝐌𝐀𝐍𝐃 𝐆𝐔𝐈𝐃𝐄 ◈        ┃',
    '╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━╯',
    ...lines.map(line => line ? `┃ ${line}` : '┃'),
    '',
    '╭━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━╮',
    '┃       ⦿ 𝐄𝐍𝐃 𝐎𝐅 𝐈𝐍𝐃𝐄𝐗 ⦿       ┃',
    '╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━╯'
  ].join('\n');
}

module.exports = [
  {
    command: ['menu2', 'bottonmenu', 'bottonhelp'],
    run: async ({ sock, m, from, prefix, sessionSettings }) => {
      const text = menuText(prefix, sessionSettings?.mode);
      await sendMenu(sock, from, m, text, '⚔️ KNIGHT XMD • FULL COMMAND GUIDE');
    }
  }
];

module.exports.menuText = menuText;
module.exports.sections = sections;
