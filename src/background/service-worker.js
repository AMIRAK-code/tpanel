/* TPanel — MV3 background service worker (classic script). */
/* global importScripts, chrome */
importScripts('../shared/languages.js', '../shared/storage.js', '../shared/lang-detect.js', './translator.js');

const { Languages, Storage, LangDetect, Translator } = self.TPanel;

function detectWithI18n(text) {
  return new Promise((resolve) => {
    try {
      chrome.i18n.detectLanguage(text, (res) => {
        const best = res && res.languages && res.languages[0];
        if (best && best.language !== 'und') {
          resolve({ lang: Languages.normalizeLangCode(best.language), confidence: (best.percentage || 0) / 100, reliable: !!res.isReliable });
        } else resolve(null);
      });
    } catch (_) {
      resolve(null);
    }
  });
}

async function handleDetect(payload) {
  const text = String((payload && payload.text) || '');
  const local = LangDetect.detectLocal(text);
  if (local.confidence >= 0.75) return { lang: local.lang, confidence: local.confidence, source: 'local' };
  const i18n = await detectWithI18n(text);
  if (i18n && i18n.reliable && i18n.confidence >= 0.7) return { lang: i18n.lang, confidence: i18n.confidence, source: 'browser' };
  try {
    const g = await Translator.translateGoogleFree(text.slice(0, 400), 'auto', 'en');
    if (g.detectedSourceLang) return { lang: g.detectedSourceLang, confidence: 0.9, source: 'google' };
  } catch (_) {}
  return { lang: local.lang, confidence: local.confidence, source: 'local' };
}

async function handleTestEngine(payload) {
  const settings = await Storage.getSettings();
  const p = payload || {};
  const engine = p.engine || settings.engine;
  const s = Object.assign({}, settings, { fallbackToFree: false });
  if (engine === 'gemini') { s.geminiApiKey = p.apiKey || s.geminiApiKey; s.geminiModel = p.model || s.geminiModel; }
  if (engine === 'openai') { s.openaiApiKey = p.apiKey || s.openaiApiKey; s.openaiModel = p.model || s.openaiModel; }
  if (engine === 'deepl') { s.deeplApiKey = p.apiKey || s.deeplApiKey; }
  const t0 = Date.now();
  Translator.clearCache();
  const r = await Translator.translate(
    { text: 'Hi, how are you? Are you free tonight?', sourceLang: 'en', targetLang: 'it', preferredEngine: engine },
    s
  );
  return { sampleTranslation: r.translatedText, engineUsed: r.engineUsed, latencyMs: Date.now() - t0 };
}

function setBadge(tabId, state) {
  if (tabId == null) return;
  let text = '';
  let color = '#4f46e5';
  if (state.chatMode) {
    const lang = state.targetLangMode === 'manual' ? state.manualTargetLang : state.detectedChatLang;
    text = Languages.getShortBadge(lang || '') || 'ON';
    color = '#059669';
  } else if (!state.activeOnSite) {
    text = 'OFF';
    color = '#64748b';
  } else {
    const lang = state.targetLangMode === 'manual' ? state.manualTargetLang : state.detectedChatLang;
    text = Languages.getShortBadge(lang || '');
    if (state.targetLangMode === 'manual') color = '#0891b2';
  }
  try {
    chrome.action.setBadgeText({ tabId, text });
    chrome.action.setBadgeBackgroundColor({ tabId, color });
  } catch (_) {}
}

// ---------------------------------------------------------------------------
// Make sure TPanel runs in a tab. Tabs opened before the extension was
// installed, updated or reloaded have no content script until they're
// refreshed, so inject it on demand instead of showing "not available".
// ---------------------------------------------------------------------------
function sendToTab(tabId, msg, opts) {
  return new Promise((resolve) => {
    try {
      chrome.tabs.sendMessage(tabId, msg, opts || {}, (resp) => {
        void chrome.runtime.lastError;
        resolve(resp || null);
      });
    } catch (_) {
      resolve(null);
    }
  });
}

