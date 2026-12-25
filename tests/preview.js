(function () {
  'use strict';

  function makeGraphic(w, h, c1, c2, label) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, c1);
    g.addColorStop(1, c2);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    ctx.font = '700 28px -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, w / 2, h / 2);
    return c;
  }

  const images = new Map([
    ['av1', makeGraphic(120, 120, '#0F172A', '#1D4ED8', 'E')],
    ['av2', makeGraphic(120, 120, '#090D16', '#334155', 'X')],
    ['p1', makeGraphic(800, 460, '#090E1A', '#9A3412', 'Mars Horizon (16:9)')],
    ['p2', makeGraphic(600, 600, '#0F4C5C', '#38BDF8', 'Orbit View')]
  ]);

  const baseTweet = {
    tweetId: '1871234567890123456',
    permalink: 'https://x.com/elonmusk/status/1871234567890123456',
    author: { displayName: 'Elon Musk', handle: '@elonmusk', avatarUrl: 'av1', verified: 'blue' },
    text: 'Making life multiplanetary 🚀\n\nStarship will make Mars reachable within our lifetime. Huge credit to the entire engineering team! #SpaceX #Mars @SpaceX',
    media: [],
    quote: null,
    formattedTime: '2026-12-25 · 20:26',
    metrics: { replies: '8.4K', reposts: '24.6K', likes: '182K', views: '14.2M' }
  };

  const cases = [
    {
      title: '1. Default Watermark + Bilingual Translation + Poll (Dawn Glow)',
      settings: { presetId: 'dawn-gradient', showWatermark: true, language: 'zh_CN' },
      tweet: Object.assign({}, baseTweet, {
        translation: {
          label: 'Translated from English',
          text: '让人类成为跨行星物种 🚀 星舰将在我们的有生之年让火星触手可及。向整个工程团队致敬！'
        },
        poll: {
          options: [
            { label: 'Mars mission before 2030', percent: 68.4, isWinner: true },
            { label: 'Lunar base first', percent: 24.1, isWinner: false },
            { label: 'Orbital station', percent: 7.5, isWinner: false }
          ],
          summary: '142,800 votes · Final results'
        }
      })
    },
    {
      title: '2. Aspect Ratio 3:4 Portrait (X Dark + Watermark)',
      settings: { presetId: 'x-native-dark', aspectRatio: '3:4', showWatermark: true },
      tweet: Object.assign({}, baseTweet, {
        media: [{ url: 'p1', type: 'photo' }]
      })
    },
    {
      title: '3. Aspect Ratio 1:1 Square + Watermark OFF (Sage Mist)',
      settings: { presetId: 'sage-gradient', aspectRatio: '1:1', showWatermark: false },
      tweet: Object.assign({}, baseTweet, {
        text: 'The best part is no part. The best process is no process. Optimize for simplicity first 🚀 #Engineering'
      })
    },
    {
      title: '4. Aspect Ratio 16:9 Landscape + X Article (Warm Paper)',
      settings: { presetId: 'warm-editorial', aspectRatio: '16:9', showWatermark: true },
      tweet: Object.assign({}, baseTweet, {
        text: 'Full engineering update on our next orbital launch:',
        article: {
          title: 'Making Humanity Multiplanetary: Starship Architecture',
          excerpt: 'A deep dive into full and rapid reusability, orbital propellant transfer, and heat shield engineering.',
          coverUrl: 'p1'
        }
      })
    },
    {
      title: '5. Quote Post Card (X Dark)',
      settings: { presetId: 'x-native-dark', showQuote: true, showWatermark: true },
      tweet: Object.assign({}, baseTweet, {
        text: 'Yes — full rapid reusability is the key breakthrough needed to make Mars affordable.',
        quote: {
          author: { displayName: 'SpaceX', handle: '@SpaceX', avatarUrl: 'av2', verified: 'gold' },
          text: 'Starship and Super Heavy ready for the next orbital flight test.',
          media: [{ url: 'p2', type: 'photo' }]
        }
      })
    },
    {
      title: '6. Video Post + Watermark ON (Dawn Glow)',
      settings: { presetId: 'dawn-gradient', showWatermark: true },
      tweet: Object.assign({}, baseTweet, {
        media: [{ url: 'p1', type: 'video' }]
      })
    }
  ];

  const grid = document.getElementById('grid');
  for (const c of cases) {
    const wrap = document.createElement('div');
    wrap.className = 'item';
    const lbl = document.createElement('div');
    lbl.className = 'label';
    lbl.textContent = c.title;
    wrap.appendChild(lbl);

    const canvas = globalThis.XShareCardRenderer.renderToCanvas(
      c.tweet,
      Object.assign({}, globalThis.XShareCardPresets.DEFAULT_SETTINGS, c.settings),
      images
    );
    wrap.appendChild(canvas);
    grid.appendChild(wrap);
  }

  // Verify DOM extraction of poll + translation + truncation
  const mockArticle = document.querySelector('#mockXDom article');
  const extracted = globalThis.XShareCardExtractor.extractTweet(mockArticle);
  document.getElementById('domResult').textContent = JSON.stringify({
    text: extracted.text,
    translation: extracted.translation,
    poll: extracted.poll,
    isTruncated: extracted.isTruncated,
    metrics: extracted.metrics
  }, null, 2);
})();
