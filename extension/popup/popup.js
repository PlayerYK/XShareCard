/**
 * XShareCard - Popup Settings Controller, i18n Manager & Real-Time Canvas Preview (v1.1).
 * Uses zero innerHTML; all dynamic UI elements are built with safe DOM APIs.
 */
(function () {
  'use strict';

  const i18nApi = globalThis.XShareCardI18n;
  const presetsApi = globalThis.XShareCardPresets;
  const rendererApi = globalThis.XShareCardRenderer;

  const CHROME_STORE_REVIEW_URL = 'https://chromewebstore.google.com/detail/fhcgimihblkcdlemkjdghpifkonpghda/reviews';
  const EDGE_STORE_REVIEW_URL = 'https://microsoftedge.microsoft.com/addons/detail/clpmchgcodijebmhhhnipppedmjagjfn';
  const REVIEW_PROMPT_THRESHOLD = 10;

  let settings = presetsApi.sanitizeSettings(presetsApi.DEFAULT_SETTINGS);
  let sampleImages = new Map();
  let statusFadeTimer = null;

  const SAMPLE_TWEET = {
    tweetId: '1871234567890123456',
    permalink: 'https://x.com/elonmusk/status/1871234567890123456',
    author: {
      displayName: 'Elon Musk',
      handle: '@elonmusk',
      avatarUrl: '__sample_avatar__',
      verified: 'blue'
    },
    text: 'Making life multiplanetary 🚀\n\nStarship will make Mars reachable within our lifetime. Huge credit to the engineering team! #SpaceX #Mars @SpaceX',
    media: [
      { url: '__sample_photo_1__', type: 'photo' }
    ],
    linkCard: null,
    quote: {
      author: {
        displayName: 'SpaceX',
        handle: '@SpaceX',
        avatarUrl: '__sample_quote_avatar__',
        verified: 'gold'
      },
      text: 'Starship and Super Heavy ready for the next orbital flight test.',
      media: [],
      formattedTime: '2026-12-23'
    },
    formattedTime: '2026-12-25 · 20:26',
    metrics: {
      replies: '8.4K',
      reposts: '24.6K',
      likes: '182K',
      views: '14.2M'
    }
  };

  function msg(key) {
    return i18nApi.t(key, settings.language);
  }

  function buildSampleImages() {
    const map = new Map();

    const avCanvas = document.createElement('canvas');
    avCanvas.width = 96;
    avCanvas.height = 96;
    const avCtx = avCanvas.getContext('2d');
    const avGrad = avCtx.createLinearGradient(0, 0, 96, 96);
    avGrad.addColorStop(0, '#0F172A');
    avGrad.addColorStop(1, '#1D4ED8');
    avCtx.fillStyle = avGrad;
    avCtx.fillRect(0, 0, 96, 96);
    avCtx.fillStyle = '#FFFFFF';
    avCtx.font = '700 42px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    avCtx.textAlign = 'center';
    avCtx.textBaseline = 'middle';
    avCtx.fillText('E', 48, 50);
    map.set('__sample_avatar__', avCanvas);

    const qAv = document.createElement('canvas');
    qAv.width = 48;
    qAv.height = 48;
    const qCtx = qAv.getContext('2d');
    qCtx.fillStyle = '#090D16';
    qCtx.fillRect(0, 0, 48, 48);
    qCtx.fillStyle = '#F8FAFC';
    qCtx.font = '800 22px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    qCtx.textAlign = 'center';
    qCtx.textBaseline = 'middle';
    qCtx.fillText('X', 24, 25);
    map.set('__sample_quote_avatar__', qAv);

    const ph = document.createElement('canvas');
    ph.width = 640;
    ph.height = 280;
    const pCtx = ph.getContext('2d');
    const sky = pCtx.createLinearGradient(0, 0, 640, 280);
    sky.addColorStop(0, '#090E1A');
    sky.addColorStop(0.55, '#1E2942');
    sky.addColorStop(1, '#9A3412');
    pCtx.fillStyle = sky;
    pCtx.fillRect(0, 0, 640, 280);

    pCtx.fillStyle = 'rgba(255, 255, 255, 0.65)';
    [[74, 42, 1.4], [142, 78, 1], [230, 34, 1.5], [312, 62, 1.1], [418, 40, 1.3], [548, 66, 1.2], [588, 36, 1]].forEach(([sx, sy, sr]) => {
      pCtx.beginPath();
      pCtx.arc(sx, sy, sr, 0, Math.PI * 2);
      pCtx.fill();
    });

    const sun = pCtx.createRadialGradient(470, 150, 10, 470, 150, 150);
    sun.addColorStop(0, 'rgba(254, 215, 170, 0.92)');
    sun.addColorStop(0.45, 'rgba(234, 88, 12, 0.36)');
    sun.addColorStop(1, 'rgba(234, 88, 12, 0)');
    pCtx.fillStyle = sun;
    pCtx.fillRect(0, 0, 640, 280);

    pCtx.fillStyle = 'rgba(15, 23, 42, 0.9)';
    pCtx.beginPath();
    pCtx.moveTo(0, 232);
    pCtx.quadraticCurveTo(320, 178, 640, 236);
    pCtx.lineTo(640, 280);
    pCtx.lineTo(0, 280);
    pCtx.closePath();
    pCtx.fill();

    map.set('__sample_photo_1__', ph);
    return map;
  }

  function hasChromeSync() {
    return typeof chrome !== 'undefined' && Boolean(chrome.storage && chrome.storage.sync);
  }

  function hasChromeLocal() {
    return typeof chrome !== 'undefined' && Boolean(chrome.storage && chrome.storage.local);
  }

  function loadSettings() {
    return new Promise((resolve) => {
      if (!hasChromeSync()) {
        resolve(settings);
        return;
      }
      chrome.storage.sync.get(null, (stored) => {
        if (!chrome.runtime.lastError && stored) {
          settings = presetsApi.sanitizeSettings(stored);
        }
        resolve(settings);
      });
    });
  }

  function saveSettings(nextSettings) {
    settings = presetsApi.sanitizeSettings(nextSettings);
    if (hasChromeSync()) {
      chrome.storage.sync.set(settings);
    }
    applyLocalization();
    flashSaveStatus(msg('statusSaved'));
    renderPreview();
    syncControlsToState();
  }

  function flashSaveStatus(text) {
    const el = document.getElementById('saveStatus');
    if (!el) return;
    el.textContent = text;
    el.style.opacity = '1';
    if (statusFadeTimer) clearTimeout(statusFadeTimer);
    statusFadeTimer = setTimeout(() => {
      el.textContent = msg('statusSynced');
    }, 1200);
  }

  function initReviewBanner() {
    const banner = document.getElementById('reviewBanner');
    const rateLink = document.getElementById('rateStoreLink');
    const starLink = document.getElementById('githubStarLink');
    const dismissBtn = document.getElementById('dismissReviewBtn');
    if (!banner || !rateLink || !starLink || !dismissBtn) return;

    const isEdge = typeof navigator !== 'undefined' && /\bEdg\//.test(navigator.userAgent || '');
    rateLink.href = isEdge ? EDGE_STORE_REVIEW_URL : CHROME_STORE_REVIEW_URL;

    const dismiss = () => {
      banner.hidden = true;
      if (hasChromeLocal()) {
        chrome.storage.local.set({ xscReviewDismissed: true });
      }
    };

    dismissBtn.addEventListener('click', dismiss);
    rateLink.addEventListener('click', dismiss);
    starLink.addEventListener('click', dismiss);

    if (!hasChromeLocal()) return;
    chrome.storage.local.get({ xscExportCount: 0, xscReviewDismissed: false }, (data) => {
      if (chrome.runtime.lastError) return;
      if (!data.xscReviewDismissed && data.xscExportCount >= REVIEW_PROMPT_THRESHOLD) {
        banner.hidden = false;
      }
    });
  }

  function buildLanguageSelect() {
    const sel = document.getElementById('langSelect');
    if (!sel) return;
    sel.replaceChildren();
    for (const opt of i18nApi.LOCALE_OPTIONS) {
      const el = document.createElement('option');
      el.value = opt.value;
      el.textContent = opt.label;
      sel.appendChild(el);
    }
    sel.addEventListener('change', () => {
      saveSettings(Object.assign({}, settings, { language: sel.value }));
    });
  }

  function buildPresetGrid() {
    const grid = document.getElementById('presetGrid');
    if (!grid) return;
    grid.replaceChildren();

    for (const preset of presetsApi.PRESETS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'preset-btn';
      btn.dataset.presetId = preset.id;
      btn.setAttribute('role', 'radio');
      btn.setAttribute('aria-checked', 'false');

      const swatch = document.createElement('span');
      swatch.className = 'preset-swatch';
      if (preset.outerBg.type === 'linear') {
        swatch.style.background = `linear-gradient(135deg, ${preset.outerBg.stops.join(', ')})`;
      } else {
        swatch.style.background = preset.outerBg.color;
      }

      const inner = document.createElement('span');
      inner.className = 'preset-swatch-inner';
      inner.style.background = preset.cardBg;
      swatch.appendChild(inner);

      const label = document.createElement('span');
      label.className = 'preset-name';
      label.textContent = i18nApi.getPresetName(preset.id, settings.language);

      btn.appendChild(swatch);
      btn.appendChild(label);

      btn.addEventListener('click', () => {
        saveSettings(Object.assign({}, settings, { presetId: preset.id }));
      });

      grid.appendChild(btn);
    }
  }

  function applyLocalization() {
    const resolved = i18nApi.resolveLocale(settings.language);
    document.documentElement.lang = resolved.replace('_', '-');

    document.querySelectorAll('[data-i18n]').forEach((el) => {
      const key = el.getAttribute('data-i18n');
      if (key) {
        el.textContent = msg(key);
      }
    });

    const dismissBtn = document.getElementById('dismissReviewBtn');
    if (dismissBtn) {
      dismissBtn.setAttribute('aria-label', msg('reviewDismissAria'));
    }

    document.querySelectorAll('.preset-btn').forEach((btn) => {
      const label = btn.querySelector('.preset-name');
      if (label && btn.dataset.presetId) {
        label.textContent = i18nApi.getPresetName(btn.dataset.presetId, settings.language);
      }
    });
  }

  function syncControlsToState() {
    const langSel = document.getElementById('langSelect');
    if (langSel) langSel.value = settings.language;

    const nameEl = document.getElementById('activePresetName');
    if (nameEl) nameEl.textContent = i18nApi.getPresetName(settings.presetId, settings.language);

    document.querySelectorAll('.preset-btn').forEach((btn) => {
      const isActive = btn.dataset.presetId === settings.presetId;
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-checked', isActive ? 'true' : 'false');
    });

    document.querySelectorAll('input[type="checkbox"][data-setting]').forEach((input) => {
      const key = input.dataset.setting;
      if (key && Object.prototype.hasOwnProperty.call(settings, key)) {
        input.checked = Boolean(settings[key]);
      }
    });

    document.querySelectorAll('.segmented[data-segment]').forEach((group) => {
      const key = group.dataset.segment;
      const currentVal = String(settings[key]);
      group.querySelectorAll('.seg-btn').forEach((btn) => {
        const isActive = btn.dataset.value === currentVal;
        btn.classList.toggle('active', isActive);
        btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
      });
    });
  }

  function bindControls() {
    document.querySelectorAll('input[type="checkbox"][data-setting]').forEach((input) => {
      input.addEventListener('change', () => {
        const key = input.dataset.setting;
        saveSettings(Object.assign({}, settings, { [key]: input.checked }));
      });
    });

    document.querySelectorAll('.segmented[data-segment]').forEach((group) => {
      const key = group.dataset.segment;
      group.querySelectorAll('.seg-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const val = key === 'exportScale' ? Number(btn.dataset.value) : btn.dataset.value;
          saveSettings(Object.assign({}, settings, { [key]: val }));
        });
      });
    });

    const resetBtn = document.getElementById('resetBtn');
    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        saveSettings(presetsApi.DEFAULT_SETTINGS);
      });
    }

    const exportSampleBtn = document.getElementById('exportSampleBtn');
    if (exportSampleBtn) {
      exportSampleBtn.addEventListener('click', async () => {
        const blob = await rendererApi.renderToBlob(SAMPLE_TWEET, settings, sampleImages);
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `x-card-sample_${presetsApi.sanitizeFilenameSegment(settings.presetId, 'card')}.png`;
        a.rel = 'noopener';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 15000);
        flashSaveStatus(msg('statusSampleDownloaded'));
      });
    }
  }

  function renderFooterVersion() {
    const el = document.getElementById('footerVersion');
    if (!el) return;
    let version = '';
    if (typeof chrome !== 'undefined' && chrome.runtime && typeof chrome.runtime.getManifest === 'function') {
      const m = chrome.runtime.getManifest();
      if (m && m.version) version = String(m.version);
    }
    el.textContent = version ? `XShareCard v${version}` : 'XShareCard';
  }

  function renderPreview() {
    const canvas = document.getElementById('previewCanvas');
    if (!canvas) return;
    rendererApi.renderToCanvas(SAMPLE_TWEET, settings, sampleImages, canvas);
  }

  async function init() {
    sampleImages = buildSampleImages();
    renderFooterVersion();
    buildLanguageSelect();
    buildPresetGrid();
    bindControls();
    initReviewBanner();
    await loadSettings();
    applyLocalization();
    syncControlsToState();
    renderPreview();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