async function ensureInjected(tabId) {
  if (tabId == null) return { ok: false, reason: 'no-tab' };
  const ping = await sendToTab(tabId, { type: 'PING', payload: {} }, { frameId: 0 });
  if (ping && ping.ok) return { ok: true, injected: false };
  const files = (chrome.runtime.getManifest().content_scripts || [])[0].js;
  try {
    await chrome.scripting.executeScript({ target: { tabId, allFrames: true }, files });
  } catch (e) {
    // chrome://, the Web Store, the PDF viewer and similar pages don't allow extensions.
    return { ok: false, reason: 'restricted', error: (e && e.message) || String(e) };
  }
  for (let i = 0; i < 10; i++) {
    const again = await sendToTab(tabId, { type: 'PING', payload: {} }, { frameId: 0 });
    if (again && again.ok) return { ok: true, injected: true };
    await new Promise((r) => setTimeout(r, 100));
  }
  return { ok: false, reason: 'no-response' };
}

async function toggleChatMode(tabId, on) {
  const inj = await ensureInjected(tabId);
  if (!inj.ok) return inj;
  let next = on;
  if (typeof next !== 'boolean') {
    const st = await sendToTab(tabId, { type: 'GET_PAGE_STATUS', payload: {} }, { frameId: 0 });
    next = !(st && st.ok && st.data && st.data.chatMode);
  }
  let shortcut = '';
  try {
    const cmds = await chrome.commands.getAll();
    shortcut = ((cmds || []).find((c) => c.name === 'chat-mode') || {}).shortcut || '';
  } catch (_) {}
  // No frameId: every frame (chats often live in iframes) switches together.
  const resp = await sendToTab(tabId, { type: 'TOGGLE_CHAT_MODE', payload: { on: next, shortcut } });
  return { ok: true, chatMode: next, status: resp && resp.data };
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  const type = msg && msg.type;
  const payload = (msg && msg.payload) || {};
  (async () => {
    switch (type) {
      case 'TRANSLATE_TEXT': {
        const settings = await Storage.getSettings();
        return Translator.translate(payload, settings);
      }
      case 'DETECT_LANGUAGE':
        return handleDetect(payload);
      case 'TEST_ENGINE':
        return handleTestEngine(payload);
      case 'REPORT_TAB_STATE':
        setBadge(sender && sender.tab && sender.tab.id, payload);
        return true;
      case 'ENSURE_INJECTED':
        return ensureInjected(payload.tabId);
      case 'TOGGLE_CHAT_MODE':
        return toggleChatMode(payload.tabId, payload.on);
      default:
        throw new Error('Unknown message type: ' + type);
    }
  })()
    .then((data) => sendResponse({ ok: true, data }))
    .catch((err) => sendResponse({ ok: false, error: (err && err.message) || String(err) }));
  return true; // async response
});

chrome.commands.onCommand.addListener(async (command) => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || tab.id == null) return;
  if (command === 'chat-mode') {
    await toggleChatMode(tab.id);
    return;
  }
  const type = command === 'toggle-top-panel' ? 'TOGGLE_TOP_PANEL' : command === 'translate-now' ? 'FORCE_TRANSLATE_ACTIVE' : null;
  if (!type) return;
  const inj = await ensureInjected(tab.id);
  if (!inj.ok) return;
  try {
    chrome.tabs.sendMessage(tab.id, { type, payload: {} }, () => void chrome.runtime.lastError);
  } catch (_) {}
});

chrome.runtime.onInstalled.addListener(async (details) => {
  const current = await Storage.getSettings();
  await Storage.saveSettings(current); // persist defaults
  if (details && details.reason === 'install') {
    try {
      chrome.tabs.create({ url: chrome.runtime.getURL('demo/chat-playground.html') });
    } catch (_) {}
  }
});
