/* TPanel — toolbar popup. */
(function () {
  'use strict';
  const { Languages: L, Storage } = window.TPanel;
  const $ = (id) => document.getElementById(id);

  let settings = null;
  let tab = null;
  let hostname = '';
  /** Result of making sure the content script runs in this tab: { ok, reason }. */
  let reach = null;
  let lastStatus = null;
  let shortcuts = {};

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

  // ---------------------------------------------------------------------------
  // Tab status.
  // ---------------------------------------------------------------------------
  function setStatus(dotClass, main, sample) {
    $('statusDot').className = 'dot' + (dotClass ? ' ' + dotClass : '');
    $('statusMain').textContent = main;
    $('statusSample').textContent = sample || '';
  }

  function renderStatus(st) {
    lastStatus = st;
    const connected = !!(reach && reach.ok && st);
    document.querySelectorAll('.page-only').forEach((b) => (b.disabled = !connected));
    $('chatMode').disabled = !connected;
    updateQtButtons();

    if (!connected) {
      $('chatMode').classList.remove('on');
      $('chatModeLabel').textContent = '💬 Chat mode for this tab';
      if (!hostname || (reach && reach.reason === 'restricted')) {
        setStatus('off', "TPanel can't run on this page", 'Browser pages, the Web Store and PDFs block extensions. Quick translate above still works.');
      } else {
        setStatus('off', "Couldn't connect to this tab", 'Refresh the page, then open TPanel again. Quick translate above still works.');
      }
      return;
    }

    const chatOn = !!st.chatMode;
    $('chatMode').classList.toggle('on', chatOn);
    $('chatModeLabel').textContent = chatOn ? '■ Stop chat mode' : '💬 Chat mode for this tab';
    $('translatePage').textContent = st.pageTranslated ? '↺ Restore page' : '🌐 Translate page';

    const target = settings.targetLangMode === 'manual' ? settings.manualTargetLang : st.detectedChatLang;
    if (chatOn) {
      setStatus(
        'ok',
        target ? `Chat mode on · translating to ${L.getLanguageName(target)}` : 'Chat mode on · waiting for the chat language',
        st.detectedSample ? `“${st.detectedSample}”` : 'Type in the message box and pause.'
      );
      return;
    }
    if (!settings.enabled || settings.disabledHosts.includes(hostname)) {
      setStatus('off', 'TPanel is off for this site', 'Chat mode still works here: use the button below.');
      return;
    }
    if (st.detectedChatLang) {
      const kind = st.detectedSource === 'page' ? 'Page language' : 'Chat language';
      const mode = settings.targetLangMode === 'manual' ? ` · sending in ${L.getLanguageName(settings.manualTargetLang)} (fixed)` : '';
      setStatus('ok', `${kind}: ${L.getLanguageName(st.detectedChatLang)}${mode}`, st.detectedSample ? `“${st.detectedSample}”` : '');
    } else {
      setStatus(
        '',
        settings.targetLangMode === 'manual' ? `Sending in ${L.getLanguageName(settings.manualTargetLang)} (fixed)` : 'No chat detected on this page yet',
        'Not a chat app? Turn on chat mode below to treat this tab as one.'
      );
    }
  }

  async function refreshStatus(type) {
    if (!reach || !reach.ok) return renderStatus(null);
    const resp = await sendToTab(type || 'GET_PAGE_STATUS');
    renderStatus(resp && resp.ok ? resp.data : null);
  }

  /** Make sure TPanel runs in this tab (injects it into tabs opened before the extension loaded). */
  async function connect() {
    if (!tab || tab.id == null || !hostname) {
      reach = { ok: false, reason: 'restricted' };
      return renderStatus(null);
    }
    const r = await Storage.safeSendMessage({ type: 'ENSURE_INJECTED', payload: { tabId: tab.id } });
    reach = (r && r.ok && r.data) || { ok: false, reason: 'no-response' };
    await refreshStatus();
  }

  // ---------------------------------------------------------------------------
  // Shortcuts (read the real bindings, which the user may have changed).
  // ---------------------------------------------------------------------------
  function renderShortcuts() {
    const items = [
      ['chat-mode', 'chat mode'],
      ['toggle-top-panel', 'panel'],
      ['translate-now', 'translate now']
    ];
    const p = $('shortcuts');
    p.textContent = 'Shortcuts: ';
    items.forEach(([name, label], i) => {
      if (i) p.appendChild(document.createTextNode(' · '));
      const k = document.createElement('kbd');
      k.textContent = shortcuts[name] || 'not set';
      p.appendChild(k);
      p.appendChild(document.createTextNode(' ' + label));
    });
    $('chatModeKey').textContent = shortcuts['chat-mode'] ? `(${shortcuts['chat-mode']})` : '';
  }

  // ---------------------------------------------------------------------------
  // Quick translate — works on every tab, including pages TPanel can't run on.
  // ---------------------------------------------------------------------------
  let qtSeq = 0;
  let qtTimer = null;
  let qtResult = '';
  let qtSrc = '';

  function loadDraft() {
    try {
      return localStorage.getItem('tpanel.quickDraft') || '';
    } catch (_) {
      return '';
    }
  }
  function saveDraft(v) {
    try {
      localStorage.setItem('tpanel.quickDraft', v);
    } catch (_) {}
  }

  function updateQtButtons() {
    $('qtCopy').disabled = !qtResult;
    $('qtInsert').disabled = !qtResult || !(reach && reach.ok);
    $('qtSwap').disabled = !qtResult;
  }

  function qtMessage(text, cls) {
    $('qtMsg').className = 'small ' + (cls || 'muted');
    $('qtMsg').textContent = text || '';
  }

  async function runQuick() {
    clearTimeout(qtTimer);
    const text = $('qtIn').value.trim();
    const seq = ++qtSeq;
    if (!text) {
      qtResult = '';
      qtSrc = '';
      $('qtOut').textContent = '';
      $('qtDetected').textContent = '';
      qtMessage('');
      return updateQtButtons();
    }
    $('qtOut').classList.add('busy');
    if (!$('qtOut').textContent) $('qtOut').textContent = 'Translating…';
    const resp = await Storage.safeSendMessage({
      type: 'TRANSLATE_TEXT',
      payload: { text, sourceLang: 'auto', targetLang: $('qtTarget').value }
    });
    if (seq !== qtSeq) return; // a newer request is on its way
    $('qtOut').classList.remove('busy');
    if (resp && resp.ok && resp.data) {
      qtResult = String(resp.data.translatedText || '');
      qtSrc = resp.data.detectedSourceLang || '';
      $('qtOut').textContent = qtResult;
      $('qtDetected').textContent = qtSrc ? `from ${L.getLanguageName(qtSrc)}` : '';
      qtMessage('');
    } else {
      qtResult = '';
      $('qtOut').textContent = '';
      qtMessage(`✗ ${(resp && resp.error) || 'Translation failed'}`, 'err-text');
    }
    updateQtButtons();
  }

  function initQuick() {
    fillLangs($('qtTarget'));
    $('qtTarget').value = settings.quickTargetLang || settings.nativeLang || 'en';
    $('qtIn').value = loadDraft();
    if ($('qtIn').value.trim()) runQuick();
    updateQtButtons();

    $('qtIn').addEventListener('input', () => {
      saveDraft($('qtIn').value);
      clearTimeout(qtTimer);
      qtTimer = setTimeout(runQuick, Math.min(1200, Math.max(400, settings.idleDelayMs * 0.6)));
    });
    $('qtIn').addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        runQuick();
      }
    });
    $('qtTarget').addEventListener('change', (e) => {
      save({ quickTargetLang: e.target.value });
      runQuick();
    });
    $('qtSwap').addEventListener('click', () => {
      if (!qtResult) return;
      const back = qtSrc && L.LANGUAGES.some((l) => l.code === qtSrc) ? qtSrc : '';
      $('qtIn').value = qtResult;
      saveDraft(qtResult);
      if (back) {
        $('qtTarget').value = back;
        save({ quickTargetLang: back });
      }
      runQuick();
    });
    $('qtCopy').addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(qtResult);
        qtMessage('Copied ✓', 'ok-text');
      } catch (_) {
        qtMessage("Couldn't copy", 'err-text');
      }
    });
    $('qtInsert').addEventListener('click', async () => {
      const resp = await sendToTab('INSERT_INTO_CHAT', { text: qtResult });
      if (resp && resp.ok) window.close();
      else qtMessage(`✗ ${(resp && resp.error) || 'No message box found'}`, 'err-text');
    });
  }

  // ---------------------------------------------------------------------------
  // Boot.
  // ---------------------------------------------------------------------------
  async function init() {
    fillLangs($('target'), [{ value: 'auto', label: '✨ Auto — match chat screen' }]);
    fillLangs($('nativeLang'));
    settings = await Storage.getSettings();
    try {
      [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      hostname = tab && tab.url && /^https?:/.test(tab.url) ? new URL(tab.url).hostname : '';
    } catch (_) {}
    render();
    initQuick();
    try {
      chrome.commands.getAll((cmds) => {
        (cmds || []).forEach((c) => (shortcuts[c.name] = c.shortcut || ''));
        renderShortcuts();
      });
    } catch (_) {}
    connect();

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

    $('chatMode').addEventListener('click', async () => {
      const on = !(lastStatus && lastStatus.chatMode);
      await Storage.safeSendMessage({ type: 'TOGGLE_CHAT_MODE', payload: { tabId: tab.id, on } });
      if (on) window.close(); // hand focus back to the page so typing starts right away
      else refreshStatus();
    });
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
    $('editShortcuts').addEventListener('click', (e) => {
      e.preventDefault();
      chrome.tabs.create({ url: 'chrome://extensions/shortcuts' });
      window.close();
    });
  }

  init();
})();
