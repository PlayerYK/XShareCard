/**
 * XShareCard - Card presets, default settings, and strict input sanitization.
 * Shared across popup and content scripts via globalThis.XShareCardPresets.
 */
(function (root) {
  'use strict';

  const PRESETS = [
    {
      id: 'minimal-light',
      name: '纯白极简',
      category: '极简',
      swatch: ['#F3F5F8', '#FFFFFF'],
      outerBg: { type: 'solid', color: '#F2F4F7' },
      cardBg: '#FFFFFF',
      cardBorder: 'rgba(15, 23, 42, 0.08)',
      cardShadow: 'rgba(15, 23, 42, 0.08)',
      textPrimary: '#0F172A',
      textSecondary: '#64748B',
      textMuted: '#94A3B8',
      accent: '#1D9BF0',
      quoteBg: '#F8FAFC',
      quoteBorder: '#E2E8F0',
      divider: '#EEF2F6',
      qrBg: '#FFFFFF',
      qrFg: '#0F172A',
      badgeText: '#FFFFFF',
      isDark: false,
      fontFamily: '-apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Segoe UI", Roboto, sans-serif'
    },
    {
      id: 'deep-dark',
      name: '深邃暗黑',
      category: '暗黑',
      swatch: ['#0B0D12', '#171A21'],
      outerBg: { type: 'linear', angle: 145, stops: ['#0A0C10', '#11151E'] },
      cardBg: '#161A23',
      cardBorder: 'rgba(255, 255, 255, 0.09)',
      cardShadow: 'rgba(0, 0, 0, 0.45)',
      textPrimary: '#F3F4F6',
      textSecondary: '#9CA3AF',
      textMuted: '#6B7280',
      accent: '#38BDF8',
      quoteBg: 'rgba(255, 255, 255, 0.04)',
      quoteBorder: 'rgba(255, 255, 255, 0.1)',
      divider: 'rgba(255, 255, 255, 0.08)',
      qrBg: '#FFFFFF',
      qrFg: '#0F172A',
      badgeText: '#FFFFFF',
      isDark: true,
      fontFamily: '-apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Segoe UI", Roboto, sans-serif'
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
      isDark: false,
      fontFamily: '-apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Segoe UI", Roboto, sans-serif'
    },
    {
      id: 'twilight-gradient',
      name: '暮蓝渐变',
      category: '渐变',
      swatch: ['#172554', '#0E7490'],
      outerBg: { type: 'linear', angle: 135, stops: ['#0F172A', '#1E3A8A', '#0E7490'] },
      cardBg: 'rgba(15, 23, 42, 0.86)',
      cardBorder: 'rgba(148, 163, 184, 0.24)',
      cardShadow: 'rgba(2, 6, 23, 0.5)',
      textPrimary: '#F8FAFC',
      textSecondary: '#94A3B8',
      textMuted: '#64748B',
      accent: '#38BDF8',
      quoteBg: 'rgba(30, 41, 59, 0.72)',
      quoteBorder: 'rgba(148, 163, 184, 0.2)',
      divider: 'rgba(148, 163, 184, 0.16)',
      qrBg: '#FFFFFF',
      qrFg: '#0F172A',
      badgeText: '#FFFFFF',
      isDark: true,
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
      isDark: false,
      fontFamily: '"Songti SC", "Noto Serif SC", Georgia, "PingFang SC", serif'
    },
    {
      id: 'x-native-light',
      name: 'X 原生亮色',
      category: '原生',
      swatch: ['#FFFFFF', '#EFF3F4'],
      outerBg: { type: 'solid', color: '#FFFFFF' },
      cardBg: '#FFFFFF',
      cardBorder: '#CFD9DE',
      cardShadow: 'rgba(15, 20, 25, 0.06)',
      textPrimary: '#0F1419',
      textSecondary: '#536471',
      textMuted: '#536471',
      accent: '#1D9BF0',
      quoteBg: '#FFFFFF',
      quoteBorder: '#CFD9DE',
      divider: '#EFF3F4',
      qrBg: '#FFFFFF',
      qrFg: '#0F1419',
      badgeText: '#FFFFFF',
      isDark: false,
      isNativeStyle: true,
      fontFamily: '-apple-system, BlinkMacSystemFont, "PingFang SC", "Segoe UI", Roboto, Helvetica, Arial, sans-serif'
    },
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
      isDark: true,
      isNativeStyle: true,
      fontFamily: '-apple-system, BlinkMacSystemFont, "PingFang SC", "Segoe UI", Roboto, Helvetica, Arial, sans-serif'
    }
  ];

  const PRESET_MAP = Object.create(null);
  for (const preset of PRESETS) {
    PRESET_MAP[preset.id] = preset;
  }

  const DEFAULT_SETTINGS = Object.freeze({
    language: 'auto',    // 'auto' | 'en' | 'zh_CN' | 'zh_TW' | 'ja' | 'ko' | 'es' | 'fr'
    presetId: 'dawn-gradient',
    showAvatar: true,
    showVerified: true,
    showMedia: true,
    showQuote: true,
    showTime: true,
    showMetrics: true,
    showQrCode: true,
    showBrandMark: true,
    fontSize: 'md',      // 'sm' | 'md' | 'lg'
    paddingSize: 'md',   // 'sm' | 'md' | 'lg'
    exportScale: 2,      // 2 | 3
    copyToClipboard: false
  });

  const VALID_LANGUAGES = new Set(['auto', 'en', 'zh_CN', 'zh_TW', 'ja', 'ko', 'es', 'fr']);
  const VALID_FONT_SIZES = new Set(['sm', 'md', 'lg']);
  const VALID_PADDING_SIZES = new Set(['sm', 'md', 'lg']);
  const VALID_SCALES = new Set([2, 3]);

  function sanitizeSettings(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    return {
      language: VALID_LANGUAGES.has(src.language) ? src.language : DEFAULT_SETTINGS.language,
      presetId: typeof src.presetId === 'string' && PRESET_MAP[src.presetId]
        ? src.presetId
        : DEFAULT_SETTINGS.presetId,
      showAvatar: typeof src.showAvatar === 'boolean' ? src.showAvatar : DEFAULT_SETTINGS.showAvatar,
      showVerified: typeof src.showVerified === 'boolean' ? src.showVerified : DEFAULT_SETTINGS.showVerified,
      showMedia: typeof src.showMedia === 'boolean' ? src.showMedia : DEFAULT_SETTINGS.showMedia,
      showQuote: typeof src.showQuote === 'boolean' ? src.showQuote : DEFAULT_SETTINGS.showQuote,
      showTime: typeof src.showTime === 'boolean' ? src.showTime : DEFAULT_SETTINGS.showTime,
      showMetrics: typeof src.showMetrics === 'boolean' ? src.showMetrics : DEFAULT_SETTINGS.showMetrics,
      showQrCode: typeof src.showQrCode === 'boolean' ? src.showQrCode : DEFAULT_SETTINGS.showQrCode,
      showBrandMark: typeof src.showBrandMark === 'boolean' ? src.showBrandMark : DEFAULT_SETTINGS.showBrandMark,
      fontSize: VALID_FONT_SIZES.has(src.fontSize) ? src.fontSize : DEFAULT_SETTINGS.fontSize,
      paddingSize: VALID_PADDING_SIZES.has(src.paddingSize) ? src.paddingSize : DEFAULT_SETTINGS.paddingSize,
      exportScale: VALID_SCALES.has(src.exportScale) ? src.exportScale : DEFAULT_SETTINGS.exportScale,
      copyToClipboard: typeof src.copyToClipboard === 'boolean' ? src.copyToClipboard : DEFAULT_SETTINGS.copyToClipboard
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
