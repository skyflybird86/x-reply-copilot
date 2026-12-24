#!/usr/bin/env node
/**
 * 商店截图处理 —— 把任意尺寸的截图适配成 Chrome Web Store 要求的 1280×800
 *
 * 商店规格：1280×800 或 640×400，PNG/JPG，最多 5 张
 *
 * 处理策略（按图分类）：
 *  - 横屏宽图（比例接近 16:10）：等比缩放 + 居中，必要时轻微裁切
 *  - 竖屏窄图（手机截图）：缩放后居中放在深色背景上，两侧留白 + 描边
 *  - 去掉顶部的浏览器标签栏和 macOS 状态栏（占空间且无用）
 *
 * 用法：node tools/prep-screenshots.mjs
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { execFileSync } from 'child_process';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'store', 'screenshots');
const OUT = path.join(ROOT, 'store', 'screenshots-ready');
const W = 1280;
const H = 800;

if (!fs.existsSync(OUT)) fs.mkdirSync(OUT, { recursive: true });

// 清理旧产物
for (const f of fs.readdirSync(OUT)) {
  if (/\.(png|jpg)$/i.test(f)) fs.unlinkSync(path.join(OUT, f));
}

const files = fs.readdirSync(SRC).filter((f) => /\.(png|jpg|jpeg)$/i.test(f));
if (!files.length) {
  console.log('没有找到截图');
  process.exit(0);
}

// 命名映射（按内容排序后手动指定更有意义的文件名）
const ORDER = [
  { match: 'b9e0f1b3', name: '01-main', desc: '主界面：真实场景' },
  { match: 'dfa3a29c', name: '02-article', desc: '长文章抓取' },
  { match: '52fc489d', name: '03-results', desc: '生成结果与诊断' },
  { match: '5f8d263d', name: '04-usage', desc: 'Token 用量统计' },
  { match: '5806f2ae', name: '05-panel', desc: '侧边栏全貌' },
];

for (const f of files) {
  const meta = ORDER.find((o) => f.startsWith(o.match)) || {
    name: f.replace(/\.[^.]+$/, '').slice(0, 20),
    desc: f,
  };
  const src = path.join(SRC, f);
  const dst = path.join(OUT, `${meta.name}.png`);

  // 用 Python + PIL 做精确处理
  const py = `
from PIL import Image, ImageDraw, ImageFont
import sys, os

# 竖屏图的右侧说明文案（按图片名区分）
META = {
  '5806f2ae': (['一个侧边栏，', '解决整条评论链路'],
               ['· 一键抓取当前推文正文',
                '· 四个互动倾向切换',
                '· 3 条不同角度的回复',
                '· 复制 / 填入回复框',
                '· Token 用量实时可见']),
}
src, dst, W, H = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])
key = os.path.basename(src)[:8]
TITLE, BODY = META.get(key, (['完整工作流', '一次搞定'], ['']))

im = Image.open(src).convert('RGB')
ow, oh = im.size

# 1) 裁掉顶部的浏览器标签栏/系统状态栏（纯装饰，占位置）
def flat_ratio(img):
    px = img.crop((0, 0, img.width, max(1, int(img.height*0.12)))).convert('L')
    data = list(px.get_flattened_data() if hasattr(px,'get_flattened_data') else px.getdata())
    if not data: return 1.0
    mean = sum(data)/len(data)
    var = sum((x-mean)**2 for x in data)/len(data)
    return var ** 0.5

top_var = flat_ratio(im)
if top_var < 12 and oh > 600:
    im = im.crop((0, 90, ow, oh))
    ow, oh = im.size

canvas = Image.new('RGB', (W, H), (15, 20, 25))
margin = 24
tw, th = W - margin*2, H - margin*2
ratio = ow/oh
target_ratio = tw/th

if ratio > target_ratio:
    new_w = tw
    new_h = int(tw / ratio)
    if new_h < th:
        new_h = th
        new_w = int(th * ratio)
    im2 = im.resize((max(1,new_w), max(1,new_h)), Image.LANCZOS)
    if im2.width > tw:
        left = (im2.width - tw)//2
        im2 = im2.crop((left, 0, left+tw, th))
    else:
        top = (im2.height - th)//2
        im2 = im2.crop((0, top, tw, top+th))
    canvas.paste(im2, (margin, margin))
else:
    # 原图更窄（竖屏截图）→ 改用分栏：主体放大居左，右侧配卖点说明
    # 纯留白会让主体太小、看不清细节
    side_w = 420
    main_w = W - margin*2 - side_w - 24
    avail_h = H - margin*2

    scale = min(avail_h / oh, main_w / ow)
    new_w, new_h = max(1, int(ow*scale)), max(1, int(oh*scale))
    im2 = im.resize((new_w, new_h), Image.LANCZOS)

    mx = margin + (main_w - new_w)//2
    my = margin + (avail_h - new_h)//2
    canvas.paste(im2, (mx, my))

    # 右侧卖点说明（竖屏图适合配文字）
    tx = margin + main_w + 32
    try:
        from PIL import ImageFont
        # 优先用系统中文字体
        font_paths = [
            '/System/Library/Fonts/PingFang.ttc',
            '/System/Library/Fonts/Hiragino Sans GB.ttc',
            '/Library/Fonts/Arial Unicode.ttf',
        ]
        fp = next((p for p in font_paths if os.path.exists(p)), None)
        f_title = ImageFont.truetype(fp, 34) if fp else ImageFont.load_default()
        f_body = ImageFont.truetype(fp, 19) if fp else ImageFont.load_default()
        f_small = ImageFont.truetype(fp, 17) if fp else ImageFont.load_default()
    except Exception:
        f_title = f_body = f_small = ImageFont.load_default()

    d3 = ImageDraw.Draw(canvas)
    ty = margin + 20
    d3.text((tx, ty), TITLE[0], font=f_title, fill=(231, 233, 234))
    ty += 48
    d3.text((tx, ty), TITLE[1] if len(TITLE) > 1 else '', font=f_title, fill=(231, 233, 234))
    ty += 64
    for line in BODY:
        d3.text((tx, ty), line, font=f_body, fill=(140, 152, 163))
        ty += 30
    ty += 20
    d3.text((tx, ty), 'X Reply Copilot', font=f_small, fill=(29, 155, 240))

canvas.save(dst, 'PNG', optimize=True)
print(f'{dst} {canvas.size}')
`;
  try {
    const out = execFileSync('python3', ['-c', py, src, dst, String(W), String(H)], {
      encoding: 'utf8',
    });
    const size = fs.statSync(dst).size;
    console.log(`✅ ${meta.name}.png  ${meta.desc}  ${(size / 1024).toFixed(0)} KB`);
  } catch (e) {
    console.error(`❌ ${f}: ${e.stderr || e.message}`);
  }
}

console.log(`\n产物目录: ${OUT}`);
console.log('把这里的图复制到 store/screenshots/ 再上传商店');
