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

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`  ✓ ${name}`);
}

console.log('Running XShareCard automated tests...');

test('extension/manifest.json is valid MV3 with i18n, strict CSP, and existing referenced files', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(extDir, 'manifest.json'), 'utf8'));
  assert.equal(manifest.manifest_version, 3);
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

test('all 7 _locales and runtime i18n dictionaries have complete, matching keys', () => {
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

  assert.equal(i18n.getPresetName('dawn-gradient', 'en'), 'Dawn Glow');
  assert.equal(i18n.getPresetName('dawn-gradient', 'zh_CN'), '晨曦渐变');
  assert.equal(i18n.getPresetName('dawn-gradient', 'ja'), 'サンライズ');
  assert.equal(i18n.getPresetName('dawn-gradient', 'ko'), '선라이즈');
  assert.equal(i18n.getPresetName('dawn-gradient', 'es'), 'Alba Suave');
  assert.equal(i18n.getPresetName('dawn-gradient', 'fr'), 'Aube Douce');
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

test('presets module exposes 8 themes and sanitizes untrusted settings strictly', () => {
  assert.equal(presets.PRESETS.length, 8);
  const bad = presets.sanitizeSettings({
    language: 'evil_locale',
    presetId: '<script>alert(1)</script>',
    showAvatar: 'yes',
    fontSize: 'huge',
    paddingSize: '999px',
    exportScale: 99,
    copyToClipboard: 1
  });
  assert.equal(bad.language, 'auto');
  assert.equal(bad.presetId, presets.DEFAULT_SETTINGS.presetId);
  assert.equal(bad.showAvatar, true);
  assert.equal(bad.fontSize, 'md');
  assert.equal(bad.paddingSize, 'md');
  assert.equal(bad.exportScale, 2);
  assert.equal(bad.copyToClipboard, false);

  const valid = presets.sanitizeSettings({
    language: 'ja',
    presetId: 'x-native-dark',
    showQrCode: false,
    fontSize: 'lg',
    paddingSize: 'sm',
    exportScale: 3,
    copyToClipboard: true
  });
  assert.equal(valid.language, 'ja');
  assert.equal(valid.presetId, 'x-native-dark');
  assert.equal(valid.showQrCode, false);
  assert.equal(valid.fontSize, 'lg');
  assert.equal(valid.paddingSize, 'sm');
  assert.equal(valid.exportScale, 3);
  assert.equal(valid.copyToClipboard, true);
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

test('extractor URL allow-list strictly blocks SSRF / non-twimg origins', () => {
  assert.equal(extractor.isSafeTwimgUrl('https://pbs.twimg.com/media/abc.jpg?name=small'), true);
  assert.equal(extractor.isSafeTwimgUrl('https://abs.twimg.com/emoji/v2/72x72/1f525.png'), true);
  assert.equal(extractor.isSafeTwimgUrl('http://pbs.twimg.com/media/abc.jpg'), false);
  assert.equal(extractor.isSafeTwimgUrl('https://pbs.twimg.com.evil.com/x.jpg'), false);
  assert.equal(extractor.isSafeTwimgUrl('https://127.0.0.1/secret'), false);
  assert.equal(extractor.isSafeTwimgUrl('javascript:alert(1)'), false);
  assert.equal(extractor.isSafeTwimgUrl('file:///etc/passwd'), false);

  assert.equal(
    extractor.upgradeAvatarUrl('https://pbs.twimg.com/profile_images/123/pic_normal.jpg'),
    'https://pbs.twimg.com/profile_images/123/pic_400x400.jpg'
  );
  assert.equal(
    extractor.upgradePhotoUrl('https://pbs.twimg.com/media/XYZ?format=jpg&name=small'),
    'https://pbs.twimg.com/media/XYZ?format=jpg&name=large'
  );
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
