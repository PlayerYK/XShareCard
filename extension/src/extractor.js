/**
 * XShareCard - Resilient DOM Tweet Extractor for x.com / twitter.com.
 * Uses semantic data-testid selectors rather than obfuscated CSS classes.
 * Strictly separates main tweet content from nested quote tweets.
 */
(function (root) {
  'use strict';

  const ALLOWED_IMAGE_HOSTS = new Set([
    'pbs.twimg.com',
    'abs.twimg.com',
    'abs-0.twimg.com',
    'ton.twimg.com',
    'video.twimg.com'
  ]);

  function isSafeTwimgUrl(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return false;
    try {
      const parsed = new URL(rawUrl);
      return parsed.protocol === 'https:' && ALLOWED_IMAGE_HOSTS.has(parsed.hostname);
    } catch {
      return false;
    }
  }

  function upgradeAvatarUrl(rawUrl) {
    if (!isSafeTwimgUrl(rawUrl)) return '';
    return rawUrl.replace(/_(normal|mini|bigger)(\.[a-zA-Z0-9]+)$/, '_400x400$2');
  }

  function upgradePhotoUrl(rawUrl) {
    if (!isSafeTwimgUrl(rawUrl)) return '';
    try {
      const parsed = new URL(rawUrl);
      if (parsed.hostname === 'pbs.twimg.com' && parsed.pathname.includes('/media/')) {
        const nameParam = parsed.searchParams.get('name');
        if (!nameParam || nameParam === 'small' || nameParam === 'medium' || nameParam === '360x360' || nameParam === '240x240') {
          parsed.searchParams.set('name', 'large');
        }
      }
      return parsed.toString();
    } catch {
      return '';
    }
  }

  /**
   * Extracts clean plain text from an element while preserving Twemoji <img alt="..."> and line breaks.
   */
  function extractTextWithEmoji(el) {
    if (!el) return '';
    let out = '';
    const walk = (node) => {
      if (node.nodeType === 3) {
        out += node.nodeValue || '';
      } else if (node.nodeType === 1) {
        const tag = node.tagName;
        if (tag === 'IMG') {
          const alt = node.getAttribute('alt');
          if (alt) out += alt;
        } else if (tag === 'BR') {
          out += '\n';
        } else {
          for (const child of node.childNodes) {
            walk(child);
          }
        }
      }
    };
    walk(el);
    return out;
  }

  /**
   * Detects verified badge type: 'blue' | 'gold' | 'gray' | null
   */
  function detectVerifiedType(scopeEl) {
    if (!scopeEl) return null;
    const badge = scopeEl.querySelector('svg[data-testid="icon-verified"]');
    if (!badge) return null;

    // Inspect SVG fill / color attributes or inline styles
    const htmlColorHints = [];
    const checkAttrs = (node) => {
      if (!node || !node.getAttribute) return;
      const fill = node.getAttribute('fill');
      const style = node.getAttribute('style');
      if (fill) htmlColorHints.push(fill.toLowerCase());
      if (style) htmlColorHints.push(style.toLowerCase());
    };
    checkAttrs(badge);
    badge.querySelectorAll('path, linearGradient stop').forEach(checkAttrs);

    const joined = htmlColorHints.join(' ');
    if (joined.includes('e2b719') || joined.includes('f4e72a') || joined.includes('d18800') || joined.includes('226, 183, 25')) {
      return 'gold';
    }
    if (joined.includes('829aab') || joined.includes('130, 154, 171')) {
      return 'gray';
    }
    // Check computed color if available in browser
    if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
      try {
        const computed = window.getComputedStyle(badge).color || '';
        if (computed.includes('226, 183, 25') || computed.includes('212, 175, 55') || computed.includes('232, 134, 42')) {
          return 'gold';
        }
        if (computed.includes('130, 154, 171')) {
          return 'gray';
        }
      } catch {
        // Ignore computed style issues
      }
    }
    return 'blue';
  }

  /**
   * Locates the nested quote tweet container inside an article, if any.
   */
  function findQuoteRoot(articleEl) {
    const userNames = articleEl.querySelectorAll('[data-testid="User-Name"]');
    if (userNames.length < 2) return null;

    const secondUserName = userNames[1];
    // Walk up until we hit the quoted card wrapper (role="link" or direct border container inside article)
    let cur = secondUserName.parentElement;
    let candidate = null;
    while (cur && cur !== articleEl) {
      if (cur.getAttribute('role') === 'link' || cur.getAttribute('tabindex') === '0') {
        candidate = cur;
        break;
      }
      // Fallback: a container that holds the second User-Name but NOT the first User-Name
      if (!cur.contains(userNames[0])) {
        candidate = cur;
      }
      cur = cur.parentElement;
    }
    return candidate;
  }

  function isInside(el, container) {
    return Boolean(container && el && (el === container || container.contains(el)));
  }

  function extractAuthor(scopeEl, quoteRoot, isQuote) {
    const userNameEls = Array.from(scopeEl.querySelectorAll('[data-testid="User-Name"]'))
      .filter((el) => isQuote ? true : !isInside(el, quoteRoot));
    const userNameEl = userNameEls[0];

    let displayName = '';
    let handle = '';
    let verified = null;

    if (userNameEl) {
      verified = detectVerifiedType(userNameEl);
      const links = Array.from(userNameEl.querySelectorAll('a'));
      if (links.length >= 1) {
        displayName = extractTextWithEmoji(links[0]).trim();
      }
      // Look for @handle across spans or second link
      const spans = Array.from(userNameEl.querySelectorAll('span'));
      for (const sp of spans) {
        const t = (sp.textContent || '').trim();
        if (t.startsWith('@') && t.length > 1 && !t.includes(' ')) {
          handle = t;
          break;
        }
      }
      if (!displayName && spans.length > 0) {
        displayName = extractTextWithEmoji(spans[0]).trim();
      }
      if (!handle && links.length >= 1) {
        const href = links[0].getAttribute('href') || '';
        const m = href.match(/^\/([A-Za-z0-9_]{1,30})$/);
        if (m) handle = '@' + m[1];
      }
    }

    // Avatar
    let avatarUrl = '';
    const avatarContainers = Array.from(scopeEl.querySelectorAll('[data-testid="Tweet-User-Avatar"]'))
      .filter((el) => isQuote ? true : !isInside(el, quoteRoot));
    let avatarImg = avatarContainers[0] ? avatarContainers[0].querySelector('img') : null;
    if (!avatarImg && isQuote) {
      // Quote tweets sometimes render a small avatar img outside Tweet-User-Avatar
      avatarImg = scopeEl.querySelector('img[src*="profile_images"]');
    }
    if (avatarImg) {
      avatarUrl = upgradeAvatarUrl(avatarImg.getAttribute('src') || '');
    }

    return {
      displayName: displayName || (handle ? handle.slice(1) : 'X User'),
      handle: handle || '@x',
      avatarUrl,
      verified
    };
  }

  function extractTweetText(scopeEl, quoteRoot, isQuote) {
    const textEls = Array.from(scopeEl.querySelectorAll('[data-testid="tweetText"]'))
      .filter((el) => isQuote ? true : !isInside(el, quoteRoot));

    if (textEls.length > 0) {
      return textEls
        .map((el) => extractTextWithEmoji(el))
        .join('\n\n')
        .replace(/\r\n/g, '\n')
        .trim();
    }

    // Fallback for X Articles / long-form rich text
    if (!isQuote) {
      const longform = scopeEl.querySelector('[data-testid="twitterArticleReadView"], [data-testid="longformRichTextComponent"]');
      if (longform && !isInside(longform, quoteRoot)) {
        return extractTextWithEmoji(longform).replace(/\r\n/g, '\n').trim();
      }
    }
    return '';
  }

  function extractMedia(scopeEl, quoteRoot, isQuote) {
    const items = [];
    const seen = new Set();

    const addItem = (url, type) => {
      const safe = upgradePhotoUrl(url);
      if (!safe || seen.has(safe)) return;
      seen.add(safe);
      items.push({ url: safe, type });
    };

    // 1. Photos
    const photos = Array.from(scopeEl.querySelectorAll('[data-testid="tweetPhoto"] img'))
      .filter((img) => isQuote ? true : !isInside(img, quoteRoot));
    for (const img of photos) {
      const src = img.getAttribute('src') || '';
      if (src.includes('profile_images') || src.includes('emoji')) continue;
      addItem(src, 'photo');
    }

    // 2. Videos / GIFs
    const videoContainers = Array.from(scopeEl.querySelectorAll('[data-testid="videoPlayer"], [data-testid="videoComponent"]'))
      .filter((el) => isQuote ? true : !isInside(el, quoteRoot));
    for (const vc of videoContainers) {
      const isGif = Boolean(vc.querySelector('[data-testid="gifBadge"]') ||
        (vc.textContent && /\bGIF\b/.test(vc.textContent)));
      const videoEl = vc.querySelector('video');
      const poster = videoEl ? (videoEl.getAttribute('poster') || '') : '';
      if (poster) {
        addItem(poster, isGif ? 'gif' : 'video');
      } else {
        const fallbackImg = vc.querySelector('img');
        if (fallbackImg) {
          addItem(fallbackImg.getAttribute('src') || '', isGif ? 'gif' : 'video');
        }
      }
    }

    // 3. Link preview card image (only if no photos/videos yet and not quote)
    let linkCard = null;
    if (!isQuote) {
      const cardEl = Array.from(scopeEl.querySelectorAll('[data-testid="card.wrapper"]'))
        .find((el) => !isInside(el, quoteRoot));
      if (cardEl) {
        const cardImg = cardEl.querySelector('img');
        const cardImgUrl = cardImg ? upgradePhotoUrl(cardImg.getAttribute('src') || '') : '';
        const detail = cardEl.querySelector('[data-testid="card.layoutLarge.detail"], [data-testid="card.layoutSmall.detail"]');
        const texts = detail
          ? Array.from(detail.querySelectorAll('span')).map((s) => (s.textContent || '').trim()).filter(Boolean)
          : [];
        const uniqueTexts = Array.from(new Set(texts));
        if (uniqueTexts.length > 0 || cardImgUrl) {
          linkCard = {
            domain: uniqueTexts[0] || '',
            title: uniqueTexts[1] || uniqueTexts[0] || '',
            imageUrl: cardImgUrl
          };
        }
      }
    }

    return {
      media: items.slice(0, 4),
      linkCard
    };
  }

  function extractTimestampAndUrl(articleEl, quoteRoot) {
    const timeEls = Array.from(articleEl.querySelectorAll('time'))
      .filter((el) => !isInside(el, quoteRoot));

    let timestampIso = '';
    let displayTime = '';
    let permalink = '';
    let tweetId = '';

    for (const timeEl of timeEls) {
      const dt = timeEl.getAttribute('datetime') || '';
      const anchor = timeEl.closest('a');
      const href = anchor ? (anchor.getAttribute('href') || '') : '';
      const statusMatch = href.match(/\/status\/(\d+)/);
      if (statusMatch) {
        timestampIso = dt;
        displayTime = (timeEl.textContent || '').trim();
        tweetId = statusMatch[1];
        permalink = 'https://x.com' + href.split('?')[0];
        break;
      }
      if (!timestampIso && dt) {
        timestampIso = dt;
        displayTime = (timeEl.textContent || '').trim();
      }
    }

    if (!permalink && typeof window !== 'undefined' && window.location) {
      const locMatch = window.location.pathname.match(/^\/([^/]+)\/status\/(\d+)/);
      if (locMatch) {
        tweetId = locMatch[2];
        permalink = 'https://x.com/' + locMatch[1] + '/status/' + locMatch[2];
      }
    }

    return { timestampIso, displayTime, permalink, tweetId };
  }

  function parseMetricCount(el) {
    if (!el) return '';
    // Try visible counter text first
    const spans = Array.from(el.querySelectorAll('span'));
    for (const sp of spans) {
      const t = (sp.textContent || '').trim();
      if (/^\d[\d.,]*[KMB万亿]?$/i.test(t)) {
        return t;
      }
    }
    // Fallback to aria-label number (e.g. "1234 Likes" or "1,234 次喜欢")
    const aria = el.getAttribute('aria-label') || '';
    const m = aria.match(/(\d[\d,.]*[KMB万亿]?)/i);
    if (m) return m[1];
    return '';
  }

  function extractMetrics(articleEl, quoteRoot) {
    const findBtn = (selectors) => {
      for (const sel of selectors) {
        const list = Array.from(articleEl.querySelectorAll(sel))
          .filter((el) => !isInside(el, quoteRoot));
        if (list.length > 0) return list[0];
      }
      return null;
    };

    const replyBtn = findBtn(['[data-testid="reply"]']);
    const repostBtn = findBtn(['[data-testid="retweet"]', '[data-testid="unretweet"]']);
    const likeBtn = findBtn(['[data-testid="like"]', '[data-testid="unlike"]']);
    const viewsLink = findBtn(['a[href$="/analytics"]']);

    let replies = parseMetricCount(replyBtn);
    let reposts = parseMetricCount(repostBtn);
    let likes = parseMetricCount(likeBtn);
    let views = parseMetricCount(viewsLink);

    // Focal tweet detail page fallback: stats links like /retweets, /likes
    if (!reposts) {
      const rtLink = findBtn(['a[href$="/retweets"]']);
      reposts = parseMetricCount(rtLink);
    }
    if (!likes) {
      const lkLink = findBtn(['a[href$="/likes"]']);
      likes = parseMetricCount(lkLink);
    }

    return {
      replies: replies || '0',
      reposts: reposts || '0',
      likes: likes || '0',
      views: views || ''
    };
  }

  function formatTimestamp(isoString, fallbackText) {
    if (!isoString) return fallbackText || '';
    const d = new Date(isoString);
    if (Number.isNaN(d.getTime())) return fallbackText || '';
    const y = d.getFullYear();
    const mo = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${y}-${mo}-${day} · ${hh}:${mm}`;
  }

  /**
   * Main entry point: extracts structured tweet data from an <article data-testid="tweet">.
   */
  function extractTweet(articleEl) {
    if (!articleEl) return null;

    const quoteRoot = findQuoteRoot(articleEl);
    const author = extractAuthor(articleEl, quoteRoot, false);
    const text = extractTweetText(articleEl, quoteRoot, false);
    const { media, linkCard } = extractMedia(articleEl, quoteRoot, false);
    const { timestampIso, displayTime, permalink, tweetId } = extractTimestampAndUrl(articleEl, quoteRoot);
    const metrics = extractMetrics(articleEl, quoteRoot);

    let quote = null;
    if (quoteRoot) {
      const qAuthor = extractAuthor(quoteRoot, null, true);
      const qText = extractTweetText(quoteRoot, null, true);
      const qMediaInfo = extractMedia(quoteRoot, null, true);
      const qTimeEl = quoteRoot.querySelector('time');
      const qTimeIso = qTimeEl ? (qTimeEl.getAttribute('datetime') || '') : '';
      const qTimeText = qTimeEl ? (qTimeEl.textContent || '').trim() : '';

      if (qText || qMediaInfo.media.length > 0) {
        quote = {
          author: qAuthor,
          text: qText,
          media: qMediaInfo.media.slice(0, 2),
          formattedTime: formatTimestamp(qTimeIso, qTimeText)
        };
      }
    }

    return {
      tweetId: tweetId || String(Date.now()),
      permalink: permalink || 'https://x.com',
      author,
      text,
      media,
      linkCard,
      quote,
      timestampIso,
      formattedTime: formatTimestamp(timestampIso, displayTime),
      metrics
    };
  }

  /**
   * Finds the primary action bar ([role="group"]) belonging to the main tweet (not inside a quote).
   */
  function findActionBar(articleEl) {
    if (!articleEl) return null;
    const quoteRoot = findQuoteRoot(articleEl);
    const groups = Array.from(articleEl.querySelectorAll('[role="group"]'))
      .filter((g) => !isInside(g, quoteRoot));

    for (const g of groups) {
      if (g.querySelector('[data-testid="reply"]') &&
          (g.querySelector('[data-testid="like"]') || g.querySelector('[data-testid="unlike"]'))) {
        return g;
      }
    }
    return null;
  }

  const api = {
    extractTweet,
    findActionBar,
    isSafeTwimgUrl,
    upgradeAvatarUrl,
    upgradePhotoUrl,
    formatTimestamp
  };

  root.XShareCardExtractor = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
