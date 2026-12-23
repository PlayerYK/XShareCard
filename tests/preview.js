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
    ['p2', makeGraphic(600, 600, '#0F4C5C', '#38BDF8', 'Orbit View')],
    ['p3', makeGraphic(600, 600, '#312E81', '#EC4899', 'Starship Stage')],
    ['p4', makeGraphic(600, 600, '#92400E', '#F59E0B', 'Landing Pad')]
  ]);

  const baseTweet = {
    tweetId: '1871234567890123456',
    permalink: 'https://x.com/elonmusk/status/1871234567890123456',
    author: { displayName: 'Elon Musk', handle: '@elonmusk', avatarUrl: 'av1', verified: 'blue' },
    text: 'Making life multiplanetary 🚀\n\nStarship will make Mars reachable within our lifetime. Huge credit to the entire engineering team! #SpaceX #Mars @SpaceX https://spacex.com',
    media: [{ url: 'p1', type: 'photo' }],
    quote: {
      author: { displayName: 'SpaceX', handle: '@SpaceX', avatarUrl: 'av2', verified: 'gold' },
      text: 'Starship and Super Heavy ready for the next orbital flight test.',
      media: []
    },
    formattedTime: '2026-12-23 · 20:26',
    metrics: { replies: '8.4K', reposts: '24.6K', likes: '182K', views: '14.2M' }
  };

  const grid = document.getElementById('grid');
  const presets = globalThis.XShareCardPresets.PRESETS;

  presets.forEach((preset, idx) => {
    const tweet = JSON.parse(JSON.stringify(baseTweet));
    if (idx === 1) {
      tweet.media = [{ url: 'p1', type: 'photo' }, { url: 'p2', type: 'photo' }];
      tweet.quote = null;
    } else if (idx === 2) {
      tweet.media = [{ url: 'p1', type: 'photo' }, { url: 'p2', type: 'photo' }, { url: 'p3', type: 'photo' }];
      tweet.quote = null;
    } else if (idx === 3) {
      tweet.media = [{ url: 'p1', type: 'video' }];
      tweet.quote = null;
    } else if (idx === 5) {
      tweet.media = [];
    } else if (idx === 6) {
      tweet.media = [
        { url: 'p1', type: 'photo' },
        { url: 'p2', type: 'photo' },
        { url: 'p3', type: 'photo' },
        { url: 'p4', type: 'photo' }
      ];
      tweet.quote = null;
    }

    const wrap = document.createElement('div');
    wrap.className = 'item';
    const lbl = document.createElement('div');
    lbl.className = 'label';
    lbl.textContent = `${preset.name} (${preset.id})`;
    wrap.appendChild(lbl);

    const canvas = globalThis.XShareCardRenderer.renderToCanvas(
      tweet,
      Object.assign({}, globalThis.XShareCardPresets.DEFAULT_SETTINGS, { presetId: preset.id }),
      images
    );
    wrap.appendChild(canvas);
    grid.appendChild(wrap);
  });

  // Verify DOM extraction against simulated X tweet article
  const mockArticle = document.querySelector('#mockXDom article');
  const extracted = globalThis.XShareCardExtractor.extractTweet(mockArticle);
  const bar = globalThis.XShareCardExtractor.findActionBar(mockArticle);
  document.getElementById('domResult').textContent = JSON.stringify({
    actionBarFound: Boolean(bar),
    author: extracted.author,
    text: extracted.text,
    mediaCount: extracted.media.length,
    mediaUrl0: extracted.media[0] && extracted.media[0].url,
    quoteAuthor: extracted.quote && extracted.quote.author,
    quoteText: extracted.quote && extracted.quote.text,
    permalink: extracted.permalink,
    metrics: extracted.metrics
  }, null, 2);
})();
