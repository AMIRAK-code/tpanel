/* TPanel — full-page translation, page language detection & selection translate bubble. */
(function (root) {
  'use strict';
  const TPanel = (root.TPanel = root.TPanel || {});

  const SKIP_TAGS = new Set([
    'SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'SVG', 'CANVAS', 'IFRAME',
    'TEXTAREA', 'INPUT', 'SELECT', 'OPTION', 'CODE', 'PRE', 'KBD', 'SAMP', 'VAR'
  ]);
  const SKIP_ANCESTOR_SEL =
    '#tpanel-top-host, #tpanel-inline-host, #tpanel-selection-host, [data-tpanel-ui], ' +
    '.notranslate, [translate="no"], [contenteditable="true"], [contenteditable=""]';

  const SEP_PREFIX = '⟦TP';
  const SEP_SUFFIX = '⟧';

  // ---------------------------------------------------------------------------
  // Page language detection (for non-chat pages).
  // ---------------------------------------------------------------------------
  function detectPageLanguage(doc) {
    const d = doc || root.document;
    if (!d) return { lang: '', confidence: 0, sampleText: '' };
    const L = TPanel.Languages;
    const LD = TPanel.LangDetect;
    let sample = '';
    if (d.querySelectorAll) {
      const blocks = d.querySelectorAll('article, main, h1, h2, h3, p, li, blockquote, td');
      const parts = [];
      let len = 0;
      for (let i = 0; i < blocks.length && len < 1800; i++) {
        const el = blocks[i];
        if (el.closest && el.closest(SKIP_ANCESTOR_SEL)) continue;
        const t = String(el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
        if (t.length < 15) continue;
        parts.push(t);
        len += t.length;
      }
      sample = parts.join(' ').slice(0, 1800);
    }
    if (!sample && d.body) {
      sample = String(d.body.innerText || d.body.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 1800);
    }
    if (sample && LD) {
      const det = LD.detectLocal(sample);
      if (det && det.lang && det.confidence >= 0.55) {
        return { lang: det.lang, confidence: det.confidence, sampleText: sample.slice(0, 140) };
      }
    }
    const htmlLang = d.documentElement && d.documentElement.lang;
    const norm = L ? L.normalizeLangCode(htmlLang) : htmlLang;
    if (norm && norm !== 'auto') {
      return { lang: norm, confidence: 0.6, sampleText: sample.slice(0, 140) };
    }
    return { lang: '', confidence: 0, sampleText: '' };
  }

  // ---------------------------------------------------------------------------
  // Full-page text node collection, batch translation & restore.
  // ---------------------------------------------------------------------------
  function shouldSkipNode(node) {
    if (!node || !node.nodeValue) return true;
    const trimmed = node.nodeValue.trim();
    if (trimmed.length < 2) return true;
    // Skip pure numbers, punctuation, symbols
    if (!/[\p{L}]/u.test(trimmed)) return true;
    const parent = node.parentElement;
    if (!parent) return true;
    if (SKIP_TAGS.has(parent.tagName)) return true;
    if (parent.closest && parent.closest(SKIP_ANCESTOR_SEL)) return true;
    // Check hidden elements when running in a real browser
    if (root.getComputedStyle && parent.nodeType === 1) {
      try {
        const st = root.getComputedStyle(parent);
        if (st && (st.display === 'none' || st.visibility === 'hidden')) return true;
      } catch (_) {}
    }
    return false;
  }

  function collectTextNodes(doc) {
    const d = doc || root.document;
    if (!d || !d.body || !d.createTreeWalker) return [];
    const walker = d.createTreeWalker(d.body, 4 /* NodeFilter.SHOW_TEXT */);
    const nodes = [];
    let cur;
    while ((cur = walker.nextNode())) {
      if (!shouldSkipNode(cur)) nodes.push(cur);
    }
    return nodes;
  }

  function buildBatches(nodes, maxChars, maxCount) {
    const batches = [];
    let cur = [];
    let chars = 0;
    for (const n of nodes) {
      const len = n.nodeValue.trim().length;
      if (cur.length && (cur.length >= maxCount || chars + len > maxChars)) {
        batches.push(cur);
        cur = [];
        chars = 0;
      }
      cur.push(n);
      chars += len + 12;
    }
    if (cur.length) batches.push(cur);
    return batches;
  }

  function preserveEdgeWhitespace(original, translated) {
    const lead = (original.match(/^\s*/) || [''])[0];
    const trail = (original.match(/\s*$/) || [''])[0];
    return lead + String(translated || '').trim() + trail;
  }

  const originals = new Map(); // Text node -> original nodeValue
  let isTranslated = false;
  let translatedLang = '';
  let activeJob = null;

  function restorePage(doc) {
    if (activeJob) activeJob.cancelled = true;
    activeJob = null;
    for (const [node, orig] of originals.entries()) {
      try {
        if (node && node.nodeValue !== undefined) node.nodeValue = orig;
      } catch (_) {}
    }
    originals.clear();
    isTranslated = false;
    translatedLang = '';
    const d = doc || root.document;
    if (d && d.documentElement) d.documentElement.removeAttribute('data-tpanel-page-translated');
    return true;
  }

  async function translateBatch(batch, targetLang, translateFn, job) {
    if (job.cancelled) return;
    if (batch.length === 1) {
      const node = batch[0];
      const orig = originals.has(node) ? originals.get(node) : node.nodeValue;
      const resp = await translateFn({ text: orig.trim(), sourceLang: 'auto', targetLang });
      if (job.cancelled) return;
      if (resp && resp.ok && resp.data && resp.data.translatedText) {
        if (!originals.has(node)) originals.set(node, orig);
        node.nodeValue = preserveEdgeWhitespace(orig, resp.data.translatedText);
      }
      return;
    }

    const markers = batch.map((_, idx) => `${SEP_PREFIX}${idx}${SEP_SUFFIX}`);
    const joined = batch
      .map((node, idx) => {
        const orig = originals.has(node) ? originals.get(node) : node.nodeValue;
        return `${markers[idx]} ${orig.trim()}`;
      })
      .join('\n');

    const resp = await translateFn({ text: joined, sourceLang: 'auto', targetLang });
    if (job.cancelled) return;
    if (!resp || !resp.ok || !resp.data || !resp.data.translatedText) {
      throw new Error((resp && resp.error) || 'Translation failed');
    }

    const out = resp.data.translatedText;
    // Parse segments by marker index
    const regex = /⟦\s*TP\s*(\d+)\s*⟧/g;
    const found = [];
    let m;
    while ((m = regex.exec(out)) !== null) {
      found.push({ idx: Number(m[1]), start: m.index, end: regex.lastIndex });
    }

    if (found.length === batch.length) {
      for (let i = 0; i < found.length; i++) {
        const segStart = found[i].end;
        const segEnd = i + 1 < found.length ? found[i + 1].start : out.length;
        const idx = found[i].idx;
        const node = batch[idx];
        if (!node) continue;
        const orig = originals.has(node) ? originals.get(node) : node.nodeValue;
        const piece = out.slice(segStart, segEnd).trim();
        if (piece) {
          if (!originals.has(node)) originals.set(node, orig);
          node.nodeValue = preserveEdgeWhitespace(orig, piece);
        }
      }
      return;
    }

    // Fallback: translate nodes individually if engine altered markers
    for (const node of batch) {
      if (job.cancelled) return;
      const orig = originals.has(node) ? originals.get(node) : node.nodeValue;
      const r = await translateFn({ text: orig.trim(), sourceLang: 'auto', targetLang });
      if (job.cancelled) return;
      if (r && r.ok && r.data && r.data.translatedText) {
        if (!originals.has(node)) originals.set(node, orig);
        node.nodeValue = preserveEdgeWhitespace(orig, r.data.translatedText);
      }
    }
  }

  async function translatePage(doc, targetLang, translateFn, onProgress) {
    const d = doc || root.document;
    const L = TPanel.Languages;
    const tl = L ? L.normalizeLangCode(targetLang) : targetLang;
    if (!tl) throw new Error('Missing target language');

    if (isTranslated) restorePage(d);

    const nodes = collectTextNodes(d);
    if (!nodes.length) return { count: 0, targetLang: tl };

    const batches = buildBatches(nodes, 1500, 20);
    const job = { cancelled: false };
    activeJob = job;

    let done = 0;
    const total = batches.length;
    if (onProgress) onProgress({ done: 0, total });

    // Process up to 3 batches concurrently
    let nextIdx = 0;
    const workers = Array.from({ length: Math.min(3, total) }, async () => {
      while (nextIdx < total && !job.cancelled) {
        const idx = nextIdx++;
        await translateBatch(batches[idx], tl, translateFn, job);
        done++;
        if (!job.cancelled && onProgress) onProgress({ done, total });
      }
    });
    await Promise.all(workers);

    if (job.cancelled) return { cancelled: true };
    activeJob = null;
    isTranslated = true;
    translatedLang = tl;
    if (d && d.documentElement) d.documentElement.setAttribute('data-tpanel-page-translated', tl);
    return { count: originals.size, targetLang: tl };
  }

  // ---------------------------------------------------------------------------
  // Selection Floating Translate Bubble (any page).
  // ---------------------------------------------------------------------------
  const SEL_CSS = `
    :host { all: initial; }
    * { box-sizing: border-box; }
    .layer { position: fixed; inset: 0; pointer-events: none; font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
    .btn { position: fixed; pointer-events: auto; all: unset; cursor: pointer; display: inline-flex; align-items: center; gap: 5px;
      padding: 5px 10px; border-radius: 999px; font-size: 12px; font-weight: 600; color: #fff;
      background: linear-gradient(135deg, #4f46e5, #0891b2); box-shadow: 0 6px 18px rgba(15,23,42,.3);
      animation: pop .14s ease-out; user-select: none; }
    .btn:hover { filter: brightness(1.1); }
    .card { position: fixed; pointer-events: auto; width: min(360px, calc(100vw - 16px)); padding: 10px 12px; border-radius: 12px;
      background: rgba(15, 23, 42, .95); backdrop-filter: blur(12px); color: #e2e8f0;
      border: 1px solid rgba(148, 163, 184, .28); box-shadow: 0 12px 32px rgba(2, 6, 23, .45);
      animation: pop .14s ease-out; font-size: 13px; line-height: 1.45; }
    .hdr { display: flex; align-items: center; gap: 6px; margin-bottom: 6px; font-size: 11.5px; color: #94a3b8; font-weight: 600; }
    .hdr .grow { flex: 1; }
    .x { all: unset; cursor: pointer; width: 20px; height: 20px; display: grid; place-items: center; border-radius: 50%; color: #94a3b8; }
    .x:hover { background: rgba(148,163,184,.2); color: #fff; }
    .body { max-height: 180px; overflow-y: auto; color: #f8fafc; white-space: pre-wrap; word-break: break-word; }
    .spin-row { display: inline-flex; align-items: center; gap: 8px; color: #cbd5e1; }
    .spin { width: 14px; height: 14px; border-radius: 50%; border: 2px solid rgba(255,255,255,.3); border-top-color: #38bdf8;
      animation: spin .7s linear infinite; }
    .foot { display: flex; gap: 6px; margin-top: 8px; justify-content: flex-end; }
    .ghost { all: unset; cursor: pointer; padding: 3px 8px; border-radius: 7px; font-size: 11.5px; color: #cbd5e1;
      border: 1px solid rgba(148,163,184,.25); }
    .ghost:hover { background: rgba(148,163,184,.16); color: #fff; }
    @keyframes spin { to { transform: rotate(360deg); } }
    @keyframes pop { from { transform: translateY(4px) scale(.96); opacity: 0; } to { transform: none; opacity: 1; } }
  `;

  function attachSelectionBubble(doc, deps) {
    const d = doc || root.document;
    if (!d || d.getElementById('tpanel-selection-host')) return () => {};
    const L = TPanel.Languages;

    let host = null;
    let layer = null;
    let timer = null;
    let activeText = '';
    let activeRect = null;

    function ensure() {
      if (host && d.documentElement.contains(host)) return;
      host = d.createElement('div');
      host.id = 'tpanel-selection-host';
      host.setAttribute('data-tpanel-ui', '');
      host.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483645;';
      const shadow = host.attachShadow({ mode: 'open' });
      const st = d.createElement('style');
      st.textContent = SEL_CSS;
      layer = d.createElement('div');
      layer.className = 'layer';
      shadow.appendChild(st);
      shadow.appendChild(layer);
      d.documentElement.appendChild(host);
    }

    function clearBubble() {
      if (layer) layer.textContent = '';
    }

    function place(el, rect) {
      const vw = root.innerWidth || 1000;
      const vh = root.innerHeight || 800;
      el.style.left = '0px';
      el.style.top = '-9999px';
      const r = el.getBoundingClientRect();
      let top = rect.bottom + 8;
      if (top + r.height > vh - 8) top = Math.max(8, rect.top - r.height - 8);
      let left = Math.max(8, Math.min(rect.left, vw - r.width - 8));
      el.style.top = `${Math.round(top)}px`;
      el.style.left = `${Math.round(left)}px`;
    }

    function showTrigger(text, rect) {
      ensure();
      clearBubble();
      const btn = d.createElement('button');
      btn.className = 'btn';
      btn.textContent = '🌐 Translate';
      btn.style.position = 'fixed';
      btn.addEventListener('mousedown', (e) => e.preventDefault());
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        showCard(text, rect);
      });
      layer.appendChild(btn);
      place(btn, rect);
    }

    async function showCard(text, rect) {
      ensure();
      clearBubble();
      const s = deps.getSettings();
      const targetLang = s.nativeLang || 'en';
      const card = d.createElement('div');
      card.className = 'card';

      const hdr = d.createElement('div');
      hdr.className = 'hdr';
      const title = d.createElement('span');
      title.className = 'grow';
      title.textContent = `Translating → ${L.getLanguageName(targetLang)}…`;
      const x = d.createElement('button');
      x.className = 'x';
      x.textContent = '×';
      x.addEventListener('click', clearBubble);
      hdr.appendChild(title);
      hdr.appendChild(x);

      const body = d.createElement('div');
      body.className = 'body';
      const sr = d.createElement('span');
      sr.className = 'spin-row';
      const sp = d.createElement('span');
      sp.className = 'spin';
      sr.appendChild(sp);
      sr.appendChild(d.createTextNode('Translating…'));
      body.appendChild(sr);

      card.appendChild(hdr);
      card.appendChild(body);
      layer.appendChild(card);
      place(card, rect);

      const resp = await deps.translate({ text, sourceLang: 'auto', targetLang });
      if (!layer.contains(card)) return;
      body.textContent = '';

      if (!resp || !resp.ok) {
        title.textContent = 'Translation failed';
        body.textContent = (resp && resp.error) || 'Could not translate selected text.';
        return;
      }

      const src = resp.data.detectedSourceLang;
      title.textContent = `${src ? L.getLanguageName(src) + ' → ' : ''}${L.getLanguageName(targetLang)}`;
      body.textContent = resp.data.translatedText;
      body.dir = L.isRTL(targetLang) ? 'rtl' : 'auto';

      const foot = d.createElement('div');
      foot.className = 'foot';
      const copyBtn = d.createElement('button');
      copyBtn.className = 'ghost';
      copyBtn.textContent = 'Copy';
      copyBtn.addEventListener('click', async () => {
        try { await root.navigator.clipboard.writeText(resp.data.translatedText); } catch (_) {}
        copyBtn.textContent = 'Copied ✓';
      });
      foot.appendChild(copyBtn);

      if (deps.openTopPanelWith) {
        const openBtn = d.createElement('button');
        openBtn.className = 'ghost';
        openBtn.textContent = 'Open in panel';
        openBtn.addEventListener('click', () => {
          clearBubble();
          deps.openTopPanelWith(text);
        });
        foot.appendChild(openBtn);
      }
      card.appendChild(foot);
      place(card, rect);
    }

    function checkSelection() {
      const s = deps.getSettings();
      if (!s || !s.enabled || s.selectionTranslate === false) return;
      const sel = d.getSelection && d.getSelection();
      if (!sel || sel.isCollapsed || !sel.rangeCount) return;
      const text = String(sel.toString() || '').trim();
      if (text.length < 2 || text.length > 4000) return;

      const anchor = sel.anchorNode && (sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement);
      if (!anchor) return;
      if (anchor.closest && anchor.closest('textarea, input, [contenteditable="true"], [contenteditable=""], #tpanel-top-host, #tpanel-inline-host, #tpanel-selection-host')) {
        return;
      }
      const range = sel.getRangeAt(0);
      const rect = range.getBoundingClientRect();
      if (!rect || (rect.width === 0 && rect.height === 0)) return;
      activeText = text;
      activeRect = { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom, width: rect.width, height: rect.height };
      showTrigger(activeText, activeRect);
    }

    const onMouseUp = (e) => {
      if (host && (e.target === host || host.contains(e.target))) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(checkSelection, 120);
    };
    const onMouseDown = (e) => {
      if (host && (e.target === host || host.contains(e.target))) return;
      clearBubble();
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') clearBubble();
    };

    d.addEventListener('mouseup', onMouseUp, true);
    d.addEventListener('mousedown', onMouseDown, true);
    d.addEventListener('keydown', onKeyDown, true);
    return () => {
      d.removeEventListener('mouseup', onMouseUp, true);
      d.removeEventListener('mousedown', onMouseDown, true);
      d.removeEventListener('keydown', onKeyDown, true);
      if (host) host.remove();
    };
  }

  const api = {
    detectPageLanguage,
    collectTextNodes,
    buildBatches,
    translatePage,
    restorePage,
    attachSelectionBubble,
    isPageTranslated: () => isTranslated,
    getTranslatedLang: () => translatedLang
  };
  TPanel.PageTranslator = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
