import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const rootDir = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const extDir = path.join(rootDir, 'extension');
const distUnpackedDir = path.join(rootDir, 'dist', 'unpacked');

const i18n = require(path.join(extDir, 'src/i18n.js'));
const presets = require(path.join(extDir, 'src/presets.js'));
const qr = require(path.join(extDir, 'src/qrcode.js'));
const extractor = require(path.join(extDir, 'src/extractor.js'));
const renderer = require(path.join(extDir, 'src/renderer.js'));

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`  ✓ ${name}`);
}

console.log('Running XShareCard automated tests...');

test('extension/manifest.json is valid MV3 with synced version, i18n, strict CSP, and existing referenced files', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(extDir, 'manifest.json'), 'utf8'));
  const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
  assert.equal(manifest.manifest_version, 3);
  assert.match(manifest.version, /^\d+\.\d+\.\d+(\.\d+)?$/);
  assert.equal(manifest.version, pkg.version, 'manifest.json and package.json versions must stay in sync');
  assert.equal(manifest.default_locale, 'en');
  assert.equal(manifest.name, '__MSG_extName__');
  assert.equal(manifest.description, '__MSG_extDescription__');
  assert.deepEqual(manifest.permissions, ['storage']);
  assert.ok(manifest.content_security_policy.extension_pages.includes("script-src 'self'"));
  assert.ok(!manifest.content_security_policy.extension_pages.includes('unsafe-inline'));
  assert.ok(!manifest.content_security_policy.extension_pages.includes('unsafe-eval'));

  for (const iconPath of Object.values(manifest.icons)) {
    assert.ok(fs.existsSync(path.join(extDir, iconPath)), `Missing icon: ${iconPath}`);
  }
  assert.ok(fs.existsSync(path.join(extDir, manifest.action.default_popup)));
  assert.ok(fs.existsSync(path.join(extDir, manifest.background.service_worker)));
  for (const cs of manifest.content_scripts) {
    for (const f of [...cs.css, ...cs.js]) {
      assert.ok(fs.existsSync(path.join(extDir, f)), `Missing content asset: ${f}`);
    }
  }
});

test('all 7 _locales and runtime i18n dictionaries have complete, matching keys and valid store lengths', () => {
  const expectedLocales = ['en', 'zh_CN', 'zh_TW', 'ja', 'ko', 'es', 'fr'];
  assert.deepEqual(i18n.SUPPORTED_LOCALES, expectedLocales);

  const enLocaleFile = JSON.parse(fs.readFileSync(path.join(extDir, '_locales/en/messages.json'), 'utf8'));
  const enLocaleKeys = Object.keys(enLocaleFile).sort();

  for (const loc of expectedLocales) {
    const msgFile = path.join(extDir, '_locales', loc, 'messages.json');
    assert.ok(fs.existsSync(msgFile), `Missing _locales/${loc}/messages.json`);
    const parsed = JSON.parse(fs.readFileSync(msgFile, 'utf8'));
    assert.deepEqual(Object.keys(parsed).sort(), enLocaleKeys, `Key mismatch in _locales/${loc}/messages.json`);
    for (const k of enLocaleKeys) {
      assert.ok(typeof parsed[k].message === 'string' && parsed[k].message.length > 0);
    }
    assert.ok(parsed.extName.message.length <= 45, `${loc} extName exceeds 45 chars`);
    assert.ok(parsed.extDescription.message.length <= 132, `${loc} extDescription exceeds 132 chars`);
  }

  const enRuntimeKeys = Object.keys(i18n.MESSAGES.en).sort();
  for (const loc of expectedLocales) {
    assert.deepEqual(Object.keys(i18n.MESSAGES[loc]).sort(), enRuntimeKeys, `Runtime i18n mismatch for ${loc}`);
  }
});

