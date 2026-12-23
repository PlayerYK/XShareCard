# XShareCard Privacy Policy / 隐私政策

**Effective Date / 生效日期**: 2026-12-23  
**Repository / 项目仓库**: https://github.com/PlayerYK/XShareCard

---

## English

**XShareCard** respects your privacy. The extension runs entirely locally in your browser with minimal permissions and zero data collection.

### 1. Data Collection
**We do not collect, store, transmit, or sell any personal or browsing data.**
- XShareCard contains no analytics, tracking scripts, advertisements, or remote logging.
- When you click the Share Card button on an X (Twitter) post, the post text, author profile details, media, and URL are processed strictly in local browser memory to render a PNG image on your device and are never uploaded to any external server.

### 2. Permissions Usage
- **`storage`**: Stores your card styling and language preferences (theme, visible elements, typography, export quality, locale) using `chrome.storage.sync`.
- **Content scripts on `https://x.com/*` and `https://twitter.com/*`**: Injects the native-styled Share Card button into each post's action bar and reads the clicked post's DOM content locally for Canvas rendering.
- **Host permissions on `https://pbs.twimg.com/*`, `https://abs.twimg.com/*`, `https://abs-0.twimg.com/*`, `https://ton.twimg.com/*`, `https://video.twimg.com/*`**: Allows the background service worker to fetch post avatars and media strictly from official X HTTPS image CDNs upon user click so HTML5 Canvas can export the PNG locally without CORS tainting.

### 3. Offline QR Code Generation
QR codes linking back to the original post are encoded 100% offline inside the extension using a built-in JavaScript encoder without contacting any third-party QR service.

### 4. Contact
If you have any questions about this Privacy Policy, please open an issue at https://github.com/PlayerYK/XShareCard/issues.

---

## 简体中文

**XShareCard** 高度重视您的隐私。本扩展完全在您的浏览器本地运行，遵循“最小权限”与“零数据收集”原则。

### 1. 我们收集哪些数据？
**我们不收集、不存储、不传输、不出售任何个人数据或浏览数据。**
- 本扩展不包含任何第三方统计分析（Analytics）、埋点、广告 SDK 或远端日志服务。
- 当您点击推文下方的「分享卡片」按钮时，推文文本、头像、配图和链接仅在您的浏览器内存中临时用于 Canvas 绘制，随后直接导出为本地 PNG 文件（或按您的操作写入本地剪贴板），不会被上传到任何外部服务器。

### 2. 本地存储与权限说明
- **`storage` 权限**：仅用于通过浏览器自带的 `chrome.storage.sync` 保存您的卡片外观与语言偏好（如所选主题、字号、留白、元素开关与界面语言）。
- **`x.com` / `twitter.com` 内容脚本权限**：仅用于在推文下方注入「分享卡片」按钮，并在您主动点击时读取该条推文的页面内容用于本地渲染。
- **`*.twimg.com` 主机权限**：仅用于在用户点击导出时由后台 Service Worker 读取推文附带的官方 HTTPS 头像与图片资源，以解决 Canvas 跨域导出限制。

### 3. 离线二维码生成
扩展内置纯本地二维码生成算法，推文链接仅在本地编码为像素矩阵，绝不调用任何第三方在线二维码 API。

### 4. 联系我们
如对本隐私政策有任何疑问，请通过 https://github.com/PlayerYK/XShareCard/issues 与我们联系。
