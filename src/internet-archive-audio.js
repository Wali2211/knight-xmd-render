const axios = require('axios');

const MAX_AUDIO_BYTES = 16 * 1024 * 1024;
const AUDIO_TYPES = Object.freeze({
  mp3: 'audio/mpeg',
  ogg: 'audio/ogg',
  flac: 'audio/flac',
  wav: 'audio/wav'
});
const LICENSE_PATHS = Object.freeze({
  '/publicdomain/zero/1.0': 'CC0 1.0',
  '/publicdomain/mark/1.0': 'Public Domain Mark 1.0',
  '/licenses/by/4.0': 'CC BY 4.0',
  '/licenses/by/3.0': 'CC BY 3.0',
  '/licenses/by/2.0': 'CC BY 2.0'
});
const USER_AGENT = 'Knight-XMD/1.0 (+https://archive.org; rights-filtered audio search)';

function normalizeLicense(value) {
  if (typeof value !== 'string') return null;
  let parsed;
  try { parsed = new URL(value.trim()); } catch { return null; }
  if (!['http:', 'https:'].includes(parsed.protocol) || parsed.hostname.toLowerCase() !== 'creativecommons.org') return null;
  const path = parsed.pathname.replace(/\/+$/, '');
  const label = LICENSE_PATHS[path];
  if (!label || parsed.search || parsed.hash) return null;
  return { url: `https://creativecommons.org${path}/`, label };
}

function safeTitleQuery(input) {
  if (typeof input !== 'string' || /(?:https?:\/\/|www\.|\b[a-z0-9.-]+\.(?:com|net|org)\b)/i.test(input)) return '';
  return input.normalize('NFKC')
    .replace(/[^\p{L}\p{N}\s'’]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100);
}

function buildSearchQuery(title) {
  const safe = safeTitleQuery(title);
  if (safe.length < 2) return '';
  const terms = Object.keys(LICENSE_PATHS).flatMap(path => {
    const version = path.slice(1);
    return [`licenseurl:"https://creativecommons.org/${version}/"`, `licenseurl:"http://creativecommons.org/${version}/"`];
  });
  return `mediatype:audio AND (${terms.join(' OR ')}) AND title:"${safe}"`;
}

function selectAudioFile(files, maxBytes = MAX_AUDIO_BYTES) {
  if (!Array.isArray(files)) return null;
  const ranked = files
    .filter(file => file && file.source === 'original' && typeof file.name === 'string' &&
      !file.name.includes('/') && !file.name.includes('\\') && file.name !== '.' && file.name !== '..')
    .map(file => ({ file, ext: file.name.split('.').pop().toLowerCase(), size: Number(file.size) }))
    .filter(item => AUDIO_TYPES[item.ext] && Number.isSafeInteger(item.size) && item.size >= 4096 && item.size <= maxBytes)
    .sort((a, b) => (a.ext === 'mp3' ? -1 : 0) - (b.ext === 'mp3' ? -1 : 0) || a.size - b.size);
  return ranked[0] || null;
}

function archiveItemUrl(identifier) {
  if (typeof identifier !== 'string' || !/^[A-Za-z0-9._-]{1,200}$/.test(identifier)) return '';
  return `https://archive.org/details/${encodeURIComponent(identifier)}`;
}

function assertArchiveResponse(response) {
  const finalUrl = response?.request?.res?.responseUrl;
  if (!finalUrl) return;
  let parsed;
  try { parsed = new URL(finalUrl); } catch { throw new Error('Internet Archive returned an invalid redirect'); }
  if (parsed.protocol !== 'https:' || !(parsed.hostname === 'archive.org' || parsed.hostname.endsWith('.archive.org'))) {
    throw new Error('Internet Archive redirected outside its domain');
  }
}

async function searchInternetArchiveAudio(title, options = {}) {
  const httpGet = options.httpGet || axios.get;
  const maxBytes = Math.min(Number(options.maxBytes) || MAX_AUDIO_BYTES, MAX_AUDIO_BYTES);
  const query = buildSearchQuery(title);
  if (!query) throw new Error('Enter a song title, not a URL, to search openly licensed audio.');

  const searchResponse = await httpGet('https://archive.org/advancedsearch.php', {
    params: {
      q: query,
      'fl[]': ['identifier', 'title', 'creator', 'licenseurl', 'mediatype'],
      rows: 8,
      page: 1,
      output: 'json'
    },
    headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
    timeout: 12000,
    maxRedirects: 3
  });
  assertArchiveResponse(searchResponse);
  const docs = searchResponse?.data?.response?.docs;
  if (!Array.isArray(docs)) throw new Error('Internet Archive returned an unexpected search response.');

  for (const doc of docs.slice(0, 4)) {
    const identifier = typeof doc.identifier === 'string' ? doc.identifier : '';
    if (!archiveItemUrl(identifier) || doc.mediatype !== 'audio' || !normalizeLicense(doc.licenseurl)) continue;

    const metadataResponse = await httpGet(`https://archive.org/metadata/${encodeURIComponent(identifier)}`, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      timeout: 12000,
      maxRedirects: 3
    });
    assertArchiveResponse(metadataResponse);
    const item = metadataResponse?.data;
    const metadata = item?.metadata || {};
    if (metadata.mediatype !== 'audio') continue;
    const license = normalizeLicense(metadata.licenseurl);
    if (!license || license.url !== normalizeLicense(doc.licenseurl)?.url) continue;

    const selected = selectAudioFile(item.files, maxBytes);
    if (!selected) continue;
    const encodedName = encodeURIComponent(selected.file.name);
    const mediaResponse = await httpGet(`https://archive.org/download/${encodeURIComponent(identifier)}/${encodedName}`, {
      responseType: 'arraybuffer',
      timeout: 30000,
      maxRedirects: 3,
      maxContentLength: maxBytes,
      maxBodyLength: maxBytes,
      headers: { 'User-Agent': USER_AGENT, Accept: 'audio/*, application/octet-stream' }
    });
    assertArchiveResponse(mediaResponse);
    const buffer = Buffer.from(mediaResponse.data || []);
    if (!buffer.length || buffer.length > maxBytes) continue;
    const { fileTypeFromBuffer } = await import('file-type');
    const type = await fileTypeFromBuffer(buffer);
    if (!type || !AUDIO_TYPES[type.ext] || type.ext !== selected.ext) continue;

    const creatorValue = metadata.creator ?? doc.creator;
    const creator = Array.isArray(creatorValue) ? creatorValue.join(', ') : String(creatorValue || 'Creator not listed');
    const titleValue = String(metadata.title || doc.title || title).slice(0, 180);
    return {
      buffer,
      title: titleValue,
      creator: creator.slice(0, 180),
      license: license.label,
      licenseUrl: license.url,
      sourceUrl: archiveItemUrl(identifier),
      ext: type.ext,
      mimetype: AUDIO_TYPES[type.ext]
    };
  }
  throw new Error('No suitable Internet Archive audio with an allowed, item-level declared license was found.');
}

module.exports = {
  MAX_AUDIO_BYTES,
  AUDIO_TYPES,
  normalizeLicense,
  safeTitleQuery,
  buildSearchQuery,
  selectAudioFile,
  archiveItemUrl,
  searchInternetArchiveAudio
};