test('dist/unpacked and store release zip exist and include manifest + all 7 locales', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(extDir, 'manifest.json'), 'utf8'));
  const zipPath = path.join(rootDir, 'dist', `XShareCard-v${manifest.version}.zip`);

  assert.ok(fs.existsSync(path.join(distUnpackedDir, 'manifest.json')), 'dist/unpacked/manifest.json missing');
  assert.ok(fs.existsSync(path.join(distUnpackedDir, 'src/i18n.js')), 'dist/unpacked/src/i18n.js missing');
  assert.ok(fs.existsSync(path.join(distUnpackedDir, 'src/content.js')), 'dist/unpacked/src/content.js missing');
  assert.ok(fs.existsSync(path.join(distUnpackedDir, 'popup/popup.html')), 'dist/unpacked/popup/popup.html missing');
  for (const loc of i18n.SUPPORTED_LOCALES) {
    assert.ok(fs.existsSync(path.join(distUnpackedDir, '_locales', loc, 'messages.json')), `Missing dist locale ${loc}`);
  }
  assert.ok(fs.existsSync(zipPath), `Store zip missing: ${zipPath}`);

  const zipBuf = fs.readFileSync(zipPath);
  assert.equal(zipBuf.readUInt32LE(0), 0x04034B50);
  assert.ok(zipBuf.length > 5000, 'Store zip unexpectedly small');
});

test('presets module sanitizes v1.1 settings (4 themes, watermark, aspectRatio, clickAction) and migrates legacy preferences', () => {
  assert.equal(presets.PRESETS.length, 4);
  assert.deepEqual(
    presets.PRESETS.map((p) => p.id),
    ['x-native-dark', 'dawn-gradient', 'sage-gradient', 'warm-editorial']
  );
  assert.equal(presets.DEFAULT_SETTINGS.showWatermark, true);
  assert.equal(presets.DEFAULT_SETTINGS.aspectRatio, 'auto');
  assert.equal(presets.DEFAULT_SETTINGS.clickAction, 'download');

  const bad = presets.sanitizeSettings({
    language: 'evil_locale',
    presetId: '<script>alert(1)</script>',
    showWatermark: 'no',
    aspectRatio: '99:1',
    clickAction: 'exec',
    fontSize: 'huge',
    paddingSize: '999px',
    exportScale: 99
  });
  assert.equal(bad.language, 'auto');
  assert.equal(bad.presetId, presets.DEFAULT_SETTINGS.presetId);
  assert.equal(bad.showWatermark, true);
  assert.equal(bad.aspectRatio, 'auto');
  assert.equal(bad.clickAction, 'download');

  // Legacy migration from v1.0.0 copyToClipboard & removed themes
  const migrated = presets.sanitizeSettings({ copyToClipboard: true, presetId: 'deep-dark' });
  assert.equal(migrated.clickAction, 'both');
  assert.equal(migrated.copyToClipboard, true);
  assert.equal(migrated.presetId, 'x-native-dark');

  const migratedLight = presets.sanitizeSettings({ presetId: 'minimal-light' });
  assert.equal(migratedLight.presetId, 'dawn-gradient');

  const valid = presets.sanitizeSettings({
    language: 'zh_CN',
    presetId: 'x-native-dark',
    showWatermark: false,
    aspectRatio: '3:4',
    clickAction: 'copy',
    exportScale: 3
  });
  assert.equal(valid.showWatermark, false);
  assert.equal(valid.aspectRatio, '3:4');
  assert.equal(valid.clickAction, 'copy');
  assert.equal(valid.copyToClipboard, false);
});

test('renderer.wrapRichText enforces CJK and Latin line-start punctuation prohibition', () => {
  // Deterministic mock canvas context where each CJK/punctuation char = 18px, Latin char = 10px
  const mockCtx = {
    font: '',
    save() {},
    restore() {},
    measureText(str) {
      let w = 0;
      for (const ch of str) {
        w += /[\x00-\x7F]/.test(ch) ? 10 : 18;
      }
      return { width: w };
    }
  };
  // 5 CJK chars = 90px, followed by '！' at 108px -> maxWidth 92px should NOT leave '！' alone at start of line 2
  const lines = renderer.wrapRichText(mockCtx, '今天天气真！好啊，太棒了。', 92, '18px sans-serif');
  assert.ok(lines.length >= 2);
  for (let i = 1; i < lines.length; i++) {
    const firstText = lines[i][0] ? lines[i][0].text : '';
    assert.ok(!/^[!?,.:;。，、！？）]/.test(firstText), `Punctuation "${firstText}" should not start line ${i + 1}`);
  }
});

test('sanitizeFilenameSegment strips path traversal and unsafe characters', () => {
  assert.equal(presets.sanitizeFilenameSegment('../../../etc/passwd', 'fallback'), 'etcpasswd');
  assert.equal(presets.sanitizeFilenameSegment('user\\..\\name', 'fallback'), 'username');
  assert.equal(presets.sanitizeFilenameSegment('!!!', 'fallback'), 'fallback');
  assert.equal(presets.sanitizeFilenameSegment('elon_musk-1', 'fallback'), 'elon_musk-1');
});

