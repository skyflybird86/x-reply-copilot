# 上架 Chrome Web Store 指南

> 目标：把这个扩展发到 Chrome 商店，让别人能用。  
> 预估耗时：**账号注册 5 分钟 + 资料填写 30 分钟 + 审核 1~7 天**

---

## 一、先注册开发者账号

1. 打开 <https://chrome.google.com/webstore/devconsole>
2. 用 Google 账号登录
3. 首次需要支付 **一次性 5 美元**开发者注册费（信用卡）
4. 填开发者信息（姓名、地址、联系方式）。**这些会公开显示在商店页面上**，建议用"胖叔说AI"这类品牌名，邮箱用专门给开发者用的

> 个人开发者即可，不需要公司资质。

---

## 二、准备物料（我已经备好大部分）

| 物料               | 状态       | 位置                                                |
| ---------------- | -------- | ------------------------------------------------- |
| 扩展包 zip          | ✅ 已生成    | `dist/x-reply-copilot-1.2.0.zip`                  |
| 128×128 图标       | ✅        | `icons/icon128.png`                               |
| 商店文案             | ✅        | `store/listing.md`                                |
| 权限说明             | ✅        | `store/listing.md`                                |
| 隐私政策             | ✅ 已上线    | <https://skyflybird86.github.io/x-reply-copilot/privacy-policy.html> |
| 截图 1280×800      | ✅ 5 张已处理 | `store/screenshots/`                              |
| 小型宣传图块 440×280   | ✅ 已生成    | `store/promo/`                                    |
| 最大型宣传图块 1400×560 | ✅ 已生成    | `store/promo/`                                    |

### 宣传图块

`store/promo/` 下各有一份 PNG（24 位无 alpha）和 JPEG：

| 尺寸       | 文件                           | 后台字段    | 建议           |
| -------- | ---------------------------- | ------- | ------------ |
| 440×280  | `small-promo-tile.png`       | 小型宣传图块  | ✅ 建议做，搜索结果页用 |
| 1400×560 | `extra-large-promo-tile.png` | 最大型宣传图块 | ⭕ 可选，详情页顶部横幅 |

重新生成：`node tools/make-promo-tiles.mjs`

### 截图说明

5 张都已适配成商店要求的 **1280×800**（原始截图在 `store/screenshots-raw/` 备份）：

| 文件               | 内容             | 卖什么              |
| ---------------- | -------------- | ---------------- |
| `01-main.png`    | X 页面 + 侧边栏真实场景 | 一眼看懂怎么用          |
| `02-article.png` | 长文章抓取成功        | 支持 X Articles 长文 |
| `03-results.png` | 生成结果 + 诊断报告    | 3 条不同角度 + 自检能力   |
| `04-usage.png`   | Token 用量统计     | 成本看得见            |
| `05-panel.png`   | 侧边栏全貌（分栏排版）    | 功能清单             |

处理脚本：`node tools/prep-screenshots.mjs`（自动裁掉浏览器标签栏、适配尺寸、  
竖屏图转分栏布局）。改了原始截图后重跑一次即可。

### 隐私政策必须放到公网

✅ **已部署完成**：`https://skyflybird86.github.io/x-reply-copilot/`

备用地址（同一份内容）：`https://skyflybird86.github.io/x-reply-copilot/privacy-policy.html`

部署脚本在 `tools/deploy-pages.mjs`，改完隐私政策后重新跑一次即可：

```bash
node tools/deploy-pages.mjs
```

> 原理：把 `store/privacy-policy.html` 同步到 `docs/` 目录，  
> GitHub Pages 的 source 设为 `main` 分支 `/docs`。

商店审核会**实际访问这个 URL**，404、跳转到通用条款页、需要登录 —— 都会被打回。  
改动隐私政策后一定要重新部署，否则审的还是旧版。

---

## 三、「其他字段」三个 URL 怎么填

商店后台的「其他字段」里有三个 URL 字段，作用和填法不一样：

| 字段 | 填什么 | 我们的地址 |
|---|---|---|
| **官方网址** | 扩展的官方网站。**必须是在 Google 注册并验证过的网站**（Search Console 验证），否则后台会提示"未找到任何已注册的网址" | 见下方说明 |
| **首页网址** | 指向内容对应的网站链接 | `https://skyflybird86.github.io/x-reply-copilot/` |
| **支持信息页面网址** | 帮助/支持页面 | `https://skyflybird86.github.io/x-reply-copilot/support.html` |

**隐私政策**（在「隐私」分区，不在这三个字段里）：

```
https://skyflybird86.github.io/x-reply-copilot/privacy-policy.html
```

### ⚠️ 官方网址这一栏需要额外操作

后台提示"未找到任何已注册的网址"，是因为 Google 要求这个域名
**在 Google Search Console 里验证过**。`github.io` 子域不算已注册网站。

三个可选方案：

**方案 A（推荐，最省事）**：如果这三个字段里官方网址可以留空，
先留空提交 —— 首页网址和支持页已经够了，审核不会因此卡住。

