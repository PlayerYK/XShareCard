/**
 * XShareCard - Content Script for x.com / twitter.com.
 * Injects a native-feeling "Save Share Card" button into each tweet's action bar.
 * Clicking directly exports a high-DPI PNG card using the user's Popup settings.
 */
(function () {
  'use strict';

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const BUTTON_CLASS = 'xsc-action-btn';
  const INJECTED_ATTR = 'data-xsc-injected';

  const i18nApi = globalThis.XShareCardI18n;
  const presetsApi = globalThis.XShareCardPresets;
  const extractorApi = globalThis.XShareCardExtractor;
  const rendererApi = globalThis.XShareCardRenderer;

  let currentSettings = presetsApi.sanitizeSettings(presetsApi.DEFAULT_SETTINGS);
  let activeToastTimer = null;
  let lastBlobForCopy = null;

  function msg(key) {
    return i18nApi ? i18nApi.t(key, currentSettings.language) : key;
  }

  function refreshInjectedButtonLabels() {
    document.querySelectorAll('.' + BUTTON_CLASS).forEach((btn) => {
      btn.setAttribute('aria-label', msg('btnAriaLabel'));
      btn.setAttribute('title', msg('btnTooltip'));
    });
  }

  // Load initial user settings from chrome.storage.sync
  function loadSettings() {
    return new Promise((resolve) => {
      if (!chrome || !chrome.storage || !chrome.storage.sync) {
        resolve(currentSettings);
        return;
      }
      chrome.storage.sync.get(null, (stored) => {
        if (!chrome.runtime.lastError && stored) {
          currentSettings = presetsApi.sanitizeSettings(stored);
        }
        resolve(currentSettings);
      });
    });
  }

  if (chrome && chrome.storage && chrome.storage.onChanged) {
    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName !== 'sync') return;
      const merged = Object.assign({}, currentSettings);
      for (const key of Object.keys(changes)) {
        merged[key] = changes[key].newValue;
      }
      currentSettings = presetsApi.sanitizeSettings(merged);
      refreshInjectedButtonLabels();
    });
  }

  function createSvgEl(tag, attrs) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      el.setAttribute(k, String(v));
    }
    return el;
  }

  function createCardIconSvg() {
    const svg = createSvgEl('svg', {
      viewBox: '0 0 24 24',
      width: '18.75',
      height: '18.75',
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': '1.85',
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      'aria-hidden': 'true',
      class: 'xsc-icon-card'
    });
    // Rounded card frame
    svg.appendChild(createSvgEl('rect', { x: '3', y: '4', width: '18', height: '16', rx: '3' }));
    // Subtle top quote line + picture mountain + download arrow accent
    svg.appendChild(createSvgEl('circle', { cx: '8.5', cy: '9.5', r: '1.35', fill: 'currentColor', stroke: 'none' }));
    svg.appendChild(createSvgEl('path', { d: 'M12 9h5.5' }));
    svg.appendChild(createSvgEl('path', { d: 'M6.5 16l3.5-3.5 2.6 2.6 2.2-2.2 2.7 3.1' }));
    return svg;
  }

  function createSpinnerSvg() {
    const svg = createSvgEl('svg', {
      viewBox: '0 0 24 24',
      width: '18.75',
      height: '18.75',
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': '2.1',
      'stroke-linecap': 'round',
      'aria-hidden': 'true',
      class: 'xsc-icon-spinner'
    });
    svg.appendChild(createSvgEl('path', { d: 'M12 3a9 9 0 1 0 9 9' }));
    return svg;
  }

  function createCheckSvg() {
    const svg = createSvgEl('svg', {
      viewBox: '0 0 24 24',
      width: '18.75',
      height: '18.75',
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': '2.2',
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      'aria-hidden': 'true',
      class: 'xsc-icon-check'
    });
    svg.appendChild(createSvgEl('path', { d: 'M5 13l4.2 4.2L19 7.5' }));
    return svg;
  }

  function loadImageFromDataUrl(dataUrl) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Decode failed'));
      img.src = dataUrl;
    });
  }

  function fetchViaBackground(url) {
    return new Promise((resolve) => {
      if (!url || !extractorApi.isSafeTwimgUrl(url)) {
        resolve(null);
        return;
      }
      chrome.runtime.sendMessage({ type: 'XSC_FETCH_IMAGE', url }, (resp) => {
        if (chrome.runtime.lastError || !resp || !resp.ok || !resp.dataUrl) {
          resolve(null);
          return;
        }
        loadImageFromDataUrl(resp.dataUrl)
          .then((img) => resolve(img))
          .catch(() => resolve(null));
      });
    });
  }

  async function preloadTweetImages(tweet, settings) {
    const urls = new Set();
    if (settings.showAvatar && tweet.author.avatarUrl) {
      urls.add(tweet.author.avatarUrl);
    }
    if (settings.showMedia && Array.isArray(tweet.media)) {
      for (const m of tweet.media.slice(0, 4)) {
        if (m.url) urls.add(m.url);
      }
    }
    if (settings.showMedia && tweet.linkCard && tweet.linkCard.imageUrl) {
      urls.add(tweet.linkCard.imageUrl);
    }
    if (settings.showQuote && tweet.quote) {
      if (settings.showAvatar && tweet.quote.author.avatarUrl) {
        urls.add(tweet.quote.author.avatarUrl);
      }
      if (settings.showMedia && Array.isArray(tweet.quote.media)) {
        for (const qm of tweet.quote.media.slice(0, 2)) {
          if (qm.url) urls.add(qm.url);
        }
      }
    }

    const imageMap = new Map();
    const entries = Array.from(urls);
    await Promise.all(entries.map(async (url) => {
      let img = await fetchViaBackground(url);
      // Fallback: if upgraded _400x400 avatar failed, retry _bigger
      if (!img && url.includes('_400x400.')) {
        img = await fetchViaBackground(url.replace('_400x400.', '_bigger.'));
      }
      if (img) {
        imageMap.set(url, img);
      }
    }));
    return imageMap;
  }

  function triggerPngDownload(blob, tweet) {
    const handleSeg = presetsApi.sanitizeFilenameSegment(
      (tweet.author.handle || '').replace(/^@/, ''),
      'x'
    );
    const idSeg = presetsApi.sanitizeFilenameSegment(tweet.tweetId, String(Date.now()));
    const filename = `x-card_${handleSeg}_${idSeg}.png`;

    const blobUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = blobUrl;
    link.download = filename;
    link.rel = 'noopener';
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    link.remove();

    setTimeout(() => {
      URL.revokeObjectURL(blobUrl);
    }, 30000);
  }

  async function copyBlobToClipboard(blob) {
    if (!navigator.clipboard || typeof ClipboardItem === 'undefined') {
      return false;
    }
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      return true;
    } catch {
      return false;
    }
  }

  function showToast(message, isError, allowCopyAction) {
    let toast = document.getElementById('xsc-toast');
    if (toast) {
      toast.remove();
    }
    if (activeToastTimer) {
      clearTimeout(activeToastTimer);
      activeToastTimer = null;
    }

    toast = document.createElement('div');
    toast.id = 'xsc-toast';
    toast.className = 'xsc-toast' + (isError ? ' xsc-toast-error' : '');
    toast.setAttribute('role', 'status');
    toast.setAttribute('aria-live', 'polite');

    const msgSpan = document.createElement('span');
    msgSpan.className = 'xsc-toast-msg';
    msgSpan.textContent = message;
    toast.appendChild(msgSpan);

    if (allowCopyAction && lastBlobForCopy && navigator.clipboard && typeof ClipboardItem !== 'undefined') {
      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'xsc-toast-copy-btn';
      copyBtn.textContent = msg('toastCopyBtn');
      copyBtn.addEventListener('click', async (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        const ok = await copyBlobToClipboard(lastBlobForCopy);
        copyBtn.textContent = ok ? msg('toastCopied') : msg('toastCopyFailed');
        copyBtn.disabled = true;
      });
      toast.appendChild(copyBtn);
    }

    document.body.appendChild(toast);
    requestAnimationFrame(() => {
      toast.classList.add('xsc-toast-visible');
    });

    activeToastTimer = setTimeout(() => {
      toast.classList.remove('xsc-toast-visible');
      setTimeout(() => {
        if (toast.parentNode) toast.remove();
      }, 240);
    }, 3600);
  }

  async function handleCardButtonClick(event, articleEl, btnEl, iconHolder) {
    event.preventDefault();
    event.stopPropagation();

    if (btnEl.dataset.xscBusy === '1') return;
    btnEl.dataset.xscBusy = '1';
    btnEl.classList.add('xsc-busy');
    iconHolder.replaceChildren(createSpinnerSvg());

    try {
      const settings = await loadSettings();
      const tweet = extractorApi.extractTweet(articleEl);
      if (!tweet) {
        throw new Error('Unable to parse tweet');
      }

      const imageMap = await preloadTweetImages(tweet, settings);
      const blob = await rendererApi.renderToBlob(tweet, settings, imageMap);
      lastBlobForCopy = blob;

      triggerPngDownload(blob, tweet);

      let copied = false;
      if (settings.copyToClipboard) {
        copied = await copyBlobToClipboard(blob);
      }

      iconHolder.replaceChildren(createCheckSvg());
      btnEl.classList.remove('xsc-busy');
      btnEl.classList.add('xsc-done');

      showToast(
        copied ? msg('toastSavedCopied') : msg('toastSaved'),
        false,
        !copied
      );

      setTimeout(() => {
        btnEl.classList.remove('xsc-done');
        iconHolder.replaceChildren(createCardIconSvg());
        btnEl.dataset.xscBusy = '0';
      }, 1400);
    } catch {
      btnEl.classList.remove('xsc-busy');
      iconHolder.replaceChildren(createCardIconSvg());
      btnEl.dataset.xscBusy = '0';
      showToast(msg('toastError'), true, false);
    }
  }

  function createActionButton(articleEl) {
    const wrapper = document.createElement('div');
    wrapper.className = 'xsc-action-wrap';

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = BUTTON_CLASS;
    btn.setAttribute('aria-label', msg('btnAriaLabel'));
    btn.setAttribute('title', msg('btnTooltip'));
    btn.setAttribute('data-testid', 'xsc-share-card-btn');

    const iconHolder = document.createElement('span');
    iconHolder.className = 'xsc-icon-circle';
    iconHolder.appendChild(createCardIconSvg());

    btn.appendChild(iconHolder);
    btn.addEventListener('click', (e) => handleCardButtonClick(e, articleEl, btn, iconHolder));

    wrapper.appendChild(btn);
    return wrapper;
  }

  function injectIntoArticle(articleEl) {
    const actionBar = extractorApi.findActionBar(articleEl);
    if (!actionBar) return;
    if (actionBar.getAttribute(INJECTED_ATTR) === '1') return;

    actionBar.setAttribute(INJECTED_ATTR, '1');
    const buttonWrap = createActionButton(articleEl);

    // Match the native trailing cluster (bookmark + share) gracefully
    actionBar.appendChild(buttonWrap);
  }

  function scanTweets() {
    const articles = document.querySelectorAll('article[data-testid="tweet"]');
    for (const article of articles) {
      injectIntoArticle(article);
    }
  }

  // Debounced MutationObserver for infinite scroll & SPA route changes
  let scanScheduled = false;
  function scheduleScan() {
    if (scanScheduled) return;
    scanScheduled = true;
    requestAnimationFrame(() => {
      scanScheduled = false;
      scanTweets();
    });
  }

  async function init() {
    await loadSettings();
    scanTweets();

    const observer = new MutationObserver((mutations) => {
      for (const m of mutations) {
        if (m.addedNodes && m.addedNodes.length > 0) {
          scheduleScan();
          break;
        }
      }
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
