// Knight XMD configuration.
try { require('dotenv').config(); } catch {}

module.exports = {
  // Fixed project branding requested by the owner.
  botName: 'Knight XMD',
  creatorName: 'Lord Knight',
  creatorNumber: process.env.OWNER_NUMBER || '',
  prefix: process.env.PREFIX || '.',
  // Retained for manual commands only; connection startup does not change the profile photo.
  pfp: process.env.BOT_PFP || 'https://i.pinimg.com/736x/46/96/1f/46961f6fc2b9f30a95edf2ed94256fc5.jpg',
  menuImage: 'https://i.pinimg.com/736x/46/96/1f/46961f6fc2b9f30a95edf2ed94256fc5.jpg',
  language: process.env.LANGUAGE || 'en',
  mode: process.env.MODE || 'public',
  port: process.env.PORT || 3000,
  autoRead: process.env.AUTO_READ === 'true',
  autoTyping: process.env.AUTO_TYPING === 'true',
  autoOnline: process.env.AUTO_ONLINE !== 'false',
  autoRecording: process.env.AUTO_RECORDING === 'true',
  autoReact: process.env.AUTO_REACT === 'true',
  autoReply: process.env.AUTO_REPLY === 'true',
  autoSticker: process.env.AUTO_STICKER === 'true',
  autoViewStatus: process.env.AUTO_VIEW_STATUS === 'true',
  autoBio: process.env.AUTO_BIO === 'true',
  autoLikeStatus: process.env.AUTO_LIKE_STATUS === 'true',
  sessionName: process.env.SESSION_NAME || 'Knight XMD',
  publicUrl: process.env.PUBLIC_URL || '',
};