**方案 B（有自己的域名）**：
1. 域名解析到 GitHub Pages，加 `CNAME` 文件写你的域名
2. 在 [Search Console](https://search.google.com/search-console) 添加该域名
3. 用「域名资源」+ DNS TXT 记录验证
4. 把 `https://你的域名/` 填进官方网址

**方案 C（用 GitHub Pages 子域）**：
1. Search Console 添加 `skyflybird86.github.io`（URL 前缀资源）
2. 用 HTML 文件验证方式上传验证文件到 `docs/` 目录
3. 验证通过后填 `https://skyflybird86.github.io/x-reply-copilot/`
   （注：有些情况下子域验证不被接受，那就走方案 A 或 B）

> 三个页面已经部署好了，源码在 `docs/` 目录，
> 改完跑 `node tools/deploy-pages.mjs` 即可同步上线。

---

## 四、提交步骤

1. 开发者后台 → **「添加新商品」**
2. 上传 `dist/x-reply-copilot-1.0.0.zip`
3. 填写商店页信息（照 `store/listing.md` 抄）
   - 名称：`X Reply Copilot — 真人感回复助手`
   - 简短说明（132 字符内）
   - 详细说明
   - 类别：Productivity
   - 截图：至少 1 张，建议 3~5 张
4. **隐私实践**：按 `store/listing.md` 里的表格勾选
5. **权限说明**：按 `store/listing.md` 的「权限说明」章节填（审核员会逐条对照代码）
6. 隐私政策 URL：填上面部署好的地址
7. 提交审核

---

## 五、审核可能问什么 & 怎么答

都写在 `store/listing.md` 的「常见审核问题预判」里了。核心三条：

| 问题                                                  | 要点                                          |
| --------------------------------------------------- | ------------------------------------------- |
| 为什么需要 `scripting`？                                  | 用户点击"抓取"时才执行，读取当前 X 页面推文正文，这是核心功能           |
| `optional_host_permissions` 里的 `https://*/*` 是不是太宽？ | 安装时不申请。主流 API 支持 CORS 根本用不上，只有自建服务才按需申请单个域名 |
| 会不会自动发推文？                                           | 不会。只填入回复框，发送由用户本人完成，代码里没有发布 API 调用          |

---

## 六、审核时间预期

| 情况       | 时间      |
| -------- | ------- |
| 普通提交     | 1~3 天   |
| 首次发布新扩展  | 3~7 天   |
| 触发人工深度审核 | 可能到 2 周 |

**我们做了什么来避免深度审核**：

- `host_permissions` 只写 `x.com` / `twitter.com`，**没有通配符**（这是最常见的触发点）
- 删掉了声明但没用的 `activeTab`
- 没有 `tabs`、`cookies`、`history`、`webRequest` 等敏感权限
- 没有 `eval` / `new Function` / 远程脚本
- 没有第三方 SDK、统计、广告代码

如果还是收到"深度审核"提示，那只是**延迟通知不是拒审**，耐心等即可。

---

## 七、版本更新流程

以后改了代码：

```bash
# 1. 改 manifest.json 的 version（必须比商店当前版本高）
#    "version": "1.0.1"

# 2. 打包（自动跑检查）
node tools/package.mjs

# 3. 开发者后台 → 你的扩展 → 「发布新版本」→ 上传新 zip
```

`tools/package.mjs` 会自动做这些检查：

- 所有 JS 用 Node 的 ESM 解析器验语法（**这一步抓到过真 bug**：注释里的 `*/` 提前闭合导致整个模块加载失败）
- manifest 字段齐全、长度合规
- manifest / HTML / import 引用的文件都存在
- 无远程代码加载
- 声明的权限在代码里都有使用
- `host_permissions` 无通配符

---

## 八、常见问题

**Q：能不能不发布商店，自己用？**  
A：可以。`chrome://extensions/` → 加载已解压的扩展程序就行，不需要商店。

**Q：审核被拒了怎么办？**  
A：后台会写明原因。最常见的是"权限与功能不匹配"或"隐私政策不充分"，改完重新打包提交即可。注意**每次提交都要递增 version 号**。

**Q：为什么商店名字要带英文？**  
A：Chrome 商店全球统一，无法按地区显示不同名称。名称里的英文是必要的，中文在描述里。

**Q：能不能改成自己的 Logo？**  
A：把 `icons/` 下 4 个尺寸的 PNG 换掉即可，规格 16/32/48/128。

---

## 九、发布前的自查清单

- [x] 开发者账号已注册（5 美元）
- [x] 隐私政策已部署到公网 URL，浏览器能直接打开
- [x] 首页网址填 `https://skyflybird86.github.io/x-reply-copilot/`
- [x] 支持信息页面网址填 `https://skyflybird86.github.io/x-reply-copilot/support.html`
- [x] 官方网址：留空（方案 A）或已用 Search Console 验证过的域名（方案 B/C）
- [x] `node tools/package.mjs` 通过
- [x] 解压 zip 后手动加载一次，功能正常
- [x] 商店文案已填（照 `store/listing.md`）
- [x] 截图已准备（1280×800，5 张）
- [x] 宣传图块已准备（440×280 / 1400×560）
- [x] 隐私实践表格已勾选
- [x] 权限说明已按「权限与功能对应」填写
- [x] version 号 ≥ 1.0.0
- [ ] 提交审核
