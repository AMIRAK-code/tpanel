/* TPanel — typing → idle → select → rolling loader → translate → replace lifecycle. */
(function (root) {
  'use strict';
  const TPanel = (root.TPanel = root.TPanel || {});

  const NON_PRINTABLE = new Set([
    'Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'Tab', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown',
    'Home', 'End', 'PageUp', 'PageDown', 'Insert', 'ContextMenu', 'Fn', 'NumLock', 'ScrollLock', 'Dead', 'Unidentified',
    'F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9', 'F10', 'F11', 'F12'
  ]);

  /**
   * deps:
   *  - TextReplacer, InlineOverlay, LangDetect, Languages
   *  - getSettings(): settings object (sync)
   *  - translate(payload): Promise<{ok, data, error}>
   *  - scan(el): { lang, confidence, incomingMessages, sampleText }
   *  - hostname: string
   *  - allowUntrusted: boolean (demo/tests)
   *  - isForced(): boolean (optional) — chat mode: translate regardless of the enable switches
   *  - setTimeout / clearTimeout (optional, for tests)
   *  - onTranslated(info) (optional)
   */
  function create(deps) {
    const d = deps;
    const TR = d.TextReplacer;
    const OV = d.InlineOverlay;
    const LD = d.LangDetect;
    const L = d.Languages;
    const setT = d.setTimeout || root.setTimeout.bind(root);
    const clearT = d.clearTimeout || root.clearTimeout.bind(root);
    const states = new WeakMap();
    let lastInput = null;
    let loadingEl = null;

    function stateOf(el) {
      let s = states.get(el);
      if (!s) {
        s = {
          timerId: null,
          abort: null,
          loading: false,
          isComposing: false,
          lastTranslatedOutput: null,
          lastOriginalInput: null,
          lastRevertedInput: null
        };
        states.set(el, s);
      }
      return s;
    }

    function enabledFor(settings, force) {
      // Chat mode (hotkey) treats this tab as a chat: translate even if TPanel or this site is switched off.
      if (d.isForced && d.isForced()) return true;
      if (!settings || !settings.enabled) return false;
      if (d.hostname && (settings.disabledHosts || []).includes(d.hostname)) return false;
      return force || settings.autoTranslateInput;
    }

    function clearTimer(s) {
      if (s.timerId != null) clearT(s.timerId);
      s.timerId = null;
    }

    function cancel(el, opts) {
      const s = stateOf(el);
      clearTimer(s);
      if (s.abort) s.abort.aborted = true;
      s.abort = null;
      const wasLoading = s.loading;
      s.loading = false;
      if (loadingEl === el) loadingEl = null;
      if (wasLoading) {
        OV.hide();
        if (!opts || opts.collapse !== false) TR.placeCaretAtEnd(el);
      }
      return wasLoading;
    }

    function schedule(el) {
      const s = stateOf(el);
      clearTimer(s);
      const settings = d.getSettings();
      if (!enabledFor(settings, false)) return;
      const delay = Math.max(200, Number(settings.idleDelayMs) || 1000);
      s.timerId = setT(() => {
        s.timerId = null;
        run(el, { force: false });
      }, delay);
    }

    function handleInput(el, ev) {
      if (!el || el.__tpanelApplying) return;
      if (ev && ev.isTrusted === false && !d.allowUntrusted) return;
      lastInput = el;
      const s = stateOf(el);
      if (s.isComposing || (ev && ev.isComposing)) return;
      if (s.loading) cancel(el, { collapse: false });
      if (OV.getMode() === 'done' || OV.getMode() === 'error') OV.hide();
      schedule(el);
    }

    function handleKeydown(el, ev) {
      if (!el || el.__tpanelApplying) return;
      const s = stateOf(el);
      const key = ev && ev.key;
      if (s.loading) {
        if (key === 'Escape') {
          cancel(el);
          if (ev.preventDefault) ev.preventDefault();
          if (ev.stopPropagation) ev.stopPropagation();
          return;
        }
        if (key && !NON_PRINTABLE.has(key) && !ev.ctrlKey && !ev.metaKey) {
          // user resumed typing — abort and collapse selection so their keystroke never wipes the text
          cancel(el);
        }
      }
      if (key === 'Enter' && !ev.shiftKey) {
        clearTimer(s);
        if (OV.getMode() === 'done') OV.hide();
      } else if (key === 'Escape' && OV.getMode() === 'done') {
        OV.hide();
      }
    }

    function handleCompositionStart(el) {
      const s = stateOf(el);
      s.isComposing = true;
      clearTimer(s);
    }

    function handleCompositionEnd(el, ev) {
      const s = stateOf(el);
      s.isComposing = false;
      handleInput(el, ev);
    }

    function shortError(msg) {
      const m = String(msg || '');
      if (/NO_EXTENSION_CONTEXT|context invalidated/i.test(m)) return 'Extension reloaded — refresh page';
      if (/HTTP 4(01|03)|key/i.test(m)) return 'API key problem';
      if (/HTTP 429|quota/i.test(m)) return 'Rate limited — try again';
      if (/fetch|network|Failed/i.test(m)) return 'Network error';
      return 'Translation failed';
    }

    async function run(el, opts) {
      const force = !!(opts && opts.force);
      const settings = d.getSettings();
      if (!enabledFor(settings, force)) return { skipped: 'disabled' };
      const s = stateOf(el);
      if (s.isComposing) return { skipped: 'composing' };
      if (s.loading) return { skipped: 'busy' };
      const text = TR.getText(el);
      const trimmed = text.trim();
      if (trimmed.length < 2) return { skipped: 'empty' };
      if (!force) {
        if (s.lastTranslatedOutput != null && trimmed === String(s.lastTranslatedOutput).trim()) return { skipped: 'already-translated' };
        if (s.lastRevertedInput != null && trimmed === String(s.lastRevertedInput).trim()) return { skipped: 'reverted' };
      }
      if (LD.cleanMessageForDetection(trimmed).replace(/\s/g, '').length < 2) return { skipped: 'no-words' };

      let targetLang = '';
      let context = [];
      if (settings.targetLangMode === 'manual') {
        targetLang = settings.manualTargetLang;
        try {
          const scan = d.scan ? d.scan(el) : null;
          context = (scan && scan.incomingMessages) || [];
        } catch (_) {}
      } else {
        const scan = d.scan ? d.scan(el) : null;
        targetLang = scan && scan.lang;
        context = (scan && scan.incomingMessages) || [];
      }
      targetLang = L.normalizeLangCode(targetLang || '');
      if (!targetLang) {
        if (force) OV.showError(TR.getSelectionAnchorRect(el), 'No chat language detected yet');
        return { skipped: 'no-target' };
      }

      const local = LD.detectLocal(trimmed);
      if (local.lang && L.areSameLanguage(local.lang, targetLang) && local.confidence >= 0.85) {
        s.lastTranslatedOutput = trimmed;
        return { skipped: 'already-target-language' };
      }

      const abort = { aborted: false };
      s.abort = abort;
      s.loading = true;
      loadingEl = el;
      const snapshot = text;
      const anchor = TR.selectAllText(el);
      OV.showLoading(anchor, L.getLanguageName(targetLang), () => cancel(el));

      let resp;
      try {
        resp = await d.translate({
          text: snapshot,
          sourceLang: 'auto',
          targetLang,
          contextMessages: context.slice(-3)
        });
      } catch (e) {
        resp = { ok: false, error: (e && e.message) || String(e) };
      }

      if (abort.aborted) return { skipped: 'aborted' };
      s.loading = false;
      s.abort = null;
      if (loadingEl === el) loadingEl = null;

      if (TR.getText(el) !== snapshot) {
        OV.hide();
        return { skipped: 'text-changed' };
      }
      if (!resp || !resp.ok) {
        TR.placeCaretAtEnd(el);
        OV.showError(TR.getSelectionAnchorRect(el), shortError(resp && resp.error));
        return { error: resp && resp.error };
      }
      const data = resp.data || {};
      const translated = String(data.translatedText || '');
      if (
        !translated.trim() ||
        L.areSameLanguage(data.detectedSourceLang, targetLang) ||
        translated.trim().toLowerCase() === trimmed.toLowerCase()
      ) {
        OV.hide();
        TR.placeCaretAtEnd(el);
        s.lastTranslatedOutput = snapshot;
        return { skipped: 'source-is-target' };
      }

      s.lastOriginalInput = snapshot;
      s.lastTranslatedOutput = translated;
      s.lastRevertedInput = null;
      await TR.replaceText(el, translated);
      const undo = async () => {
        clearTimer(s);
        s.lastRevertedInput = snapshot;
        await TR.replaceText(el, snapshot);
      };
      const engineLabel = data.fallbackUsed ? 'via free engine' : 'Press Enter to send';
      OV.showTranslatedDone(TR.getSelectionAnchorRect(el), data.detectedSourceLang || local.lang, targetLang, undo, { engineLabel });
      if (d.onTranslated) {
        try {
          d.onTranslated({ el, original: snapshot, translated, targetLang, data });
        } catch (_) {}
      }
      return { translated, targetLang };
    }

    /** Mark text as applied by TPanel (e.g. "Insert in chat") so it is not re-translated. */
    function markApplied(el, text) {
      const s = stateOf(el);
      clearTimer(s);
      s.lastTranslatedOutput = text;
    }

    function forceTranslate(el) {
      const target = el || lastInput;
      if (!target) return Promise.resolve({ skipped: 'no-input' });
      cancel(target, { collapse: false });
      return run(target, { force: true });
    }

    // -------------------------------------------------------------------------
    // DOM wiring.
    // -------------------------------------------------------------------------
    function resolveInput(target) {
      if (!target) return null;
      const el = TR.getEditableRoot(target);
      return el && TR.isSupportedInput(el) ? el : null;
    }

    function attach(doc) {
      const opt = true;
      const onInput = (e) => {
        const el = resolveInput(e.target);
        if (el) handleInput(el, e);
      };
      const onKey = (e) => {
        const el = resolveInput(e.target);
        if (el) handleKeydown(el, e);
      };
      const onCS = (e) => {
        const el = resolveInput(e.target);
        if (el) handleCompositionStart(el, e);
      };
      const onCE = (e) => {
        const el = resolveInput(e.target);
        if (el) handleCompositionEnd(el, e);
      };
      const onFocus = (e) => {
        const el = resolveInput(e.target);
        if (el) lastInput = el;
      };
      const onScroll = () => {
        if (OV.getMode() === 'done' || OV.getMode() === 'error') OV.hide();
      };
      doc.addEventListener('input', onInput, opt);
      doc.addEventListener('keydown', onKey, opt);
      doc.addEventListener('compositionstart', onCS, opt);
      doc.addEventListener('compositionend', onCE, opt);
      doc.addEventListener('focusin', onFocus, opt);
      root.addEventListener && root.addEventListener('resize', onScroll, { passive: true });
      return () => {
        doc.removeEventListener('input', onInput, opt);
        doc.removeEventListener('keydown', onKey, opt);
        doc.removeEventListener('compositionstart', onCS, opt);
        doc.removeEventListener('compositionend', onCE, opt);
        doc.removeEventListener('focusin', onFocus, opt);
      };
    }

    return {
      attach,
      handleInput,
      handleKeydown,
      handleCompositionStart,
      handleCompositionEnd,
      run,
      cancel,
      forceTranslate,
      markApplied,
      getState: stateOf,
      getLastInput: () => lastInput,
      setLastInput: (el) => (lastInput = el),
      isLoading: () => !!loadingEl
    };
  }

  const api = { create };
  TPanel.InputController = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
