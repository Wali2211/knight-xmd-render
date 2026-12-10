const INVITE_LINK = /\b(?:chat\.whatsapp\.com\/|whatsapp\.com\/channel\/)/i;
// Drop invisible separators and directional marks only in the detection copy;
// never rewrite or fetch user-supplied URLs.
const CONTROL_OR_BIDI = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u00AD\u034F\u180E\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFE00-\uFE0F\uFEFF]/g;
const MAX_TEXT_CODEPOINTS = 12000;
const MAX_NODES = 2500;
const MAX_DEPTH = 18;
const MAX_FILE_BYTES = 64 * 1024 * 1024;
const MAX_STICKER_BYTES = 8 * 1024 * 1024;
const MAX_DIMENSION = 4096;

function exceedsLimit(value, limit) {
  if (value === null || value === undefined || value === '') return false;
  let numeric;
  try { numeric = Number(value); } catch { return false; }
  return !Number.isNaN(numeric) && numeric > limit;
}

function tooManyDigits(value, limit = 40) {
  let digits = 0;
  for (const char of value) {
    if (char >= '0' && char <= '9' && ++digits > limit) return true;
  }
  return false;
}

function containsInviteLink(text) {
  if (text.length > MAX_TEXT_CODEPOINTS * 2) return false;
  return INVITE_LINK.test(text.normalize('NFKC').replace(CONTROL_OR_BIDI, ''));
}

function messageBugReason(message, body = '') {
  const text = String(body || '');
  // A Unicode code point needs at most two UTF-16 code units. Reject a
  // definitely oversized string before allocating an Array from its contents.
  if (text.length > MAX_TEXT_CODEPOINTS * 2) return 'oversized text payload';
  const codePointCount = Array.from(text).length;
  if (codePointCount > MAX_TEXT_CODEPOINTS) return 'oversized text payload';
  if (containsInviteLink(text)) return 'WhatsApp group/channel invite link';
  const controls = text.match(CONTROL_OR_BIDI);
  if (controls && controls.length > 40 && controls.length / Math.max(1, codePointCount) > 0.12) {
    return 'excessive invisible/control characters';
  }

  const root = message?.message || message || {};
  const stack = [{ value: root, depth: 0, parentKey: '' }];
  const seen = new WeakSet();
  let workItems = 1;

  while (stack.length) {
    const { value, depth, parentKey } = stack.pop();
    if (!value || typeof value !== 'object') continue;
    if (seen.has(value)) continue;
    seen.add(value);
    if (depth > MAX_DEPTH) return 'excessively nested message';

    if (Array.isArray(value)) {
      if (value.length > MAX_NODES - workItems) return 'excessively complex message';
      workItems += value.length;
      for (let i = 0; i < value.length; i += 1) {
        const child = value[i];
        if (child && typeof child === 'object') stack.push({ value: child, depth: depth + 1, parentKey });
      }
      continue;
    }

    const fileLength = value.fileLength;
    if (exceedsLimit(fileLength, MAX_FILE_BYTES)) return 'oversized media payload';
    const stickerLike = /sticker/i.test(parentKey) || Boolean(value.isAnimated !== undefined && value.mimetype === 'image/webp');
    if (stickerLike && exceedsLimit(fileLength, MAX_STICKER_BYTES)) return 'oversized sticker payload';
    const width = value.width;
    const height = value.height;
    if (exceedsLimit(width, MAX_DIMENSION) || exceedsLimit(height, MAX_DIMENSION)) {
      return 'abnormally large media dimensions';
    }

    for (const key in value) {
      if (!Object.prototype.hasOwnProperty.call(value, key)) continue;
      workItems += 1;
      if (workItems > MAX_NODES) return 'excessively complex message';
      const child = value[key];
      const normalizedKey = key.toLowerCase();
      if (typeof child === 'string') {
        if (containsInviteLink(child)) return 'WhatsApp group/channel invite link';
        if (['displayname', 'businessname', 'verifiedname', 'pushname'].includes(normalizedKey) && child.length > 300) {
          return 'abnormally long business/contact name';
        }
        if ((normalizedKey === 'vcard' || normalizedKey === 'vcardstring') && child.length > 12000) {
          return 'oversized contact card';
        }
        if (/(?:phone|number|tel)/i.test(key) && tooManyDigits(child)) {
          return 'malformed contact number';
        }
      } else if (child && typeof child === 'object') {
        stack.push({ value: child, depth: depth + 1, parentKey: key });
      }
    }
  }
  return null;
}

module.exports = { messageBugReason };
