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

  function getTweetText(article) {
    for (const sel of SELECTORS.texts) {
      let nodes = [];
      try {
        nodes = Array.from(article.querySelectorAll(sel));
      } catch (_) {
        continue;
      }
      if (!nodes.length) continue;

      // 排除引用推文；全被排除说明这本身就是引用推文，不该有正文
      const own = nodes.filter((n) => !isQuoteContent(n, article));
      if (!own.length) continue;

      const parts = [];
      for (const n of own) {
        const t = textOf(n);
        if (!t) continue;
        if (parts.some((p) => p.includes(t))) continue; // 父子同时命中只留父
        parts.push(t);
      }
      const text = parts.join('\n').trim();
      if (text) {
        strategyHits['TEXT:' + sel] = (strategyHits['TEXT:' + sel] || 0) + 1;
        return { text, strategy: sel };
      }
    }

    const guess = guessTextInArticle(article);
    if (guess) {
      strategyHits['TEXT:__guess__'] = (strategyHits['TEXT:__guess__'] || 0) + 1;
      return { text: guess, strategy: '__guess__' };
    }
    return { text: '', strategy: null };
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
    return {
      id,
      handle,
      author: handle ? `@${handle}` : '',
      text,
      textStrategy: strategy,
      url: id && handle ? `https://x.com/${handle}/status/${id}` : location.href,
      isTruncated: !!article.querySelector('[data-testid="tweet-text-show-more-link"]'),
      hasMedia,
    };
  }

  function getArticles() {
    return matchFirst(SELECTORS.articles).nodes;
  }

  function getDetailStatusId() {
    const m = location.pathname.match(/\/status\/(\d+)/);
    return m ? m[1] : null;
  }

  function findMainTweet() {
    try {
      const detailId = getDetailStatusId();

      if (detailId) {
        const articles = getArticles();
        let hit = articles.find((a) =>
          Array.from(a.querySelectorAll(`a[href*="/status/${detailId}"]`)).length > 0
        );
        if (!hit) hit = articles.find((a) => getStatusId(a) === detailId);
        if (hit) return extractTweet(hit);
        // 再退一步：页面上第一条有正文的推文
        for (const a of articles) {
          const t = extractTweet(a);
          if (t && t.text) return t;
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
      return extractTweet(scored[0].a);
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
        const t = extractTweet(hit);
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

    const bodyText = (document.body && document.body.innerText) || '';

    return {
      url: location.href,
      pathname: location.pathname,
      isDetailPage: !!getDetailStatusId(),
      detailId: getDetailStatusId(),
      articleCount: arts.length,
      articleSelectorUsed: matchFirst(SELECTORS.articles).selector,
      composerFound: !!findComposer(),
      composerSelectorUsed: matchFirst(SELECTORS.composers).selector,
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
