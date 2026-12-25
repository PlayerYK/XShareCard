# XShareCard

[![Chrome Web Store](https://img.shields.io/badge/Chrome%20Web%20Store-Install-4285F4?style=for-the-badge&logo=googlechrome&logoColor=white)](https://chromewebstore.google.com/detail/fhcgimihblkcdlemkjdghpifkonpghda)
[![Microsoft Edge Add-ons](https://img.shields.io/badge/Edge%20Add--ons-Install-0078D7?style=for-the-badge&logo=microsoftedge&logoColor=white)](https://microsoftedge.microsoft.com/addons/detail/clpmchgcodijebmhhhnipppedmjagjfn)
[![License: MIT](https://img.shields.io/badge/License-MIT-059669?style=for-the-badge)](LICENSE)

> One-click PNG share cards for every X (Twitter) post — 4 curated themes, social aspect ratios, polls, bilingual translations, 7 languages, 100% local & offline QR codes.
>
> 在 X (`x.com` / `twitter.com`) 每条推文的操作栏下方添加一个原生风格的「分享卡片」按钮，点击即可**直接一键保存或复制高清 PNG 分享卡片**，方便分享到其他社交平台、博客或笔记应用。

![XShareCard Banner](store-assets/banners/marquee-promo-1400x560.png)

## Features / 核心特性

- **One-Click Download or Copy / 一键下载或仅复制**：支持 `下载 PNG`、`仅复制图片`、`下载并复制` 三种点击模式；底部轻提示支持反向快捷操作，并在长推文折叠时温馨提示展开全文。
- **4 Curated Themes & Aspect Ratios / 4 款精选主题与画幅比例**：精选 `X Dark`、`Dawn Glow`、`Sage Mist`、`Warm Paper` 四款高质感主题，支持 `自适应`、`3:4`、`1:1`、`16:9` 画幅切换，并自带默认浅色插件水印（可在设置中关闭）。
- **Complete Post Fidelity / 完整推文元素还原**：作者头像、蓝/金/灰认证徽章、中英文标点禁则排版、1~4 张配图网格、视频/GIF 封面角标、嵌套引用推文（Quote）、**投票进度条（Polls）**、**X 原生双语翻译对照**、以及 **X 长文章卡片**。
- **Offline QR Code / 本地离线原推二维码**：内置零依赖 ISO/IEC 18004 二维码编码器，扫码直达原推文，不请求任何外部二维码接口。
- **Live Preview & 7 Languages / 实时预览与 7 国语言**：Popup 内置实时预览画布与细粒度开关，支持 `English`、`简体中文`、`繁體中文`、`日本語`、`한국어`、`Español`、`Français` 自动跟随或手动切换。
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
