/**
 * XShareCard - High-DPI Canvas 2D Card Rendering Engine.
 * Shared between content script (PNG export) and popup (live preview).
 * Zero external dependencies; two-pass exact measurement + crisp Retina rendering.
 */
(function (root) {
  'use strict';

  const CARD_LOGICAL_WIDTH = 640;

  const PADDING_MAP = {
    sm: { outer: 24, cardX: 28, cardY: 26 },
    md: { outer: 42, cardX: 34, cardY: 32 },
    lg: { outer: 60, cardX: 38, cardY: 36 }
  };

  const FONT_SIZE_MAP = {
    sm: { body: 16, lineHeight: 26, quote: 14.5, quoteLineHeight: 22.5 },
    md: { body: 18, lineHeight: 29.5, quote: 15.5, quoteLineHeight: 24 },
    lg: { body: 20, lineHeight: 33, quote: 17, quoteLineHeight: 26.5 }
  };

  // Tokenize tweet text into styled runs: plain text vs accent highlights (@mention, #tag, $tag, URL)
  const TOKEN_REGEX = /(https?:\/\/[^\s]+|(?<![\w/])@[A-Za-z0-9_]{1,30}|(?<![\w/])#[\p{L}\p{N}_]+|(?<![\w/])\$[A-Za-z]{1,10}\b)/gu;

  function tokenizeParagraph(paragraph) {
    const runs = [];
    let lastIndex = 0;
    TOKEN_REGEX.lastIndex = 0;
    let match;
    while ((match = TOKEN_REGEX.exec(paragraph)) !== null) {
      if (match.index > lastIndex) {
        runs.push({ text: paragraph.slice(lastIndex, match.index), accent: false });
      }
      runs.push({ text: match[0], accent: true });
      lastIndex = match.index + match[0].length;
    }
    if (lastIndex < paragraph.length) {
      runs.push({ text: paragraph.slice(lastIndex), accent: false });
    }
    return runs;
  }

  function splitGraphemes(str) {
    if (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function') {
      const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
      const out = [];
      for (const seg of segmenter.segment(str)) {
        out.push(seg.segment);
      }
      return out;
    }
    return Array.from(str);
  }

  function isLatinWordChar(ch) {
    return /^[A-Za-z0-9_@#$/.:?&=%+-]$/.test(ch);
  }

  /**
   * Splits runs into atomic wrapping units:
   * - Spaces stay attachable
   * - Latin words stay together unless wider than maxWidth (then break by grapheme)
   * - CJK characters and emojis break cleanly at grapheme boundaries
   */
  function splitRunsToAtoms(runs) {
    const atoms = [];
    for (const run of runs) {
      const graphemes = splitGraphemes(run.text);
      let buf = '';
      const flush = () => {
        if (buf) {
          atoms.push({ text: buf, accent: run.accent });
          buf = '';
        }
      };

      for (let i = 0; i < graphemes.length; i++) {
        const g = graphemes[i];
        if (g === ' ' || g === '\t') {
          flush();
          atoms.push({ text: ' ', accent: false, isSpace: true });
        } else if (isLatinWordChar(g)) {
          buf += g;
        } else {
          flush();
          atoms.push({ text: g, accent: run.accent });
        }
      }
      flush();
    }
    return atoms;
  }

  /**
   * Wraps multi-paragraph tweet text into styled lines measured with the active canvas font.
   * Each line is an array of { text, accent, width }.
   */
  function wrapRichText(ctx, text, maxWidth, fontStr) {
    if (!text) return [];
    ctx.save();
    ctx.font = fontStr;

    const lines = [];
    const paragraphs = String(text).split('\n');

    for (let pIdx = 0; pIdx < paragraphs.length; pIdx++) {
      const para = paragraphs[pIdx];
      if (!para.trim()) {
        // Preserve intentional blank line (avoid leading/trailing empty lines)
        if (pIdx > 0 && pIdx < paragraphs.length - 1) {
          lines.push([]);
        }
        continue;
      }

      const runs = tokenizeParagraph(para);
      const atoms = splitRunsToAtoms(runs);

      let currentLine = [];
      let currentWidth = 0;

      const pushCurrentLine = () => {
        // Trim trailing space
        while (currentLine.length > 0 && currentLine[currentLine.length - 1].isSpace) {
          currentLine.pop();
        }
        lines.push(currentLine);
        currentLine = [];
        currentWidth = 0;
      };

      for (const atom of atoms) {
        if (atom.isSpace && currentLine.length === 0) {
          continue; // Don't start wrapped line with whitespace
        }
        const atomWidth = ctx.measureText(atom.text).width;

        if (currentWidth + atomWidth <= maxWidth) {
          currentLine.push({ text: atom.text, accent: atom.accent, isSpace: atom.isSpace, width: atomWidth });
          currentWidth += atomWidth;
        } else if (atomWidth <= maxWidth) {
          if (currentLine.length > 0) {
            pushCurrentLine();
          }
          if (!atom.isSpace) {
            currentLine.push({ text: atom.text, accent: atom.accent, isSpace: false, width: atomWidth });
            currentWidth = atomWidth;
          }
        } else {
          // Single long token (e.g. long URL) exceeds maxWidth -> break by grapheme
          const chars = splitGraphemes(atom.text);
          for (const ch of chars) {
            const cw = ctx.measureText(ch).width;
            if (currentWidth + cw > maxWidth && currentLine.length > 0) {
              pushCurrentLine();
            }
            currentLine.push({ text: ch, accent: atom.accent, isSpace: false, width: cw });
            currentWidth += cw;
          }
        }
      }

      if (currentLine.length > 0) {
        pushCurrentLine();
      }
    }

    ctx.restore();
    return lines;
  }

  function truncateSingleLine(ctx, text, maxWidth) {
    const str = String(text || '');
    if (ctx.measureText(str).width <= maxWidth) return str;
    const chars = splitGraphemes(str);
    const ellipsis = '…';
    const ellW = ctx.measureText(ellipsis).width;
    let out = '';
    for (const ch of chars) {
      if (ctx.measureText(out + ch).width + ellW > maxWidth) break;
      out += ch;
    }
    return out + ellipsis;
  }

  function roundedRectPath(ctx, x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }

  function drawImageCover(ctx, img, dx, dy, dw, dh) {
    const iw = img.naturalWidth || img.width || 1;
    const ih = img.naturalHeight || img.height || 1;
    const scale = Math.max(dw / iw, dh / ih);
    const sw = dw / scale;
    const sh = dh / scale;
    const sx = (iw - sw) / 2;
    const sy = (ih - sh) / 2;
    ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
  }

  function computeMediaBlockHeight(mediaItems, imageMap, width, isQuote) {
    if (!mediaItems || mediaItems.length === 0) return 0;
    const count = mediaItems.length;
    if (count === 1) {
      const loaded = imageMap.get(mediaItems[0].url);
      if (loaded && loaded.naturalWidth && loaded.naturalHeight) {
        const ratio = loaded.naturalHeight / loaded.naturalWidth;
        const maxRatio = isQuote ? 0.65 : 1.32;
        const minRatio = 0.45;
        return Math.round(width * Math.min(maxRatio, Math.max(minRatio, ratio)));
      }
      return Math.round(width * (isQuote ? 0.56 : 0.62));
    }
    if (count === 2) {
      return Math.round(width * (isQuote ? 0.44 : 0.56));
    }
    if (count === 3) {
      return Math.round(width * 0.62);
    }
    return Math.round(width * 0.64);
  }

  function drawOuterBackground(ctx, width, height, preset) {
    const bg = preset.outerBg;
    if (bg.type === 'linear') {
      const rad = ((bg.angle || 135) - 90) * (Math.PI / 180);
      const cx = width / 2;
      const cy = height / 2;
      const halfDiag = Math.hypot(width, height) / 2;
      const x0 = cx - Math.cos(rad) * halfDiag;
      const y0 = cy - Math.sin(rad) * halfDiag;
      const x1 = cx + Math.cos(rad) * halfDiag;
      const y1 = cy + Math.sin(rad) * halfDiag;
      const grad = ctx.createLinearGradient(x0, y0, x1, y1);
      const stops = bg.stops;
      stops.forEach((col, i) => {
        grad.addColorStop(i / Math.max(1, stops.length - 1), col);
      });
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);

      // Subtle top-left ambient highlight for organic depth
      const glow = ctx.createRadialGradient(width * 0.18, height * 0.12, 10, width * 0.18, height * 0.12, Math.max(width, height) * 0.72);
      glow.addColorStop(0, preset.isDark ? 'rgba(56, 189, 248, 0.12)' : 'rgba(255, 255, 255, 0.32)');
      glow.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, width, height);
    } else {
      ctx.fillStyle = bg.color;
      ctx.fillRect(0, 0, width, height);
    }
  }

  function drawXLogo(ctx, x, y, size, color) {
    ctx.save();
    ctx.translate(x, y);
    const scale = size / 24;
    ctx.scale(scale, scale);
    ctx.fillStyle = color;
    const p = new Path2D('M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z');
    ctx.fill(p);
    ctx.restore();
  }

  function drawVerifiedBadge(ctx, cx, cy, size, type) {
    if (!type) return;
    ctx.save();
    const color = type === 'gold' ? '#E2B719' : type === 'gray' ? '#829AAB' : '#1D9BF0';
    const r = size / 2;

    ctx.fillStyle = color;
    if (type === 'gold') {
      // Rounded square for organization/business gold badge
      roundedRectPath(ctx, cx - r, cy - r, size, size, size * 0.24);
      ctx.fill();
    } else {
      // Scalloped rosette circle
      ctx.beginPath();
      const spikes = 8;
      for (let i = 0; i < spikes * 2; i++) {
        const rad = i % 2 === 0 ? r * 1.04 : r * 0.84;
        const ang = (i * Math.PI) / spikes - Math.PI / 2;
        const px = cx + Math.cos(ang) * rad;
        const py = cy + Math.sin(ang) * rad;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
    }

    // Checkmark
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = Math.max(1.5, size * 0.13);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.36, cy + r * 0.02);
    ctx.lineTo(cx - r * 0.08, cy + r * 0.3);
    ctx.lineTo(cx + r * 0.4, cy - r * 0.26);
    ctx.stroke();
    ctx.restore();
  }

  function drawAvatar(ctx, x, y, size, img, displayName, preset) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(x + size / 2, y + size / 2, size / 2, 0, Math.PI * 2);
    ctx.closePath();
    ctx.clip();

    if (img) {
      drawImageCover(ctx, img, x, y, size, size);
    } else {
      // Clean monogram fallback
      ctx.fillStyle = preset.accent;
      ctx.fillRect(x, y, size, size);
      const initial = (splitGraphemes(String(displayName || 'X').trim())[0] || 'X').toUpperCase();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `600 ${Math.round(size * 0.44)}px ${preset.fontFamily}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(initial, x + size / 2, y + size / 2 + 1);
    }
    ctx.restore();

    // Subtle hairline ring around avatar
    ctx.save();
    ctx.beginPath();
    ctx.arc(x + size / 2, y + size / 2, size / 2 - 0.5, 0, Math.PI * 2);
    ctx.strokeStyle = preset.isDark ? 'rgba(255,255,255,0.14)' : 'rgba(15,23,42,0.08)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  }

  function drawMediaGrid(ctx, mediaItems, imageMap, x, y, width, height, radius, preset) {
    if (!mediaItems || mediaItems.length === 0) return;
    const count = mediaItems.length;
    const gap = 5;

    ctx.save();
    roundedRectPath(ctx, x, y, width, height, radius);
    ctx.clip();

    // Placeholder backdrop while/if an image is missing
    ctx.fillStyle = preset.quoteBg;
    ctx.fillRect(x, y, width, height);

    const rects = [];
    if (count === 1) {
      rects.push({ x, y, w: width, h: height, item: mediaItems[0] });
    } else if (count === 2) {
      const halfW = (width - gap) / 2;
      rects.push({ x, y, w: halfW, h: height, item: mediaItems[0] });
      rects.push({ x: x + halfW + gap, y, w: halfW, h: height, item: mediaItems[1] });
    } else if (count === 3) {
      const halfW = (width - gap) / 2;
      const halfH = (height - gap) / 2;
      rects.push({ x, y, w: halfW, h: height, item: mediaItems[0] });
      rects.push({ x: x + halfW + gap, y, w: halfW, h: halfH, item: mediaItems[1] });
      rects.push({ x: x + halfW + gap, y: y + halfH + gap, w: halfW, h: halfH, item: mediaItems[2] });
    } else {
      const halfW = (width - gap) / 2;
      const halfH = (height - gap) / 2;
      rects.push({ x, y, w: halfW, h: halfH, item: mediaItems[0] });
      rects.push({ x: x + halfW + gap, y, w: halfW, h: halfH, item: mediaItems[1] });
      rects.push({ x, y: y + halfH + gap, w: halfW, h: halfH, item: mediaItems[2] });
      rects.push({ x: x + halfW + gap, y: y + halfH + gap, w: halfW, h: halfH, item: mediaItems[3] });
    }

    for (const r of rects) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(r.x, r.y, r.w, r.h);
      ctx.clip();

      const img = imageMap.get(r.item.url);
      if (img) {
        drawImageCover(ctx, img, r.x, r.y, r.w, r.h);
      } else {
        ctx.fillStyle = preset.quoteBg;
        ctx.fillRect(r.x, r.y, r.w, r.h);
      }

      // Overlay for video / GIF items
      if (r.item.type === 'video' || r.item.type === 'gif') {
        const cx = r.x + r.w / 2;
        const cy = r.y + r.h / 2;
        if (r.item.type === 'video') {
          ctx.fillStyle = 'rgba(15, 20, 25, 0.62)';
          ctx.beginPath();
          ctx.arc(cx, cy, 24, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = 'rgba(255,255,255,0.85)';
          ctx.lineWidth = 2;
          ctx.stroke();

          ctx.fillStyle = '#FFFFFF';
          ctx.beginPath();
          ctx.moveTo(cx - 6, cy - 9);
          ctx.lineTo(cx + 11, cy);
          ctx.lineTo(cx - 6, cy + 9);
          ctx.closePath();
          ctx.fill();
        }
        // Subtle pill in bottom-left
        const label = r.item.type === 'gif' ? 'GIF' : 'VIDEO';
        ctx.font = `700 11px ${preset.fontFamily}`;
        const pillW = ctx.measureText(label).width + 14;
        const pillH = 21;
        const px = r.x + 10;
        const py = r.y + r.h - pillH - 10;
        roundedRectPath(ctx, px, py, pillW, pillH, 5);
        ctx.fillStyle = 'rgba(15, 20, 25, 0.72)';
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, px + 7, py + pillH / 2 + 0.5);
      }

      ctx.restore();
    }

    ctx.restore();

    // Subtle outer border around media container
    ctx.save();
    roundedRectPath(ctx, x + 0.5, y + 0.5, width - 1, height - 1, radius);
    ctx.strokeStyle = preset.divider;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  }

  function drawRichLines(ctx, lines, x, startY, lineHeight, fontStr, preset) {
    ctx.save();
    ctx.font = fontStr;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';

    let y = startY;
    for (const line of lines) {
      let curX = x;
      for (const seg of line) {
        ctx.fillStyle = seg.accent ? preset.accent : preset.textPrimary;
        ctx.fillText(seg.text, curX, y);
        curX += seg.width;
      }
      y += lineHeight;
    }
    ctx.restore();
  }

  function drawMetricIcon(ctx, kind, x, y, size, color) {
    ctx.save();
    ctx.translate(x, y);
    const s = size / 24;
    ctx.scale(s, s);
    ctx.fillStyle = color;

    let d = '';
    if (kind === 'reply') {
      d = 'M1.751 10c0-4.42 3.584-8 8.005-8h4.366c4.49 0 8.129 3.64 8.129 8.13 0 2.96-1.607 5.68-4.196 7.11l-8.054 4.46v-3.69h-.067c-4.49.1-8.183-3.51-8.183-8.01zm8.005-6c-3.317 0-6.005 2.69-6.005 6 0 3.37 2.77 6.08 6.138 6.01l.351-.01h1.761v2.3l5.087-2.81c1.951-1.08 3.163-3.13 3.163-5.36 0-3.39-2.744-6.13-6.129-6.13H9.756z';
    } else if (kind === 'repost') {
      d = 'M4.5 3.88l4.432 4.14-1.364 1.46L5.5 7.55V16c0 1.1.896 2 2 2H13v2H7.5c-2.209 0-4-1.79-4-4V7.55L1.432 9.48.068 8.02 4.5 3.88zM16.5 6H11V4h5.5c2.209 0 4 1.79 4 4v8.45l2.068-1.93 1.364 1.46-4.432 4.14-4.432-4.14 1.364-1.46 2.068 1.93V8c0-1.1-.896-2-2-2z';
    } else if (kind === 'like') {
      d = 'M16.697 5.5c-1.222-.06-2.679.51-3.89 2.16l-.805 1.09-.806-1.09C9.984 6.01 8.526 5.44 7.304 5.5c-1.243.07-2.349.78-2.91 1.91-.552 1.12-.633 2.78.479 4.82 1.074 1.97 3.257 4.27 7.129 6.61 3.87-2.34 6.052-4.64 7.126-6.61 1.111-2.04 1.03-3.7.477-4.82-.561-1.13-1.666-1.84-2.908-1.91zm4.187 7.69c-1.351 2.48-4.001 5.12-8.379 7.67l-.503.3-.504-.3c-4.379-2.55-7.029-5.19-8.382-7.67-1.36-2.5-1.41-4.86-.514-6.67.887-1.79 2.647-2.91 4.601-3.01 1.651-.09 3.368.56 4.798 2.01 1.429-1.45 3.146-2.1 4.796-2.01 1.954.1 3.714 1.22 4.601 3.01.896 1.81.846 4.17-.514 6.67z';
    } else if (kind === 'views') {
      d = 'M8.75 21V3h2v18h-2zM18 21V8.5h2V21h-2zM4 21l.004-10h2L6 21H4zm9.248 0v-7h2v7h-2z';
    }
    if (d) {
      ctx.fill(new Path2D(d));
    }
    ctx.restore();
  }

  function drawQrCode(ctx, qrMatrix, x, y, boxSize, preset) {
    if (!qrMatrix) return;
    ctx.save();

    // Clean rounded white container with quiet zone
    roundedRectPath(ctx, x, y, boxSize, boxSize, 10);
    ctx.fillStyle = preset.qrBg;
    ctx.fill();
    ctx.strokeStyle = preset.isDark ? 'rgba(255,255,255,0.16)' : 'rgba(15,23,42,0.08)';
    ctx.lineWidth = 1;
    ctx.stroke();

    const quietPad = 6;
    const innerSize = boxSize - quietPad * 2;
    const cell = innerSize / qrMatrix.size;

    ctx.fillStyle = preset.qrFg;
    for (let r = 0; r < qrMatrix.size; r++) {
      for (let c = 0; c < qrMatrix.size; c++) {
        if (qrMatrix.modules[r][c]) {
          // Slight +0.15 overlap prevents subpixel hairlines between adjacent dark modules
          ctx.fillRect(
            x + quietPad + c * cell,
            y + quietPad + r * cell,
            cell + 0.15,
            cell + 0.15
          );
        }
      }
    }
    ctx.restore();
  }

  /**
   * Renders a tweet into a target HTMLCanvasElement (or creates a new offscreen canvas).
   * @param {Object} tweet - Extracted tweet data
   * @param {Object} rawSettings - User settings
   * @param {Map<string, HTMLImageElement|ImageBitmap>} imageMap - Preloaded images keyed by URL
   * @param {HTMLCanvasElement} [targetCanvas] - Optional existing canvas (used in Popup live preview)
   * @returns {HTMLCanvasElement}
   */
  function renderToCanvas(tweet, rawSettings, imageMap, targetCanvas) {
    const presetsApi = root.XShareCardPresets;
    const qrApi = root.XShareCardQR;
    const settings = presetsApi.sanitizeSettings(rawSettings);
    const preset = presetsApi.getPreset(settings.presetId);
    const pad = PADDING_MAP[settings.paddingSize] || PADDING_MAP.md;
    const fontCfg = FONT_SIZE_MAP[settings.fontSize] || FONT_SIZE_MAP.md;
    const scale = targetCanvas ? Math.min(2, settings.exportScale) : settings.exportScale;
    const images = imageMap instanceof Map ? imageMap : new Map();

    const canvas = targetCanvas || document.createElement('canvas');
    const measureCtx = canvas.getContext('2d');

    const outerWidth = CARD_LOGICAL_WIDTH;
    const cardWidth = outerWidth - pad.outer * 2;
    const contentWidth = cardWidth - pad.cardX * 2;

    const bodyFont = `400 ${fontCfg.body}px ${preset.fontFamily}`;
    const quoteFont = `400 ${fontCfg.quote}px ${preset.fontFamily}`;

    // ---------- PASS 1: EXACT LAYOUT MEASUREMENT ----------
    let cursorY = pad.cardY;

    // 1. Header
    const avatarSize = 46;
    const headerHeight = settings.showAvatar ? avatarSize : 42;
    cursorY += headerHeight;

    // 2. Main tweet body text
    const bodyLines = tweet.text ? wrapRichText(measureCtx, tweet.text, contentWidth, bodyFont) : [];
    const bodyTopGap = bodyLines.length > 0 ? 18 : 0;
    const bodyHeight = bodyLines.length * fontCfg.lineHeight;
    const bodyStartY = cursorY + bodyTopGap;
    cursorY = bodyStartY + bodyHeight;

    // 3. Main media grid
    const visibleMedia = settings.showMedia && Array.isArray(tweet.media) ? tweet.media.slice(0, 4) : [];
    const mediaTopGap = visibleMedia.length > 0 ? 16 : 0;
    const mediaHeight = computeMediaBlockHeight(visibleMedia, images, contentWidth, false);
    const mediaStartY = cursorY + mediaTopGap;
    cursorY = mediaStartY + mediaHeight;

    // 4. Link preview card (only when no main media)
    const showLinkCard = settings.showMedia && visibleMedia.length === 0 && tweet.linkCard && (tweet.linkCard.title || tweet.linkCard.domain);
    let linkCardStartY = cursorY;
    let linkCardHeight = 0;
    let linkCardImgH = 0;
    let linkCardTitleLines = [];
    if (showLinkCard) {
      linkCardStartY = cursorY + 16;
      const hasThumb = Boolean(tweet.linkCard.imageUrl && images.get(tweet.linkCard.imageUrl));
      linkCardImgH = hasThumb ? Math.round(contentWidth * 0.48) : 0;
      linkCardTitleLines = wrapRichText(
        measureCtx,
        tweet.linkCard.title,
        contentWidth - 28,
        `600 15px ${preset.fontFamily}`
      ).slice(0, 2);
      linkCardHeight = linkCardImgH + 22 + (tweet.linkCard.domain ? 20 : 0) + linkCardTitleLines.length * 22;
      cursorY = linkCardStartY + linkCardHeight;
    }

    // 5. Quote tweet card
    const showQuote = settings.showQuote && tweet.quote && (tweet.quote.text || (tweet.quote.media && tweet.quote.media.length > 0));
    let quoteStartY = cursorY;
    let quoteBoxHeight = 0;
    let quoteLines = [];
    let quoteMediaH = 0;
    const quotePadX = 16;
    const quotePadY = 14;
    const quoteInnerW = contentWidth - quotePadX * 2;
    if (showQuote) {
      quoteStartY = cursorY + 16;
      quoteLines = tweet.quote.text ? wrapRichText(measureCtx, tweet.quote.text, quoteInnerW, quoteFont) : [];
      const qMedia = settings.showMedia && Array.isArray(tweet.quote.media) ? tweet.quote.media.slice(0, 2) : [];
      quoteMediaH = computeMediaBlockHeight(qMedia, images, quoteInnerW, true);

      let qInnerH = 24; // quote author row
      if (quoteLines.length > 0) {
        qInnerH += 10 + quoteLines.length * fontCfg.quoteLineHeight;
      }
      if (quoteMediaH > 0) {
        qInnerH += 12 + quoteMediaH;
      }
      quoteBoxHeight = quotePadY * 2 + qInnerH;
      cursorY = quoteStartY + quoteBoxHeight;
    }

    // 6. Footer (time, metrics, QR code)
    const qrMatrix = settings.showQrCode && tweet.permalink && qrApi ? qrApi.encode(tweet.permalink) : null;
    const hasTime = settings.showTime && Boolean(tweet.formattedTime);
    const hasMetrics = settings.showMetrics && Boolean(tweet.metrics);
    const hasQr = Boolean(qrMatrix);
    const hasFooter = hasTime || hasMetrics || hasQr;

    let footerDividerY = cursorY;
    let footerStartY = cursorY;
    let footerHeight = 0;
    const qrBoxSize = 68;

    if (hasFooter) {
      footerDividerY = cursorY + 20;
      footerStartY = footerDividerY + 16;
      const leftH = (hasTime ? 20 : 0) + (hasTime && hasMetrics ? 10 : 0) + (hasMetrics ? 20 : 0);
      const rightH = hasQr ? qrBoxSize : 0;
      footerHeight = Math.max(leftH, rightH);
      cursorY = footerStartY + footerHeight;
    }

    const cardHeight = cursorY + pad.cardY;
    const outerHeight = cardHeight + pad.outer * 2;

    // ---------- PASS 2: HIGH-DPI PAINT ----------
    canvas.width = Math.round(outerWidth * scale);
    canvas.height = Math.round(outerHeight * scale);
    canvas.style.width = outerWidth + 'px';
    canvas.style.height = outerHeight + 'px';

    const ctx = canvas.getContext('2d');
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    // 1. Outer background
    drawOuterBackground(ctx, outerWidth, outerHeight, preset);

    // 2. Card container with diffused shadow
    const cardX = pad.outer;
    const cardY = pad.outer;
    const cardRadius = preset.isNativeStyle ? 16 : 22;

    ctx.save();
    ctx.shadowColor = preset.cardShadow;
    ctx.shadowBlur = preset.isNativeStyle ? 20 : 38;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = preset.isNativeStyle ? 6 : 14;
    roundedRectPath(ctx, cardX, cardY, cardWidth, cardHeight, cardRadius);
    ctx.fillStyle = preset.cardBg;
    ctx.fill();
    ctx.restore();

    // Crisp card border
    ctx.save();
    roundedRectPath(ctx, cardX + 0.5, cardY + 0.5, cardWidth - 1, cardHeight - 1, cardRadius);
    ctx.strokeStyle = preset.cardBorder;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();

    const contentX = cardX + pad.cardX;

    // 3. Header (Avatar, Author, Verified Badge, X Mark)
    const headerY = cardY + pad.cardY;
    let textLeftX = contentX;
    if (settings.showAvatar) {
      const avatarImg = tweet.author.avatarUrl ? images.get(tweet.author.avatarUrl) : null;
      drawAvatar(ctx, contentX, headerY, avatarSize, avatarImg, tweet.author.displayName, preset);
      textLeftX = contentX + avatarSize + 13;
    }

    const brandReserve = settings.showBrandMark ? 32 : 0;
    const badgeReserve = settings.showVerified && tweet.author.verified ? 24 : 0;
    const maxNameWidth = contentX + contentWidth - brandReserve - badgeReserve - textLeftX;

    ctx.save();
    ctx.font = `700 16.5px ${preset.fontFamily}`;
    ctx.fillStyle = preset.textPrimary;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    const displayName = truncateSingleLine(ctx, tweet.author.displayName, Math.max(80, maxNameWidth));
    const nameY = headerY + (settings.showAvatar ? 3 : 0);
    ctx.fillText(displayName, textLeftX, nameY);

    if (settings.showVerified && tweet.author.verified) {
      const nameW = ctx.measureText(displayName).width;
      drawVerifiedBadge(ctx, textLeftX + nameW + 11, nameY + 9.5, 16, tweet.author.verified);
    }

    ctx.font = `400 14px ${preset.fontFamily}`;
    ctx.fillStyle = preset.textSecondary;
    const handleStr = truncateSingleLine(ctx, tweet.author.handle, Math.max(80, contentX + contentWidth - brandReserve - textLeftX));
    ctx.fillText(handleStr, textLeftX, nameY + 23);
    ctx.restore();

    if (settings.showBrandMark) {
      drawXLogo(ctx, contentX + contentWidth - 20, headerY + 4, 20, preset.isDark ? 'rgba(255,255,255,0.72)' : 'rgba(15,23,42,0.75)');
    }

    // 4. Body Text
    if (bodyLines.length > 0) {
      drawRichLines(ctx, bodyLines, contentX, cardY + bodyStartY, fontCfg.lineHeight, bodyFont, preset);
    }

    // 5. Media Grid
    if (visibleMedia.length > 0) {
      drawMediaGrid(ctx, visibleMedia, images, contentX, cardY + mediaStartY, contentWidth, mediaHeight, 14, preset);
    }

    // 6. Link Preview Card
    if (showLinkCard) {
      const lx = contentX;
      const ly = cardY + linkCardStartY;
      ctx.save();
      roundedRectPath(ctx, lx, ly, contentWidth, linkCardHeight, 14);
      ctx.fillStyle = preset.quoteBg;
      ctx.fill();
      ctx.clip();

      if (linkCardImgH > 0) {
        const lImg = images.get(tweet.linkCard.imageUrl);
        if (lImg) {
          drawImageCover(ctx, lImg, lx, ly, contentWidth, linkCardImgH);
        }
      }

      let ty = ly + linkCardImgH + 11;
      if (tweet.linkCard.domain) {
        ctx.font = `400 12.5px ${preset.fontFamily}`;
        ctx.fillStyle = preset.textMuted;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(truncateSingleLine(ctx, tweet.linkCard.domain, contentWidth - 28), lx + 14, ty);
        ty += 19;
      }
      if (linkCardTitleLines.length > 0) {
        drawRichLines(ctx, linkCardTitleLines, lx + 14, ty, 22, `600 15px ${preset.fontFamily}`, preset);
      }
      ctx.restore();

      ctx.save();
      roundedRectPath(ctx, lx + 0.5, ly + 0.5, contentWidth - 1, linkCardHeight - 1, 14);
      ctx.strokeStyle = preset.quoteBorder;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();
    }

    // 7. Quote Tweet Card
    if (showQuote) {
      const qx = contentX;
      const qy = cardY + quoteStartY;
      ctx.save();
      roundedRectPath(ctx, qx, qy, contentWidth, quoteBoxHeight, 14);
      ctx.fillStyle = preset.quoteBg;
      ctx.fill();
      ctx.strokeStyle = preset.quoteBorder;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();

      let qCursorY = qy + quotePadY;
      const qInnerX = qx + quotePadX;
      const qAuthor = tweet.quote.author;

      // Mini quote avatar + name + handle
      let qTextStartX = qInnerX;
      if (settings.showAvatar) {
        const qAvatarImg = qAuthor.avatarUrl ? images.get(qAuthor.avatarUrl) : null;
        drawAvatar(ctx, qInnerX, qCursorY + 1, 22, qAvatarImg, qAuthor.displayName, preset);
        qTextStartX = qInnerX + 30;
      }

      ctx.save();
      ctx.font = `700 14px ${preset.fontFamily}`;
      ctx.fillStyle = preset.textPrimary;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      const qNameMax = quoteInnerW - (qTextStartX - qInnerX) - 110;
      const qName = truncateSingleLine(ctx, qAuthor.displayName, Math.max(60, qNameMax));
      ctx.fillText(qName, qTextStartX, qCursorY + 3.5);
      let nextX = qTextStartX + ctx.measureText(qName).width + 6;

      if (settings.showVerified && qAuthor.verified) {
        drawVerifiedBadge(ctx, nextX + 5, qCursorY + 11.5, 13, qAuthor.verified);
        nextX += 18;
      }

      ctx.font = `400 13.5px ${preset.fontFamily}`;
      ctx.fillStyle = preset.textSecondary;
      const remHandleW = qInnerX + quoteInnerW - nextX;
      if (remHandleW > 40) {
        ctx.fillText(truncateSingleLine(ctx, qAuthor.handle, remHandleW), nextX, qCursorY + 4);
      }
      ctx.restore();

      qCursorY += 24;

      if (quoteLines.length > 0) {
        qCursorY += 10;
        drawRichLines(ctx, quoteLines, qInnerX, qCursorY, fontCfg.quoteLineHeight, quoteFont, preset);
        qCursorY += quoteLines.length * fontCfg.quoteLineHeight;
      }

      const qMedia = settings.showMedia && Array.isArray(tweet.quote.media) ? tweet.quote.media.slice(0, 2) : [];
      if (quoteMediaH > 0 && qMedia.length > 0) {
        qCursorY += 12;
        drawMediaGrid(ctx, qMedia, images, qInnerX, qCursorY, quoteInnerW, quoteMediaH, 10, preset);
      }
    }

    // 8. Footer (Divider + Time + Metrics + QR Code)
    if (hasFooter) {
      const divY = cardY + footerDividerY;
      ctx.save();
      ctx.strokeStyle = preset.divider;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(contentX, divY + 0.5);
      ctx.lineTo(contentX + contentWidth, divY + 0.5);
      ctx.stroke();
      ctx.restore();

      const fY = cardY + footerStartY;
      const leftBlockH = (hasTime ? 20 : 0) + (hasTime && hasMetrics ? 10 : 0) + (hasMetrics ? 20 : 0);
      let leftY = fY + Math.max(0, (footerHeight - leftBlockH) / 2);

      if (hasTime) {
        ctx.save();
        ctx.font = `500 13.5px ${preset.fontFamily}`;
        ctx.fillStyle = preset.textSecondary;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(tweet.formattedTime, contentX, leftY + 1);
        ctx.restore();
        leftY += 30;
      }

      if (hasMetrics) {
        const m = tweet.metrics;
        const metricItems = [
          { kind: 'reply', value: m.replies || '0' },
          { kind: 'repost', value: m.reposts || '0' },
          { kind: 'like', value: m.likes || '0' }
        ];
        if (m.views) {
          metricItems.push({ kind: 'views', value: m.views });
        }

        ctx.save();
        ctx.font = `500 13.5px ${preset.fontFamily}`;
        ctx.fillStyle = preset.textSecondary;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';

        let mx = contentX;
        const maxMetricsX = hasQr ? contentX + contentWidth - qrBoxSize - 16 : contentX + contentWidth;
        for (const item of metricItems) {
          const textW = ctx.measureText(item.value).width;
          if (mx + 20 + textW > maxMetricsX) break;
          drawMetricIcon(ctx, item.kind, mx, leftY + 1, 15.5, preset.textMuted);
          ctx.fillText(item.value, mx + 20, leftY + 9);
          mx += 20 + textW + 20;
        }
        ctx.restore();
      }

      if (hasQr) {
        const qrX = contentX + contentWidth - qrBoxSize;
        const qrY = fY + Math.max(0, (footerHeight - qrBoxSize) / 2);
        drawQrCode(ctx, qrMatrix, qrX, qrY, qrBoxSize, preset);
      }
    }

    return canvas;
  }

  function canvasToPngBlob(canvas) {
    return new Promise((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Failed to export PNG blob'));
      }, 'image/png');
    });
  }

  async function renderToBlob(tweet, settings, imageMap) {
    const canvas = renderToCanvas(tweet, settings, imageMap);
    return canvasToPngBlob(canvas);
  }

  const api = {
    renderToCanvas,
    renderToBlob,
    wrapRichText,
    CARD_LOGICAL_WIDTH
  };

  root.XShareCardRenderer = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
