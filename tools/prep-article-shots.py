#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
把插件界面原始截图处理成公众号文章可用版本。

和商店截图（prep-screenshots.mjs）的区别：
- 商店要 1280x800 严格比例 + PNG 无 alpha
- 文章要"看得清 + 体积小"，公众号正文容器只有 677px，
  但单图有 2MB 上限，原图 800KB+ 放 5 张进去会卡

处理策略：
1. 裁掉顶部浏览器标签栏 / macOS 状态栏（纯装饰，白边判断）
2. 缩到 1600px 宽（2.4 倍容器宽度，高清不糊）
3. 转 JPEG q86（体积降到原图 1/5，视觉无损）

用法：python3 prep-article-shots.py
"""
import os
from PIL import Image, ImageChops

SRC = "/Users/liuyi/code/x-reply-copilot/store/screenshots-raw"
DST = "/Users/liuyi/Library/Mobile Documents/iCloud~md~obsidian/Documents/Obsidian/01自媒体运营/00 文章库/AI工具教程/图片"

# 语义命名 → 源文件 hash 前缀
MAPPING = [
    ("20-真实使用场景", "b9e0f1b3-d092-4ca2-bd90-8223a8dd4efe"),
    ("21-配置页与生成结果", "dfa3a29c-fecb-42a2-8b9b-6487df5bffab"),
    ("22-侧边栏界面细节", "5806f2ae-2556-4594-b134-ef37766099ae"),
    ("23-长文章抓取成功", "5f8d263d-0e56-4ba2-9175-0975f95d2fe7"),
    ("24-时间线抓取与快速回复", "52fc489d-0e82-47dc-880d-4785a90d9434"),
]

TARGET_W = 1600
TOP_CROP_PX = 78          # 浏览器标签栏高度
JPEG_QUALITY = 86


def strip_top_chrome(im):
    """裁掉顶部浏览器标签栏 / 状态栏

    判断逻辑：顶部区域如果颜色方差很小（接近纯色），说明是装饰条，
    直接裁掉固定高度；否则保留（可能本来就是内容）。
    """
    if im.height < 600:
        return im
    top = im.crop((0, 0, im.width, 90)).convert("L")
    data = list(top.getdata())
    mean = sum(data) / len(data)
    var = sum((x - mean) ** 2 for x in data) / len(data)
    std = var ** 0.5
    # 纯色条（标签栏/状态栏）方差极小
    if std < 14:
        return im.crop((0, TOP_CROP_PX, im.width, im.height))
    return im


def trim_white(im):
    """裁掉四周纯白边距"""
    rgb = im.convert("RGB")
    bg = Image.new("RGB", rgb.size, rgb.getpixel((0, 0)))
    bbox = ImageChops.difference(rgb, bg).getbbox()
    if bbox:
        pad = 6
        return im.crop((
            max(0, bbox[0] - pad), max(0, bbox[1] - pad),
            min(im.width, bbox[2] + pad), min(im.height, bbox[3] + pad),
        ))
    return im


def main():
    os.makedirs(DST, exist_ok=True)
    index = {}
    for f in os.listdir(SRC):
        if f.endswith(".png"):
            # 文件名形如 <uuid>.png 或 <uuid>_MD5.png，都取前 36 位 hash
            index[f.split("_")[0][:36]] = os.path.join(SRC, f)

    for name, h in MAPPING:
        src = index.get(h)
        if not src:
            print(f"  ❌ 找不到 {name} ({h[:12]})")
            continue

        im = Image.open(src).convert("RGB")
        before = im.size
        im = strip_top_chrome(im)
        im = trim_white(im)
        if im.width > TARGET_W:
            ratio = TARGET_W / im.width
            im = im.resize((TARGET_W, int(im.height * ratio)), Image.LANCZOS)

        out = os.path.join(DST, f"{name}.jpg")
        im.save(out, "JPEG", quality=JPEG_QUALITY, optimize=True, progressive=True)
        print(f"  ✅ {name}.jpg  {before[0]}x{before[1]} → {im.size[0]}x{im.size[1]}  {os.path.getsize(out)//1024}KB")


if __name__ == "__main__":
    main()
