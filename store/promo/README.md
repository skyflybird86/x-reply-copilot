# 宣传图块（Promo Tiles）

Chrome Web Store 商店页的推广位素材。

| 文件 | 尺寸 | 格式 | 大小 |
|---|---|---|---|
| `small-promo-tile.png` | 440×280 | 24 位 RGB（无 alpha） | 42 KB |
| `small-promo-tile.jpg` | 440×280 | JPEG q92 | 22 KB |
| `extra-large-promo-tile.png` | 1400×560 | 24 位 RGB（无 alpha） | 131 KB |
| `extra-large-promo-tile.jpg` | 1400×560 | JPEG q92 | 76 KB |

> 商店要求 **JPEG 或 24 位 PNG（不能有 alpha 透明层）**。
> 两份都给了：PNG 画质无损，JPEG 体积小。优先传 PNG。

## 上传位置

| 图块 | 后台字段 | 建议 |
|---|---|---|
| 440×280 | **小型宣传图块（Small promo tile）** | ✅ 建议做 |
| 1400×560 | **最大型宣传图块（Extra large promo tile）** | ⭕ 可选 |

**小型宣传图块**出现在搜索结果页、相关扩展推荐位、手机商店的横向卡片 ——
用户逛商店时全靠这张图决定点不点，所以文案要极简、一眼能认。

**最大型宣传图块**是详情页顶部的大横幅，宽度大，适合完整叙事。

## 设计说明

- **440×280**：左半是产品名 + 一句话价值（「告别 AI 味」），右半是放大的侧边栏实景。
  小尺寸下文字占比高才看得清。
- **1400×560**：左半是放大的侧边栏界面（不是整屏截图，整屏塞进来细节全糊），
  右半是四条核心卖点 + 品牌信息。

配色沿用扩展图标：深墨青底 `#0F1419` + 蓝色强调 `#1D9BF0`。

## 重新生成

```bash
node tools/make-promo-tiles.mjs
```

依赖 `store/screenshots/` 里的截图（先跑 `node tools/prep-screenshots.mjs`）。
改了截图后按顺序跑这两个脚本即可。
