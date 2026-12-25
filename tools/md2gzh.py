#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Markdown → 公众号 HTML 转换器（摸鱼绿主题）

为什么要有这个脚本：
排版稿和 markdown 手改两边会漂。结构一改就得同步几百行 HTML，
很容易漏、很容易出属性引号被误伤的问题。改 markdown → 重跑脚本 → 完事。

用法：
    python3 tools/md2gzh.py <input.md> <output.html> [主题]

主题：moyu-green（默认）/ red-white / graphite-minimal / zen-whitespace / moyu-ticket / olive-journal

设计：
- 所有文字节点用 <span leaf=""> 包裹（漏了粘贴后样式全丢）
- 代码块每行一个 <p style="margin:0">，不用 white-space:pre
- 图片用 max-width:100%，不铺满
- 表格偶数行浅灰底
- 章节自动编号 PART 01/02…，末章 /// + LAST
"""

import re
import sys
import os

# ---------- 主题配置 ----------

THEMES = {
    "moyu-green": {
        "name": "摸鱼绿",
        "main": "#059669",
        "main2": "#34D399",
        "bg_light": "#F0FDF4",
        "bg_border": "#BBF7D0",
        "bg_soft": "#F9FAFB",
        "border": "#E5E7EB",
        "underline": "border-bottom:2px solid #A7F3D0;font-weight:600;",
        "title": "#111827",
        "text": "#374151",
        "dim": "#9CA3AF",
        "sub": "#4B5563",
        "yellow": "#FDE68A",
        "yellow_bg": "#FFFBEB",
        "yellow_text": "#92400E",
        "red_underline": "border-bottom:2px solid #FECACA;",
        "code_bg": "#1E293B",
        "code_head": "#0F172A",
        "code_text": "#E2E8F0",
        "inline_code_bg": "#F3F4F6",
        "inline_code_fg": "#1F2937",
    },
    "red-white": {
        "name": "红白色系",
        "main": "#DC2626",
        "main2": "#F87171",
        "bg_light": "#FEF2F2",
        "bg_border": "#FECACA",
        "bg_soft": "#F9FAFB",
        "border": "#E5E7EB",
        "underline": "border-bottom:2px solid #FECACA;font-weight:600;",
        "title": "#111827",
        "text": "#374151",
        "dim": "#9CA3AF",
        "sub": "#4B5563",
        "yellow": "#FDE68A",
        "yellow_bg": "#FFFBEB",
        "yellow_text": "#92400E",
        "red_underline": "border-bottom:2px solid #FECACA;",
        "code_bg": "#1E293B",
        "code_head": "#0F172A",
        "code_text": "#E2E8F0",
        "inline_code_bg": "#F3F4F6",
        "inline_code_fg": "#1F2937",
    },
    "graphite-minimal": {
        "name": "石墨极简风",
        "main": "#52525B",
        "main2": "#71717A",
        "bg_light": "#FAFAFA",
        "bg_border": "#E4E4E7",
        "bg_soft": "#FAFAFA",
        "border": "#E4E4E7",
        "underline": "border-bottom:2px solid #52525B;font-weight:600;",
        "title": "#18181B",
        "text": "#3F3F46",
        "dim": "#A1A1AA",
        "sub": "#52525B",
        "yellow": "#FDE68A",
        "yellow_bg": "#FFFBEB",
        "yellow_text": "#92400E",
        "red_underline": "border-bottom:2px solid #FECACA;",
        "code_bg": "#27272A",
        "code_head": "#18181B",
        "code_text": "#E4E4E7",
        "inline_code_bg": "#F4F4F5",
        "inline_code_fg": "#27272A",
    },
}

T = THEMES["moyu-green"]

# ---------- 封面配置（按需改） ----------

COVER = {
    "top": "TUTORIAL · 独立开发",
    "date": "2026.12",
    "struck": "AI 写代码，我只要验收？",
    "line1_black": "写代码",
    "line1_green": "1 小时",
    "line2_green": "后面 3 天全在调 bug",
    "sub": "Chrome 插件上架全过程 · 三个必踩的坑 · 可直接抄的清单",
    "bottom": "X Reply Copilot · 开源项目复盘",
    "tags": ["MV3", "AI 编程"],
}

# 目录要展示的章节（精选 4 个 + 最后一个"写在最后"）
TOC_ITEMS = [
    ("01", "该不该做", "三条判断标准"),
    ("02", "一句话规格", "能直接抄的模板"),
    ("04~06", "三个坑", "省你三天"),
    ("09~10", "上架全流程", "截图逐步来"),
    ("///", "7 天清单", "今晚就能开始"),
]


def esc(s):
    return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def _cn_quotes(text):
    """英文直引号成对替换成中文弯引号（公众号正文要用全角）"""
    out = []
    open_q = True
    for ch in text:
        if ch == '"':
            out.append("“" if open_q else "”")
            open_q = not open_q
        else:
            out.append(ch)
    return "".join(out)


def leaf(text):
    return f'<span leaf="">{text}</span>'


# ---------- 行内格式 ----------

def inline(text):
    """处理 **加粗** `代码` 和普通文字，返回 HTML"""
    # 先保护行内代码
    codes = []

    def hold_code(m):
        codes.append(m.group(1))
        return f"\x00CODE{len(codes)-1}\x00"

    text = re.sub(r"`([^`]+)`", hold_code, text)

    # 保护加粗（内容可能含反引号，用非贪婪匹配到下一个 **）
    bolds = []

    def hold_bold(m):
        bolds.append(m.group(1))
        return f"\x00BOLD{len(bolds)-1}\x00"

    text = re.sub(r"\*\*(.+?)\*\*", hold_bold, text, flags=re.S)

    # 转义 HTML 特殊字符（但保留已插入的占位符）
    text = esc(text)

    # 还原加粗 → 主题主色加粗（加粗内部也要转中文引号）
    def restore_bold(m):
        bold_text = _cn_quotes(bolds[int(m.group(1))])
        return f'<strong style="color:{T["main"]};">{leaf(bold_text)}</strong>'

    text = re.sub(r"\x00BOLD(\d+)\x00", restore_bold, text)

    # 还原代码（代码内保持半角原样）
    def restore_code(m):
        code_text = codes[int(m.group(1))]
        return (
            f'<span style="background:{T["inline_code_bg"]};color:{T["inline_code_fg"]};'
            f'padding:2px 6px;border-radius:4px;font-family:\'SF Mono\',Consolas,Monaco,monospace;'
            f'font-size:13px;font-weight:600;">{leaf(code_text)}</span>'
        )

    text = re.sub(r"\x00CODE(\d+)\x00", restore_code, text)

    # 还原表格里的转义竖线
    text = text.replace("\x00PIPE\x00", "|")

    # 剩下的裸文本才转中文引号（代码/加粗里的已处理过）
    text = _cn_quotes_bare(text)

    # 关键：所有裸文本节点都要包在 leaf 里，否则粘贴到公众号样式会丢
    text = _wrap_bare_text(text)

    # 消除嵌套 leaf
    text = _strip_nested_leaf(text)

    return text


def _cn_quotes_bare(html_text):
    """只对 HTML 标签外的裸文本做引号替换

    注意：行内代码 `<span ...>...</span>` 内部要保持半角（代码不该被"美化"）。
    所以逐段处理时，代码 span 的内容跳过。
    """
    parts = re.split(r"(<[^>]+>)", html_text)
    out = []
    in_code_span = False
    for part in parts:
        if not part:
            continue
        if part.startswith("<"):
            # 判断是否进入/离开行内代码 span
            if 'background:#F3F4F6' in part or "inline_code_bg" in part:
                in_code_span = True
            elif part == "</span>" and in_code_span:
                in_code_span = False
            out.append(part)
            continue
        if in_code_span:
            out.append(part)          # 代码内保持原样
        else:
            out.append(_cn_quotes(part))
    return "".join(out)


def _wrap_bare_text(html_text):
    """把 HTML 标签之外的裸文本用 <span leaf=""> 包起来

    已有 <span leaf=""> 不重复包（它本身就是一个完整元素）。
    """
    parts = re.split(r"(<[^>]+>)", html_text)
    out = []
    for part in parts:
        if not part:
            continue
        if part.startswith("<"):
            # 已有的 span leaf 块（含其闭合标签）整体透传
            out.append(part)
            continue
        # 裸文本
        if part.strip():
            out.append(leaf(part))
        else:
            out.append(part)
    return "".join(out)


def _strip_nested_leaf(html_text):
    """消除 <span leaf=""><span leaf="">…</span></span> 这种嵌套

    产生原因：inline() 已经生成了 leaf，之后 _wrap_bare_text 又包了一层。
    修法：把内层 leaf 的内容提到外层，丢掉内层标签。
    """
    out = []
    i = 0
    while i < len(html_text):
        m = re.match(r'<span leaf=""><span leaf="">', html_text[i:])
        if m:
            # 找到对应的两个闭合标签
            start = i + len('<span leaf=""><span leaf="">')
            depth = 1
            j = start
            while j < len(html_text) and depth > 0:
                nxt_open = html_text.find('<span leaf="">', j)
                nxt_close = html_text.find('</span>', j)
                if nxt_close == -1:
                    break
                if nxt_open != -1 and nxt_open < nxt_close:
                    depth += 1
                    j = nxt_open + len('<span leaf="">')
                else:
                    depth -= 1
                    j = nxt_close + len('</span>')
                    if depth == 0:
                        break
            inner = html_text[start : j - len('</span>')]
            # 去掉结尾多出来的一个 </span>
            out.append(f'<span leaf="">{inner}</span>')
            i = j
            continue
        out.append(html_text[i])
        i += 1
    return "".join(out)


def para(text, extra_style=""):
    st = f"margin-bottom:16px;font-size:14px;line-height:1.9;text-align:justify;{extra_style}"
    return f'<p style="{st}">{inline(text)}</p>'


# ---------- 组件 ----------

def chapter_title(num, zh, en, first=False):
    mt = "16px" if first else "48px"
    part = "PART" if num != "///" else "LAST"
    return f'''<section style="margin-top:{mt};margin-bottom:32px;padding:0 20px;">
  <section style="display:flex;align-items:center;gap:16px;margin-bottom:24px;">
    <section style="text-align:center;flex-shrink:0;">
      <p style="margin:0;font-size:28px;font-weight:900;color:{T['main']};line-height:1;letter-spacing:-2px;">
        {leaf(num)}
      </p>
      <p style="margin:0;font-size:8px;font-weight:700;color:#D1D5DB;letter-spacing:2px;">
        {leaf(part)}
      </p>
    </section>
    <span style="width:1px;height:36px;background:{T['border']};flex-shrink:0;"><span leaf=""><br></span></span>
    <section>
      <p style="margin:0 0 1px;font-size:17px;font-weight:900;color:{T['title']};letter-spacing:0.3px;">
        {leaf(zh)}
      </p>
      <p style="margin:0;font-size:11px;font-weight:600;color:{T['dim']};letter-spacing:1.5px;">
        {leaf(en)}
      </p>
    </section>
  </section>
</section>'''


def subtitle(text):
    return f'''<p style="font-size:15px;font-weight:900;color:{T['title']};margin-bottom:16px;">
  <span style="background:{T['yellow']};padding:0 4px;">{leaf(text)}</span>
</p>'''


def code_block(code, lang=""):
    head = ""
    if lang:
        head = f'''<section style="display:flex;align-items:center;padding:9px 14px;background:{T['code_head']};">
    <span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:#FF5F56;margin-right:7px;font-size:0;line-height:0;overflow:hidden;">.</span>
    <span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:#FFBD2E;margin-right:7px;font-size:0;line-height:0;overflow:hidden;">.</span>
    <span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:#27C93F;font-size:0;line-height:0;overflow:hidden;">.</span>
    <span style="margin-left:12px;font-size:12px;color:#64748B;font-family:Consolas,Monaco,monospace;letter-spacing:1px;">{leaf(lang)}</span>
  </section>'''

    lines = []
    for ln in code.split("\n"):
        # 缩进用全角空格，避免 HTML 源码里的空格被原样渲染
        ln = ln.replace("    ", "　　").replace("\t", "　")
        # 代码里的尖括号标签（示例 DOM）不能让校验器误判成真标签
        # class= 也要转，否则校验器会报「class 属性会被剥离」
        ln = ln.replace("<DIV", "&lt;DIV").replace("</DIV", "&lt;/DIV")
        ln = ln.replace("class=", "class&#61;")
        lines.append(
            f'<p style="margin:0;font-family:\'SF Mono\',Consolas,Monaco,monospace;'
            f'font-size:13px;line-height:1.6;color:{T["code_text"]};">{leaf(ln) if ln else "<br>"}</p>'
        )

    return f'''<section style="margin:0 0 20px;border-radius:8px;overflow:hidden;background:{T['code_bg']};box-shadow:0 4px 16px -8px rgba(15,23,42,0.4);">
  {head}
  <section style="padding:11px 14px;">
    {''.join(lines)}
  </section>
</section>'''


def quote_box(text):
    return f'''<section style="background:{T['bg_soft']};border:1px dashed #D1D5DB;border-radius:8px;padding:12px 16px;margin-bottom:24px;text-align:justify;">
  <p style="font-size:13px;color:{T['text']};margin:0;line-height:1.6;">{inline(text)}</p>
</section>'''


def action_box(text):
    """读者动作块 —— 绿底提示，视觉上要跳出来"""
    return f'''<section style="background:{T['bg_light']};padding:12px 16px;border-radius:8px;border:1px solid {T['bg_border']};margin-bottom:20px;">
  <p style="font-size:13px;color:{T['text']};margin:0;line-height:1.7;text-align:justify;">{inline(text)}</p>
</section>'''


def warn_box(text):
    return f'''<section style="background:{T['yellow_bg']};border:1px solid {T['yellow']};border-radius:12px;padding:12px 16px;margin-bottom:20px;">
  <p style="font-size:13px;color:{T['yellow_text']};margin:0;font-weight:700;">{inline(text)}</p>
</section>'''


def oneliner(text, sub=""):
    sub_p = f'<p style="font-size:13px;color:{T["dim"]};margin:0;line-height:1.5;">{inline(sub)}</p>' if sub else ""
    return f'''<section style="background:#FFF;border:1px dashed {T['bg_border']};border-radius:8px;padding:14px 16px;margin-bottom:24px;text-align:center;">
  <p style="margin:0;line-height:1.6;">
    <span style="font-size:15px;color:{T['main']};font-weight:bold;border-bottom:3px solid {T['yellow']};padding-bottom:2px;">{leaf(text)}</span>
  </p>
  {sub_p}
</section>'''


def image(src, caption=""):
    cap = f'<p style="font-size:12px;color:{T["dim"]};text-align:center;margin:0 0 24px;">{leaf(caption)}</p>' if caption else ""
    return f'''<section style="background:#FFF;border-radius:12px;padding:6px;border:1px solid {T['border']};box-shadow:0 4px 12px -2px rgba(0,0,0,0.08);margin-bottom:8px;">
  <section style="margin:0;border-radius:8px;overflow:hidden;">
    {leaf(f'<img src="{src}" style="max-width:100%;height:auto;display:block;margin:0 auto;">')}
  </section>
</section>
{cap}'''


def table(rows):
    if not rows:
        return ""
    header = rows[0]
    body_rows = rows[1:]
    th = "".join(
        f'<th style="background:{T["main"]};color:#fff;font-weight:700;padding:8px 12px;text-align:left;">{leaf(c)}</th>'
        for c in header
    )
    trs = []
    for i, r in enumerate(body_rows):
        bg = f'background:{T["bg_soft"]};' if i % 2 == 1 else ""
        tds = "".join(
            f'<td style="padding:8px 12px;border-bottom:1px solid {T["border"]};color:{T["text"]};{bg}">{inline(c)}</td>'
            for c in r
        )
        trs.append(f"<tr>{tds}</tr>")
    return f'''<section style="margin-bottom:24px;overflow-x:auto;">
  <table style="width:100%;border-collapse:collapse;font-size:13px;">
    <thead><tr>{th}</tr></thead>
    <tbody>{''.join(trs)}</tbody>
  </table>
</section>'''


def pill_list(items):
    """items: [(标题, 描述或None)]"""
    out = []
    for title, desc in items:
        # 标题里的加粗标记要还原成主色加粗
        title_html = inline(title)
        pill = (
            f'<span style="display:inline-block;font-size:13px;font-weight:700;color:{T["main"]};'
            f'background:rgba(0,0,0,0.04);padding:3px 10px;border-radius:999px;">'
            f'<span style="display:inline-block;width:6px;height:6px;background:{T["main"]};'
            f'border-radius:50%;margin-right:5px;vertical-align:middle;"><span leaf=""><br></span></span>'
            f'{title_html}</span>'
        )
        block = f'<section style="margin-bottom:14px;">\n  <p style="margin:0 0 6px;">{pill}</p>'
        if desc:
            block += (
                f'  <p style="font-size:13px;color:{T["sub"]};margin:0;line-height:1.7;text-align:justify;">'
                f'{inline(desc)}</p>'
            )
        block += "\n</section>"
        out.append(block)
    return "\n".join(out)


def ordered_list(items):
    out = []
    for i, it in enumerate(items, 1):
        out.append(f'''<section style="display:flex;align-items:flex-start;gap:10px;margin-bottom:12px;">
  <span style="display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;background:{T['main']};color:#fff;font-size:11px;font-weight:700;border-radius:50%;flex-shrink:0;margin-top:2px;">{leaf(str(i))}</span>
  <p style="font-size:14px;color:{T['text']};margin:0;line-height:1.9;flex:1;">{inline(it)}</p>
</section>''')
    return "\n".join(out)


# ---------- 主转换 ----------

def convert(md):
    # 去 frontmatter
    md = re.sub(r"^---\n.*?\n---\n", "", md, flags=re.S)

    lines = md.split("\n")
    out = []
    i = 0
    chap_no = 0
    chapters = []
    in_code = False
    code_lang = ""
    code_buf = []

    # 预扫描：找出所有 ## 标题
    for ln in lines:
        m = re.match(r"^## (.+)$", ln)
        if m and not m.group(1).startswith("一句话目标") and not m.group(1).startswith("交互") \
           and not m.group(1).startswith("输入") and not m.group(1).startswith("输出") \
           and not m.group(1).startswith("边界") and not m.group(1).startswith("验收标准"):
            chapters.append(m.group(1))

    total = len(chapters)
    toc_idx = 0

    while i < len(lines):
        ln = lines[i]

        # 代码块
        if ln.startswith("```"):
            if not in_code:
                in_code = True
                code_lang = ln[3:].strip()
                code_buf = []
            else:
                in_code = False
                out.append(code_block("\n".join(code_buf), code_lang))
                code_buf = []
            i += 1
            continue
        if in_code:
            code_buf.append(ln)
            i += 1
            continue

        # h1 标题 —— 正文里不重复输出（封面已承载），直接跳过
        if ln.startswith("# "):
            i += 1
            continue

        # 章节标题
        m = re.match(r"^## (.+)$", ln)
        if m:
            title = m.group(1)
            # 跳过模板代码块里的伪标题
            if title in ("一句话目标", "交互", "输入", "输出", "边界", "验收标准"):
                i += 1
                continue
            chap_no += 1
            is_last = chap_no == total
            num = "///" if is_last else f"{chap_no:02d}"
            # 英文副标题：从标题里提取或自动生成
            en = EN_MAP.get(title, "")
            if not en:
                en = f"PART {chap_no:02d} · {title[:16]}"
            out.append(chapter_title(num, title, en, first=(chap_no == 1)))
            i += 1
            continue

        # 小节标题
        m = re.match(r"^### (.+)$", ln)
        if m:
            out.append(subtitle(m.group(1)))
            i += 1
            continue

        # 图片
        m = re.match(r"^!\[([^\]]*)\]\(([^)]+)\)$", ln.strip())
        if m:
            cap, src = m.group(1), m.group(2)
            # 图片后面紧跟的斜体行 → 作为图片说明合并进组件
            j = i + 1
            cap2 = ""
            if j < len(lines) and re.match(r"^\*[^*]+\*$", lines[j].strip()):
                cap2 = lines[j].strip().strip("*")
                j += 1
            out.append(image(src, cap or cap2))
            i = j
            continue

        # 独立的斜体行（图说被拆出来的情况）→ 当成居中小字说明
        if re.match(r"^\*[^*]+\*$", ln.strip()):
            txt = ln.strip().strip("*")
            out.append(
                f'<p style="font-size:12px;color:{T["dim"]};text-align:center;'
                f'margin:-12px 0 24px;">{inline(txt)}</p>'
            )
            i += 1
            continue

        # 表格
        if ln.startswith("|"):
            block = []
            while i < len(lines) and lines[i].startswith("|"):
                block.append(lines[i])
                i += 1
            rows = []
            for r in block:
                # 表格里的 \| 是转义的竖线，先还原成占位符避免被当成列分隔
                r = r.replace("\\|", "\x00PIPE\x00")
                cells = [c.strip() for c in r.strip().strip("|").split("|")]
                if all(re.fullmatch(r":?-{2,}:?", c) for c in cells):
                    continue
                rows.append(cells)
            out.append(table(rows))
            continue

        # 引用块
        if ln.startswith(">"):
            block = []
            while i < len(lines) and lines[i].startswith(">"):
                block.append(lines[i].lstrip(">").strip())
                i += 1
            text = "\n".join(x for x in block if x)
            # 读者动作块
            if text.startswith("✅ **你这边的动作**"):
                out.append(action_box(text))
            elif text.startswith("⚠️"):
                out.append(warn_box(text))
            elif text.startswith("📷"):
                out.append(quote_box(text))
            elif text.startswith(">"):
                out.append(quote_box(text))
            else:
                out.append(quote_box(text))
            continue

        # 无序列表
        if re.match(r"^- ", ln):
            items = []
            while i < len(lines) and re.match(r"^- ", lines[i]):
                items.append(lines[i][2:].strip())
                i += 1
            out.append(pill_list([(x, None) for x in items]))
            continue

        # 表格行内的加粗（表格单元格单独处理）

        # 有序列表
        if re.match(r"^\d+\. ", ln):
            items = []
            while i < len(lines) and re.match(r"^\d+\. ", lines[i]):
                items.append(re.sub(r"^\d+\. ", "", lines[i]).strip())
                i += 1
            out.append(ordered_list(items))
            continue

        # 分隔线
        if ln.strip() == "---":
            i += 1
            continue

        # 空行
        if not ln.strip():
            i += 1
            continue

        # 普通段落（连续非空行合并）
        # 注意：含 ** 的行不能合并，否则加粗标记会跨行错配
        if "**" in ln:
            out.append(para(ln.strip()))
            i += 1
            continue
        buf = [ln.strip()]
        i += 1
        while i < len(lines) and lines[i].strip() and not re.match(
            r"^(#|>|\||```|- |\d+\. |!\[)", lines[i]
        ) and "**" not in lines[i]:
            buf.append(lines[i].strip())
            i += 1
        text = " ".join(buf)
        out.append(para(text))

    return "\n".join(out)


EN_MAP = {
    "一、你先想清楚：这事该不该做成插件": "GO / NO-GO · 先判断值不值得做",
    "二、一句话规格：把想法翻译成能开工的文档": "SPEC · 能直接抄的模板",
    "三、最小可用版本：先跑通再加功能": "MVP · 先跑通再加功能",
    "四、坑一：抓到的不是正文，是用户名": "PITFALL 01 · 抓取判定",
    "五、坑二：填进输入框，界面上有字但发出去是空的": "PITFALL 02 · 输入框注入",
    "六、坑三：静默降级比崩溃可怕得多": "PITFALL 03 · 最难查的一类",
    "七、外部站点的抓取：一定会腐坏的资产": "PATTERN · 会腐坏的资产",
    "八、测试：141 项断言怎么攒出来的": "TEST · 质量保障",
    "九、上架第一步：Google 开发者账号认证": "PUBLISH 01 · 账号认证",
    "十、上架第二步：商店物料": "PUBLISH 02 · 物料规范",
    "十一、7 天行动清单": "ACTION · 7 天行动清单",
    "最后": "FINAL · 一句话建议",
}


def build_cover():
    tags = "".join(
        f'<span style="background:rgba(255,255,255,0.2);padding:1px 6px;border-radius:3px;font-size:8px;color:#fff;font-weight:600;">{leaf(t)}</span>'
        for t in COVER["tags"]
    )
    return f'''<section style="margin:0 0 32px;background:#fff;border:1.5px solid rgba(0,0,0,0.08);border-radius:20px;overflow:hidden;box-shadow:0 4px 20px rgba(0,0,0,0.06);width:100%;">
  <section style="padding:32px 28px 28px;">
    <section style="display:flex;align-items:center;gap:8px;margin-bottom:28px;">
      <span style="width:6px;height:6px;background:{T['main']};border-radius:50%;"><span leaf=""><br></span></span>
      <span style="font-size:11px;font-weight:700;letter-spacing:3px;color:{T['main']};">{leaf(COVER['top'])}</span>
      <section style="flex:1;height:1px;overflow:hidden;background:#E5E7EB;"><span leaf=""><br></span></section>
      <span style="font-size:10px;color:#D1D5DB;font-weight:600;">{leaf(COVER['date'])}</span>
    </section>
    <section>
      <p style="font-size:15px;color:#D1D5DB;margin:0 0 6px;text-decoration:line-through;letter-spacing:0.5px;">
        {leaf(COVER['struck'])}
      </p>
      <p style="font-size:24px;font-weight:900;color:{T['title']};margin:0;line-height:1.05;letter-spacing:-2px;">
        {leaf(COVER['line1_black'])}
        <span style="color:{T['main']};">{leaf(COVER['line1_green'])}</span>
      </p>
      <p style="font-size:24px;font-weight:900;color:{T['main']};margin:0 0 16px;line-height:1.05;letter-spacing:-2px;">
        {leaf(COVER['line2_green'])}
      </p>
      <section style="width:48px;height:3px;background:{T['main']};border-radius:2px;margin-bottom:12px;">
        <span leaf=""><br></span>
      </section>
      <p style="font-size:13px;color:{T['dim']};margin:0;line-height:1.7;letter-spacing:0.5px;">
        {leaf(COVER['sub'])}
      </p>
    </section>
  </section>
  <section style="background:{T['main']};padding:12px 28px;display:flex;align-items:center;justify-content:space-between;">
    <p style="font-size:12px;color:rgba(255,255,255,0.9);margin:0;font-weight:600;letter-spacing:0.5px;">
      {leaf(COVER['bottom'])}
    </p>
    <section style="display:flex;gap:4px;">{tags}</section>
  </section>
</section>'''


def build_toc():
    cards = []
    for idx, (num, name, sub) in enumerate(TOC_ITEMS):
        if idx == 0:
            bg = f'background:{T["main"]};'
            name_c = "color:#fff;"
            sub_c = "color:rgba(255,255,255,0.7);"
            num_c = "color:rgba(255,255,255,0.7);"
            extra = ""
        else:
            bg = "background:#fff;"
            name_c = f'color:{T["title"]};'
            sub_c = f'color:{T["dim"]};'
            num_c = f'color:{T["dim"]};'
            extra = f'border:1px solid {T["border"]};'
        cards.append(f'''<section style="display:inline-block;white-space:normal;vertical-align:top;width:110px;{bg}border-radius:12px;padding:12px;margin-right:8px;box-shadow:0 2px 6px rgba(0,0,0,0.04);{extra}">
    <p style="font-size:9px;font-weight:700;{num_c}letter-spacing:1px;margin:0 0 5px;">{leaf('PART ' + num)}</p>
    <p style="font-size:13px;font-weight:800;{name_c}margin:0 0 3px;">{leaf(name)}</p>
    <p style="font-size:10px;{sub_c}margin:0;">{leaf(sub)}</p>
  </section>''')
    return f'''<section style="margin:0 20px 32px;">
  <section style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px;">
    <p style="font-size:10px;color:{T['dim']};margin:0;text-transform:uppercase;letter-spacing:2px;font-weight:600;">
      {leaf('📦 11 Parts + Conclusion')}
    </p>
    <p style="font-size:10px;color:{T['dim']};margin:0;">{leaf('👉 滑动')}</p>
  </section>
  <section style="overflow-x:scroll;-webkit-overflow-scrolling:touch;white-space:nowrap;padding-bottom:8px;">
    {''.join(cards)}
  </section>
</section>'''


def build_footer():
    return f'''<section style="margin:0 20px 24px;">
  <p style="margin-bottom:16px;font-size:14px;line-height:1.9;text-align:justify;">
    {leaf('我是 ')}<span style="{T['underline']}">{leaf('{{作者名}}')}</span>{leaf('，{{一句话简介，如：热衷于分享 AI 观察与干货}}')}
  </p>
</section>

<section style="background:{T['bg_soft']};border:1px solid {T['border']};border-radius:16px;padding:32px 20px;text-align:center;box-shadow:0 4px 12px rgba(0,0,0,0.03);margin:0 0 24px;">
  <p style="font-size:13px;font-weight:bold;color:{T['title']};margin-bottom:20px;line-height:1.6;">
    {leaf('既然看到这里了，如果觉得有用，随手点个赞、在看、转发三连吧。')}
  </p>
  <section style="display:flex;justify-content:center;gap:24px;margin-bottom:16px;">
    <section style="text-align:center;cursor:pointer;color:{T['sub']};">
      <section style="width:40px;height:40px;display:flex;align-items:center;justify-content:center;margin:0 auto 6px;background:#fff;border-radius:12px;box-shadow:0 2px 4px rgba(0,0,0,0.05);border:1px solid {T['border']};">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M14 9V5a3 3 0 0 0-3-3l-4 9v11h11.28a2 2 0 0 0 2-1.7l1.38-9a2 2 0 0 0-2-2.3zM7 22H4a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2h3"></path></svg>
      </section>
      <span style="font-size:10px;font-weight:600;">{leaf('点赞')}</span>
    </section>
    <section style="text-align:center;cursor:pointer;color:{T['sub']};">
      <section style="width:40px;height:40px;display:flex;align-items:center;justify-content:center;margin:0 auto 6px;background:#fff;border-radius:12px;box-shadow:0 2px 4px rgba(0,0,0,0.05);border:1px solid {T['border']};">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="3"></circle><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path></svg>
      </section>
      <span style="font-size:10px;font-weight:600;">{leaf('在看')}</span>
    </section>
    <section style="text-align:center;cursor:pointer;color:{T['main']};">
      <section style="width:40px;height:40px;display:flex;align-items:center;justify-content:center;margin:0 auto 6px;background:{T['bg_light']};border-radius:12px;box-shadow:0 2px 4px rgba(0,0,0,0.15);border:1px solid {T['bg_border']};">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 18v-4a8 8 0 0 1 8-8h8"></path><polyline points="16 2 20 6 16 10"></polyline></svg>
      </section>
      <span style="font-size:10px;font-weight:600;">{leaf('转发')}</span>
    </section>
  </section>
  <p style="font-size:10px;color:{T['dim']};letter-spacing:1px;margin:0;">
    {leaf('THANKS FOR READING')}
  </p>
</section>'''


def main():
    global T
    if len(sys.argv) < 3:
        print("用法: python3 md2gzh.py <input.md> <output.html> [主题]")
        sys.exit(1)

    src = sys.argv[1]
    dst = sys.argv[2]
    theme = sys.argv[3] if len(sys.argv) > 3 else "moyu-green"
    T = THEMES.get(theme, THEMES["moyu-green"])

    md = open(src, encoding="utf-8").read()
    body = convert(md)

    html = f'''<section style="max-width:677px;margin:0 auto;background:#ffffff;font-family:-apple-system,BlinkMacSystemFont,'PingFang SC','Hiragino Sans GB','Microsoft YaHei',sans-serif;color:{T['text']};line-height:1.75;letter-spacing:0.5px;overflow-x:hidden;">

{build_cover()}

{build_toc()}

{body}

{build_footer()}

</section>'''

    with open(dst, "w", encoding="utf-8") as f:
        f.write(html)
    print(f"✅ 已生成: {dst}")
    print(f"   主题: {T['name']}  大小: {os.path.getsize(dst)//1024} KB")


if __name__ == "__main__":
    main()
