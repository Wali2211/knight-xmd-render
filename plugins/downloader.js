// YouTube .play/.song/.video use the bundled yt-dlp executable when available.
// Other platform commands use separate public endpoints or an explicitly authorized Cobalt instance.
const axios = require('axios');
const net = require('net');
const youtube = require('../src/youtube');
const { searchInternetArchiveAudio } = require('../src/internet-archive-audio');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0 Safari/537.36';
const SIP = 'https://api.siputzx.my.id/api';

async function searchItunesTracks(query) {
  try {
    const term = String(query || '').trim().slice(0, 160);
    if (!term) return [];
    const country = /^[A-Za-z]{2}$/.test(process.env.ITUNES_COUNTRY || '')
      ? process.env.ITUNES_COUNTRY.toUpperCase()
      : 'NG';
    const { data } = await axios.get('https://itunes.apple.com/search', {
      params: { term, country, media: 'music', entity: 'song', limit: 3 },
      timeout: 10000,
      maxContentLength: 1024 * 1024,
      headers: { 'User-Agent': 'Knight-XMD' }
    });
    return (Array.isArray(data?.results) ? data.results : []).map(track => {
      const trackName = String(track.trackName || '').replace(/[\u0000-\u001F]/g, '').trim().slice(0, 100);
      const artistName = String(track.artistName || '').replace(/[\u0000-\u001F]/g, '').trim().slice(0, 100);
      if (!trackName || !artistName) return null;
      return { trackName, artistName };
    }).filter(Boolean).slice(0, 3);
  } catch (error) {
    console.log('[PLAY] iTunes search failed:', error?.response?.status || error?.code || 'provider/network error');
    return [];
  }
}

async function getBuffer(url) {
  let parsed;
  try { parsed = new URL(String(url)); } catch { throw new Error('Download provider returned an invalid URL'); }
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (parsed.protocol !== 'https:' || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new Error('Download provider returned an unsafe URL');
  }
  if (net.isIP(host) === 4) {
    const [a, b] = host.split('.').map(Number);
    if (a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)) {
      throw new Error('Download provider returned a private network URL');
    }
  } else if (net.isIP(host) === 6 && /^(::1|fc|fd|fe80)/i.test(host)) {
    throw new Error('Download provider returned a private network URL');
  }
  const res = await axios.get(url, {
    responseType: 'arraybuffer', timeout: 120000, maxRedirects: 5,
    maxContentLength: 64 * 1024 * 1024, maxBodyLength: 64 * 1024 * 1024,
    headers: { 'User-Agent': UA, 'Accept': '*/*' }
  });
  if (!res.data || res.data.length < 1000) throw new Error('The download provider returned an empty file');
  return Buffer.from(res.data);
}

function box(title, lines) {
  return [`⚔️ *${title}*`, '', ...lines.map(line => `• ${line}`), '', '_Knight XMD • Lord Knight_'].join('\n');
}

async function sendMedia(sock, from, m, buf, kind, caption, filename, mediaExt = 'mp3', mediaMime = 'audio/mpeg') {
  const name = (filename || 'KnightXMD').replace(/[^a-zA-Z0-9 _.-]/g, '').slice(0, 50) || 'KnightXMD';
  if (kind === 'audio') {
    const ext = /^[a-z0-9]{1,8}$/i.test(mediaExt) ? mediaExt.toLowerCase() : 'mp3';
    if (buf.length > 16 * 1024 * 1024) return sock.sendMessage(from, { document: buf, fileName: `${name}.${ext}`, mimetype: mediaMime, caption }, { quoted: m });
    return sock.sendMessage(from, { audio: buf, mimetype: mediaMime, ptt: false, fileName: `${name}.${ext}` }, { quoted: m });
  }
  if (kind === 'image') return sock.sendMessage(from, { image: buf, caption }, { quoted: m });
  if (buf.length > 16 * 1024 * 1024) return sock.sendMessage(from, { document: buf, fileName: name + '.mp4', mimetype: 'video/mp4', caption }, { quoted: m });
  return sock.sendMessage(from, { video: buf, caption }, { quoted: m });
}

async function safeRun(reply, fn) {
  try { await fn(); }
  catch (e) {
    console.log('[DL]', e.message);
    await reply(`❌ Download fail:\n${e.message}`);
  }
}

