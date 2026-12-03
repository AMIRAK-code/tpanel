/* TPanel — content script entry point. */
(function (root) {
  'use strict';
  const TPanel = root.TPanel;
  const doc = root.document;
  if (!TPanel || !doc || root.__tpanelBootstrapped) return;
  // The demo playground loads its own page-world copy; skip the injected content-script copy there.
  if (doc.documentElement.hasAttribute('data-tpanel-standalone') && !root.TPANEL_STANDALONE) return;
  root.__tpanelBootstrapped = true;

  const { Languages, Storage, LangDetect, ChatScanner, TextReplacer, InlineOverlay, TopPanel, InputController, PageTranslator } = TPanel;

  // The extension can be injected into a tab that still shows UI from a previous (reloaded) version: clear it.
  if (!root.TPANEL_STANDALONE) {
    try {
      doc.querySelectorAll('#tpanel-top-host, #tpanel-inline-host').forEach((n) => n.remove());
    } catch (_) {}
  }
  /** False once the extension is reloaded/removed and this copy is orphaned. */
  const alive = () => !!root.TPANEL_STANDALONE || Storage.isExtensionContextValid();
  const isTop = (() => {
    try {
      return root.top === root.self;
    } catch (_) {
      return false;
    }
  })();
  const hostname = (root.location && root.location.hostname) || '';

  let settings = Object.assign({}, Storage.DEFAULT_SETTINGS);
  let panel = null;
  let lastScan = { lang: '', confidence: 0, sampleText: '', incomingMessages: [] };
  let lastReported = '';
  /** Chat mode (Ctrl+Shift+1 by default): treat this tab as a chat and translate typing regardless of the on/off switches. */
  let chatMode = false;

  // -------------------------------------------------------------------------
  // Translation transport: background service worker, or direct (standalone demo).
  // -------------------------------------------------------------------------
  async function translate(payload) {
    if (Storage.isExtensionContextValid()) {
      const resp = await Storage.safeSendMessage({ type: 'TRANSLATE_TEXT', payload });
      if (resp && (resp.ok || resp.error !== 'NO_EXTENSION_CONTEXT')) return resp;
    }
    if (TPanel.Translator) {
      try {
        const data = await TPanel.Translator.translate(payload, settings);
        return { ok: true, data };
      } catch (e) {
        return { ok: false, error: (e && e.message) || String(e) };
      }
    }
    return { ok: false, error: 'NO_EXTENSION_CONTEXT' };
  }

  // -------------------------------------------------------------------------
  // Chat screen scanning.
  // -------------------------------------------------------------------------
  function scan(el) {
    let res;
    try {
      res = ChatScanner.scanChatScreen(el || (controller && controller.getLastInput()) || null, doc, root);
    } catch (_) {
      res = null;
    }
    if (!res) return lastScan;
    // Fallback to general webpage language detection when no chat messages are present
    if ((!res.lang || res.source === 'none') && PageTranslator) {
      try {
        const pg = PageTranslator.detectPageLanguage(doc);
        if (pg && pg.lang) {
          res = {
            lang: pg.lang,
            confidence: pg.confidence,
            sampleText: pg.sampleText,
            incomingMessages: [],
            source: 'page'
          };
        }
      } catch (_) {}
    }
    // keep the previous language if the chat temporarily has no readable messages (e.g. while switching)
    const prev = lastScan;
    if (res.lang || !lastScan.lang || res.source !== 'none') lastScan = res;
    if (lastScan.lang !== prev.lang || lastScan.sampleText !== prev.sampleText || lastScan.source !== prev.source) onScanChanged();
    return lastScan;
  }

  function onScanChanged() {
    if (panel) panel.update(lastScan);
    reportState();
  }

  function reportState() {
    if (!isTop) return;
    const payload = {
      detectedChatLang: lastScan.lang,
      detectedSample: lastScan.sampleText,
      targetLangMode: settings.targetLangMode,
      manualTargetLang: settings.manualTargetLang,
      activeOnSite: chatMode || Storage.isHostEnabled(hostname, settings),
      chatMode
    };
    const key = JSON.stringify(payload);
    if (key === lastReported) return;
    lastReported = key;
    if (Storage.isExtensionContextValid()) Storage.safeSendMessage({ type: 'REPORT_TAB_STATE', payload });
  }

  // -------------------------------------------------------------------------
  // Input controller.
  // -------------------------------------------------------------------------
  const controller = InputController.create({
    TextReplacer,
    InlineOverlay,
    LangDetect,
    Languages,
    getSettings: () => (alive() ? settings : Object.assign({}, settings, { enabled: false })),
    isForced: () => chatMode && alive(),
    translate,
    scan: (el) => scan(el),
    hostname,
    allowUntrusted: !!root.TPANEL_STANDALONE
  });
  controller.attach(doc);
  TPanel.controller = controller;

  // -------------------------------------------------------------------------
  // Top panel (top frame only).
  // -------------------------------------------------------------------------
  function getPageSelection() {
    try {
      const s = root.getSelection && root.getSelection();
      return s ? String(s.toString()).trim() : '';
    } catch (_) {
      return '';
    }
  }

  async function togglePageTranslate(onProgress) {
    if (!PageTranslator) return false;
    if (PageTranslator.isPageTranslated()) {
      PageTranslator.restorePage(doc);
      if (panel) panel.render();
      return false;
    }
    await PageTranslator.translatePage(doc, settings.nativeLang || 'en', translate, onProgress);
    if (panel) panel.render();
    return true;
  }

  function ensurePanel() {
    if (!isTop) return;
    const want = alive() && (chatMode || Storage.isHostEnabled(hostname, settings));
    if (want && !panel) {
      panel = TopPanel.mount({
        getSettings: () => settings,
        saveSettings: (partial) => applySettings(Object.assign({}, settings, partial), true),
        translate,
        rescan: () => scan(),
        getLastInput: () => controller.getLastInput(),
        insertIntoChat: async (el, text) => {
          controller.markApplied(el, text);
          await TextReplacer.insertIntoInput(el, text);
          controller.markApplied(el, text);
        },
        getPageSelection,
        togglePageTranslate,
        isPageTranslated: () => (PageTranslator ? PageTranslator.isPageTranslated() : false)
      });
      if (panel) panel.update(lastScan);
    } else if (!want && panel) {
      panel.destroy();
      panel = null;
    } else if (panel) {
      panel.render();
    }
  }

  async function applySettings(next, persist) {
    settings = Object.assign({}, Storage.DEFAULT_SETTINGS, next);
    if (persist) settings = await Storage.saveSettings(settings);
    ensurePanel();
    if (panel) panel.update(lastScan);
    reportState();
    return settings;
  }

  // -------------------------------------------------------------------------
  // Observe chat changes (new messages, chat switches in SPAs).
  // -------------------------------------------------------------------------
  let moTimer = null;
  let lastScanAt = 0;
  function requestScan() {
    if (!isTop && !controller.getLastInput()) return;
    if (moTimer) return;
    const wait = Math.max(600, 1500 - (Date.now() - lastScanAt));
    moTimer = setTimeout(() => {
      moTimer = null;
      lastScanAt = Date.now();
      if (!chatMode && !Storage.isHostEnabled(hostname, settings)) return;
      scan();
    }, wait);
  }

  // -------------------------------------------------------------------------
  // Chat mode: "this tab is a chat". Picks the box you're typing in (or the most
  // chat-like box on the page), reads the messages around it, and auto-translates.
  // -------------------------------------------------------------------------
  function frameLeads() {
    // The frame the user is in leads; the top frame leads when focus isn't inside an iframe.
    let focused = false;
    try {
      focused = doc.hasFocus();
    } catch (_) {}
    if (!isTop) return focused;
    const ae = doc.activeElement;
    return !(focused && ae && /^(IFRAME|FRAME)$/.test(ae.tagName));
  }

  function pickChatInput() {
    const ae = doc.activeElement;
    if (ae) {
      const r = TextReplacer.getEditableRoot(ae);
      if (r && TextReplacer.isSupportedInput(r)) return r;
    }
    const last = controller.getLastInput();
    if (last && doc.documentElement.contains(last)) return last;
    try {
      const best = ChatScanner.findBestInput(doc);
      if (best && TextReplacer.isSupportedInput(best)) return best;
    } catch (_) {}
    return null;
  }

  function setChatMode(on, shortcut) {
    chatMode = !!on;
    const stopHint = shortcut ? `Press ${shortcut} to stop.` : 'Turn it off from the TPanel popup.';
    const lead = frameLeads();
    if (chatMode && lead) {
      const el = pickChatInput();
      if (el) {
        controller.setLastInput(el);
        setTimeout(() => {
          try {
            el.focus();
            TextReplacer.placeCaretAtEnd(el);
          } catch (_) {}
        }, 150);
      }
      const res = scan(el || undefined);
      const lang = settings.targetLangMode === 'manual' ? settings.manualTargetLang : res && res.lang;
      if (!el) {
        InlineOverlay.showNotice('Chat mode on', 'Click into the message box and start typing. TPanel will translate when you pause.', { durationMs: 6000 });
      } else if (lang && Languages.areSameLanguage(lang, settings.nativeLang)) {
        InlineOverlay.showNotice(
          'Chat mode on',
          `This chat looks like it's in ${Languages.getLanguageName(lang)}, your own language, so nothing gets translated. Pick a language under “Translate my messages to” in the TPanel popup.`,
          { durationMs: 8000 }
        );
      } else if (lang) {
        InlineOverlay.showNotice('Chat mode on', `What you type here is translated to ${Languages.getLanguageName(lang)} when you pause. ${stopHint}`);
      } else {
        InlineOverlay.showNotice('Chat mode on', "Couldn't detect the chat language yet: pick one with “Translate my messages to” in the TPanel popup.", { durationMs: 7000 });
      }
    } else if (!chatMode && lead) {
      InlineOverlay.showNotice('Chat mode off', 'Back to your normal TPanel settings for this site.', { off: true, durationMs: 2500 });
    }
    ensurePanel();
    if (panel) panel.update(lastScan);
    reportState();
  }

  async function insertIntoChat(text) {
    const el = pickChatInput();
    if (!el) return false;
    controller.markApplied(el, text);
    await TextReplacer.insertIntoInput(el, text);
    controller.markApplied(el, text);
    try {
      el.focus();
    } catch (_) {}
    return true;
  }

  function startObservers() {
    try {
      const mo = new MutationObserver((records) => {
        for (const r of records) {
          const t = r.target && (r.target.nodeType === 1 ? r.target : r.target.parentElement);
          if (t && t.closest && t.closest('#tpanel-top-host, #tpanel-inline-host')) continue;
          requestScan();
          return;
        }
      });
      mo.observe(doc.body || doc.documentElement, { childList: true, subtree: true, characterData: true });
    } catch (_) {}
    let lastHref = root.location.href;
    const tick = setInterval(() => {
      if (!alive()) {
        // Extension reloaded or removed: this copy is orphaned. Remove its UI so a fresh copy can take over.
        clearInterval(tick);
        chatMode = false;
        if (panel) panel.destroy();
        panel = null;
        InlineOverlay.destroy();
        return;
      }
      if (root.location.href !== lastHref) {
        lastHref = root.location.href;
        lastScan = { lang: '', confidence: 0, sampleText: '', incomingMessages: [] };
        onScanChanged();
        requestScan();
      }
    }, 1000);
  }

  // -------------------------------------------------------------------------
  // Messages from popup / background.
  // -------------------------------------------------------------------------
  if (Storage.isExtensionContextValid() && root.chrome.runtime.onMessage) {
    root.chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
      const type = msg && msg.type;
      if (type === 'FORCE_TRANSLATE_ACTIVE') {
        const el = controller.getLastInput();
        if (el && doc.hasFocus()) controller.forceTranslate(el);
        return false;
      }
      if (type === 'TOGGLE_CHAT_MODE') {
        // Every frame switches; the sender passes an explicit state so all frames agree.
        const p = (msg && msg.payload) || {};
        setChatMode(typeof p.on === 'boolean' ? p.on : !chatMode, p.shortcut || '');
        if (isTop) sendResponse({ ok: true, data: status() });
        return false;
      }
      if (!isTop) return false; // only the top frame answers status requests
      switch (type) {
        case 'PING':
          sendResponse({ ok: true });
          return false;
        case 'INSERT_INTO_CHAT':
          insertIntoChat(String((msg.payload && msg.payload.text) || '')).then((ok) =>
            sendResponse(ok ? { ok: true } : { ok: false, error: 'No message box found on this page' })
          );
          return true;
        case 'GET_PAGE_STATUS':
          sendResponse({ ok: true, data: status() });
          return false;
        case 'RESCAN_CHAT_SCREEN':
          scan();
          sendResponse({ ok: true, data: status() });
          return false;
        case 'TOGGLE_TOP_PANEL': {
          const showing = settings.showTopPanel !== false && !settings.topPanelCollapsed;
          applySettings(Object.assign({}, settings, { showTopPanel: !showing, topPanelCollapsed: false }), true);
          sendResponse({ ok: true });
          return false;
        }
        case 'SETTINGS_UPDATED':
          Storage.getSettings().then((s) => applySettings(s, false));
          sendResponse({ ok: true });
          return false;
        case 'TRANSLATE_PAGE':
          togglePageTranslate().then((translated) => sendResponse({ ok: true, data: { translated } }));
          return true;
        case 'RESTORE_PAGE':
          if (PageTranslator) PageTranslator.restorePage(doc);
          if (panel) panel.render();
          sendResponse({ ok: true, data: { translated: false } });
          return false;
        default:
          return false;
      }
    });
  }

  function status() {
    const effective = settings.targetLangMode === 'manual' ? settings.manualTargetLang : lastScan.lang;
    return {
      detectedChatLang: lastScan.lang,
      detectedSource: lastScan.source || 'none',
      detectedSample: lastScan.sampleText,
      detectedConfidence: lastScan.confidence,
      effectiveTargetLang: effective || '',
      panelVisible: !!panel && settings.showTopPanel !== false,
      autoTranslateEnabled: chatMode || (settings.enabled && settings.autoTranslateInput),
      chatMode,
      pageTranslated: PageTranslator ? PageTranslator.isPageTranslated() : false,
      hostname
    };
  }

  // -------------------------------------------------------------------------
  // Boot.
  // -------------------------------------------------------------------------
  Storage.onSettingsChanged((s) => {
    settings = s;
    ensurePanel();
    if (panel) panel.update(lastScan);
    reportState();
  });

  Storage.getSettings().then((s) => {
    settings = s;
    ensurePanel();
    if (PageTranslator) {
      PageTranslator.attachSelectionBubble(doc, {
        getSettings: () => settings,
        translate,
        openTopPanelWith: (text) => panel && panel.openDrawerWith(text)
      });
    }
    startObservers();
    setTimeout(() => scan(), 400);
  });

  TPanel.App = { scan, status, translate, getSettings: () => settings, applySettings };
})(typeof globalThis !== 'undefined' ? globalThis : this);
