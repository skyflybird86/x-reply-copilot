# X 真人感回复助手

> 打开 X 帖子 → 右侧常驻 → 一键生成 3 条"像人写的"短评。
> 纯前端 Chrome 扩展，**没有后端服务器**，你的 API Key 只存在自己浏览器里。

---

## 快速开始

1. Chrome 打开 `chrome://extensions/`
2. 右上角开「开发者模式」
3. 点「加载已解压的扩展程序」，选择本目录 `x-reply-copilot/`
4. 扩展会自动弹出配置页 → 填 API Key → 保存
5. 打开 X，点扩展图标 → 右侧栏出现 → 开始用

> 快捷键：`Cmd/Ctrl + Shift + X` 直接开侧边栏

> **要发布到商店？** 看 [PUBLISH.md](PUBLISH.md)。物料已备好：
> `store/listing.md`（商店文案 + 权限说明）、`store/privacy-policy.html`（隐私政策）、
> `dist/*.zip`（打包产物）。
> **官网已上线**：
> 主页 `https://skyflybird86.github.io/x-reply-copilot/` ·
> 支持页 `.../support.html` ·
> 隐私政策 `.../privacy-policy.html`
> （源码在 `docs/`，改完跑 `node tools/deploy-pages.mjs` 同步）

---

## 三种配置方式

### 1. 选个模板（推荐，最快）

设置页 → 「我的档案」→ 人设模板下拉。7 套可选：

| 模板 | 适合谁 |
|---|---|
| 技术落地派 | 真干过项目的人，讲细节和踩过的坑 |
| 咨询顾问 | 给企业做数字化和 AI 落地的顾问视角 |
| 独立开发者 | 自己写小工具、想做产品的人 |
| 内容创作者 | 做自媒体的，靠观点和表达涨粉 |
| 产品经理 | 做产品的，关注用户价值和落地节奏 |
| 传统行业老兵 | 传统行业出身，正在转型聊 AI 的老板/高管 |
| 普通人 / 刚入门 | 不是技术出身，正在学着用 AI 提效 |

选完还能逐句改成你自己的（改了就自动标为「自定义」）。

### 2. 写自己的四句话

不套模板，直接填：你是谁 / 做过什么 / 在做什么 / 平时怎么说话。

### 3. 导入别人的

「导入人设 JSON」——适合朋友之间直接分享。

---

## 省 token 的两个开关

- **生成条数**：侧边栏切 `1 条 / 2 条 / 3 条`。赶时间或只想省成本就选 1 条。
- **Token 用量**：设置页看累计消耗、输入/输出拆分、请求次数和大致花费。
  接口不返回 `usage` 字段时会本地估算并明确标注。

---

## 权限说明

安装时只申请三个权限 + 两个域名：

| 权限 | 用途 |
|---|---|
| `sidePanel` | 显示右侧栏（核心界面） |
| `storage` | 保存你的 API Key 和人设（仅本机） |
| `scripting` | 你点「抓取」时读取当前 X 页面正文 |
| `x.com` / `twitter.com` | 识别推文、定位回复框 |

**不申请** `https://*/*` 这类全站权限。多数主流 API（DeepSeek / OpenAI / 硅基流动 /
OpenRouter / Gemini）都支持 CORS，扩展可以直接调用。只有少数自建服务不支持跨域时，
才会按需申请那一个域名，且换接口时自动撤销旧权限。

---

## 怎么用

| 操作 | 说明 |
|---|---|
| **抓取当前帖子** | 自动识别当前打开的是哪条推文 |
| **手动粘贴** | 抓不全时直接贴，或选中页面上一段文字再抓（会优先用选中的） |
| **互动倾向胶囊** | 高赞共鸣 / 补充干货 / 温和反驳 / 幽默短评，切换即改生成方向 |
| **复制** | 一键复制评论正文 |
| **填入回复框** | 写进 X 的回复框，**不自动发送**，留给你改最后两个字 |
| **换一批** | 同样的帖子再来三个不同角度 |

### 抓取的几种情况

- **普通推文详情页** → 精确锁定 URL 里那条主帖（不会在别人的回复里抓错）
- **时间线** → 取视口中间那条
- **点了某条的「回复」** → 锁定那条作为回复目标，上下文会一起进 Prompt
- **选中了文字** → 优先用选中的内容（适合引用长推文里某一段）
- **X Articles 长文章**（`x.com/i/article/...`）→ 抓正文容器（`twitterArticleReadView`），
  自动排除侧栏「相关用户」卡片。标题单独显示，正文过长时保留开头结尾各一段

---

## 给别人复用：只改 4 句话

在设置页「② 我的档案」里改这四段，**不用碰去 AI 味铁律**：

1. **称呼 / 身份** —— 你是谁
2. **真实经历与筹码** —— 你干过什么（这段最重要，决定评论有没有分量）
3. **擅长领域 / 当前在做的事**
4. **说话风格与口癖**

改完可以「导出人设 JSON」发给朋友，对方「导入人设 JSON」即可。

### 铁律做了什么（写死在代码里，不给改）

- 禁用 AI 腔调词（赋能 / 抓手 / 闭环 / 底层逻辑 / 总而言之 …）
- 禁止空洞吹捧开头（太牛了 / 说得太对了 …）
- 强制短句口语化，允许自嘲，禁止排比句和「1. 2. 3.」清单
- 禁止爹味说教，用平视视角分享体感
- 每条 40～120 字
- 禁止硬塞微信号 / 产品链接 / 求关注

---

## 支持的 API

任何 **OpenAI 格式兼容**的接口都行。设置页有 7 个一键预设：

