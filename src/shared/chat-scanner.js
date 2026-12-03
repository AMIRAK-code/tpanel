/* TPanel — reads the chat screen and finds the *other* user's recent messages. */
(function (root) {
  'use strict';
  const TPanel = (root.TPanel = root.TPanel || {});
  const getLD = () => TPanel.LangDetect || (typeof require === 'function' ? require('./lang-detect.js') : null);

  const MAX_MESSAGES = 6;
  const EXCLUDE_ANCESTORS =
    'nav, aside, header, footer, [role="navigation"], [role="banner"], [role="toolbar"], [role="menu"], ' +
    'button, time, script, style, noscript, textarea, input, select, [contenteditable="true"], [contenteditable=""], ' +
    '#tpanel-top-host, #tpanel-inline-host, [aria-hidden="true"]';

  // ---------------------------------------------------------------------------
  // Platform-specific extractors. Each returns an array of message strings
  // (oldest first) authored by the other user(s), or null if not applicable.
  // ---------------------------------------------------------------------------
  function textOf(el) {
    if (!el) return '';
    const t = (el.innerText != null ? el.innerText : el.textContent) || '';
    return String(t).replace(/\s+/g, ' ').trim();
  }

  function qsa(doc, sel) {
    try {
      return Array.from(doc.querySelectorAll(sel));
    } catch (_) {
      return [];
    }
  }

  function closest(el, sel) {
    try {
      return el && el.closest ? el.closest(sel) : null;
    } catch (_) {
      return null;
    }
  }

  function selectorExtractor(name, hostTest, incomingSel, excludeSel) {
    return {
      name,
      run(doc, host) {
        if (hostTest && !hostTest(host, doc)) return null;
        const els = qsa(doc, incomingSel).filter((el) => !excludeSel || !closest(el, excludeSel));
        if (!els.length) return null;
        // drop nested duplicates (an element contained inside another match)
        const out = [];
        els.forEach((el) => {
          const t = textOf(el);
          if (t && out[out.length - 1] !== t) out.push(t);
        });
        return out.length ? out : null;
      }
    };
  }

  function discordExtractor() {
    return {
      name: 'discord',
      run(doc, host) {
        if (!/discord\.com$/.test(host || '')) return null;
        const items = qsa(doc, 'li[id^="chat-messages-"]');
        if (!items.length) return null;
        let ownName = '';
        const own = doc.querySelector(
          'section[aria-label*="User area" i] [class*="title"], [class*="panelTitleContainer"], [class*="nameTag"] [class*="title"]'
        );
        if (own) ownName = textOf(own).toLowerCase();
        let lastAuthor = '';
        const out = [];
        items.forEach((li) => {
          const author = li.querySelector('[id^="message-username-"], h3 [class*="username"]');
          if (author) lastAuthor = textOf(author).toLowerCase();
          const content = li.querySelector('[id^="message-content-"]');
          const t = textOf(content);
          if (!t) return;
          if (ownName && lastAuthor && lastAuthor === ownName) return;
          out.push(t);
        });
        return out.length ? out : null;
      }
    };
  }

  const EXTRACTORS = [
    selectorExtractor(
      'semantic',
      null,
      '[data-chat-role="incoming"], [data-message-incoming="true"]',
      '[data-chat-role="outgoing"], [data-message-incoming="false"]'
    ),
    selectorExtractor(
      'whatsapp',
      (h, d) => /whatsapp\.com$/.test(h || '') || !!d.querySelector('.message-in'),
      '.message-in span.selectable-text, .message-in [data-pre-plain-text] .selectable-text',
      '.message-out'
    ),
    selectorExtractor(
      'telegram',
      (h, d) => /telegram\.org$/.test(h || '') || !!d.querySelector('.bubble.is-in, .Message'),
      '.bubble.is-in .translatable-message, .bubble.is-in .message, .Message:not(.own) .text-content',
      '.is-out, .own, .service'
    ),
    discordExtractor(),
    selectorExtractor(
      'slack',
      (h) => /slack\.com$/.test(h || ''),
      '[data-qa="message_container"] [data-qa="message-text"]',
      null
    )
  ];

  // ---------------------------------------------------------------------------
  // Universal geometry extractor.
  // ---------------------------------------------------------------------------

  /**
   * Pure function: given text items { text, rect } positioned inside a chat
   * column, return the ones that look like *incoming* bubbles (oldest first).
   */
  function classifyByGeometry(items, columnRect, dir) {
    const rtl = dir === 'rtl';
    if (!items || !items.length) return [];
    const tagged = items.map((it) => {
      const leftGap = it.rect.left - columnRect.left;
      const rightGap = columnRect.right - it.rect.right;
      const startGap = rtl ? rightGap : leftGap;
      const endGap = rtl ? leftGap : rightGap;
      return Object.assign({}, it, { incoming: startGap + 24 < endGap, outgoing: endGap + 24 < startGap });
    });
    const outgoingCount = tagged.filter((t) => t.outgoing).length;
    const incoming = tagged.filter((t) => t.incoming);
    if (!outgoingCount) return tagged; // feed-style layout: everything is left-aligned
    return incoming;
  }

  function isVisibleRect(r, win) {
    if (!r || r.width < 6 || r.height < 6) return false;
    const vh = (win && win.innerHeight) || 10000;
    return r.bottom > 0 && r.top < vh;
  }

  function findBestInput(doc) {
    const cands = qsa(doc, '[contenteditable="true"], [contenteditable=""], textarea, [role="textbox"]').filter((el) => {
      if (closest(el, '#tpanel-top-host, #tpanel-inline-host')) return false;
      const r = el.getBoundingClientRect();
      return r.width > 60 && r.height > 12;
    });
    if (!cands.length) return null;
    cands.sort((a, b) => b.getBoundingClientRect().bottom - a.getBoundingClientRect().bottom);
    return cands[0];
  }

  function findChatColumn(inputEl, win) {
    const vh = (win && win.innerHeight) || 800;
    let el = inputEl.parentElement;
    let depth = 0;
    while (el && depth < 25) {
      const r = el.getBoundingClientRect();
      if (r.height >= vh * 0.4 && r.width >= inputEl.getBoundingClientRect().width * 0.9) return el;
      el = el.parentElement;
      depth++;
    }
    return inputEl.ownerDocument.body;
  }

  function geometryExtract(doc, inputEl, win) {
    const input = inputEl || findBestInput(doc);
    if (!input || !doc.createTreeWalker) return null;
    const inputRect = input.getBoundingClientRect();
    const column = findChatColumn(input, win);
    const colRect = column.getBoundingClientRect();
    // horizontal band of the chat column; restrict to input span (+ margin)
    const bandLeft = Math.max(colRect.left, inputRect.left - 80);
    const bandRight = Math.min(colRect.right, inputRect.right + 80);
    const band = { left: bandLeft, right: bandRight };

    const walker = doc.createTreeWalker(column, 4 /* NodeFilter.SHOW_TEXT */);
    const range = doc.createRange();
    const byParent = new Map();
    let node;
    let visited = 0;
    while ((node = walker.nextNode()) && visited < 8000) {
      visited++;
      const raw = node.nodeValue;
      if (!raw || raw.trim().length < 2) continue;
      const parent = node.parentElement;
      if (!parent || closest(parent, EXCLUDE_ANCESTORS)) continue;
      if (input.contains && input.contains(node)) continue;
      range.selectNodeContents(node);
      const r = range.getBoundingClientRect();
      if (!isVisibleRect(r, win)) continue;
      if (r.bottom > inputRect.top + 16) continue;
      if (r.right < band.left || r.left > band.right) continue;
      const key = parent;
      const prev = byParent.get(key);
      if (prev) {
        prev.text += ' ' + raw.trim();
        prev.rect = {
          left: Math.min(prev.rect.left, r.left),
          right: Math.max(prev.rect.right, r.right),
          top: Math.min(prev.rect.top, r.top),
          bottom: Math.max(prev.rect.bottom, r.bottom)
        };
      } else {
        byParent.set(key, {
          text: raw.trim(),
          rect: { left: r.left, right: r.right, top: r.top, bottom: r.bottom }
        });
      }
    }
    const items = Array.from(byParent.values())
      .filter((it) => it.text.replace(/\s+/g, '').length >= 2)
      .sort((a, b) => a.rect.top - b.rect.top || a.rect.left - b.rect.left);
    if (!items.length) return null;
    const dir = (doc.documentElement && doc.documentElement.dir) || '';
    const incoming = classifyByGeometry(items, band, dir.toLowerCase());
    return incoming.map((i) => i.text);
  }

  // ---------------------------------------------------------------------------
  // Public API.
  // ---------------------------------------------------------------------------
  function dedupeTail(list, max) {
    const out = [];
    const seen = new Set();
    for (let i = list.length - 1; i >= 0 && out.length < max; i--) {
      const t = String(list[i] || '').trim();
      if (!t || seen.has(t)) continue;
      seen.add(t);
      out.unshift(t);
    }
    return out;
  }

  function scanChatScreen(activeInputEl, doc, win) {
    const d = doc || root.document;
    const w = win || root.window || root;
    const empty = { lang: '', confidence: 0, sampleText: '', incomingMessages: [], source: 'none' };
    if (!d) return empty;
    const host = (w && w.location && w.location.hostname) || '';
    let messages = null;
    let source = 'none';
    for (const ex of EXTRACTORS) {
      try {
        const res = ex.run(d, host);
        if (res && res.length) {
          messages = res;
          source = ex.name;
          break;
        }
      } catch (_) {}
    }
    if (!messages) {
      try {
        messages = geometryExtract(d, activeInputEl, w);
        if (messages && messages.length) source = 'geometry';
      } catch (_) {
        messages = null;
      }
    }
    if (!messages || !messages.length) return empty;
    const LD = getLD();
    const recent = dedupeTail(messages, MAX_MESSAGES);
    const det = LD.detectConversationLanguage(recent);
    return {
      lang: det.lang,
      confidence: det.confidence,
      sampleText: det.sampleText,
      incomingMessages: recent,
      source
    };
  }

  const api = { scanChatScreen, classifyByGeometry, geometryExtract, findBestInput, EXTRACTORS, dedupeTail };
  TPanel.ChatScanner = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