// Cobalt fallback is opt-in: the operator must provide an instance they are
// authorized to use. Hosted public instances prohibit unapproved third-party use.
async function cobalt(url, isAudio) {
  const configured = String(process.env.COBALT_API_URL || '').trim();
  if (!configured) throw new Error('No authorized Cobalt fallback is configured. Set COBALT_API_URL to an instance you may use.');
  let base;
  try { base = new URL(configured); } catch { throw new Error('COBALT_API_URL is invalid'); }
  if (base.protocol !== 'https:' || base.hostname === 'localhost' || base.hostname.endsWith('.local')) {
    throw new Error('COBALT_API_URL must use a public HTTPS host');
  }
  const headers = { 'Accept': 'application/json', 'Content-Type': 'application/json' };
  if (process.env.COBALT_API_KEY) headers.Authorization = `Api-Key ${process.env.COBALT_API_KEY}`;
  const { data } = await axios.post(new URL('/', base).toString(), {
    url,
    downloadMode: isAudio ? 'audio' : 'auto',
    videoQuality: '720',
    audioFormat: 'mp3',
    filenameStyle: 'basic',
    localProcessing: 'disabled'
  }, { headers, timeout: 30000 });
  if (data?.status === 'error') throw new Error('Cobalt: ' + (data?.error?.code || 'request failed'));
  if (['tunnel', 'redirect'].includes(data?.status) && data?.url) return data.url;
  if (data?.status === 'picker' && Array.isArray(data.picker)) {
    const item = data.picker.find(entry => entry?.url && (isAudio ? entry.type === 'audio' : entry.type === 'video')) || data.picker.find(entry => entry?.url);
    if (item?.url) return item.url;
  }
  if (data?.status === 'local-processing') throw new Error('Cobalt returned local-processing media, which this bot does not convert.');
  throw new Error('Cobalt returned no downloadable media URL');
}

