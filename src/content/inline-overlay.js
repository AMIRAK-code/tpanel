/* TPanel — rolling loader / done / error pill shown above the chat input. */
(function (root) {
  'use strict';
  const TPanel = (root.TPanel = root.TPanel || {});

  const CSS = `
    :host { all: initial; }
    .layer { position: fixed; inset: 0; pointer-events: none; font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
    .hl { position: fixed; border-radius: 6px; background: rgba(99,102,241,.16); box-shadow: 0 0 0 2px rgba(99,102,241,.55);
          overflow: hidden; transition: opacity .2s ease; }
    .hl::after { content: ""; position: absolute; inset: 0; transform: translateX(-100%);
          background: linear-gradient(90deg, transparent, rgba(255,255,255,.45), transparent); animation: shimmer 1.1s infinite; }
    .pill { position: fixed; display: inline-flex; align-items: center; gap: 8px; padding: 6px 10px 6px 9px;
          border-radius: 999px; font-size: 12.5px; font-weight: 600; line-height: 1; color: #fff; white-space: nowrap;
          background: linear-gradient(135deg, #4f46e5, #0891b2); box-shadow: 0 6px 18px rgba(15,23,42,.28), 0 0 0 1px rgba(255,255,255,.15) inset;
          pointer-events: auto; animation: pop .16s ease-out; user-select: none; }
    .pill.done { background: linear-gradient(135deg, #059669, #0d9488); }
    .pill.error { background: linear-gradient(135deg, #dc2626, #b45309); }
    .spin { width: 14px; height: 14px; border-radius: 50%; border: 2px solid rgba(255,255,255,.35); border-top-color: #fff;
          animation: spin .7s linear infinite; flex: none; }
    .btn { all: unset; cursor: pointer; padding: 2px 7px; border-radius: 999px; background: rgba(255,255,255,.2); font-size: 11.5px; }
    .btn:hover { background: rgba(255,255,255,.34); }
    .x { all: unset; cursor: pointer; width: 16px; height: 16px; display: grid; place-items: center; border-radius: 50%;
          background: rgba(255,255,255,.2); font-size: 12px; }
    .x:hover { background: rgba(255,255,255,.35); }
    .kbd { opacity: .75; font-weight: 500; font-size: 11px; }
    @keyframes spin { to { transform: rotate(360deg); } }
    @keyframes pop { from { transform: translateY(4px) scale(.96); opacity: 0; } to { transform: none; opacity: 1; } }
    @keyframes shimmer { to { transform: translateX(100%); } }
    .notice { position: fixed; left: 50%; top: 64px; transform: translateX(-50%); font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; max-width: min(560px, calc(100vw - 24px));
          display: flex; align-items: center; gap: 10px; padding: 10px 14px; border-radius: 12px; font-size: 13px; font-weight: 600; line-height: 1.35;
          color: #e2e8f0; background: rgba(15, 23, 42, .94); border: 1px solid rgba(148,163,184,.25); box-shadow: 0 12px 30px rgba(2,6,23,.4);
          pointer-events: auto; animation: pop .16s ease-out; }
    .notice .tag { flex: none; padding: 3px 8px; border-radius: 999px; font-size: 11.5px; color: #fff; background: linear-gradient(135deg, #059669, #0d9488); }
    .notice.off .tag { background: #475569; }
  `;

  let host = null;
  let layer = null;
  let doneTimer = null;
  let currentMode = null; // 'loading' | 'done' | 'error' | null

  function ensureHost() {
    const doc = root.document;
    if (host && doc.documentElement.contains(host)) return;
    host = doc.createElement('div');
    host.id = 'tpanel-inline-host';
    host.setAttribute('data-tpanel-ui', '');
    host.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483646;';
    const shadow = host.attachShadow({ mode: 'open' });
    const style = doc.createElement('style');
    style.textContent = CSS;
    layer = doc.createElement('div');
    layer.className = 'layer';
    shadow.appendChild(style);
    shadow.appendChild(layer);
    doc.documentElement.appendChild(host);
  }

  function clear() {
    if (doneTimer) clearTimeout(doneTimer);
    doneTimer = null;
    if (layer) layer.textContent = '';
  }

  function place(pill, anchor) {
    const vw = root.innerWidth;
    const vh = root.innerHeight;
    // measure
    pill.style.left = '0px';
    pill.style.top = '-9999px';
    const pr = pill.getBoundingClientRect();
    let top = anchor.top - pr.height - 8;
    if (anchor.top < 44 || top < 4) top = Math.min(vh - pr.height - 4, anchor.bottom + 8);
    let left = Math.max(6, Math.min(anchor.left, vw - pr.width - 6));
    pill.style.top = `${Math.round(top)}px`;
    pill.style.left = `${Math.round(left)}px`;
  }

  function highlight(anchor) {
    const hl = root.document.createElement('div');
    hl.className = 'hl';
    const pad = 2;
    hl.style.left = `${anchor.left - pad}px`;
    hl.style.top = `${anchor.top - pad}px`;
    hl.style.width = `${Math.max(8, anchor.width || anchor.right - anchor.left) + pad * 2}px`;
    hl.style.height = `${Math.max(8, anchor.height || anchor.bottom - anchor.top) + pad * 2}px`;
    layer.appendChild(hl);
  }

  function el(tag, cls, text) {
    const e = root.document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function showLoading(anchorRect, targetLangName, onCancel) {
    ensureHost();
    clear();
    currentMode = 'loading';
    highlight(anchorRect);
    const pill = el('div', 'pill');
    pill.appendChild(el('span', 'spin'));
    pill.appendChild(el('span', '', `Translating to ${targetLangName}…`));
    pill.appendChild(el('span', 'kbd', 'Esc'));
    const x = el('button', 'x', '×');
    x.title = 'Cancel (Esc)';
    x.addEventListener('mousedown', (e) => e.preventDefault());
    x.addEventListener('click', (e) => {
      e.preventDefault();
      hide();
      if (onCancel) onCancel();
    });
    pill.appendChild(x);
    layer.appendChild(pill);
    place(pill, anchorRect);
  }

  function showTranslatedDone(anchorRect, sourceLangCode, targetLangCode, onUndo, opts) {
    ensureHost();
    clear();
    currentMode = 'done';
    const L = TPanel.Languages;
    const pill = el('div', 'pill done');
    const src = sourceLangCode ? L.getShortBadge(sourceLangCode) : '';
    pill.appendChild(el('span', '', `✓ ${src ? src + ' → ' : ''}${L.getShortBadge(targetLangCode)}`));
    pill.appendChild(el('span', 'kbd', (opts && opts.engineLabel) || 'Press Enter to send'));
    if (onUndo) {
      const u = el('button', 'btn', 'Undo');
      u.addEventListener('mousedown', (e) => e.preventDefault());
      u.addEventListener('click', (e) => {
        e.preventDefault();
        hide();
        onUndo();
      });
      pill.appendChild(u);
    }
    layer.appendChild(pill);
    place(pill, anchorRect);
    doneTimer = setTimeout(hide, (opts && opts.durationMs) || 4000);
  }

  function showError(anchorRect, shortMessage) {
    ensureHost();
    clear();
    currentMode = 'error';
    const pill = el('div', 'pill error');
    pill.appendChild(el('span', '', `⚠ ${shortMessage || 'Translation failed'}`));
    layer.appendChild(pill);
    place(pill, anchorRect);
    doneTimer = setTimeout(hide, 3500);
  }

  function hide() {
    currentMode = null;
    clear();
  }

  function getMode() {
    return currentMode;
  }

  /** Bottom-centre notice (e.g. chat mode on/off); independent of the input pills. */
  let noticeEl = null;
  let noticeTimer = null;
  function showNotice(tag, message, opts) {
    ensureHost();
    if (noticeTimer) clearTimeout(noticeTimer);
    if (noticeEl && noticeEl.parentNode) noticeEl.parentNode.removeChild(noticeEl);
    noticeEl = el('div', 'notice' + (opts && opts.off ? ' off' : ''));
    noticeEl.appendChild(el('span', 'tag', tag));
    noticeEl.appendChild(el('span', '', message));
    layer.parentNode.appendChild(noticeEl); // shadow root: survives clear() of the pill layer
    noticeTimer = setTimeout(() => {
      if (noticeEl && noticeEl.parentNode) noticeEl.parentNode.removeChild(noticeEl);
      noticeEl = null;
    }, (opts && opts.durationMs) || 4500);
  }

  /** Remove this instance's UI (used when the extension context dies). */
  function destroy() {
    hide();
    if (host && host.parentNode) host.parentNode.removeChild(host);
    host = null;
    layer = null;
  }

  const api = { showLoading, showTranslatedDone, showError, showNotice, hide, getMode, destroy };
  TPanel.InlineOverlay = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
