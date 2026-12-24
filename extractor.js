/**
 * X 页面提取器 —— 纯 DOM 逻辑，不依赖任何 chrome.* API
 *
 * 为什么单独拆出来：
 *   之前抓取走 chrome.runtime.sendMessage，页面上残留的旧版 content script
 *   会抢先应答，导致"明明更新了插件，却还是拿到旧报错"。
 *   现在改成 chrome.scripting.executeScript 直接在页面里执行并取返回值，
 *   不经过消息通道，旧版抢不走。
 *
 * 暴露：window.__XRC_EXTRACT__ = { grab, fill, diagnose }
 * 幂等：重复注入只会覆盖函数引用，DOM 监听器不会重复挂。
 */

(() => {
  // 注意：这里刻意不做 "已注入就 return" 的早退。
  // 扩展更新后，页面里可能残留旧版 extractor；早退会导致新代码永远装不上。
  // 正确做法：函数总是覆盖（保证拿到最新实现），事件监听器用独立标记只挂一次。

  /** 多层回退选择器（顺序即优先级） */
  const SELECTORS = {
    articles: [
      'article[data-testid="tweet"]',
      'article[role="article"]',
      '[data-testid="cellInnerDiv"] article',
      'article',
      '[data-testid="tweet"]',
      'section[role="article"]',
      'section[class*="tweet"]',
      'section[class*="post"]',
      'div[role="article"]',
    ],
    texts: [
      '[data-testid="tweetText"]',
      'div[lang].whitespace-pre-wrap',
      '[class*="text-body"]',
      '[class*="text-lead"]',
      '[class*="tweet-text"]',
      '[class*="post-text"]',
      'div[lang]',
      'span[dir="auto"]',
      'p[lang]',
      'p',
      'article p',
    ],
    replyButtons: [
      '[data-testid="reply"]',
      'button[aria-label*="Reply"]',
      'button[aria-label*="回复"]',
      '[role="button"][aria-label*="回复"]',
      '[role="button"][aria-label*="Reply"]',
    ],
    composers: [
      '[data-testid^="tweetTextarea_"]',
      'div[contenteditable="true"][role="textbox"]',
      'div[contenteditable="true"]',
      '[role="dialog"] textarea',
      '[role="dialog"] [contenteditable="true"]',
      'textarea',
    ],
    userNames: [
      '[data-testid="User-Name"] a[href^="/"]',
      '[data-testid="UserCell"] a[href^="/"]',
    ],
    socialContext: ['[data-testid="socialContext"]'],
    quoteTweet: ['[data-testid="quoteTweet"]'],
    // 用户信息区 —— 这里的文本是用户名/显示名，绝不是正文
    userInfo: [
      '[data-testid="User-Name"]',
      '[data-testid="UserAvatar"]',
      '[data-testid="Tweet-User-Avatar"]',
      '[data-testid="UserCell"]',
      '[data-testid="UserProfile"]',
    ],

    // ── X Articles（长文章）专用 ──
    // Articles 的 DOM 和普通推文完全不同：
    //   URL 是 /i/article/<id> 或 /<user>/article/<id>
    //   正文在 twitterArticleReadView 里，由 longform-* 块组成
    //   侧栏还有「相关用户」卡片，用通用 article 选择器会误抓那里
    articleTitle: ['[data-testid="twitter-article-title"]', 'h1'],
    articleView: [
      '[data-testid="twitterArticleReadView"]',
      '[data-testid="twitterArticleReadViewWrapper"]',
      'article[data-testid="twitterArticleReadView"]',
    ],
    // 长文正文块
    longformBlocks: [
      '.longform-unstyled',
      '.longform-header-one',
      '.longform-header-two',
      '.longform-header-three',
      '.longform-blockquote',
      '.longform-ordered-list-item',
      '.longform-unordered-list-item',
      '.longform-code-block',
      '.longform-text',
    ],
  };

  /** 用户点了哪条推文的「回复」按钮 —— 这就是回复目标（跨注入持久） */
  window.__XRC_REPLY_TARGET__ = window.__XRC_REPLY_TARGET__ || null;

  const strategyHits = {};

  // ---------- 工具 ----------

  function textOf(el) {
    if (!el) return '';
    const t =
      el.innerText != null && el.innerText !== '' ? el.innerText : el.textContent || '';
    return t.replace(/\s+\n/g, '\n').trim();
  }

  /**
   * 这段文本是不是「用户简介」（不是正文）
   *
   * 长文页和推文页侧栏的「相关用户」卡片，文本特征是：
   *   - 以 "- " 开头的列表（"- I help business..." / "• Cofounder"）
   *   - 几乎都是链接
   *   - 短（< 500 字）
   *   - 包含 "Cofounder / Building / @xxx / link" 这类词
   *
   * 命中即视为「抓错了」，调用方应该放弃这个候选。
   */
  function isUserBioText(text) {
    if (!text) return false;
    const t = text.trim();
    // 太长的肯定是正文不是简介
    if (t.length > 500) return false;
    // 短文本 + 大量 "- " 列表项 = 用户简介
    const bullets = (t.match(/^\s*[-•]\s+/gm) || []).length;
    if (bullets >= 2 && t.length < 300) return true;
    // 典型简介关键词
    if (/\b(Cofounder|Building|Founder|@\w+|link in bio|Link in bio)\b/i.test(t) && bullets >= 1) {
      return true;
    }
    return false;
  }

  /**
   * 取正文文本，但排除纯链接内容（话题标签、@提及、媒体链接）
   *
   * 推文正文常带 #话题 和 @提及，这些是链接节点。
   * 直接用 innerText 会把它们也拼进来，读起来像"正文#AI"。
   */
  function bodyTextOf(el) {
    if (!el) return '';
    const clone = el.cloneNode(true);
    // 去掉纯链接节点（内部没有其他文本节点的）
    clone.querySelectorAll('a').forEach((a) => {
      const onlyLink = a.querySelector('a') === null;
      if (onlyLink) a.remove();
    });
    const t = clone.innerText != null && clone.innerText !== '' ? clone.innerText : clone.textContent || '';
    return t.replace(/\s+\n/g, '\n').trim();
  }

  function matchFirst(list, root = document) {
    for (const sel of list) {
      let nodes = [];
      try {
        nodes = Array.from(root.querySelectorAll(sel));
      } catch (_) {
        continue;
      }
      if (nodes.length) {
        strategyHits[sel] = (strategyHits[sel] || 0) + nodes.length;
        return { selector: sel, nodes };
      }
    }
    return { selector: null, nodes: [] };
  }

  function isInsideAny(node, selList) {
    for (const sel of selList) {
      try {
        if (node.closest(sel)) return true;
      } catch (_) {}
    }
    return false;
  }

  /** 是否属于引用推文：旧布局 testid 标记 + 新布局嵌套 article */
  function isQuoteContent(node, rootArticle) {
    if (isInsideAny(node, SELECTORS.quoteTweet)) return true;
    const host = node.closest && node.closest('article');
    return !!host && host !== rootArticle;
  }

  // ---------- 提取 ----------

  function getStatusId(article) {
    try {
      const link = article.querySelector('a[href*="/status/"]');
      if (!link) return null;
      const m = (link.getAttribute('href') || '').match(/\/status\/(\d+)/);
      return m ? m[1] : null;
    } catch (_) {
      return null;
    }
  }

  function getAuthorHandle(article) {
    try {
      const named = matchFirst(SELECTORS.userNames, article);
      if (named.nodes.length) {
        const href = named.nodes[0].getAttribute('href') || '';
        const h = href.replace(/^\//, '').split('/')[0];
        if (h) return h;
      }
      const links = Array.from(article.querySelectorAll('a[href^="/"]'));
      for (const a of links) {
        const href = a.getAttribute('href') || '';
        if (href.includes('/status/')) continue;
        if (href.startsWith('/i/') || href.startsWith('/hashtag/')) continue;
        if (isInsideAny(a, SELECTORS.socialContext)) continue;
        const h = href.replace(/^\//, '').split('/')[0];
        if (h && !/^\d+$/.test(h)) return h;
      }
      return null;
    } catch (_) {
      return null;
    }
  }

  /** 兜底猜测正文：所有选择器失效时的最后一道防线 */
  function guessTextInArticle(article) {
    try {
      const UI_WORDS = [
        '回复', '转发', '喜欢', '分享', '书签', '更多', '查看', '显示更多',
        'Reply', 'Repost', 'Like', 'Share', 'Bookmark', 'More', 'View',
      ];
      const cands = [];
      const walk = (el) => {
        const kids = Array.from(el.children || []);
        for (const child of kids) {
          const tag = child.tagName;
          if (tag === 'BUTTON' || tag === 'SVG' || tag === 'IMG' || tag === 'VIDEO') continue;
          if (child.getAttribute && child.getAttribute('role') === 'button') continue;
          walk(child);
        }
        if (kids.length) return; // 只看叶子
        const t = textOf(el);
        if (!t || t.length < 6) return;
        if (UI_WORDS.some((w) => t === w)) return;
        if (el.tagName === 'A' || el.closest('a')) return;
        if (/^(link|@\w+|\d{1,2}[hms])$/i.test(t)) return;
        cands.push(t);
      };
      walk(article);
      if (!cands.length) return '';
      cands.sort((a, b) => b.length - a.length);
      const best = cands[0];
      if (best.length < 6) return '';
      if (UI_WORDS.filter((w) => best.includes(w)).length > 1) return '';
      return best;
    } catch (_) {
      return '';
    }
  }

  /**
   * 取出推文正文
   *
   * ⚠️ 不能靠"选择器顺序 + 第一个命中就 return"：
   *    X 的用户名/显示名也带 lang 属性，div[lang] 会先命中用户信息，
   *    正文根本没机会被取到（实测复现过）。
   *
   * 正确做法：所有候选都收上来，用"像不像正文"打分，选最高分的。
   */
  function getTweetText(article) {
    // 收集所有候选节点（跨所有选择器）
    const candidates = [];
    const seen = new Set();

    for (const sel of SELECTORS.texts) {
      let nodes = [];
      try {
        nodes = Array.from(article.querySelectorAll(sel));
      } catch (_) {
        continue;
      }
      if (!nodes.length) continue;
      strategyHits['TEXT:' + sel] = (strategyHits['sel:' + sel] ? strategyHits['sel:' + sel] : 0) + nodes.length;
      for (const n of nodes) {
        if (seen.has(n)) continue;
        // 排除引用推文内的节点
        if (isQuoteContent(n, article)) continue;
        seen.add(n);
        candidates.push({ node: n, selector: sel });
      }
    }

    // 打分选出最像正文的
    const scored = candidates
      .map((c) => ({ ...c, ...scoreCandidate(c.node, article) }))
      .filter((c) => c.text && c.score > 0)
      .sort((a, b) => b.score - a.score);

    if (scored.length) {
      const best = scored[0];
      strategyHits['TEXT:' + best.selector] = (strategyHits['TEXT:' + best.selector] || 0) + 1;
      return { text: best.text, strategy: best.selector };
    }

    // 终极兜底
    const guess = guessTextInArticle(article);
    if (guess) {
      strategyHits['TEXT:__guess__'] = (strategyHits['TEXT:__guess__'] || 0) + 1;
      return { text: guess, strategy: '__guess__' };
    }
    return { text: '', strategy: null };
  }

  /**
   * 给候选节点打分：越像"推文正文"分越高
   *
   * 判据（按权重）：
   *  - 长度：正文一般 10~1000 字，用户名只有几个字
   *  - 位置：不在用户信息/社交上下文容器里
   *  - 结构：正文一般是块级容器（div/p），用户名多是 span/a
   *  - 精确选择器命中：[data-testid="tweetText"] 是强信号
   */
  function scoreCandidate(node, article) {
    const text = bodyTextOf(node);
    if (!text) return { text: '', score: 0 };

    let score = 0;

    // 长度权重：正文越长越可能是正文（对数增长，避免超长文本过度加分）
    const len = text.length;
    if (len >= 8) score += Math.min(40, Math.log2(len) * 8);
    if (len >= 20) score += 20;
    if (len >= 40) score += 20;

    // 用户信息区里的直接判负分
    if (isInsideAny(node, SELECTORS.userInfo)) {
      score -= 100;
    }

    // 社交上下文（"回复 @某某"、"转推"）减分
    if (isInsideAny(node, SELECTORS.socialContext)) {
      score -= 60;
    }

    // 交互按钮减分
    if (node.closest && node.closest('button, [role="button"]')) {
      score -= 50;
    }

    // 纯超链接内容（话题标签、@提及）减分 —— 正文通常有完整句子
    if (node.tagName === 'A') score -= 25;

    // 结构信号：正文一般是块级
    if (node.tagName === 'DIV' || node.tagName === 'P') score += 8;

    // 精确 testid 是强信号
    if (node.getAttribute && node.getAttribute('data-testid') === 'tweetText') {
      score += 60;
    }

    // class 里带 text-body / text-lead / post-text 的是新布局正文
    const cls = (node.getAttribute && node.getAttribute('class')) || '';
    if (/whitespace-pre-wrap|text-body|text-lead|post-text|tweet-text/i.test(cls)) {
      score += 30;
    }

    return { text, score };
  }

  function extractTweet(article) {
    if (!article) return null;
    const { text, strategy } = getTweetText(article);
    const id = getStatusId(article);
    const handle = getAuthorHandle(article);
    let hasMedia = false;
    try {
      hasMedia =
        !!article.querySelector('[data-testid="tweetPhoto"], [data-testid="videoPlayer"]') ||
        !!article.querySelector('img[src*="twimg.com/media"], video');
    } catch (_) {}
    const truncated = isTruncated(article);
    return {
      id,
      handle,
      author: handle ? `@${handle}` : '',
      text,
      textStrategy: strategy,
      url: id && handle ? `https://x.com/${handle}/status/${id}` : location.href,
      isTruncated: truncated,
      hasMedia,
    };
  }

  /**
   * 判断正文是否被折叠（"Show more"）
   * 折叠时 DOM 里只有前半段，生成的回复会跑偏 —— 所以要尽量展开
   */
  function isTruncated(article) {
    try {
      if (article.querySelector('[data-testid="tweet-text-show-more-link"]')) return true;
      // 新布局：展开链接可能是纯文本或带 aria 标签
      const links = Array.from(article.querySelectorAll('a[href*="/status/"]'));
      for (const a of links) {
        const t = textOf(a).toLowerCase();
        if (!t) continue;
        if (/show more|显示更多|展开|阅读全文|更多内容|see more|read more/.test(t)) {
          return true;
        }
      }
      return false;
    } catch (_) {
      return false;
    }
  }

  /**
   * 展开折叠的长推文
   *
   * 注意：X 的 "Show more" 在时间线上是跳转到详情页的链接（不能点，会导航走）。
   * 只有详情页里它才是就地展开。所以只在详情页展开，且用完后恢复 URL。
   */
  function tryExpand(article) {
    try {
      const isDetail = !!getDetailStatusId();
      if (!isDetail) return false;

      // 找展开链接：优先 testid，其次文本匹配
      let btn = article.querySelector('[data-testid="tweet-text-show-more-link"]');
      if (!btn) {
        const links = Array.from(article.querySelectorAll('a, span, div'));
        for (const el of links) {
          const t = textOf(el).toLowerCase();
          if (!t || t.length > 20) continue;
          if (/^(show more|显示更多|展开|阅读全文|see more|read more)$/.test(t)) {
            btn = el;
            break;
          }
        }
      }
      if (!btn) return false;

      const before = bodyTextOf(article);
      const urlBefore = location.href;

      btn.click();

      // 展开是同步 DOM 变化，通常一帧就够；给一点余量
      const deadline = Date.now() + 300;
      while (Date.now() < deadline) {
        const after = bodyTextOf(article);
        if (after.length > before.length) {
          // 有些实现会改 URL，滚回去
          if (location.href !== urlBefore) {
            try { history.replaceState(history.state, '', urlBefore); } catch (_) {}
          }
          return true;
        }
      }
      return false;
    } catch (_) {
      return false;
    }
  }

  function getArticles() {
    return matchFirst(SELECTORS.articles).nodes;
  }

  function getDetailStatusId() {
    const m = location.pathname.match(/\/status\/(\d+)/);
    return m ? m[1] : null;
  }

  /**
   * 是否是 X Articles 长文章页
   * 判据（任一成立即可）：
   *  1. URL 形态：/i/article/<id> 或 /<user>/article/<id>
   *  2. 页面里存在 twitterArticleReadView 容器
   *  3. 页面存在「长文标题块」——长文标题是带粗体/大字号的 h1/h2 容器，
   *     普通推文页不会有这种结构。X 经常改 testid，用 DOM 特征比 testid 稳。
   */
  function isArticlePage() {
    if (/\/(i\/)?article\/\d+/i.test(location.pathname)) return true;
    if (/\/articles?\/\d+/i.test(location.pathname)) return true;
    try {
      if (matchFirst(SELECTORS.articleView).nodes.length) return true;
    } catch (_) {}
    try {
      // 长文标题特征：h1/h2 文本长度 > 15，且页面里没有 tweetText（推文页才会有）
      const headings = Array.from(
        document.querySelectorAll('h1, h2, [data-testid="twitter-article-title"]')
      ).filter((el) => textOf(el).trim().length > 15);
      const hasTweetText = !!document.querySelector('[data-testid="tweetText"]');
      return headings.length > 0 && !hasTweetText;
    } catch (_) {
      return false;
    }
  }

  /**
   * 找长文正文容器（兜底）
   *
   * 当 twitterArticleReadView testid 失效时，用「页面上文本最长的那个
   * 非侧栏容器」作为正文容器。关键是排除「相关用户」这种小卡片：
   *   - 侧栏卡片文本通常 < 300 字
   *   - 长文正文容器文本通常 > 500 字
   */
  function findArticleViewFallback() {
    try {
      // 候选：所有 article / div，但要带 lang 属性才可能是正文容器
      const cands = Array.from(
        document.querySelectorAll('article, div[lang], section[lang]')
      ).filter((el) => {
        // 排除明显的侧栏/用户卡片
        if (isInsideAny(el, SELECTORS.userInfo)) return false;
        if (el.closest && el.closest('[data-testid="UserCell"], aside')) return false;
        return true;
      });
      let best = null;
      let bestLen = 0;
      for (const el of cands) {
        const t = bodyTextOf(el);
        if (t.length > bestLen && t.length > 300) {
          bestLen = t.length;
          best = el;
        }
      }
      return best;
    } catch (_) {
      return null;
    }
  }

  /**
   * 提取 X Articles 长文章
   *
   * 关键：Articles 页面的正文在 twitterArticleReadView 里，
   * 而侧栏有「相关用户」卡片 —— 用通用 article 选择器会抓到侧栏去。
   * 所以这里全程限定在正文容器内。
   */
  function extractArticle() {
    try {
      // 1) 找正文容器：先试 testid，找不到再用兜底
      let view = matchFirst(SELECTORS.articleView).nodes[0];
      if (!view) {
        view = findArticleViewFallback();
        if (view) strategyHits['ARTICLE:fallback-view'] = 1;
      }
      if (!view) return null;

      // 2) 标题
      let title = '';
      const titleEl = matchFirst(SELECTORS.articleTitle).nodes[0];
      if (titleEl) title = textOf(titleEl).trim();
      // 如果标题是 h1/h2 但在兜底视图外面，也单独找一次
      if (!title) {
        const h = view.querySelector('h1, h2, [data-testid="twitter-article-title"]');
        if (h) title = textOf(h).trim();
      }

      // 3) 正文：优先 longform-* 块（保留顺序和段落结构）
      const blocks = [];
      const seen = new Set();
      // 先按 DOM 顺序排好所有候选节点，后面直接用序号
      let ordered = [];
      try {
        ordered = Array.from(view.querySelectorAll('*'));
      } catch (_) {}
      const orderMap = new Map();
      ordered.forEach((n, i) => orderMap.set(n, i));

      for (const sel of SELECTORS.longformBlocks) {
        let nodes = [];
        try {
          nodes = Array.from(view.querySelectorAll(sel));
        } catch (_) {
          continue;
        }
        for (const n of nodes) {
          if (seen.has(n)) continue;
          // 只取正文容器内的，别把侧栏相关内容算进来
          if (isInsideAny(n, SELECTORS.userInfo)) continue;
          seen.add(n);
          const t = bodyTextOf(n);
          if (t) blocks.push({ node: n, text: t, order: orderMap.get(n) ?? 0 });
        }
      }

      // 没匹配到 longform 块 → 退到通用方式（限定在正文容器内）
      if (!blocks.length) {
        let nodes = [];
        try {
          nodes = Array.from(view.querySelectorAll('p, h1, h2, h3, li, blockquote, div[lang]'));
        } catch (_) {}
        for (const n of nodes) {
          if (seen.has(n)) continue;
          if (isInsideAny(n, SELECTORS.userInfo)) continue;
          const t = bodyTextOf(n);
          if (t && t.length >= 2) {
            seen.add(n);
            blocks.push({ node: n, text: t, order: orderMap.get(n) ?? 0 });
          }
        }
      }

      if (!blocks.length) return null;

      // 按文档顺序排列
      blocks.sort((a, b) => a.order - b.order);

      // 4) 去掉与标题重复的开头（长文第一块常是标题）
      let body = blocks.map((b) => b.text).join('\n').trim();
      if (title && body.startsWith(title)) {
        body = body.slice(title.length).trim();
      }

      // 5) 作者
      let handle = null;
      try {
        const links = Array.from(document.querySelectorAll('a[href^="/"]'));
        for (const a of links) {
          const href = a.getAttribute('href') || '';
          if (/^\/[A-Za-z0-9_]{2,15}$/.test(href) && !a.closest('[data-testid="UserCell"]')) {
            handle = href.replace(/^\//, '');
            break;
          }
        }
      } catch (_) {}

      const full = title ? `${title}\n\n${body}` : body;
      if (!full.trim()) return null;

      strategyHits['ARTICLE:longform'] = (strategyHits['ARTICLE:longform'] || 0) + 1;

      return {
        id: null,
        handle,
        author: handle ? `@${handle}` : '',
        text: full,
        textStrategy: 'ARTICLE:longform',
        title,
        url: location.href,
        isTruncated: false,
        hasMedia: !!view.querySelector('img[src*="twimg.com/media"], video'),
        isArticle: true,
      };
    } catch (e) {
      console.warn('[XRC] extractArticle failed:', e);
      return null;
    }
  }

  /**
   * 提取推文，必要时先展开折叠的长文
   * 折叠状态下 DOM 里只有前半段，直接拿去生成回复会跑偏
   */
  function extractTweetExpanded(article) {
    if (!article) return null;
    try {
      if (isTruncated(article)) {
        tryExpand(article);
      }
    } catch (_) {}
    return extractTweet(article);
  }

  function findMainTweet() {
    try {
      // ① X Articles 长文章页 —— 优先走专用逻辑
      //    不优先的话会退到通用 article 选择器，抓到侧栏「相关用户」卡片
      if (isArticlePage()) {
        const art = extractArticle();
        if (art && art.text && !isUserBioText(art.text)) return art;
        // 容器没找到 → 可能是 URL 变了但页面确实是文章，继续往下试
      }
      const detailId = getDetailStatusId();

      if (detailId) {
        const articles = getArticles();
        let hit = articles.find((a) =>
          Array.from(a.querySelectorAll(`a[href*="/status/${detailId}"]`)).length > 0
        );
        if (!hit) hit = articles.find((a) => getStatusId(a) === detailId);
        if (hit) {
          const t = extractTweetExpanded(hit);
          if (t && t.text && !isUserBioText(t.text)) return t;
        }
        // 再退一步：页面上第一条有正文的推文
        for (const a of articles) {
          const t = extractTweetExpanded(a);
          if (t && t.text && !isUserBioText(t.text)) return t;
        }
        return null;
      }

      const articles = getArticles();
      const visible = articles
        .map((a) => ({ a, r: a.getBoundingClientRect() }))
        .filter(({ r }) => r.bottom > 60 && r.top < window.innerHeight);
      const pool = visible.length
        ? visible
        : articles.map((a) => ({ a, r: a.getBoundingClientRect() }));
      if (!pool.length) return null;

      const mid = window.innerHeight / 2;
      const scored = pool
        .map(({ a, r }) => ({ a, dist: Math.abs(r.top + r.height / 2 - mid) }))
        .sort((x, y) => x.dist - y.dist);
      for (const { a } of scored) {
        const t = extractTweetExpanded(a);
        if (t && t.text && !isUserBioText(t.text)) return t;
      }
      return null;
    } catch (e) {
      console.warn('[XRC] findMainTweet failed:', e);
      return null;
    }
  }

  function findComposer() {
    const { nodes } = matchFirst(SELECTORS.composers);
    const visible = nodes.find((el) => {
      try {
        const r = el.getBoundingClientRect();
        return el.offsetParent !== null || r.width > 0;
      } catch (_) {
        return false;
      }
    });
    return visible || nodes[0] || null;
  }

  function findReplyContext() {
    const articles = getArticles();

    // ① 点击追踪到的目标
    if (window.__XRC_REPLY_TARGET__) {
      const hit = articles.find((a) => getStatusId(a) === window.__XRC_REPLY_TARGET__);
      if (hit) {
        const t = extractTweetExpanded(hit);
        if (t && t.text) return t;
      }
    }

    // ② 兜底：焦点所在 article
    try {
      const active = document.activeElement;
      if (active && active.closest) {
        const art = active.closest('article');
        if (art) {
          const t = extractTweet(art);
          if (t && t.text) return t;
        }
      }
    } catch (_) {}

    // ③ 兜底：回复框附近的推文（点过回复但没记录到）
    try {
      const composer = findComposer();
      if (composer) {
        const rect = composer.getBoundingClientRect();
        let best = null;
        let bestDist = Infinity;
        for (const a of articles) {
          const t = extractTweet(a);
          if (!t || !t.text) continue;
          const r = a.getBoundingClientRect();
          const d = Math.abs(r.bottom - rect.top);
          if (d < bestDist) {
            bestDist = d;
            best = t;
          }
        }
        if (best && bestDist < 400) return best;
      }
    } catch (_) {}

    return null;
  }

  // ---------- 对外 API ----------

  function grab() {
    const selected = String(window.getSelection() || '').trim();
    const main = findMainTweet();
    const composer = findComposer();
    const replyCtx = findReplyContext();

    if (selected) {
      return {
        success: true,
        source: 'selection',
        text: selected,
        mainTweet: main,
        replyContext: replyCtx,
        composerOpen: !!composer,
        url: location.href,
      };
    }

    if (!main || (!main.text && !main.hasMedia)) {
      return { success: false, error: buildGrabError(main), debug: diagnose() };
    }

    return {
      success: true,
      source: replyCtx ? 'reply' : 'auto',
      text: main.text,
      mainTweet: main,
      replyContext: replyCtx,
      composerOpen: !!composer,
      url: location.href,
    };
  }

  function buildGrabError() {
    const arts = getArticles().length;
    const anyText = 0;
    try {
      anyText = document.querySelectorAll(SELECTORS.texts.join(',')).length;
    } catch (_) {}
    if (!arts && !anyText) {
      return '页面里没找到任何推文节点。可能是页面还没加载完（刷新一下），或者 X 又改版了（点「诊断」把报告发我）。';
    }
    if (arts && !anyText) {
      return `找到 ${arts} 个推文容器，但没识别出正文。可能是纯图片/视频帖，也可能是 X 改了正文结构（点「诊断」把报告发我）。`;
    }
    return '这个推文正文是空的（可能是纯图片帖或折叠内容）。可以手动粘贴，或者点「诊断」看详情。';
  }

  function fillComposer(el, text) {
    const isTextarea = el.tagName === 'TEXTAREA' || el.tagName === 'INPUT';

    if (isTextarea) {
      try {
        const proto =
          el.tagName === 'TEXTAREA'
            ? window.HTMLTextAreaElement.prototype
            : window.HTMLInputElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
        setter.call(el, text);
      } catch (_) {
        el.value = text;
      }
      try {
        el.dispatchEvent(new Event('input', { bubbles: true }));
      } catch (_) {}
      try {
        el.focus();
      } catch (_) {}
      return;
    }

    el.focus();
    const setFallback = () => {
      el.textContent = text;
      try {
        el.dispatchEvent(
          new InputEvent('input', { bubbles: true, data: text, inputType: 'insertText' })
        );
      } catch (_) {
        el.dispatchEvent(new Event('input', { bubbles: true }));
      }
    };
    try {
      const sel = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(el);
      sel.removeAllRanges();
      sel.addRange(range);
      document.execCommand('delete');
      const ok = document.execCommand('insertText', false, text);
      if (!ok) setFallback();
    } catch (_) {
      setFallback();
    }
    if (!el.innerText && !el.textContent) setFallback();
    try {
      const sel = window.getSelection();
      const r2 = document.createRange();
      r2.selectNodeContents(el);
      r2.collapse(false);
      sel.removeAllRanges();
      sel.addRange(r2);
    } catch (_) {}
  }

  function fill(opts) {
    const text = String((opts && opts.text) || '').trim();
    if (!text) return { success: false, error: '没有可填入的内容' };

    let composer = findComposer();

    if (!composer) {
      const target = opts.targetId
        ? getArticles().find((a) => getStatusId(a) === opts.targetId)
        : null;
      const btn = target && target.querySelector(SELECTORS.replyButtons.join(','));
      if (btn) {
        btn.click();
        for (let i = 0; i < 20; i++) {
          const t = new Date().getTime();
          while (new Date().getTime() - t < 100) {
            /* 等 100ms，等输入框挂载 */
          }
          composer = findComposer();
          if (composer) break;
        }
      }
    }

    if (!composer) {
      return {
        success: false,
        error: '没找到回复输入框。X 改版后输入框结构变了，请点「诊断」把报告发我。',
        debug: diagnose(),
      };
    }

    fillComposer(composer, text);
    return { success: true };
  }

  /**
   * 分析正文候选：所有被选中的节点 + 它们的打分 + 文本预览
   * 抓错时看这个就知道是哪个候选赢了、为什么赢
   */
  function analyzeCandidates(article) {
    const out = [];
    const seen = new Set();
    for (const sel of SELECTORS.texts) {
      let nodes = [];
      try {
        nodes = Array.from(article.querySelectorAll(sel));
      } catch (_) {
        continue;
      }
      for (const n of nodes) {
        if (seen.has(n)) continue;
        if (isQuoteContent(n, article)) continue;
        seen.add(n);
        const s = scoreCandidate(n, article);
        if (!s.text) continue;
        out.push({
          selector: sel,
          tag: n.tagName,
          testid: n.getAttribute('data-testid') || '',
          cls: ((n.getAttribute('class') || '') || '').slice(0, 60),
          score: s.score,
          len: s.text.length,
          text: s.text.slice(0, 50),
          inUserInfo: isInsideAny(n, SELECTORS.userInfo),
        });
      }
    }
    return out.sort((a, b) => b.score - a.score).slice(0, 8);
  }

  function diagnose() {
    const arts = getArticles();
    const samples = [];
    for (const a of arts.slice(0, 3)) {
      const t = extractTweet(a);
      samples.push({
        statusId: t?.id || null,
        handle: t?.handle || null,
        textPreview: (t?.text || '').slice(0, 80),
        textStrategy: t?.textStrategy || null,
        htmlSnippet: (a.outerHTML || '').slice(0, 400),
      });
    }

    const strategyCounts = {};
    for (const key of Object.keys(SELECTORS)) {
      const list = SELECTORS[key];
      if (!Array.isArray(list)) continue;
      strategyCounts[key] = {};
      for (const sel of list) {
        try {
          strategyCounts[key][sel] = document.querySelectorAll(sel).length;
        } catch (_) {
          strategyCounts[key][sel] = -1;
        }
      }
    }

    const langNodes = Array.from(
      document.querySelectorAll('div[lang], [data-testid="tweetText"], p[lang]')
    )
      .slice(0, 6)
      .map((n) => ({
        tag: n.tagName,
        lang: n.getAttribute('lang'),
        testid: n.getAttribute('data-testid'),
        className: (n.getAttribute('class') || '').slice(0, 140),
        text: textOf(n).slice(0, 60),
      }));

    // 正文候选分析：抓错时看这个就知道哪个候选赢了
    const candidates = arts.length ? analyzeCandidates(arts[0]) : [];

    // article 的 DOM 骨架（去掉了长文本，保留标签结构）
    let skeleton = '';
    try {
      if (arts.length) {
        skeleton = (arts[0].outerHTML || '')
          .replace(/>[^<]{25,}</g, '>…</')  // 长文本压成省略号
          .slice(0, 900);
      }
    } catch (_) {}

    const bodyText = (document.body && document.body.innerText) || '';

    return {
      url: location.href,
      pathname: location.pathname,
      isDetailPage: !!getDetailStatusId(),
      detailId: getDetailStatusId(),
      isArticlePage: isArticlePage(),
      articleTitle: (() => {
        try {
          const el = matchFirst(SELECTORS.articleTitle).nodes[0];
          return el ? textOf(el).slice(0, 120) : '';
        } catch (_) {
          return '';
        }
      })(),
      articleCount: arts.length,
      articleSelectorUsed: matchFirst(SELECTORS.articles).selector,
      composerFound: !!findComposer(),
      composerSelectorUsed: matchFirst(SELECTORS.composers).selector,
      candidates,
      skeleton,
      bodyTextLen: bodyText.length,
      bodyPreview: bodyText.slice(0, 150),
      strategyCounts,
      samples,
      langNodes,
      strategyHits,
      userAgent: navigator.userAgent.slice(0, 120),
    };
  }

  // ---------- 幂等的事件监听（只挂一次） ----------
  // 用版本号做标记：扩展更新后版本号变化 → 旧监听器仍在，但新监听器也会挂上。
  // 两者监听同一事件、写入同一个全局变量，新版后注册所以最终生效。
  const TRACKER_VERSION = '3';
  if (window.__XRC_TRACKER_VERSION__ !== TRACKER_VERSION) {
    window.__XRC_TRACKER_VERSION__ = TRACKER_VERSION;
    window.__XRC_TRACKER_READY__ = true;

    document.addEventListener(
      'click',
      (e) => {
        try {
          const btn = e.target.closest && e.target.closest(SELECTORS.replyButtons.join(','));
          if (!btn) return;
          const article = btn.closest('article');
          if (!article) return;
          const id = getStatusId(article);
          if (id) {
            window.__XRC_REPLY_TARGET__ = id;
            window.dispatchEvent(
              new CustomEvent('xrc:reply-target', { detail: { id } })
            );
          }
        } catch (_) {}
      },
      true
    );

    // 路由变化通知（X 是 SPA）
    let lastUrl = location.href;
    const checkRoute = () => {
      if (location.href === lastUrl) return;
      lastUrl = location.href;
      window.__XRC_REPLY_TARGET__ = null;
      window.dispatchEvent(new CustomEvent('xrc:route-changed', { detail: { url: location.href } }));
    };
    ['pushState', 'replaceState'].forEach((fn) => {
      const orig = history[fn];
      if (!orig.__xrc_patched) {
        const patched = function (...args) {
          const ret = orig.apply(this, args);
          setTimeout(checkRoute, 0);
          return ret;
        };
        patched.__xrc_patched = true;
        history[fn] = patched;
      }
    });
    window.addEventListener('popstate', checkRoute);

    let domTimer = null;
    const observer = new MutationObserver(() => {
      if (domTimer) clearTimeout(domTimer);
      domTimer = setTimeout(() => {
        if (findComposer()) return;
        checkRoute();
      }, 600);
    });
    try {
      observer.observe(document.body, { childList: true, subtree: true });
    } catch (_) {}
  }

  // 暴露 API
  window.__XRC_EXTRACT__ = { grab, fill, diagnose, version: '2' };
})();