module.exports = [
  {
    command: ['play', 'song'],
    run: async ({ sock, from, m, reply, text }) => {
      if (!text) return reply('Usage: .play <song name or YouTube link>');
      await reply('🎵 Searching public audio sources…');
      let result;
      let usedArchive = false;
      try {
        result = await youtube.downloadYouTube(text, 'audio');
        if (!result?.buffer?.length) throw new Error('No playable audio stream');
      } catch (youtubeError) {
        try {
          result = await searchInternetArchiveAudio(text);
          if (!result?.buffer?.length) throw new Error('No playable archive item');
          usedArchive = true;
        } catch (archiveError) {
          const storeMatches = await searchItunesTracks(text);
          if (storeMatches.length) {
            const match = storeMatches[0];
            try {
              // iTunes metadata narrows discovery; Apple preview files are not
              // fetched or sent because Apple permits them for streaming-only promotion.
              result = await searchInternetArchiveAudio(match.trackName);
              if (!result?.buffer?.length) throw new Error('No license-eligible audio match');
              usedArchive = true;
            } catch (itunesArchiveError) {
              console.log('[PLAY] iTunes match had no licensed audio fallback:', itunesArchiveError?.code || 'no eligible audio');
              return reply(`⚠️ 306 Error — no playable audio was available for ${match.trackName} — ${match.artistName}. No openly licensed audio match was found.`);
            }
          } else {
            console.log('[PLAY] Audio sources unavailable:', archiveError?.code || archiveError?.response?.status || 'provider/network error');
            return reply('⚠️ 306 Error — no playable audio was found from the primary or backup source. Try another title or try again later.');
          }
        }
      }

      try {
        await sendMedia(sock, from, m, result.buffer, 'audio', '', result.title, result.ext, result.mimetype);
      } catch (error) {
        console.log('[PLAY] Audio delivery failed:', error?.code || error?.response?.status || 'WhatsApp send error');
        return reply('⚠️ 306 Error — audio was found but WhatsApp could not deliver it. Please try again later.');
      }

      if (usedArchive) {
        await reply(box('🎶 OPEN AUDIO SOURCE', [
          result.title,
          `Creator: ${result.creator}`,
          `Uploader-declared license: ${result.license} (not independently verified)`,
          `Source: ${result.sourceUrl}`,
          `License: ${result.licenseUrl}`
        ]));
      }
    }
  },
  {
    command: ['video'],
    run: async ({ sock, from, m, reply, text }) => {
      if (!text) return reply('Usage: .video <video name or YouTube link>');
      await safeRun(reply, async () => {
        await reply('🎬 Looking for a public YouTube video…');
        const result = await youtube.downloadYouTube(text, 'video');
        await sendMedia(sock, from, m, result.buffer, 'video', box('🎬 DOWNLOADED', [result.title, 'By Knight XMD']), result.title);
      });
    }
  },
  {
    command: ['tiktok', 'tt'],
    run: async ({ sock, from, m, reply, text }) => {
      if (!text || !text.includes('tiktok')) return reply('Usage: .tiktok <tiktok link>');
      await safeRun(reply, async () => {
        await reply('🎵 Downloading TikTok...');
        let play = null, music = null, lastErr = '';
        // TRY 1: siputzx tiktok - REAL
        try {
          const { data } = await axios.get(`${SIP}/d/tiktok?url=${encodeURIComponent(text)}`, { timeout: 30000 });
          play = data?.data?.play || data?.data?.no_watermark || data?.data?.video || data?.data?.dl;
          music = data?.data?.music || data?.data?.audio;
        } catch (e) { lastErr = e.message; }
        // TRY 2: tikwm - REAL, still works
        if (!play) {
          try {
            const { data } = await axios.get(`https://www.tikwm.com/api/?url=${encodeURIComponent(text)}`, { timeout: 30000 });
            play = data?.data?.play || data?.data?.wmplay; music = data?.data?.music;
          } catch (e) { lastErr += ' | tikwm: ' + e.message; }
        }
        if (!play) throw new Error('TikTok fail: ' + lastErr + '\nMake sure video na PUBLIC');
        const buf = await getBuffer(play);
        await sendMedia(sock, from, m, buf, 'video', '🎵 TikTok by Knight XMD', 'tiktok');
        if (music) { try { const mb = await getBuffer(music); await sendMedia(sock, from, m, mb, 'audio', '', 'tiktok-audio'); } catch {} }
      });
    }
  },
  {
    command: ['instagram', 'ig'],
    run: async ({ sock, from, m, reply, text }) => {
      if (!text || !text.includes('instagram.com')) return reply('Usage: .instagram <instagram reel/post link>');
      await safeRun(reply, async () => {
        await reply('📸 Downloading Instagram...');
        let dl = null, lastErr = '';
        try {
          const { data } = await axios.get(`${SIP}/d/igdl?url=${encodeURIComponent(text)}`, { timeout: 30000 });
          const d = data?.data;
          dl = Array.isArray(d) ? d[0]?.url : (d?.url || d?.dl || d?.download);
        } catch (e) { lastErr = e.message; }
        if (!dl) dl = await cobalt(text, false).catch(e => { lastErr += ' | ' + e.message; return null; });
        if (!dl) throw new Error('Instagram fail: ' + lastErr + '\nMake sure reel na PUBLIC');
        const buf = await getBuffer(dl);
        const isImg = (buf[0] === 0xFF && buf[1] === 0xD8) || (buf[0] === 0x89 && buf[1] === 0x50);
        await sendMedia(sock, from, m, buf, isImg ? 'image' : 'video', '📸 Instagram by Knight XMD', 'instagram');
      });
    }
  },
  {
    command: ['facebook', 'fb'],
    run: async ({ sock, from, m, reply, text }) => {
      if (!text || (!text.includes('facebook.com') && !text.includes('fb.watch'))) return reply('Usage: .facebook <facebook video link>');
      await safeRun(reply, async () => {
        await reply('📘 Downloading Facebook...');
        let dl = null, lastErr = '';
        try {
          const { data } = await axios.get(`${SIP}/d/fbdl?url=${encodeURIComponent(text)}`, { timeout: 30000 });
          dl = data?.data?.hd || data?.data?.sd || data?.data?.url || data?.data?.dl;
        } catch (e) { lastErr = e.message; }
        if (!dl) dl = await cobalt(text, false).catch(e => { lastErr += ' | ' + e.message; return null; });
        if (!dl) throw new Error('Facebook fail: ' + lastErr + '\nMake sure video na PUBLIC');
        const buf = await getBuffer(dl);
        await sendMedia(sock, from, m, buf, 'video', '📘 Facebook by Knight XMD', 'facebook');
      });
    }
  },
  {
    command: ['twitter', 'x', 'twt'],
    run: async ({ sock, from, m, reply, text }) => {
      if (!text || (!text.includes('x.com') && !text.includes('twitter.com'))) return reply('Usage: .twitter <x link>');
      await safeRun(reply, async () => {
        await reply('🐦 Downloading X...');
        let dl = null, lastErr = '';
        try {
          const { data } = await axios.get(`${SIP}/d/twitter?url=${encodeURIComponent(text)}`, { timeout: 30000 });
          const d = data?.data;
          dl = Array.isArray(d) ? d[0]?.url : (d?.url || d?.dl);
        } catch (e) { lastErr = e.message; }
        if (!dl) dl = await cobalt(text, false).catch(e => { lastErr += ' | ' + e.message; return null; });
        if (!dl) throw new Error('X fail: ' + lastErr + '\nMake sure tweet na PUBLIC');
        const buf = await getBuffer(dl);
        await sendMedia(sock, from, m, buf, 'video', '🐦 X by Knight XMD', 'twitter');
      });
    }
  },
  {
    command: ['mediafire', 'mf'],
    run: async ({ sock, from, m, reply, text }) => {
      if (!text || !text.includes('mediafire.com')) return reply('Usage: .mediafire <mediafire link>');
      await safeRun(reply, async () => {
        await reply('📁 Fetching MediaFire...');
        const { data } = await axios.get(`${SIP}/d/mediafire?url=${encodeURIComponent(text)}`, { timeout: 30000 });
        const d = data?.data || data?.result;
        const dl = d?.dl || d?.download || d?.url || d?.link;
        const filename = (d?.filename || d?.title || 'file').replace(/[^a-zA-Z0-9._-]/g, '_');
        if (!dl) throw new Error('MediaFire fail: no download link - link fit be expired / password / removed');
        const buf = await getBuffer(dl);
        await sock.sendMessage(from, { document: buf, fileName: filename, mimetype: 'application/octet-stream' }, { quoted: m });
      });
    }
  },
  {
    command: ['apk'],
    run: async ({ reply, text }) => {
      if (!text) return reply('Usage: .apk WhatsApp');
      await safeRun(reply, async () => {
        await reply(`📱 Searching APK for: ${text}...`);
        // REAL: APKPure search page scrape - no API needed
        const { data: html } = await axios.get(`https://apkpure.com/search?q=${encodeURIComponent(text)}`, { timeout: 30000, headers: { 'User-Agent': UA } });
        const htmlStr = typeof html === 'string' ? html : '';
        const first = htmlStr.match(/href="(\/[^"]+\/download[^"]*)"/) || htmlStr.match(/href="(\/[a-z0-9\-]+\/[a-z0-9\-]+)"/i);
        if (!first) throw new Error('APK not found for: ' + text);
        const appUrl = first[1].startsWith('http') ? first[1] : 'https://apkpure.com' + first[1];
        await reply(box('📱 APK FOUND', [`Search: ${text}`, `Link: ${appUrl}`, `Open link to download APK (APKPure block direct bot download)`]));
      });
    }
  },
  {
    command: ['pinterest', 'pin'],
    run: async ({ sock, from, m, reply, text }) => {
      if (!text) return reply('Usage: .pinterest girl baddies');
      await safeRun(reply, async () => {
        await reply(`📌 Downloading 5 images for: ${text}...`);
        let images = [];
        // TRY 1: siputzx pinterest
        try {
          const { data } = await axios.get(`${SIP}/s/pinterest?query=${encodeURIComponent(text)}`, { timeout: 30000 });
          const arr = data?.data || data?.result || [];
          if (Array.isArray(arr)) images = arr.map(x => typeof x === 'string' ? x : (x?.image || x?.url)).filter(Boolean);
        } catch {}
        // TRY 2: Openverse - REAL free, no key
        if (!images.length) {
          try {
            const { data } = await axios.get(`https://api.openverse.org/v1/images/?q=${encodeURIComponent(text)}&page_size=10`, { timeout: 20000 });
            images = (data?.results || []).map(r => r.url).filter(Boolean);
          } catch {}
        }
        images = images.slice(0, 5);
        if (!images.length) throw new Error('No images found for: ' + text);
        let sent = 0;
        for (let i = 0; i < images.length; i++) {
          try {
            const buf = await getBuffer(images[i]);
            if (buf.length < 1000) continue;
            await sock.sendMessage(from, { image: buf, caption: box('📌 PINTEREST', [`Search: ${text}`, `Image ${i + 1} / ${images.length}`, 'By Knight XMD']) }, { quoted: m });
            sent++; await new Promise(r => setTimeout(r, 800));
          } catch {}
        }
        if (!sent) throw new Error('All images fail - network slow, try again');
      });
    }
  },
  {
    command: ['github', 'gh'],
    run: async ({ reply, text }) => {
      if (!text || !text.includes('/')) return reply('Usage: .github username/repo');
      await safeRun(reply, async () => {
        const { data } = await axios.get(`https://api.github.com/repos/${text}`, { headers: { 'User-Agent': 'Knight-XMD' }, timeout: 20000 });
        await reply(box('🐙 GITHUB', [`Repo: ${data.full_name}`, `⭐ Stars: ${data.stargazers_count}`, `🍴 Forks: ${data.forks_count}`, `📝 ${data.description || 'No desc'}`, `🔗 ${data.html_url}`, `Clone: git clone ${data.clone_url}`]));
      });
    }
  },
];
