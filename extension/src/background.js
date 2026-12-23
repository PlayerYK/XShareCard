/**
 * XShareCard - MV3 Background Service Worker.
 * Provides a strictly allow-listed image fetch proxy for X CDN media so
 * Canvas 2D rendering in the content script never suffers CORS tainting.
 */
'use strict';

const ALLOWED_IMAGE_HOSTS = new Set([
  'pbs.twimg.com',
  'abs.twimg.com',
  'abs-0.twimg.com',
  'ton.twimg.com',
  'video.twimg.com'
]);

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif'
]);

const ALLOWED_SENDER_ORIGINS = new Set([
  'https://x.com',
  'https://twitter.com'
]);

const MAX_IMAGE_BYTES = 12 * 1024 * 1024; // 12 MB cap
const FETCH_TIMEOUT_MS = 10000;

function validateAllowedImageUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || rawUrl.length === 0 || rawUrl.length > 2048) {
    return null;
  }
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    if (!ALLOWED_IMAGE_HOSTS.has(parsed.hostname)) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function isAuthorizedSender(sender) {
  if (!sender || sender.id !== chrome.runtime.id) return false;
  if (!sender.url) return false;
  try {
    const parsed = new URL(sender.url);
    if (parsed.protocol === 'chrome-extension:' && parsed.hostname === chrome.runtime.id) {
      return true;
    }
    return ALLOWED_SENDER_ORIGINS.has(parsed.origin);
  } catch {
    return false;
  }
}

function uint8ToBase64(bytes) {
  const chunkSize = 0x8000;
  const parts = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    parts.push(String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize)));
  }
  return btoa(parts.join(''));
}

async function fetchImageAsDataUrl(rawUrl) {
  const safeUrl = validateAllowedImageUrl(rawUrl);
  if (!safeUrl) {
    throw new Error('Blocked disallowed image origin');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const response = await fetch(safeUrl, {
      method: 'GET',
      credentials: 'omit',
      cache: 'force-cache',
      redirect: 'follow',
      signal: controller.signal
    });

    if (!response.ok) {
      throw new Error('Image fetch failed with status ' + response.status);
    }

    // Re-verify final URL after redirects to prevent open-redirect SSRF
    if (!validateAllowedImageUrl(response.url)) {
      throw new Error('Redirected to disallowed origin');
    }

    const rawContentType = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!ALLOWED_MIME_TYPES.has(rawContentType)) {
      throw new Error('Unsupported image content type');
    }

    const contentLengthHeader = response.headers.get('content-length');
    if (contentLengthHeader) {
      const declaredLen = Number(contentLengthHeader);
      if (Number.isFinite(declaredLen) && declaredLen > MAX_IMAGE_BYTES) {
        throw new Error('Image exceeds maximum allowed size');
      }
    }

    const buf = await response.arrayBuffer();
    if (buf.byteLength === 0 || buf.byteLength > MAX_IMAGE_BYTES) {
      throw new Error('Invalid image byte size');
    }

    const mime = rawContentType === 'image/jpg' ? 'image/jpeg' : rawContentType;
    const base64 = uint8ToBase64(new Uint8Array(buf));
    return `data:${mime};base64,${base64}`;
  } finally {
    clearTimeout(timer);
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || typeof message !== 'object' || message.type !== 'XSC_FETCH_IMAGE') {
    return false;
  }
  if (!isAuthorizedSender(sender)) {
    sendResponse({ ok: false, error: 'Unauthorized sender' });
    return false;
  }

  fetchImageAsDataUrl(message.url)
    .then((dataUrl) => sendResponse({ ok: true, dataUrl }))
    .catch(() => sendResponse({ ok: false, error: 'Image unavailable' }));

  return true; // Keep message channel open for async response
});