| 服务商 | Endpoint | 备注 |
|---|---|---|
| DeepSeek | `api.deepseek.com/v1/chat/completions` | 便宜够用，推荐 |
| 硅基流动 | `api.siliconflow.cn/v1/chat/completions` | 国内直连 |
| OpenRouter | `openrouter.ai/api/v1/chat/completions` | 多模型聚合 |
| OpenAI | `api.openai.com/v1/chat/completions` | |
| Gemini | `generativelanguage.googleapis.com/v1beta/openai/chat/completions` | OpenAI 兼容模式 |
| Kimi | `api.moonshot.cn/v1/chat/completions` | |
| Ollama | `localhost:11434/v1/chat/completions` | 本地完全免费 |

**选模型注意**：`deepseek-reasoner` 这类推理模型**不接受 `temperature` 参数**，插件已自动识别并跳过，不会报 400。

---

## 隐私

- API Key 存在 `chrome.storage.local`，**只在你这台机器上**，不同步到云端
- 没有自建服务器，没有任何数据回传
- 请求直接从你的浏览器发到你选的 API 服务商（和官方客户端一样）
- `host_permissions` 里的 `https://*/*` 是为了能连任意自定义 Endpoint，可按需收窄

---

## 目录结构

```
x-reply-copilot/
├── manifest.json      # MV3 清单
├── background.js      # 点图标开侧边栏
├── extractor.js       # ★ 页面提取器：DOM 抓取 / 填入回复框 / 诊断（纯 DOM，无 chrome.*）
├── content.js         # 页面事件 → 侧边栏转发（很薄）
├── sidepanel.html     # 侧边栏界面
├── sidepanel.js       # 侧边栏逻辑（调 API / 渲染 / 诊断面板）
├── options.html       # 配置页
├── options.js         # 配置页逻辑
├── styles.css         # 样式（深色 + 浅色自适应）
├── shared/
│   ├── config.js      # 人设默认值、API 预设、AI 味词库、互动倾向
│   └── prompt.js      # Prompt 引擎 + 输出解析器
├── tools/
│   ├── live-check.mjs     # 真实页面自检脚本
│   ├── make-screenshots.mjs
│   ├── package.mjs        # 打包（自动跑检查）
│   ├── prepublish-check.mjs # 打包前 8 项检查
│   ├── deploy-pages.mjs   # 隐私政策部署到 GitHub Pages
│   └── test/              # 测试套件（node tools/test/run-all.mjs）
└── icons/             # 16/32/48/128 图标
```

---

## 跑测试

```bash
cd tools && npm install && npm test
```

139 项断言，覆盖正文提取、打分制、Articles 页、诊断报告、
Prompt 引擎、输出解析、API 层、SSE 流式、填入回复框、Token 用量。

> 测试文件放在项目内的 `tools/test/`，不要放 /tmp —— macOS 会定期清理 /tmp，
> 测试会莫名其妙消失（踩过）。

---

## 已知限制

- **X 改版会打乱选择器**。X 在 2026-11 整体重写了网页版（Vite + React + Tailwind），旧的 `data-testid="tweetText"` 已经失效，新版正文是 `div[lang].whitespace-pre-wrap`。本插件用**多层回退链 + 兜底猜测**兼容新旧两套布局，但 X 再改版仍可能失配
- 抓不到时点侧边栏的 **🔧 诊断** 按钮，会生成一份报告（含"结论"判断 + 各选择器命中数 + 真实 DOM 片段），把报告发我就能直接改选择器
- 折叠的长推文（显示"Show more"）只能抓到折叠前的部分，需要展开或手动粘贴
- 流式输出需要接口支持 `stream: true`，不支持时自动降级为一次性返回

### 跑一次真实页面自检

```bash
cd tools
npm install
node live-check.mjs "https://x.com/xxx/status/123"
```

复用本机 Chrome 的登录态，在真实 X 页面跑一遍抓取，把输出发我即可定位。
（跑之前先完全退出 Chrome，否则用户数据目录被占用。脚本只读，不会点赞/转发/发帖。）

---

## 架构说明：为什么抓取不走消息通道

抓取用的是 `chrome.scripting.executeScript` **直接在页面里执行并取返回值**，
不经过 `chrome.runtime.sendMessage`。原因：

> 扩展更新后，**已打开的 X 页面里还残留着旧版 content script**。
> 如果走消息通道，旧版会抢先应答，你看到的就是旧版报错——
> 表现为"明明更新了插件，行为却没变"，极难排查。

改成 executeScript 后：
- 每次都注入最新版 `extractor.js` 并执行，**扩展更新后不用刷新页面**
- 旧的 content script 抢不走响应（根本不走消息通道）
- content script 挂了也不影响抓取（executeScript 会自动注入）

`content.js` 现在只做一件事：把页面内的路由变化 / 回复目标点击**转发**给侧边栏。

```
sidepanel.js  ──executeScript(files:extractor.js)──▶ 页面
             ──executeScript(func: grab/fill/diagnose)──▶ 拿到返回值
content.js    ──转发自定义事件──▶  sidepanel（仅用于"页面变了"提示）
```

---

## 调试

打开 `chrome://extensions/` → 点扩展卡片上的「Service Worker」看日志。
侧边栏和配置页右键「检查」单独开 DevTools。

### 选择器失效了怎么修

所有选择器集中在 `extractor.js` 顶部的 `SELECTORS` 对象里，每类元素都是**回退链数组**，
按顺序试，第一个有命中的就用：

```js
const SELECTORS = {
  articles: ['article[data-testid="tweet"]', 'article[role="article"]', ...],
  texts: ['[data-testid="tweetText"]', 'div[lang].whitespace-pre-wrap', ...],
  composers: ['[data-testid^="tweetTextarea_"]', 'div[contenteditable="true"]', ...],
  ...
};
```

改完在 `chrome://extensions/` 点一下刷新，**不用重开 X 页面**。
