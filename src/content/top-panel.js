/* TPanel — floating top translating panel with auto-detect (Shadow DOM). */
(function (root) {
  'use strict';
  const TPanel = (root.TPanel = root.TPanel || {});

  const CSS = `
  :host { all: initial; }
  * { box-sizing: border-box; }
  .wrap { position: fixed; top: 10px; left: 50%; transform: translateX(-50%); z-index: 2147483647;
    font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; font-size: 13px; color: #e2e8f0;
    pointer-events: auto; }
  .bar { display: flex; align-items: center; gap: 6px; padding: 5px 6px 5px 4px; border-radius: 14px;
    background: rgba(15, 23, 42, .86); backdrop-filter: blur(14px) saturate(1.4); -webkit-backdrop-filter: blur(14px) saturate(1.4);
    border: 1px solid rgba(148, 163, 184, .22); box-shadow: 0 10px 30px rgba(2, 6, 23, .35); white-space: nowrap; }
  .grip { cursor: grab; padding: 4px 3px; color: #64748b; font-size: 12px; letter-spacing: -2px; user-select: none; }
  .grip:active { cursor: grabbing; }
  .logo { width: 22px; height: 22px; border-radius: 7px; flex: none; display: grid; place-items: center;
    background: linear-gradient(135deg, #4f46e5, #06b6d4); font-size: 12px; font-weight: 800; color: #fff; }
  .badge { display: inline-flex; align-items: center; gap: 6px; padding: 4px 6px 4px 9px; border-radius: 999px;
    background: rgba(99, 102, 241, .18); border: 1px solid rgba(129, 140, 248, .35); color: #c7d2fe; font-weight: 600; max-width: 260px; }
  .badge.manual { background: rgba(8, 145, 178, .18); border-color: rgba(34, 211, 238, .35); color: #a5f3fc; }
  .badge .lbl { overflow: hidden; text-overflow: ellipsis; }
  .dot { width: 7px; height: 7px; border-radius: 50%; background: #22c55e; box-shadow: 0 0 0 3px rgba(34,197,94,.2); flex: none; }
  .dot.wait { background: #f59e0b; box-shadow: 0 0 0 3px rgba(245,158,11,.2); animation: pulse 1.2s infinite; }
  button, select { font: inherit; color: inherit; }
  .ib { all: unset; cursor: pointer; display: inline-grid; place-items: center; min-width: 24px; height: 24px; padding: 0 6px;
    border-radius: 8px; color: #cbd5e1; font-size: 12.5px; }
  .ib:hover { background: rgba(148, 163, 184, .18); color: #fff; }
  .ib.round { border-radius: 999px; min-width: 20px; height: 20px; padding: 0; font-size: 12px; }
  select.sel { appearance: none; -webkit-appearance: none; cursor: pointer; border-radius: 8px; padding: 4px 22px 4px 8px; font-size: 12.5px;
    background: rgba(30, 41, 59, .9) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6'%3E%3Cpath d='M1 1l4 4 4-4' stroke='%2394a3b8' fill='none' stroke-width='1.5'/%3E%3C/svg%3E") no-repeat right 7px center;
    border: 1px solid rgba(148, 163, 184, .25); color: #e2e8f0; max-width: 190px; }
  select.sel option { background: #0f172a; color: #e2e8f0; }
  .toggle { all: unset; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; padding: 4px 9px; border-radius: 999px; font-weight: 600; font-size: 12px;
    background: rgba(34, 197, 94, .16); color: #86efac; border: 1px solid rgba(34, 197, 94, .35); }
  .toggle.off { background: rgba(100, 116, 139, .2); color: #cbd5e1; border-color: rgba(148, 163, 184, .3); }
  .sep { width: 1px; height: 18px; background: rgba(148, 163, 184, .25); margin: 0 2px; }
  .primary { all: unset; cursor: pointer; padding: 5px 10px; border-radius: 9px; font-weight: 600; font-size: 12.5px;
    background: linear-gradient(135deg, #4f46e5, #0891b2); color: #fff; }
  .primary:hover { filter: brightness(1.1); }
  .ghost { all: unset; cursor: pointer; padding: 5px 9px; border-radius: 9px; font-size: 12px; color: #cbd5e1; border: 1px solid rgba(148,163,184,.25); }
  .ghost:hover { background: rgba(148,163,184,.14); color: #fff; }
  .drawer { margin-top: 6px; width: min(720px, calc(100vw - 24px)); padding: 10px; border-radius: 14px;
    background: rgba(15, 23, 42, .92); backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px);
    border: 1px solid rgba(148, 163, 184, .22); box-shadow: 0 14px 40px rgba(2, 6, 23, .45); }
  .row { display: flex; align-items: center; gap: 8px; }
  .row .grow { flex: 1; }
  .cols { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 8px; }
  textarea { width: 100%; min-height: 92px; max-height: 240px; resize: vertical; padding: 9px 10px; border-radius: 10px; font: inherit; font-size: 13.5px; line-height: 1.4;
    background: rgba(30, 41, 59, .75); color: #f1f5f9; border: 1px solid rgba(148, 163, 184, .22); outline: none; }
  textarea:focus { border-color: rgba(129, 140, 248, .7); box-shadow: 0 0 0 3px rgba(99, 102, 241, .2); }
  textarea[readonly] { background: rgba(30, 41, 59, .45); }
  .out-wrap { position: relative; }
  .mini-spin { position: absolute; right: 10px; top: 10px; width: 14px; height: 14px; border-radius: 50%; border: 2px solid rgba(148,163,184,.35);
    border-top-color: #818cf8; animation: spin .7s linear infinite; display: none; }
  .out-wrap.busy .mini-spin { display: block; }
  .foot { display: flex; align-items: center; gap: 6px; margin-top: 8px; }
  .hint { color: #94a3b8; font-size: 11.5px; overflow: hidden; text-overflow: ellipsis; }
  .err { color: #fca5a5; }
  .pill { all: unset; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; padding: 6px 11px; border-radius: 999px; font-weight: 700; font-size: 12px;
    background: rgba(15, 23, 42, .86); border: 1px solid rgba(148, 163, 184, .3); color: #e2e8f0; box-shadow: 0 6px 18px rgba(2,6,23,.3); }
  .pill:hover { border-color: rgba(129, 140, 248, .7); }
  .hidden { display: none !important; }
  @keyframes spin { to { transform: rotate(360deg); } }
  @keyframes pulse { 50% { opacity: .45; } }
  @media (max-width: 760px) { .cols { grid-template-columns: 1fr; } .hide-sm { display: none !important; } }
  `;

  const DELAYS = [500, 1000, 1500, 2000, 3000];

  function h(tag, attrs, children) {
    const el = root.document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach((k) => {
        if (k === 'class') el.className = attrs[k];
        else if (k === 'text') el.textContent = attrs[k];
        else if (k.startsWith('on')) el.addEventListener(k.slice(2), attrs[k]);
        else el.setAttribute(k, attrs[k]);
      });
    }
    (children || []).forEach((c) => c && el.appendChild(typeof c === 'string' ? root.document.createTextNode(c) : c));
    return el;
  }

  /**
   * deps: {
   *   getSettings(), saveSettings(partial), translate(payload) -> {ok,data,error},
   *   rescan() -> scan result, getLastInput(), insertIntoChat(el, text), getPageSelection()
   * }
   */
  function mount(deps) {
    const doc = root.document;
    if (doc.getElementById('tpanel-top-host')) return null;
    const L = TPanel.Languages;
    const host = h('div', { id: 'tpanel-top-host', 'data-tpanel-ui': '' });
    host.style.cssText = 'position:fixed;top:0;left:0;width:0;height:0;z-index:2147483647;';
    const shadow = host.attachShadow({ mode: 'open' });
    shadow.appendChild(h('style', { text: CSS }));

    let detected = { lang: '', sampleText: '', confidence: 0, source: 'none' };
    let offsetX = 0;
    let qtTimer = null;
    let qtSeq = 0;
    let qtDetectedSrc = '';
    let pageBusy = false;
    let pageProgress = 0;

    // ---------------- bar ----------------
    const grip = h('span', { class: 'grip', title: 'Drag to move', text: '⋮⋮' });
    const logo = h('span', { class: 'logo', text: 'T' });
    const dot = h('span', { class: 'dot wait' });
    const badgeLbl = h('span', { class: 'lbl', text: '✨ Auto: Scanning chat…' });
    const rescanBtn = h('button', { class: 'ib round', title: 'Rescan chat screen', text: '↻' });
    const badge = h('span', { class: 'badge' }, [dot, badgeLbl, rescanBtn]);

    const targetSel = h('select', { class: 'sel', title: 'Language to translate your messages into' });
    const delaySel = h('select', { class: 'sel hide-sm', title: 'Translate after you stop typing for…' });
    DELAYS.forEach((ms) => delaySel.appendChild(h('option', { value: String(ms), text: `⏱ ${(ms / 1000).toFixed(1)}s` })));
    const toggleBtn = h('button', { class: 'toggle', title: 'Auto-translate chatbox while typing' });
    const pageBtn = h('button', { class: 'ghost', text: '🌐 Page', title: 'Translate this entire webpage into your language' });
    const drawerBtn = h('button', { class: 'primary', text: 'Translate ▾', title: 'Quick translate' });
    const collapseBtn = h('button', { class: 'ib', title: 'Minimize', text: '—' });
    const closeBtn = h('button', { class: 'ib', title: 'Hide panel (Alt+Shift+T to show)', text: '✕' });

    const bar = h('div', { class: 'bar' }, [
      grip, logo, badge, targetSel, h('span', { class: 'sep hide-sm' }), delaySel, toggleBtn, pageBtn, drawerBtn, collapseBtn, closeBtn
    ]);

    // ---------------- mini pill ----------------
    const pill = h('button', { class: 'pill hidden', title: 'Open TPanel' });

    // ---------------- drawer ----------------
    const srcSel = h('select', { class: 'sel', title: 'Source language' });
    const swapBtn = h('button', { class: 'ib', title: 'Swap languages', text: '⇄' });
    const dstSel = h('select', { class: 'sel', title: 'Target language' });
    const srcTa = h('textarea', { placeholder: 'Type or paste text — language is auto-detected…', spellcheck: 'true' });
    const dstTa = h('textarea', { readonly: '', placeholder: 'Translation' });
    const outWrap = h('div', { class: 'out-wrap' }, [dstTa, h('span', { class: 'mini-spin' })]);
    const grabBtn = h('button', { class: 'ghost', text: '⤓ Grab selected page text', title: 'Translate text you highlighted on the page into your language' });
    const clearBtn = h('button', { class: 'ghost', text: 'Clear' });
    const copyBtn = h('button', { class: 'ghost', text: 'Copy' });
    const insertBtn = h('button', { class: 'primary', text: 'Insert in chat', title: 'Put the translation into the chatbox' });
    const hint = h('span', { class: 'hint grow' });
    const drawer = h('div', { class: 'drawer hidden' }, [
      h('div', { class: 'row' }, [srcSel, swapBtn, dstSel, h('span', { class: 'grow' }), clearBtn]),
      h('div', { class: 'cols' }, [srcTa, outWrap]),
      h('div', { class: 'foot' }, [grabBtn, hint, copyBtn, insertBtn])
    ]);

    const wrap = h('div', { class: 'wrap' }, [bar, pill, drawer]);
    shadow.appendChild(wrap);

    // keep keystrokes inside the panel from reaching page hotkeys (Discord, Slack…)
    ['keydown', 'keyup', 'keypress', 'input', 'paste', 'copy', 'cut'].forEach((t) =>
      host.addEventListener(t, (e) => e.stopPropagation())
    );
    // keep page selection when clicking buttons (needed for "Grab selected")
    shadow.addEventListener('mousedown', (e) => {
      const t = e.composedPath()[0];
      if (t && t.tagName === 'BUTTON') e.preventDefault();
    });

    (doc.body || doc.documentElement).appendChild(host);

    // ---------------- helpers ----------------
    function fillLangOptions(sel, extra) {
      const val = sel.value;
      sel.textContent = '';
      (extra || []).forEach((o) => sel.appendChild(h('option', { value: o.value, text: o.label })));
      L.LANGUAGES.forEach((l) => sel.appendChild(h('option', { value: l.code, text: `${l.name} — ${l.native}` })));
      if (val && Array.from(sel.options).some((o) => o.value === val)) sel.value = val;
    }

    function chatLangName() {
      return detected.lang ? L.getLanguageName(detected.lang) : 'not detected';
    }

    function render() {
      const s = deps.getSettings();
      const manual = s.targetLangMode === 'manual';
      const visible = s.showTopPanel !== false;
      host.style.display = visible ? '' : 'none';

      // badge
      badge.classList.toggle('manual', manual);
      if (manual) {
        dot.className = 'dot';
        badgeLbl.textContent = `🎯 Fixed: ${L.getLanguageName(s.manualTargetLang)}`;
      } else if (detected.lang) {
        dot.className = 'dot';
        const kind = detected.source === 'page' ? 'Page' : 'Auto';
        badgeLbl.textContent = `✨ ${kind}: ${L.getLanguageName(detected.lang)}`;
      } else {
        dot.className = 'dot wait';
        badgeLbl.textContent = '✨ Auto: Scanning…';
      }
      badge.title = detected.sampleText
        ? `Detected ${detected.source === 'page' ? 'from page text' : "from the other person's messages"}:\n“${detected.sampleText}”`
        : 'TPanel detects the chat partner or page language automatically.';

      // target select
      fillLangOptions(targetSel, [{ value: 'auto', label: `✨ Auto-Detect (Chat: ${chatLangName()})` }]);
      targetSel.value = manual ? L.normalizeLangCode(s.manualTargetLang) : 'auto';

      // delay
      const nearest = DELAYS.reduce((a, b) => (Math.abs(b - s.idleDelayMs) < Math.abs(a - s.idleDelayMs) ? b : a));
      if (!DELAYS.includes(s.idleDelayMs)) {
        if (!Array.from(delaySel.options).some((o) => o.value === String(s.idleDelayMs))) {
          delaySel.appendChild(h('option', { value: String(s.idleDelayMs), text: `⏱ ${(s.idleDelayMs / 1000).toFixed(2)}s` }));
        }
        delaySel.value = String(s.idleDelayMs);
      } else delaySel.value = String(nearest);

      // toggle
      const on = s.enabled && s.autoTranslateInput;
      toggleBtn.classList.toggle('off', !on);
      toggleBtn.textContent = on ? '● Active' : '❚❚ Paused';

      // page translate button
      const pageDone = deps.isPageTranslated && deps.isPageTranslated();
      if (pageBusy) {
        pageBtn.textContent = `⏳ ${pageProgress}%`;
        pageBtn.title = 'Translating page…';
      } else if (pageDone) {
        pageBtn.textContent = `✓ Restore`;
        pageBtn.title = 'Restore original page text';
      } else {
        pageBtn.textContent = `🌐 Page`;
        pageBtn.title = `Translate entire page to ${L.getLanguageName(s.nativeLang)}`;
      }

      // collapsed / drawer
      const collapsed = !!s.topPanelCollapsed;
      bar.classList.toggle('hidden', collapsed);
      pill.classList.toggle('hidden', !collapsed);
      const effective = manual ? s.manualTargetLang : detected.lang;
      pill.textContent = `🌐 ${effective ? L.getShortBadge(effective) : 'TPanel'}`;
      drawer.classList.toggle('hidden', collapsed || !s.topPanelExpanded);
      drawerBtn.textContent = s.topPanelExpanded ? 'Translate ▴' : 'Translate ▾';

      // drawer selects
      const srcLabel = qtDetectedSrc ? `Auto-Detect (${L.getLanguageName(qtDetectedSrc)})` : 'Auto-Detect';
      fillLangOptions(srcSel, [{ value: 'auto', label: srcLabel }]);
      if (!srcSel.value) srcSel.value = 'auto';
      fillLangOptions(dstSel, [
        { value: '__chat', label: `Match chat (${chatLangName()})` },
        { value: '__native', label: `My language (${L.getLanguageName(s.nativeLang)})` }
      ]);
      if (!dstSel.value) dstSel.value = detected.lang ? '__chat' : '__native';
      applyOffset();
    }

    function applyOffset() {
      wrap.style.transform = `translateX(calc(-50% + ${offsetX}px))`;
    }

    function resolveDst() {
      const s = deps.getSettings();
      const v = dstSel.value;
      if (v === '__chat') return detected.lang || (s.targetLangMode === 'manual' ? s.manualTargetLang : s.nativeLang);
      if (v === '__native') return s.nativeLang;
      return v;
    }

    function setHint(text, isErr) {
      hint.textContent = text || '';
      hint.classList.toggle('err', !!isErr);
    }

    async function quickTranslate() {
      const text = srcTa.value;
      const seq = ++qtSeq;
      if (!text.trim()) {
        dstTa.value = '';
        qtDetectedSrc = '';
        outWrap.classList.remove('busy');
        setHint('');
        render();
        return;
      }
      const target = resolveDst();
      outWrap.classList.add('busy');
      const resp = await deps.translate({ text, sourceLang: srcSel.value || 'auto', targetLang: target });
      if (seq !== qtSeq) return;
      outWrap.classList.remove('busy');
      if (!resp || !resp.ok) {
        setHint(`⚠ ${(resp && resp.error) || 'Translation failed'}`, true);
        return;
      }
      dstTa.value = resp.data.translatedText;
      dstTa.dir = L.isRTL(target) ? 'rtl' : 'auto';
      if (srcSel.value === 'auto') qtDetectedSrc = resp.data.detectedSourceLang || '';
      setHint(
        `${qtDetectedSrc ? L.getLanguageName(qtDetectedSrc) + ' → ' : ''}${L.getLanguageName(target)}` +
          (resp.data.fallbackUsed ? ' · free engine fallback' : '')
      );
      const keepSrc = srcSel.value;
      const keepDst = dstSel.value;
      render();
      srcSel.value = keepSrc;
      dstSel.value = keepDst;
    }

    function scheduleQuick(delay) {
      if (qtTimer) clearTimeout(qtTimer);
      qtTimer = setTimeout(quickTranslate, delay == null ? 350 : delay);
    }

    // ---------------- events ----------------
    rescanBtn.addEventListener('click', () => {
      badgeLbl.textContent = '✨ Auto: Scanning chat…';
      dot.className = 'dot wait';
      setTimeout(() => {
        const r = deps.rescan();
        if (r) update(r);
      }, 120);
    });
    targetSel.addEventListener('change', () => {
      const v = targetSel.value;
      deps.saveSettings(v === 'auto' ? { targetLangMode: 'auto' } : { targetLangMode: 'manual', manualTargetLang: v });
    });
    delaySel.addEventListener('change', () => deps.saveSettings({ idleDelayMs: Number(delaySel.value) }));
    toggleBtn.addEventListener('click', () => {
      const s = deps.getSettings();
      const on = s.enabled && s.autoTranslateInput;
      deps.saveSettings(on ? { autoTranslateInput: false } : { autoTranslateInput: true, enabled: true });
    });
    pageBtn.addEventListener('click', async () => {
      if (pageBusy || !deps.togglePageTranslate) return;
      pageBusy = true;
      pageProgress = 0;
      render();
      try {
        await deps.togglePageTranslate(({ done, total }) => {
          pageProgress = total ? Math.round((done / total) * 100) : 0;
          render();
        });
      } finally {
        pageBusy = false;
        render();
      }
    });
    drawerBtn.addEventListener('click', () => {
      const s = deps.getSettings();
      deps.saveSettings({ topPanelExpanded: !s.topPanelExpanded });
      if (!s.topPanelExpanded) setTimeout(() => srcTa.focus(), 50);
    });
    collapseBtn.addEventListener('click', () => deps.saveSettings({ topPanelCollapsed: true }));
    pill.addEventListener('click', () => deps.saveSettings({ topPanelCollapsed: false }));
    closeBtn.addEventListener('click', () => deps.saveSettings({ showTopPanel: false }));

    srcTa.addEventListener('input', () => scheduleQuick());
    srcSel.addEventListener('change', () => {
      if (srcSel.value !== 'auto') qtDetectedSrc = '';
      scheduleQuick(0);
    });
    dstSel.addEventListener('change', () => scheduleQuick(0));
    swapBtn.addEventListener('click', () => {
      const s = deps.getSettings();
      const curSrc = srcSel.value === 'auto' ? qtDetectedSrc : srcSel.value;
      const curDst = resolveDst();
      if (!curSrc) {
        setHint('Type something first so the source language can be detected.');
        return;
      }
      const out = dstTa.value;
      srcSel.value = curDst || 'auto';
      if (L.areSameLanguage(curSrc, detected.lang)) dstSel.value = '__chat';
      else if (L.areSameLanguage(curSrc, s.nativeLang)) dstSel.value = '__native';
      else dstSel.value = curSrc;
      qtDetectedSrc = '';
      if (out) srcTa.value = out;
      scheduleQuick(0);
    });
    clearBtn.addEventListener('click', () => {
      srcTa.value = '';
      dstTa.value = '';
      qtDetectedSrc = '';
      setHint('');
      render();
      srcTa.focus();
    });
    copyBtn.addEventListener('click', async () => {
      if (!dstTa.value) return;
      try {
        await root.navigator.clipboard.writeText(dstTa.value);
      } catch (_) {
        dstTa.select();
        try { doc.execCommand('copy'); } catch (__) {}
      }
      copyBtn.textContent = 'Copied ✓';
      setTimeout(() => (copyBtn.textContent = 'Copy'), 1200);
    });
    insertBtn.addEventListener('click', async () => {
      const text = dstTa.value;
      if (!text) return;
      const el = deps.getLastInput();
      if (!el || !doc.contains(el)) {
        setHint('Click into a chatbox first, then press “Insert in chat”.', true);
        return;
      }
      await deps.insertIntoChat(el, text);
      setHint('Inserted into chat ✓ — press Enter to send.');
    });
    grabBtn.addEventListener('click', () => {
      const sel = deps.getPageSelection();
      if (!sel) {
        setHint('Highlight some text on the page first.', true);
        return;
      }
      srcTa.value = sel;
      srcSel.value = 'auto';
      dstSel.value = '__native';
      scheduleQuick(0);
    });

    // drag horizontally
    let drag = null;
    grip.addEventListener('pointerdown', (e) => {
      drag = { x: e.clientX, start: offsetX };
      grip.setPointerCapture(e.pointerId);
    });
    grip.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const max = Math.max(0, root.innerWidth / 2 - 120);
      offsetX = Math.max(-max, Math.min(max, drag.start + e.clientX - drag.x));
      applyOffset();
    });
    grip.addEventListener('pointerup', () => (drag = null));

    function update(scan) {
      if (scan) {
        detected = {
          lang: scan.lang || '',
          sampleText: scan.sampleText || '',
          confidence: scan.confidence || 0,
          source: scan.source || 'none'
        };
      }
      const keepSrc = srcSel.value;
      const keepDst = dstSel.value;
      render();
      if (keepSrc) srcSel.value = keepSrc;
      if (keepDst) dstSel.value = keepDst;
    }

    function openDrawerWith(text) {
      deps.saveSettings({ showTopPanel: true, topPanelCollapsed: false, topPanelExpanded: true });
      if (text) {
        srcTa.value = text;
        scheduleQuick(0);
      }
    }

    function destroy() {
      host.remove();
    }

    render();
    return { update, render, destroy, openDrawerWith, host, isVisible: () => host.style.display !== 'none' };
  }

  const api = { mount };
  TPanel.TopPanel = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
