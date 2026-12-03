/* TPanel — settings storage & safe messaging (classic script + CommonJS). */
(function (root) {
  'use strict';
  const TPanel = (root.TPanel = root.TPanel || {});

  const DEFAULT_SETTINGS = Object.freeze({
    enabled: true,
    autoTranslateInput: true,
    selectionTranslate: true,
    idleDelayMs: 1000,
    targetLangMode: 'auto',
    manualTargetLang: 'it',
    nativeLang: 'en',
    showTopPanel: true,
    topPanelExpanded: false,
    topPanelCollapsed: false,
    engine: 'google_free',
    fallbackToFree: true,
    geminiApiKey: '',
    geminiModel: 'gemini-2.5-flash',
    openaiApiKey: '',
    openaiModel: 'gpt-4o-mini',
    deeplApiKey: '',
    disabledHosts: [],
    quickTargetLang: ''
  });

  const memoryStore = { settings: {} };
  const listeners = new Set();

  function isExtensionContextValid() {
    try {
      return Boolean(root.chrome && root.chrome.runtime && root.chrome.runtime.id);
    } catch (_) {
      return false;
    }
  }

  function hasChromeStorage() {
    try {
      return isExtensionContextValid() && root.chrome.storage && root.chrome.storage.local;
    } catch (_) {
      return false;
    }
  }

  function merge(stored) {
    const out = Object.assign({}, DEFAULT_SETTINGS, stored || {});
    out.disabledHosts = Array.isArray(out.disabledHosts) ? out.disabledHosts.slice() : [];
    const d = Number(out.idleDelayMs);
    out.idleDelayMs = Number.isFinite(d) ? Math.min(5000, Math.max(300, d)) : 1000;
    return out;
  }

  function getSettings() {
    if (!hasChromeStorage()) return Promise.resolve(merge(memoryStore.settings));
    return new Promise((resolve) => {
      try {
        root.chrome.storage.local.get('settings', (res) => {
          if (root.chrome.runtime.lastError) return resolve(merge(memoryStore.settings));
          resolve(merge(res && res.settings));
        });
      } catch (_) {
        resolve(merge(memoryStore.settings));
      }
    });
  }

  async function saveSettings(partial) {
    const current = await getSettings();
    const next = merge(Object.assign({}, current, partial || {}));
    if (!hasChromeStorage()) {
      memoryStore.settings = next;
      listeners.forEach((fn) => {
        try { fn(next); } catch (_) {}
      });
      return next;
    }
    await new Promise((resolve) => {
      try {
        root.chrome.storage.local.set({ settings: next }, () => resolve());
      } catch (_) {
        resolve();
      }
    });
    return next;
  }

  /** Subscribe to settings changes (works with chrome.storage and in-memory). */
  function onSettingsChanged(fn) {
    listeners.add(fn);
    if (hasChromeStorage() && root.chrome.storage.onChanged && !onSettingsChanged._wired) {
      onSettingsChanged._wired = true;
      try {
        root.chrome.storage.onChanged.addListener((changes, area) => {
          if (area !== 'local' || !changes.settings) return;
          const next = merge(changes.settings.newValue);
          listeners.forEach((l) => {
            try { l(next); } catch (_) {}
          });
        });
      } catch (_) {}
    }
    return () => listeners.delete(fn);
  }

  function isHostEnabled(hostname, settings) {
    const s = settings || DEFAULT_SETTINGS;
    if (!s.enabled) return false;
    if (!hostname) return true;
    return !(s.disabledHosts || []).includes(hostname);
  }

  /** sendMessage that never throws (handles "Extension context invalidated"). */
  function safeSendMessage(msg) {
    return new Promise((resolve) => {
      if (!isExtensionContextValid() || !root.chrome.runtime.sendMessage) {
        return resolve({ ok: false, error: 'NO_EXTENSION_CONTEXT' });
      }
      try {
        root.chrome.runtime.sendMessage(msg, (resp) => {
          const err = root.chrome.runtime.lastError;
          if (err) return resolve({ ok: false, error: err.message || 'RUNTIME_ERROR' });
          resolve(resp || { ok: false, error: 'EMPTY_RESPONSE' });
        });
      } catch (e) {
        resolve({ ok: false, error: (e && e.message) || 'SEND_FAILED' });
      }
    });
  }

  function _resetMemory() {
    memoryStore.settings = {};
  }

  const api = {
    DEFAULT_SETTINGS,
    getSettings,
    saveSettings,
    onSettingsChanged,
    isHostEnabled,
    isExtensionContextValid,
    safeSendMessage,
    _resetMemory
  };
  TPanel.Storage = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
