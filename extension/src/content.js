/**
 * XShareCard - Content Script for x.com / twitter.com (v1.1).
 * Injects a native-feeling "Save Share Card" button into each tweet's action bar.
 * Supports one-click Download / Copy-Only / Both,
 * long-post truncation hint, and purely local export counting.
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
  let lastBlobForAction = null;
  let lastTweetForAction = null;

  function msg(key) {
    return i18nApi ? i18nApi.t(key, currentSettings.language) : key;
  }

  function refreshInjectedButtonLabels() {
    document.querySelectorAll('.' + BUTTON_CLASS).forEach((btn) => {
      btn.setAttribute('aria-label', msg('btnAriaLabel'));
      btn.setAttribute('title', msg('btnTooltip'));
    });
  }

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

  function incrementLocalExportCount() {
    if (!chrome || !chrome.storage || !chrome.storage.local) return;
    chrome.storage.local.get({ xscExportCount: 0 }, (data) => {
      if (chrome.runtime.lastError) return;
      const next = (typeof data.xscExportCount === 'number' ? data.xscExportCount : 0) + 1;
      chrome.storage.local.set({ xscExportCount: next });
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
    svg.appendChild(createSvgEl('rect', { x: '3', y: '4', width: '18', height: '16', rx: '3' }));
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

  function collectPostImageUrls(post, settings, urlSet) {
    if (!post) return;
    if (settings.showAvatar && post.author && post.author.avatarUrl) {
      urlSet.add(post.author.avatarUrl);
    }
    if (settings.showMedia && Array.isArray(post.media)) {
      for (const m of post.media.slice(0, 4)) {
        if (m.url) urlSet.add(m.url);
      }
    }
    if (settings.showMedia && post.article && post.article.coverUrl) {
      urlSet.add(post.article.coverUrl);
    }
    if (settings.showMedia && post.linkCard && post.linkCard.imageUrl) {
      urlSet.add(post.linkCard.imageUrl);
    }
    if (settings.showQuote && post.quote) {
      if (settings.showAvatar && post.quote.author && post.quote.author.avatarUrl) {
        urlSet.add(post.quote.author.avatarUrl);
      }
      if (settings.showMedia && Array.isArray(post.quote.media)) {
        for (const qm of post.quote.media.slice(0, 2)) {
          if (qm.url) urlSet.add(qm.url);
        }
      }
    }
  }

  async function preloadTweetImages(tweet, settings) {
    const urls = new Set();
    collectPostImageUrls(tweet, settings, urls);

    const imageMap = new Map();
    const entries = Array.from(urls);
    await Promise.all(entries.map(async (url) => {
      let img = await fetchViaBackground(url);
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

  /**
   * quickAction: 'copy' | 'download' | null
   */
  function showToast(message, isError, quickAction) {
    let toast = document.getElementById('xsc-toast');
    if (toast) toast.remove();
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

    if (quickAction === 'copy' && lastBlobForAction && navigator.clipboard && typeof ClipboardItem !== 'undefined') {
      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'xsc-toast-copy-btn';
      copyBtn.textContent = msg('toastCopyBtn');
      copyBtn.addEventListener('click', async (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        const ok = await copyBlobToClipboard(lastBlobForAction);
        copyBtn.textContent = ok ? msg('toastCopied') : msg('toastCopyFailed');
        copyBtn.disabled = true;
      });
      toast.appendChild(copyBtn);
    } else if (quickAction === 'download' && lastBlobForAction && lastTweetForAction) {
      const dlBtn = document.createElement('button');
      dlBtn.type = 'button';
      dlBtn.className = 'xsc-toast-copy-btn';
      dlBtn.textContent = msg('toastDownloadBtn');
      dlBtn.addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        triggerPngDownload(lastBlobForAction, lastTweetForAction);
        dlBtn.textContent = msg('toastDownloaded');
        dlBtn.disabled = true;
      });
      toast.appendChild(dlBtn);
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
    }, 4000);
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
      lastBlobForAction = blob;
      lastTweetForAction = tweet;

      const truncSuffix = tweet.isTruncated ? msg('toastTruncatedHint') : '';
      let toastText = '';
      let quickAction = null;

      if (settings.clickAction === 'copy') {
        const copied = await copyBlobToClipboard(blob);
        if (copied) {
          toastText = msg('toastCopiedOnly') + truncSuffix;
          quickAction = 'download';
        } else {
          // Graceful fallback to download if clipboard write was blocked
          triggerPngDownload(blob, tweet);
          toastText = msg('toastSaved') + truncSuffix;
          quickAction = null;
        }
      } else if (settings.clickAction === 'both') {
        triggerPngDownload(blob, tweet);
        const copied = await copyBlobToClipboard(blob);
        toastText = (copied ? msg('toastSavedCopied') : msg('toastSaved')) + truncSuffix;
        quickAction = copied ? null : 'copy';
      } else {
        triggerPngDownload(blob, tweet);
        toastText = msg('toastSaved') + truncSuffix;
        quickAction = 'copy';
      }

      incrementLocalExportCount();

      iconHolder.replaceChildren(createCheckSvg());
      btnEl.classList.remove('xsc-busy');
      btnEl.classList.add('xsc-done');

      showToast(toastText, false, quickAction);

      setTimeout(() => {
        btnEl.classList.remove('xsc-done');
        iconHolder.replaceChildren(createCardIconSvg());
        btnEl.dataset.xscBusy = '0';
      }, 1400);
    } catch {
      btnEl.classList.remove('xsc-busy');
      iconHolder.replaceChildren(createCardIconSvg());
      btnEl.dataset.xscBusy = '0';
      showToast(msg('toastError'), true, null);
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
    actionBar.appendChild(buttonWrap);
  }

  function scanTweets() {
    const articles = document.querySelectorAll('article[data-testid="tweet"]');
    for (const article of articles) {
      injectIntoArticle(article);
    }
  }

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
