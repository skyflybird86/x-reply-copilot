#!/usr/bin/env node
/**
 * 生成 Chrome Web Store 宣传图块
 *
 * 规格（商店后台要求）：
 *   小型宣传图块  Small promo tile     440×280
 *   最大型宣传图块 Extra large promo   1400×560
 *   格式：JPEG 或 24 位 PNG（无 alpha 透明层）
 *
 * 设计取向：
 *   小图 440×280  —— 缩略识别位，用户在搜索结果页一眼扫过
 *                     → 大字标题 + 产品核心剪影 + 极简
 *   大图 1400×560 —— 详情页顶部横幅，完整叙事
 *                     → 左产品实景 + 右卖点文案
 *
 * 用法：node tools/make-promo-tiles.mjs
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { execFileSync } from 'child_process';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'store', 'promo');
if (!fs.existsSync(OUT)) fs.mkdirSync(OUT, { recursive: true });

// ── 品牌色（沿用扩展图标）──
const BG = (15, 20, 25);
const BG2 = (20, 27, 34);
const ACCENT = (29, 155, 240);
const FG = (231, 233, 234);
const DIM = (138, 152, 164);

const py = `
from PIL import Image, ImageDraw, ImageFont
import os, sys

ROOT, OUT = sys.argv[1], sys.argv[2]
BG = (15, 20, 25); BG2 = (20, 27, 34)
ACCENT = (29, 155, 240); FG = (231, 233, 234); DIM = (138, 152, 164)

F_REG = '/System/Library/Fonts/Hiragino Sans GB.ttc'
F_BOLD = '/System/Library/Fonts/STHeiti Medium.ttc'
font = lambda p, s: ImageFont.truetype(p, s)

def load(name):
    im = Image.open(os.path.join(ROOT, 'store/screenshots', name)).convert('RGB')
    return im

def icon(size):
    im = Image.open(os.path.join(ROOT, 'icons/icon128.png')).convert('RGBA')
    return im.resize((size, size), Image.LANCZOS)

def round_paste(canvas, im, box, radius=12):
    """把 im 按 box 等比缩放后带圆角贴进 canvas"""
    x, y, w, h = box
    ratio = im.width / im.height
    tw, th = w, h
    if ratio > tw/th:
        nw, nh = tw, int(tw/ratio)
    else:
        nh, nw = th, int(th*ratio)
    im2 = im.resize((max(1,nw), max(1,nh)), Image.LANCZOS)
    # 居中裁切到目标框
    if im2.width > tw:
        left = (im2.width - tw)//2
        im2 = im2.crop((left, 0, left+tw, th))
    else:
        top = (im2.height - th)//2
        im2 = im2.crop((0, top, tw, top+th))
    mask = Image.new('L', (tw, th), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0,0,tw-1,th-1], radius=radius, fill=255)
    canvas.paste(im2, (x + (tw-im2.width)//2, y + (th-im2.height)//2), mask)

def gradient(w, h):
    """竖向渐变底"""
    g = Image.new('RGB', (1, h))
    d = ImageDraw.Draw(g)
    for y in range(h):
        t = y / max(1, h-1)
        d.point((0, y), fill=(int(15+10*t), int(20+14*t), int(25+18*t)))
    return g.resize((w, h), Image.BILINEAR)

# ══════════════ 小型宣传图块 440×280 ══════════════
W, H = 440, 280
c = gradient(W, H)
d = ImageDraw.Draw(c)

# 右侧产品剪影（从 01-main 裁出侧边栏部分 —— 05-panel 是分栏图，裁不出产品主体）
try:
    main = load('01-main.png')
    # 01-main 右侧是扩展侧边栏，取右 28%
    sw = int(main.width * 0.30)
    side = main.crop((main.width - sw, 0, main.width, main.height))
    round_paste(c, side, (252, 24, 164, 232), radius=10)
except Exception as e:
    print('main 载入失败:', e)

# 左侧文字区
d.text((26, 36), 'X 真人感', font=font(F_BOLD, 32), fill=FG)
d.text((26, 76), '回复助手', font=font(F_BOLD, 32), fill=FG)

# 蓝色下划线
d.rounded_rectangle([26, 120, 92, 125], radius=2, fill=ACCENT)

d.text((26, 142), '告别 AI 味', font=font(F_REG, 18), fill=ACCENT)
d.text((26, 172), '3 条像人写的回复', font=font(F_REG, 16), fill=DIM)
d.text((26, 198), '长文也能读', font=font(F_REG, 16), fill=DIM)
d.text((26, 224), '数据不出浏览器', font=font(F_REG, 16), fill=DIM)

# 左下角小图标
ic = icon(26)
c.paste(ic, (26, 244), ic)

c.save(os.path.join(OUT, 'small-promo-tile.png'), 'PNG')
print('small-promo-tile.png 440x280')

# ══════════════ 最大型宣传图块 1400×560 ══════════════
W2, H2 = 1400, 560
c2 = gradient(W2, H2)
d2 = ImageDraw.Draw(c2)

# 左侧主视觉：裁出侧边栏放大展示（整屏塞进来细节全糊）
try:
    main = load('01-main.png')
    sw = int(main.width * 0.30)
    side = main.crop((main.width - sw, 0, main.width, main.height))
    round_paste(c2, side, (72, 68, 480, 424), radius=16)
except Exception as e:
    print('main 载入失败:', e)

# 右侧文案区
tx = 620
d2.text((tx, 88), '在 X 上写评论，', font=font(F_BOLD, 42), fill=FG)
d2.text((tx, 140), '别再用 AI 腔', font=font(F_BOLD, 42), fill=FG)
d2.rounded_rectangle([tx, 200, tx+96, 206], radius=3, fill=ACCENT)

items = [
    ('读推文，也读长文章', 'X Articles 长文精准抓正文，自动排除侧栏干扰'),
    ('4 种互动倾向', '共鸣 / 干货 / 反驳 / 幽默，一键切换不用改提示词'),
    ('7 套人设模板', '懒得配置也能直接用，选完还能逐句改成自己的'),
    ('Token 用量可见', '累计消耗、大致花费一目了然'),
]
y = 246
for t1, t2 in items:
    d2.ellipse([tx, y+7, tx+8, y+15], fill=ACCENT)
    d2.text((tx+22, y), t1, font=font(F_BOLD, 23), fill=FG)
    d2.text((tx+22, y+30), t2, font=font(F_REG, 16), fill=DIM)
    y += 70

# 右侧底部：品牌 + 标签
ic2 = icon(34)
c2.paste(ic2, (tx, 492), ic2)
d2.text((tx+46, 498), 'X Reply Copilot', font=font(F_BOLD, 19), fill=FG)
d2.text((tx+240, 500), '纯本地运行 · 数据不出浏览器', font=font(F_REG, 15), fill=DIM)

c2.save(os.path.join(OUT, 'extra-large-promo-tile.png'), 'PNG')
print('extra-large-promo-tile.png 1400x560')
`;

execFileSync('python3', ['-c', py, ROOT, OUT], { encoding: 'utf8', stdio: 'inherit' });

// 商店要求 JPEG 或 24 位 PNG（无 alpha）—— 转成 24 位 RGB
const convert = `
from PIL import Image
import os, sys
OUT = sys.argv[1]
for f in ['small-promo-tile.png', 'extra-large-promo-tile.png']:
    p = os.path.join(OUT, f)
    im = Image.open(p).convert('RGB')   # 24 位 RGB，无 alpha
    im.save(p, 'PNG', optimize=True)
    # 同时给一份 JPEG（体积更小，商店同样接受）
    im.save(p.replace('.png', '.jpg'), 'JPEG', quality=92, optimize=True)
    print(f'{f} → 24位 RGB ✓  {im.size}  {os.path.getsize(p)//1024} KB')
`;
execFileSync('python3', ['-c', convert, OUT], { encoding: 'utf8', stdio: 'inherit' });

console.log(`\n产物目录: ${OUT}`);
console.log('上传到商店后台的「宣传图块」区域');
