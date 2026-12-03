/* TPanel — framework-safe text selection & replacement in chat inputs. */
(function (root) {
  'use strict';
  const TPanel = (root.TPanel = root.TPanel || {});

  const TEXT_INPUT_TYPES = new Set(['text', 'search', '']);
  const OWN_UI = '#tpanel-top-host, #tpanel-inline-host, [data-tpanel-ui]';
  const CODE_EDITORS = '.monaco-editor, .cm-editor, .CodeMirror, .ace_editor';

  function safeClosest(el, sel) {
    try {
      return el && el.closest ? el.closest(sel) : null;
    } catch (_) {
      return null;
    }
  }

  function isContentEditable(el) {
    return !!el && (el.isContentEditable === true || (el.getAttribute && /^(true|plaintext-only|)$/.test(el.getAttribute('contenteditable') || 'x')));
  }

  function isTextField(el) {
    if (!el || !el.tagName) return false;
    const tag = el.tagName.toUpperCase();
    if (tag === 'TEXTAREA') return true;
    if (tag === 'INPUT') return TEXT_INPUT_TYPES.has(String(el.type || el.getAttribute('type') || '').toLowerCase());
    return false;
  }

  /** Climb from a node inside a contenteditable to the editing host. */
  function getEditableRoot(el) {
    if (!el) return null;
    if (isTextField(el)) return el;
    let cur = el.nodeType === 1 ? el : el.parentElement;
    let host = null;
    while (cur && cur.nodeType === 1) {
      if (cur.isContentEditable || (cur.getAttribute && cur.getAttribute('role') === 'textbox')) host = cur;
      else if (host) break;
      cur = cur.parentElement;
    }
    return host;
  }

  function isSupportedInput(el) {
    if (!el || el.nodeType !== 1) return false;
    if (safeClosest(el, OWN_UI) || safeClosest(el, CODE_EDITORS)) return false;
    if (el.disabled || el.readOnly || (el.getAttribute && el.getAttribute('aria-readonly') === 'true')) return false;
    if (!(isTextField(el) || el.isContentEditable || (el.getAttribute && el.getAttribute('role') === 'textbox' && el.isContentEditable !== false))) {
      return false;
    }
    if (el.getBoundingClientRect) {
      const r = el.getBoundingClientRect();
      if (r.width < 20 || r.height < 8) return false;
    }
    return true;
  }

  function getText(el) {
    if (!el) return '';
    if (isTextField(el)) return el.value || '';
    let t = el.innerText != null ? el.innerText : el.textContent || '';
    t = String(t).replace(/\u00a0/g, ' ').replace(/\u200b/g, '');
    return t.replace(/\n$/, '');
  }

  function normalizeText(s) {
    return String(s || '').replace(/\u00a0/g, ' ').replace(/\u200b/g, '').replace(/\s+/g, ' ').trim();
  }

  function rectOf(el) {
    const r = el.getBoundingClientRect();
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
  }

  function selectContentEditable(el) {
    const doc = el.ownerDocument;
    const sel = doc.getSelection ? doc.getSelection() : root.getSelection();
    if (!sel) return null;
    const range = doc.createRange();
    range.selectNodeContents(el);
    sel.removeAllRanges();
    sel.addRange(range);
    return range;
  }

  function selectAllText(el) {
    if (!el) return null;
    try {
      el.focus({ preventScroll: true });
    } catch (_) {
      try { el.focus(); } catch (__) {}
    }
    if (isTextField(el)) {
      try {
        el.setSelectionRange(0, (el.value || '').length);
      } catch (_) {
        try { el.select(); } catch (__) {}
      }
      return rectOf(el);
    }
    return getSelectionAnchorRect(el, selectContentEditable(el));
  }

  function getSelectionAnchorRect(el, range) {
    try {
      const r = range && range.getBoundingClientRect ? range.getBoundingClientRect() : null;
      if (r && r.width > 0 && r.height > 0) {
        return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
      }
    } catch (_) {}
    return rectOf(el);
  }

  function selectionCoversAll(el) {
    const doc = el.ownerDocument;
    const sel = doc.getSelection && doc.getSelection();
    if (!sel || !sel.rangeCount) return false;
    return normalizeText(sel.toString()) === normalizeText(getText(el));
  }

  function nextFrame() {
    return new Promise((r) => (root.requestAnimationFrame ? root.requestAnimationFrame(() => r()) : setTimeout(r, 16)));
  }

  function execInsert(doc, text) {
    try {
      return doc.execCommand && doc.execCommand('insertText', false, text);
    } catch (_) {
      return false;
    }
  }

  function placeCaretAtEnd(el) {
    try {
      if (isTextField(el)) {
        const n = (el.value || '').length;
        el.setSelectionRange(n, n);
        return;
      }
      const doc = el.ownerDocument;
      const sel = doc.getSelection();
      const range = doc.createRange();
      range.selectNodeContents(el);
      range.collapse(false);
      sel.removeAllRanges();
      sel.addRange(range);
    } catch (_) {}
  }

  function setNativeValue(el, value) {
    const proto = el.tagName.toUpperCase() === 'TEXTAREA' ? root.HTMLTextAreaElement.prototype : root.HTMLInputElement.prototype;
    const desc = Object.getOwnPropertyDescriptor(proto, 'value');
    if (desc && desc.set) desc.set.call(el, value);
    else el.value = value;
    el.dispatchEvent(new root.InputEvent('input', { bubbles: true, inputType: 'insertReplacementText', data: value }));
    el.dispatchEvent(new root.Event('change', { bubbles: true }));
  }

  async function replaceText(el, newText) {
    if (!el) return false;
    const doc = el.ownerDocument;
    el.__tpanelApplying = true;
    try {
      try {
        el.focus({ preventScroll: true });
      } catch (_) {}

      if (isTextField(el)) {
        try {
          el.setSelectionRange(0, (el.value || '').length);
        } catch (_) {}
        execInsert(doc, newText);
        if (el.value !== newText) setNativeValue(el, newText);
        placeCaretAtEnd(el);
        return el.value === newText;
      }

      // contenteditable (Lexical / Slate / Draft / ProseMirror / plain)
      if (!selectionCoversAll(el)) {
        selectContentEditable(el);
        if (!selectionCoversAll(el)) {
          try { doc.execCommand('selectAll', false, null); } catch (_) {}
        }
        await nextFrame();
      }
      let ok = false;
      if (!newText.includes('\n')) {
        execInsert(doc, newText);
        ok = normalizeText(getText(el)) === normalizeText(newText);
      }
      if (!ok) {
        // Synthetic paste — most rich editors handle this (and multi-line text).
        selectContentEditable(el);
        await nextFrame();
        try {
          const dt = new root.DataTransfer();
          dt.setData('text/plain', newText);
          const ev = new root.ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: dt });
          el.dispatchEvent(ev);
        } catch (_) {}
        await nextFrame();
        ok = normalizeText(getText(el)) === normalizeText(newText);
      }
      if (!ok) {
        // Last resort for bare-bones contenteditable.
        const lines = newText.split('\n');
        el.textContent = '';
        lines.forEach((line, i) => {
          if (i > 0) el.appendChild(doc.createElement('br'));
          el.appendChild(doc.createTextNode(line));
        });
        el.dispatchEvent(new root.InputEvent('input', { bubbles: true, inputType: 'insertReplacementText', data: newText }));
        ok = normalizeText(getText(el)) === normalizeText(newText);
      }
      placeCaretAtEnd(el);
      return ok;
    } finally {
      // clear after the current task so the framework's own input events are ignored
      setTimeout(() => {
        el.__tpanelApplying = false;
      }, 50);
    }
  }

  /** Insert/replace text in an input that is not necessarily focused (used by the top panel). */
  async function insertIntoInput(el, text) {
    if (!el) return false;
    return replaceText(el, text);
  }

  const api = {
    isSupportedInput,
    isTextField,
    isContentEditable,
    getEditableRoot,
    getText,
    normalizeText,
    selectAllText,
    getSelectionAnchorRect,
    replaceText,
    insertIntoInput,
    placeCaretAtEnd
  };
  TPanel.TextReplacer = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
