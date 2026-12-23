# XShareCard

> One-click PNG share cards for every X (Twitter) post — 8 curated themes, full post fidelity, 7 languages, 100% local & offline QR codes.
>
> 在 X (`x.com` / `twitter.com`) 每条推文的操作栏下方添加一个原生风格的「分享卡片」按钮，点击即可**直接一键保存高清 PNG 分享卡片**，方便分享到小红书、朋友圈、微博、Instagram、LinkedIn、Notion 等平台。

![XShareCard Banner](store-assets/banners/marquee-promo-1400x560.png)

## Features / 核心特性

- **One-Click PNG Export / 一键直出高清 PNG**：点击推文底部卡片图标即刻渲染并下载 PNG，无需二次弹窗；底部轻提示支持顺手「复制图片」到剪贴板。
- **8 Curated Themes / 8 款精选卡片主题**：Minimal Light（纯白极简）、Deep Dark（深邃暗黑）、Dawn Glow（晨曦渐变）、Twilight Blue（暮蓝渐变）、Sage Mist（青岚渐变）、Warm Paper（暖纸书摘）、X Light（X 原生亮色）、X Dark（X 原生暗色）。
- **Complete Post Fidelity / 完整推文元素**：作者头像、蓝/金/灰认证徽章、中英混排与 Emoji 正文（自动高亮 `@提及`、`#话题`、链接）、1~4 张配图自适应网格、视频/GIF 封面角标、嵌套引用推文、发布时间、互动数据。
- **Offline QR Code / 本地离线原推二维码**：内置零依赖 ISO/IEC 18004 二维码编码器，扫码直达原推文，不请求任何外部二维码接口。
- **Live Preview & 7 Languages / 实时预览与 7 国语言**：Popup 内置实时预览画布与元素开关，支持 `English`、`简体中文`、`繁體中文`、`日本語`、`한국어`、`Español`、`Français` 自动跟随或手动切换。
- **Privacy First / 隐私与安全**：100% 浏览器本地 Canvas 渲染，零追踪、零广告、零数据上传。详见 [PRIVACY.md](PRIVACY.md)。

## Project Structure / 目录结构

```text
XShareCard/
├── package.json                 # Build, pack & test scripts
├── LICENSE                      # MIT License
├── PRIVACY.md                   # Public Privacy Policy (EN / ZH)
├── extension/                   # Chrome / Edge MV3 extension source
│   ├── manifest.json            # Manifest V3 with _locales i18n
│   ├── _locales/                # 7 language packs (en/zh_CN/zh_TW/ja/ko/es/fr)
│   ├── icons/                   # Transparent card-only icons (16/32/48/128)
│   ├── src/                     # Core scripts (i18n/presets/qrcode/extractor/renderer/background/content)
│   └── popup/                   # Settings Popup with real-time Canvas preview
├── scripts/
│   └── build.mjs                # Zero-dependency builder & ZIP packager -> dist/
├── store-assets/                # Store listing docs (7 languages), icons, banners & screenshots
└── tests/                       # Unit tests, security checks & local preview harness
```

## Build & Local Installation / 构建与本地安装

Requires Node.js >= 18 (zero external npm dependencies):

```bash
# Build dist/unpacked/ and dist/XShareCard-v1.0.0.zip
npm run build

# Run unit & static security tests
npm test
```

### Load in Chrome / Edge / Brave / Arc
1. Open `chrome://extensions/` (or `edge://extensions/`) and enable **Developer mode**.
2. Click **Load unpacked** and select `dist/unpacked`.
3. Refresh `https://x.com` and click the card icon under any post to save a PNG card.

## Privacy Policy & License

- Privacy Policy: [PRIVACY.md](PRIVACY.md)
- License: [MIT](LICENSE)
