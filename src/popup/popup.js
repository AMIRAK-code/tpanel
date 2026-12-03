/* TPanel — toolbar popup. */
(function () {
  'use strict';
  const { Languages: L, Storage } = window.TPanel;
  const $ = (id) => document.getElementById(id);

  let settings = null;
  let tab = null;
  let hostname = '';

  function fillLangs(sel, extra) {
    sel.textContent = '';
    (extra || []).forEach((o) => sel.add(new Option(o.label, o.value)));
    L.LANGUAGES.forEach((l) => sel.add(new Option(`${l.name} — ${l.native}`, l.code)));
  }

  function sendToTab(type, payload) {
    return new Promise((resolve) => {
      if (!tab || tab.id == null) return resolve(null);
      try {
        chrome.tabs.sendMessage(tab.id, { type, payload: payload || {} }, { frameId: 0 }, (resp) => {
          void chrome.runtime.lastError;
          resolve(resp || null);
        });
      } catch (_) {
        resolve(null);
      }
    });
  }

  async function save(partial) {
    settings = await Storage.saveSettings(partial);
    render();
  }

  function renderEngineFields() {
    const engine = $('engine').value;
    document.querySelectorAll('#keyFields [data-engine]').forEach((el) => {
      el.classList.toggle('hidden', !el.dataset.engine.split(' ').includes(engine));
    });
  }

  function render() {
    const s = settings;
    $('enabled').checked = s.enabled;
    $('autoTranslateInput').checked = s.autoTranslateInput;
    $('selectionTranslate').checked = s.selectionTranslate !== false;
    $('siteEnabled').checked = !s.disabledHosts.includes(hostname);
    $('siteEnabled').disabled = !hostname;
    $('host').textContent = hostname || 'this page';
    $('idleDelay').value = s.idleDelayMs;
    $('delayVal').textContent = `${(s.idleDelayMs / 1000).toFixed(s.idleDelayMs % 500 ? 2 : 1)}s`;
    $('target').value = s.targetLangMode === 'manual' ? s.manualTargetLang : 'auto';
    $('nativeLang').value = s.nativeLang;
    $('engine').value = s.engine;
    $('geminiApiKey').value = s.geminiApiKey;
    $('geminiModel').value = s.geminiModel;
    $('openaiApiKey').value = s.openaiApiKey;
    $('openaiModel').value = s.openaiModel;
    $('deeplApiKey').value = s.deeplApiKey;
    $('fallbackToFree').checked = s.fallbackToFree;
    renderEngineFields();
  }

  function renderStatus(st) {
    const dot = $('statusDot');
    if (!st) {
      dot.className = 'dot off';
      $('statusMain').textContent = 'Not available on this page';
      $('statusSample').textContent = 'Open a web chat (WhatsApp, Discord, Telegram…) or refresh the tab.';
      return;
    }
    if (!settings.enabled || settings.disabledHosts.includes(hostname)) {
      dot.className = 'dot off';
      $('statusMain').textContent = 'TPanel is off for this site';
      $('statusSample').textContent = '';
      return;
    }
    if (st.detectedChatLang) {
      dot.className = 'dot ok';
      const kind = st.detectedSource === 'page' ? 'Page language' : 'Chat language';
      const mode = settings.targetLangMode === 'manual'
        ? ` · sending in ${L.getLanguageName(settings.manualTargetLang)} (fixed)`
        : '';
      $('statusMain').textContent = `${kind}: ${L.getLanguageName(st.detectedChatLang)}${mode}`;
      $('statusSample').textContent = st.detectedSample ? `“${st.detectedSample}”` : '';
    } else {
      dot.className = 'dot';
      $('statusMain').textContent = settings.targetLangMode === 'manual'
        ? `Sending in ${L.getLanguageName(settings.manualTargetLang)} (fixed)`
        : 'Waiting for page or chat text…';
      $('statusSample').textContent = '';
    }
    $('translatePage').textContent = st.pageTranslated ? '↺ Restore page' : '🌐 Translate page';
  }

  async function refreshStatus(type) {
    const resp = await sendToTab(type || 'GET_PAGE_STATUS');
    renderStatus(resp && resp.ok ? resp.data : null);
  }

  async function init() {
    fillLangs($('target'), [{ value: 'auto', label: '✨ Auto — match chat screen' }]);
    fillLangs($('nativeLang'));
    settings = await Storage.getSettings();
    try {
      [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      hostname = tab && tab.url && /^https?:/.test(tab.url) ? new URL(tab.url).hostname : '';
    } catch (_) {}
    render();
    refreshStatus();

    $('enabled').addEventListener('change', (e) => save({ enabled: e.target.checked }).then(() => refreshStatus()));
    $('autoTranslateInput').addEventListener('change', (e) => save({ autoTranslateInput: e.target.checked }));
    $('selectionTranslate').addEventListener('change', (e) => save({ selectionTranslate: e.target.checked }));
    $('siteEnabled').addEventListener('change', (e) => {
      const set = new Set(settings.disabledHosts);
      if (e.target.checked) set.delete(hostname);
      else set.add(hostname);
      save({ disabledHosts: Array.from(set) }).then(() => refreshStatus());
    });
    $('idleDelay').addEventListener('input', (e) => {
      const v = Number(e.target.value);
      $('delayVal').textContent = `${(v / 1000).toFixed(v % 500 ? 2 : 1)}s`;
    });
    $('idleDelay').addEventListener('change', (e) => save({ idleDelayMs: Number(e.target.value) }));
    $('target').addEventListener('change', (e) => {
      const v = e.target.value;
      save(v === 'auto' ? { targetLangMode: 'auto' } : { targetLangMode: 'manual', manualTargetLang: v }).then(() => refreshStatus());
    });
    $('nativeLang').addEventListener('change', (e) => save({ nativeLang: e.target.value }));
    $('engine').addEventListener('change', (e) => {
      renderEngineFields();
      save({ engine: e.target.value });
    });
    ['geminiApiKey', 'geminiModel', 'openaiApiKey', 'openaiModel', 'deeplApiKey'].forEach((id) => {
      $(id).addEventListener('change', (e) => save({ [id]: e.target.value.trim() }));
    });
    $('fallbackToFree').addEventListener('change', (e) => save({ fallbackToFree: e.target.checked }));

    $('translatePage').addEventListener('click', async () => {
      $('translatePage').textContent = '⏳ Working…';
      await sendToTab('TRANSLATE_PAGE');
      await refreshStatus();
    });
    $('rescan').addEventListener('click', () => refreshStatus('RESCAN_CHAT_SCREEN'));
    $('togglePanel').addEventListener('click', async () => {
      if (!settings.showTopPanel) await save({ showTopPanel: true, topPanelCollapsed: false });
      else await sendToTab('TOGGLE_TOP_PANEL');
    });
    $('translateNow').addEventListener('click', async () => {
      if (tab && tab.id != null) chrome.tabs.sendMessage(tab.id, { type: 'FORCE_TRANSLATE_ACTIVE', payload: {} }, () => void chrome.runtime.lastError);
      window.close();
    });
    $('testEngine').addEventListener('click', async () => {
      const out = $('testResult');
      out.className = 'muted small';
      out.textContent = 'Testing…';
      const engine = $('engine').value;
      const keyId = { gemini: 'geminiApiKey', openai: 'openaiApiKey', deepl: 'deeplApiKey' }[engine];
      const modelId = { gemini: 'geminiModel', openai: 'openaiModel' }[engine];
      const resp = await Storage.safeSendMessage({
        type: 'TEST_ENGINE',
        payload: { engine, apiKey: keyId ? $(keyId).value.trim() : '', model: modelId ? $(modelId).value.trim() : '' }
      });
      if (resp && resp.ok) {
        out.className = 'small ok-text';
        out.textContent = `✓ ${resp.data.latencyMs} ms — “${resp.data.sampleTranslation}”`;
      } else {
        out.className = 'small err-text';
        out.textContent = `✗ ${(resp && resp.error) || 'Failed'}`;
      }
    });
    $('openPlayground').addEventListener('click', () => {
      chrome.tabs.create({ url: chrome.runtime.getURL('demo/chat-playground.html') });
      window.close();
    });
  }

  init();
})();