test('QR encoder produces valid matrices across versions 1..10 with finder & timing patterns', () => {
  const urls = [
    'https://x.com',
    'https://x.com/elonmusk/status/1871234567890123456',
    'https://x.com/very_long_username_example/status/1871234567890123456?s=20&t=abcdefghijklmnop'
  ];
  for (const url of urls) {
    const res = qr.encode(url);
    assert.ok(res, `QR failed for ${url}`);
    assert.equal(res.size, 17 + 4 * res.version);
    assert.equal(res.modules.length, res.size);
    for (let i = 0; i < 7; i++) {
      assert.equal(res.modules[0][i], 1);
      assert.equal(res.modules[6][i], 1);
      assert.equal(res.modules[i][0], 1);
      assert.equal(res.modules[i][6], 1);
    }
    assert.equal(res.modules[res.size - 8][8], 1);
    for (let i = 8; i < res.size - 8; i++) {
      assert.equal(res.modules[6][i], i % 2 === 0 ? 1 : 0);
      assert.equal(res.modules[i][6], i % 2 === 0 ? 1 : 0);
    }
  }
  assert.equal(qr.encode(''), null);
  assert.equal(qr.encode('a'.repeat(500)), null);
});

test('extractor.parsePollChoiceNode separates trailing numbers in option text from percentage span', () => {
  const makeLeaf = (txt) => ({
    nodeType: 1,
    tagName: 'SPAN',
    children: [],
    childNodes: [{ nodeType: 3, nodeValue: txt }],
    getAttribute() { return null; }
  });
  const mockChoice = {
    querySelectorAll() {
      return [makeLeaf('Mars 2030'), makeLeaf('72.5%')];
    }
  };
  const parsed = extractor.parsePollChoiceNode(mockChoice);
  assert.deepEqual(parsed, { label: 'Mars 2030', percent: 72.5 });
});

test('extractor URL allow-list strictly blocks SSRF / non-twimg origins', () => {
  assert.equal(extractor.isSafeTwimgUrl('https://pbs.twimg.com/media/abc.jpg?name=small'), true);
  assert.equal(extractor.isSafeTwimgUrl('https://abs.twimg.com/emoji/v2/72x72/1f525.png'), true);
  assert.equal(extractor.isSafeTwimgUrl('http://pbs.twimg.com/media/abc.jpg'), false);
  assert.equal(extractor.isSafeTwimgUrl('https://pbs.twimg.com.evil.com/x.jpg'), false);
  assert.equal(extractor.isSafeTwimgUrl('https://127.0.0.1/secret'), false);
  assert.equal(extractor.isSafeTwimgUrl('javascript:alert(1)'), false);
  assert.equal(extractor.isSafeTwimgUrl('file:///etc/passwd'), false);
});

test('static security audit: zero unsafe DOM sinks, eval, or native dialogs across extension code', () => {
  const filesToCheck = [
    'src/i18n.js',
    'src/presets.js',
    'src/qrcode.js',
    'src/extractor.js',
    'src/renderer.js',
    'src/background.js',
    'src/content.js',
    'popup/popup.js',
    'popup/popup.html'
  ];
  const forbidden = [
    /\.innerHTML\s*=/,
    /\.outerHTML\s*=/,
    /insertAdjacentHTML\s*\(/,
    /document\.write\s*\(/,
    /\beval\s*\(/,
    /new\s+Function\s*\(/,
    /\balert\s*\(/,
    /\bconfirm\s*\(/,
    /\bprompt\s*\(/
  ];
  for (const rel of filesToCheck) {
    const content = fs.readFileSync(path.join(extDir, rel), 'utf8');
    for (const pat of forbidden) {
      assert.equal(pat.test(content), false, `Forbidden pattern ${pat} found in ${rel}`);
    }
  }
  const popupHtml = fs.readFileSync(path.join(extDir, 'popup/popup.html'), 'utf8');
  assert.equal(/<script(?![^>]*\bsrc=)/i.test(popupHtml), false, 'Inline <script> found in popup.html');
  assert.equal(/\bon[a-z]+\s*=/i.test(popupHtml), false, 'Inline event handler found in popup.html');
});

console.log(`All ${passed} tests passed!`);
