#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
把 Obsidian 里的认证流程截图处理成公众号可用尺寸。

为什么要处理：
1. 原图 3000+ 像素宽，公众号正文容器只有 677px，直接传会被压缩到看不清
2. 浏览器截图带大量空白边距，主体内容只占中间一部分
3. 统一裁到内容区 + 缩放到 1200px 宽（2x 屏清晰，1x 也够看）

用法：python3 prep-auth-shots.py
"""
import os
from PIL import Image, ImageChops

OBS = "/Users/liuyi/Library/Mobile Documents/iCloud~md~obsidian/Documents/Obsidian"
SRC_DIRS = [
    f"{OBS}/03项目经营/谷歌插件/_resources/00 google 开发者认证",
    f"{OBS}/03项目经营/谷歌插件/X平台帖子回复辅助插件/_resources/00 google 开发者认证",
]
DST = f"{OBS}/01自媒体运营/选题工作台/2026-12/Chrome扩展从想法到上线/图片"

# 语义命名 → 源文件（按 md 文档里的引用顺序）
MAPPING = [
    ("06-注册开发者账号", "f4e71d8d8fcf1a91a31690e214f1cdb6"),
    ("07-上传插件包", "097e39c7f35f151aac5903a0faef4215"),
    ("08-填写商品信息", "738ea8ab372cd0fcace502160d0bfd8d"),
    ("09-上传128图标", "34824c5c12a83bf73c668d979830c23e"),
    ("10-上传相关链接", "4aea7cc5af2c1f0394202cf84d4f962a"),
    ("11-隐私权声明", "898cebe9453af95af287828cc7e5de95"),
    ("12-权限理由", "1d34326f8165cf1f283b1d92079cb6e6"),
    ("13-单一用途", "2d18dddbc66d86d39a0b62a1fa059dc2"),
    ("14-数据使用", "a8e1cfcac78a44b0e49953e634487b29"),
    ("15-填写完成检查", "eec7f8c27cf0e3005bc03c51f8781ec9"),
    ("16-提请审核", "79a7b3f2e7916872d4d8bba8f65e3095"),
    ("17-提交完成", "191754932460defe5eacf4af39a7173d"),
    ("18-审核状态", "f040f776f46e4ff99ad29f38850251ce"),
    ("19-控制台入口", "94671c9c78829747ccdf1cfa4c234103"),
]

TARGET_W = 1200


def trim_white(im):
    """裁掉四周纯白边距"""
    rgb = im.convert("RGB")
    bg = Image.new("RGB", rgb.size, rgb.getpixel((0, 0)))
    diff = ImageChops.difference(rgb, bg)
    bbox = diff.getbbox()
    if bbox:
        pad = 12
        l = max(0, bbox[0] - pad)
        t = max(0, bbox[1] - pad)
        r = min(im.width, bbox[2] + pad)
        b = min(im.height, bbox[3] + pad)
        return im.crop((l, t, r, b))
    return im


def main():
    os.makedirs(DST, exist_ok=True)
    # 建索引：hash 前缀 → 完整路径
    index = {}
    for d in SRC_DIRS:
        if not os.path.isdir(d):
            continue
        for f in os.listdir(d):
            if f.endswith(".jpg"):
                index[f.split("_")[0]] = os.path.join(d, f)

    made = 0
    for name, h in MAPPING:
        src = index.get(h)
        if not src:
            print(f"  ❌ 找不到 {name} ({h[:12]})")
            continue
        im = Image.open(src)
        im = trim_white(im)
        if im.width > TARGET_W:
            ratio = TARGET_W / im.width
            im = im.resize((TARGET_W, int(im.height * ratio)), Image.LANCZOS)
        out = os.path.join(DST, f"{name}.jpg")
        im.convert("RGB").save(out, "JPEG", quality=88, optimize=True)
        print(f"  ✅ {name}.jpg  {im.size[0]}x{im.size[1]}  {os.path.getsize(out)//1024}KB")
        made += 1

    print(f"\n共处理 {made} 张 → {DST}")


if __name__ == "__main__":
    main()
