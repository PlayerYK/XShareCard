/**
 * XShareCard - Card presets, default settings, and strict input sanitization.
 * Shared across popup and content scripts via globalThis.XShareCardPresets.
 */
(function (root) {
  'use strict';

  const PRESETS = [
    {
      id: 'x-native-dark',
      name: 'X 原生暗色',
      category: '原生',
      swatch: ['#000000', '#16181C'],
      outerBg: { type: 'solid', color: '#0B0E11' },
      cardBg: '#000000',
      cardBorder: '#2F3336',
      cardShadow: 'rgba(0, 0, 0, 0.55)',
      textPrimary: '#E7E9EA',
      textSecondary: '#71767B',
      textMuted: '#71767B',
      accent: '#1D9BF0',
      quoteBg: '#000000',
      quoteBorder: '#2F3336',
      divider: '#2F3336',
      qrBg: '#FFFFFF',
      qrFg: '#000000',
      badgeText: '#FFFFFF',
      watermarkColor: 'rgba(231, 233, 234, 0.34)',
      isDark: true,
      isNativeStyle: true,
      fontFamily: '-apple-system, BlinkMacSystemFont, "PingFang SC", "Segoe UI", Roboto, Helvetica, Arial, sans-serif'
    },
    {
      id: 'dawn-gradient',
      name: '晨曦渐变',
      category: '渐变',
      swatch: ['#FDE2C4', '#E9C9F8'],
      outerBg: { type: 'linear', angle: 135, stops: ['#FDE6CE', '#F8C9D4', '#DCCEFB'] },
      cardBg: 'rgba(255, 255, 255, 0.92)',
      cardBorder: 'rgba(255, 255, 255, 0.85)',
      cardShadow: 'rgba(131, 66, 98, 0.16)',
      textPrimary: '#1E1B2E',
      textSecondary: '#645D76',
      textMuted: '#8B849E',
      accent: '#D9468F',
      quoteBg: 'rgba(248, 245, 252, 0.9)',
      quoteBorder: 'rgba(139, 92, 146, 0.16)',
      divider: 'rgba(139, 92, 146, 0.12)',
      qrBg: '#FFFFFF',
      qrFg: '#1E1B2E',
      badgeText: '#FFFFFF',
      watermarkColor: 'rgba(30, 27, 46, 0.36)',
      isDark: false,
      fontFamily: '-apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Segoe UI", Roboto, sans-serif'
    },
    {
      id: 'sage-gradient',
      name: '青岚渐变',
      category: '渐变',
      swatch: ['#C7F2E3', '#CFE8FC'],
      outerBg: { type: 'linear', angle: 135, stops: ['#CBEFE1', '#D6F0FA', '#D9E5FA'] },
      cardBg: 'rgba(255, 255, 255, 0.93)',
      cardBorder: 'rgba(255, 255, 255, 0.88)',
      cardShadow: 'rgba(15, 82, 87, 0.12)',
      textPrimary: '#0F2526',
      textSecondary: '#4B6668',
      textMuted: '#759092',
      accent: '#0D9488',
      quoteBg: 'rgba(240, 250, 248, 0.92)',
      quoteBorder: 'rgba(13, 148, 136, 0.16)',
      divider: 'rgba(15, 82, 87, 0.1)',
      qrBg: '#FFFFFF',
      qrFg: '#0F2526',
      badgeText: '#FFFFFF',
      watermarkColor: 'rgba(15, 37, 38, 0.36)',
      isDark: false,
      fontFamily: '-apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Segoe UI", Roboto, sans-serif'
    },
    {
      id: 'warm-editorial',
      name: '暖纸书摘',
      category: '质感',
      swatch: ['#EAE2D3', '#FAF7F0'],
      outerBg: { type: 'solid', color: '#E8E0D2' },
      cardBg: '#FBF8F2',
      cardBorder: 'rgba(68, 56, 42, 0.12)',
      cardShadow: 'rgba(68, 56, 42, 0.1)',
      textPrimary: '#1F1B16',
      textSecondary: '#6B5E4F',
      textMuted: '#948675',
      accent: '#B45309',
      quoteBg: '#F3EDE2',
      quoteBorder: 'rgba(120, 98, 72, 0.18)',
      divider: 'rgba(120, 98, 72, 0.14)',
      qrBg: '#FFFFFF',
      qrFg: '#1F1B16',
      badgeText: '#FFFFFF',
      watermarkColor: 'rgba(68, 56, 42, 0.38)',
      isDark: false,
      fontFamily: '"Songti SC", "Noto Serif SC", Georgia, "PingFang SC", serif'
    }
  ];

  // Seamless fallback mapping for users upgrading from v1.0.0 removed presets
  const LEGACY_PRESET_FALLBACK = Object.freeze({
    'deep-dark': 'x-native-dark',
    'twilight-gradient': 'x-native-dark',
    'minimal-light': 'dawn-gradient',
    'x-native-light': 'dawn-gradient'
  });

  const PRESET_MAP = Object.create(null);
  for (const preset of PRESETS) {
    PRESET_MAP[preset.id] = preset;
  }

  const DEFAULT_SETTINGS = Object.freeze({
    language: 'auto',           // 'auto' | 'en' | 'zh_CN' | 'zh_TW' | 'ja' | 'ko' | 'es' | 'fr'
    presetId: 'dawn-gradient',
    showAvatar: true,
    showVerified: true,
    showMedia: true,
    showQuote: true,
    showTime: true,
    showMetrics: true,
    showQrCode: true,
    showBrandMark: true,
    showWatermark: true,        // Subtle "XShareCard" footer watermark, enabled by default
    aspectRatio: 'auto',        // 'auto' | '3:4' | '1:1' | '16:9'
    fontSize: 'md',             // 'sm' | 'md' | 'lg'
    paddingSize: 'md',          // 'sm' | 'md' | 'lg'
    exportScale: 2,             // 2 | 3
    clickAction: 'download',    // 'download' | 'copy' | 'both'
    copyToClipboard: false      // Legacy compatibility flag
  });

  const VALID_LANGUAGES = new Set(['auto', 'en', 'zh_CN', 'zh_TW', 'ja', 'ko', 'es', 'fr']);
  const VALID_FONT_SIZES = new Set(['sm', 'md', 'lg']);
  const VALID_PADDING_SIZES = new Set(['sm', 'md', 'lg']);
  const VALID_SCALES = new Set([2, 3]);
  const VALID_ASPECT_RATIOS = new Set(['auto', '3:4', '1:1', '16:9']);
  const VALID_CLICK_ACTIONS = new Set(['download', 'copy', 'both']);

  function sanitizeSettings(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};

    // Migrate legacy v1.0.0 copyToClipboard boolean seamlessly if clickAction is absent
    let clickAction = DEFAULT_SETTINGS.clickAction;
    if (VALID_CLICK_ACTIONS.has(src.clickAction)) {
      clickAction = src.clickAction;
    } else if (src.copyToClipboard === true) {
      clickAction = 'both';
    }

    const resolvedPresetId = typeof src.presetId === 'string' && PRESET_MAP[src.presetId]
      ? src.presetId
      : (typeof src.presetId === 'string' && Object.prototype.hasOwnProperty.call(LEGACY_PRESET_FALLBACK, src.presetId)
        ? LEGACY_PRESET_FALLBACK[src.presetId]
        : DEFAULT_SETTINGS.presetId);

    return {
      language: VALID_LANGUAGES.has(src.language) ? src.language : DEFAULT_SETTINGS.language,
      presetId: resolvedPresetId,
      showAvatar: typeof src.showAvatar === 'boolean' ? src.showAvatar : DEFAULT_SETTINGS.showAvatar,
      showVerified: typeof src.showVerified === 'boolean' ? src.showVerified : DEFAULT_SETTINGS.showVerified,
      showMedia: typeof src.showMedia === 'boolean' ? src.showMedia : DEFAULT_SETTINGS.showMedia,
      showQuote: typeof src.showQuote === 'boolean' ? src.showQuote : DEFAULT_SETTINGS.showQuote,
      showTime: typeof src.showTime === 'boolean' ? src.showTime : DEFAULT_SETTINGS.showTime,
      showMetrics: typeof src.showMetrics === 'boolean' ? src.showMetrics : DEFAULT_SETTINGS.showMetrics,
      showQrCode: typeof src.showQrCode === 'boolean' ? src.showQrCode : DEFAULT_SETTINGS.showQrCode,
      showBrandMark: typeof src.showBrandMark === 'boolean' ? src.showBrandMark : DEFAULT_SETTINGS.showBrandMark,
      showWatermark: typeof src.showWatermark === 'boolean' ? src.showWatermark : DEFAULT_SETTINGS.showWatermark,
      aspectRatio: VALID_ASPECT_RATIOS.has(src.aspectRatio) ? src.aspectRatio : DEFAULT_SETTINGS.aspectRatio,
      fontSize: VALID_FONT_SIZES.has(src.fontSize) ? src.fontSize : DEFAULT_SETTINGS.fontSize,
      paddingSize: VALID_PADDING_SIZES.has(src.paddingSize) ? src.paddingSize : DEFAULT_SETTINGS.paddingSize,
      exportScale: VALID_SCALES.has(src.exportScale) ? src.exportScale : DEFAULT_SETTINGS.exportScale,
      clickAction,
      copyToClipboard: clickAction === 'both'
    };
  }

  function getPreset(presetId) {
    return PRESET_MAP[presetId] || PRESETS[0];
  }

  function sanitizeFilenameSegment(input, fallback) {
    const cleaned = String(input || '')
      .replace(/[^a-zA-Z0-9_-]/g, '')
      .slice(0, 40);
    return cleaned || fallback;
  }

  const api = {
    PRESETS,
    DEFAULT_SETTINGS,
    getPreset,
    sanitizeSettings,
    sanitizeFilenameSegment
  };

  root.XShareCardPresets = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
