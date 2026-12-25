/**
 * XShareCard - Resilient DOM Tweet Extractor for x.com / twitter.com.
 * Uses semantic data-testid selectors rather than obfuscated CSS classes.
 * Supports quote tweets, polls, X native translations, X Articles, and truncation detection.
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

  const TRANSLATION_LABEL_RE = /(translated from|翻译自|由.*翻译|翻譯自|由.*翻譯|による翻訳|에서 번역|traducido del|traduit de)/i;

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

  function detectVerifiedType(scopeEl) {
    if (!scopeEl) return null;
    const badge = scopeEl.querySelector('svg[data-testid="icon-verified"]');
    if (!badge) return null;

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

  function findQuoteRoot(articleEl) {
    const userNames = articleEl.querySelectorAll('[data-testid="User-Name"]');
    if (userNames.length < 2) return null;

    const secondUserName = userNames[1];
    let cur = secondUserName.parentElement;
    let candidate = null;
    while (cur && cur !== articleEl) {
      if (cur.getAttribute('role') === 'link' || cur.getAttribute('tabindex') === '0') {
        candidate = cur;
        break;
      }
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

    let avatarUrl = '';
    const avatarContainers = Array.from(scopeEl.querySelectorAll('[data-testid="Tweet-User-Avatar"]'))
      .filter((el) => isQuote ? true : !isInside(el, quoteRoot));
    let avatarImg = avatarContainers[0] ? avatarContainers[0].querySelector('img') : null;
    if (!avatarImg && isQuote) {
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

  /**
   * Detects X's native translation label inside the main tweet (e.g. "Translated from English by Google").
   */
  function findTranslationLabel(scopeEl, quoteRoot) {
    const candidates = Array.from(scopeEl.querySelectorAll('[data-testid="translationHeader"], span, div'))
      .filter((el) => !isInside(el, quoteRoot) && el.children.length <= 2);
    for (const el of candidates) {
      const txt = (el.textContent || '').trim();
      if (txt.length >= 4 && txt.length <= 64 && TRANSLATION_LABEL_RE.test(txt)) {
        return txt;
      }
    }
    return '';
  }

  /**
   * Extracts main text + optional X native translation (when user clicked "Translate post").
   */
  function extractTextAndTranslation(scopeEl, quoteRoot, isQuote) {
    const textEls = Array.from(scopeEl.querySelectorAll('[data-testid="tweetText"]'))
      .filter((el) => isQuote ? true : !isInside(el, quoteRoot));

    let text = '';
    let translation = null;

    if (textEls.length >= 2 && !isQuote) {
      const firstText = extractTextWithEmoji(textEls[0]).replace(/\r\n/g, '\n').trim();
      const secondText = extractTextWithEmoji(textEls[1]).replace(/\r\n/g, '\n').trim();
      const lang0 = (textEls[0].getAttribute('lang') || '').toLowerCase();
      const lang1 = (textEls[1].getAttribute('lang') || '').toLowerCase();
      const transLabel = findTranslationLabel(scopeEl, quoteRoot);

      if (secondText && secondText !== firstText && (transLabel || (lang0 && lang1 && lang0 !== lang1))) {
        text = firstText;
        translation = {
          text: secondText,
          label: transLabel || ''
        };
      } else {
        text = textEls
          .map((el) => extractTextWithEmoji(el))
          .join('\n\n')
          .replace(/\r\n/g, '\n')
          .trim();
      }
    } else if (textEls.length === 1) {
      text = extractTextWithEmoji(textEls[0]).replace(/\r\n/g, '\n').trim();
    }

    // Check if X native translation rendered as a non-tweetText sibling right under translation label
    if (!isQuote && text && !translation) {
      const labelText = findTranslationLabel(scopeEl, quoteRoot);
      if (labelText) {
        const transNodes = Array.from(scopeEl.querySelectorAll('[lang]'))
          .filter((el) => !isInside(el, quoteRoot) && !textEls.includes(el) && !textEls.some((t) => t.contains(el) || el.contains(t)));
        for (const tn of transNodes) {
          if (tn.closest('[data-testid="User-Name"]') || tn.closest('[role="group"]')) continue;
          const candidate = extractTextWithEmoji(tn).replace(/\r\n/g, '\n').trim();
          if (candidate.length >= 2 && candidate !== text && !TRANSLATION_LABEL_RE.test(candidate)) {
            translation = { text: candidate, label: labelText };
            break;
          }
        }
      }
    }

    // Fallback for X Articles / long-form rich text
    let article = null;
    if (!isQuote) {
      const articleRoot = scopeEl.querySelector('[data-testid="twitterArticleReadView"], [data-testid="longformRichTextComponent"]');
      if (articleRoot && !isInside(articleRoot, quoteRoot)) {
        const titleEl = scopeEl.querySelector('[data-testid="twitter-article-title"], h1');
        const coverImg = scopeEl.querySelector('[data-testid="article-cover-image"] img, [data-testid="twitterArticleReadView"] img');
        const title = titleEl ? extractTextWithEmoji(titleEl).trim() : '';
        const coverUrl = coverImg ? upgradePhotoUrl(coverImg.getAttribute('src') || '') : '';
        const bodyText = extractTextWithEmoji(articleRoot).replace(/\r\n/g, '\n').trim();
        if (title || coverUrl) {
          article = {
            title: title || 'X Article',
            excerpt: bodyText.slice(0, 360) + (bodyText.length > 360 ? '…' : ''),
            coverUrl
          };
        } else if (!text && bodyText) {
          text = bodyText;
        }
      }
    }

    const showMoreLink = !isQuote
      ? Array.from(scopeEl.querySelectorAll('[data-testid="tweet-text-show-more-link"]'))
        .find((el) => !isInside(el, quoteRoot))
      : null;

    return {
      text,
      translation,
      article,
      isTruncated: Boolean(showMoreLink)
    };
  }

  function parsePollChoiceNode(node) {
    if (!node) return null;
    // Collect distinct text pieces from leaf child elements so adjacent spans like
    // <span>Mars 2030</span><span>72.5%</span> never merge into "203072.5%".
    const parts = [];
    const spans = Array.from(node.querySelectorAll('span, div')).filter((el) => el.children.length === 0);
    if (spans.length > 0) {
      for (const sp of spans) {
        const txt = extractTextWithEmoji(sp).replace(/\s+/g, ' ').trim();
        if (txt) parts.push(txt);
      }
    } else {
      const txt = extractTextWithEmoji(node).replace(/\s+/g, ' ').trim();
      if (txt) parts.push(txt);
    }

    if (parts.length === 0) return null;

    let percent = null;
    const labelParts = [];
    for (const part of parts) {
      const exactPct = part.match(/^(\d{1,3}(?:\.\d+)?)\s*%$/);
      if (exactPct && percent === null) {
        const val = parseFloat(exactPct[1]);
        if (val >= 0 && val <= 100) {
          percent = val;
          continue;
        }
      }
      labelParts.push(part);
    }

    let label = labelParts.join(' ').trim();
    if (percent === null && label) {
      const trailingPct = label.match(/(?:^|\s)(\d{1,3}(?:\.\d+)?)\s*%$/);
      if (trailingPct) {
        const val = parseFloat(trailingPct[1]);
        if (val >= 0 && val <= 100) {
          percent = val;
          label = label.slice(0, trailingPct.index).replace(/[·•\s-]+$/, '').trim();
        }
      }
    }

    if (!label) return null;
    return { label, percent };
  }

  /**
   * Extracts X Poll ([data-testid="cardPoll"]) options, percentages, and vote summary.
   */
  function extractPoll(articleEl, quoteRoot) {
    const pollEl = Array.from(articleEl.querySelectorAll('[data-testid="cardPoll"]'))
      .find((el) => !isInside(el, quoteRoot));
    if (!pollEl) return null;

    const options = [];
    const choiceNodes = Array.from(pollEl.querySelectorAll('[role="radio"], [role="listitem"], li'));

    if (choiceNodes.length > 0) {
      for (const node of choiceNodes) {
        const parsed = parsePollChoiceNode(node);
        if (parsed) options.push(parsed);
      }
    } else {
      const lines = extractTextWithEmoji(pollEl)
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const exactPct = line.match(/^(\d{1,3}(?:\.\d+)?)\s*%$/);
        if (exactPct && i > 0) {
          options.push({ label: lines[i - 1], percent: parseFloat(exactPct[1]) });
        } else {
          const inlinePct = line.match(/(?:^|\s)(\d{1,3}(?:\.\d+)?)\s*%$/);
          if (inlinePct) {
            const lbl = line.slice(0, inlinePct.index).trim();
            if (lbl) options.push({ label: lbl, percent: parseFloat(inlinePct[1]) });
          }
        }
      }
    }

    if (options.length === 0) return null;

    // Mark highest percentage option(s) as winner
    const numericPcts = options.map((o) => (typeof o.percent === 'number' ? o.percent : -1));
    const maxPct = Math.max(...numericPcts);
    for (const opt of options) {
      opt.isWinner = maxPct > 0 && opt.percent === maxPct;
    }

    // Extract footer summary (votes count / time remaining)
    let summary = '';
    const spans = Array.from(pollEl.querySelectorAll('span'))
      .map((s) => (s.textContent || '').trim())
      .filter(Boolean);
    for (let i = spans.length - 1; i >= 0; i--) {
      if (/(votes?|票|票数|final results|最终结果|最終結果|left|剩余|残り|남음|votos)/i.test(spans[i])) {
        summary = spans[i];
        break;
      }
    }

    return {
      options: options.slice(0, 4),
      summary
    };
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

    const photos = Array.from(scopeEl.querySelectorAll('[data-testid="tweetPhoto"] img'))
      .filter((img) => isQuote ? true : !isInside(img, quoteRoot));
    for (const img of photos) {
      const src = img.getAttribute('src') || '';
      if (src.includes('profile_images') || src.includes('emoji')) continue;
      addItem(src, 'photo');
    }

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

    let linkCard = null;
    if (!isQuote) {
      const cardEl = Array.from(scopeEl.querySelectorAll('[data-testid="card.wrapper"]'))
        .find((el) => !isInside(el, quoteRoot) && !el.querySelector('[data-testid="cardPoll"]'));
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
    const spans = Array.from(el.querySelectorAll('span'));
    for (const sp of spans) {
      const t = (sp.textContent || '').trim();
      if (/^\d[\d.,]*[KMB万亿]?$/i.test(t)) {
        return t;
      }
    }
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

  function extractTweet(articleEl) {
    if (!articleEl) return null;

    const quoteRoot = findQuoteRoot(articleEl);
    const author = extractAuthor(articleEl, quoteRoot, false);
    const { text, translation, article, isTruncated } = extractTextAndTranslation(articleEl, quoteRoot, false);
    const poll = extractPoll(articleEl, quoteRoot);
    const { media, linkCard } = extractMedia(articleEl, quoteRoot, false);
    const { timestampIso, displayTime, permalink, tweetId } = extractTimestampAndUrl(articleEl, quoteRoot);
    const metrics = extractMetrics(articleEl, quoteRoot);

    let quote = null;
    if (quoteRoot) {
      const qAuthor = extractAuthor(quoteRoot, null, true);
      const qTextRes = extractTextAndTranslation(quoteRoot, null, true);
      const qMediaInfo = extractMedia(quoteRoot, null, true);
      const qTimeEl = quoteRoot.querySelector('time');
      const qTimeIso = qTimeEl ? (qTimeEl.getAttribute('datetime') || '') : '';
      const qTimeText = qTimeEl ? (qTimeEl.textContent || '').trim() : '';

      if (qTextRes.text || qMediaInfo.media.length > 0) {
        quote = {
          author: qAuthor,
          text: qTextRes.text,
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
      translation,
      article,
      poll,
      media,
      linkCard,
      quote,
      isTruncated,
      timestampIso,
      formattedTime: formatTimestamp(timestampIso, displayTime),
      metrics
    };
  }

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
    parsePollChoiceNode,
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
