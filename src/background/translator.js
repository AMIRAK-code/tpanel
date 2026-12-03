/* TPanel — multi-engine translator (Google free, Gemini, OpenAI, DeepL). */
(function (root) {
  'use strict';
  const TPanel = (root.TPanel = root.TPanel || {});
  const L = TPanel.Languages || (typeof require === 'function' ? require('../shared/languages.js') : null);

  const CACHE_MAX = 150;
  const cache = new Map();

  function cacheGet(key) {
    if (!cache.has(key)) return undefined;
    const v = cache.get(key);
    cache.delete(key);
    cache.set(key, v);
    return v;
  }

  function cacheSet(key, value) {
    if (cache.has(key)) cache.delete(key);
    cache.set(key, value);
    while (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
  }

  function clearCache() {
    cache.clear();
  }

  function getFetch() {
    const f = root.fetch;
    if (typeof f !== 'function') throw new Error('fetch is not available');
    return f.bind(root);
  }

  async function fetchWithTimeout(url, init, timeoutMs) {
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs || 15000) : null;
    try {
      return await getFetch()(url, Object.assign({}, init || {}, ctrl ? { signal: ctrl.signal } : {}));
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  function httpError(engine, res, bodyText) {
    let detail = '';
    try {
      const j = JSON.parse(bodyText);
      detail = (j.error && (j.error.message || j.error)) || j.message || '';
    } catch (_) {
      detail = (bodyText || '').slice(0, 160);
    }
    const err = new Error(`${engine} HTTP ${res.status}${detail ? ': ' + detail : ''}`);
    err.status = res.status;
    return err;
  }

  function googleCode(code) {
    const n = L.normalizeLangCode(code);
    if (!n || n === 'auto') return 'auto';
    if (n === 'he') return 'iw';
    return n;
  }

  // ---------------------------------------------------------------------------
  // Engine 1 — Google free (no key).
  // ---------------------------------------------------------------------------
  async function translateGoogleFree(text, sourceLang, targetLang) {
    const sl = googleCode(sourceLang || 'auto');
    const tl = googleCode(targetLang);
    const url =
      'https://translate.googleapis.com/translate_a/single?client=gtx&dt=t' +
      `&sl=${encodeURIComponent(sl)}&tl=${encodeURIComponent(tl)}&q=${encodeURIComponent(text)}`;
    const res = await fetchWithTimeout(url, { method: 'GET' }, 12000);
    const body = await res.text();
    if (!res.ok) throw httpError('Google', res, body);
    let data;
    try {
      data = JSON.parse(body);
    } catch (_) {
      throw new Error('Google: invalid response');
    }
    const segs = Array.isArray(data && data[0]) ? data[0] : [];
    const translatedText = segs.map((s) => (Array.isArray(s) && typeof s[0] === 'string' ? s[0] : '')).join('');
    if (!translatedText) throw new Error('Google: empty translation');
    const detectedSourceLang = L.normalizeLangCode((data && data[2]) || (sl === 'auto' ? '' : sl));
    return { translatedText, detectedSourceLang };
  }

  // ---------------------------------------------------------------------------
  // LLM helpers (Gemini / OpenAI).
  // ---------------------------------------------------------------------------
  function buildLLMPrompt(text, sourceLang, targetLang, contextMessages) {
    const targetName = L.getLanguageName(targetLang);
    const src = sourceLang && sourceLang !== 'auto' ? L.getLanguageName(sourceLang) : 'auto-detect';
    const ctx = (contextMessages || []).filter(Boolean).slice(-3);
    const lines = [
      `You are a chat translation engine. Translate the user's DRAFT chat message into ${targetName} (${L.normalizeLangCode(targetLang)}).`,
      `Source language: ${src}.`,
      'Rules:',
      '- Sound natural, like a native speaker writing in a chat app.',
      '- Match the tone (casual vs polite) of the recent messages from the chat partner, if provided.',
      '- Preserve emojis, names, URLs, numbers, @mentions, and line breaks.',
      '- Do NOT add explanations, quotes, or extra content. Do not answer the message — only translate it.',
      'Return ONLY strict JSON: {"translatedText": "...", "detectedSourceLang": "<ISO-639-1 code>"}'
    ];
    if (ctx.length) {
      lines.push('', 'Recent messages from the chat partner (context only, do not translate):');
      ctx.forEach((m) => lines.push(`> ${String(m).slice(0, 300)}`));
    }
    lines.push('', 'DRAFT message to translate:', String(text));
    return lines.join('\n');
  }

  function parseLLMJson(raw) {
    if (raw == null) throw new Error('empty model response');
    let s = String(raw).trim();
    const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fence) s = fence[1].trim();
    let obj;
    try {
      obj = JSON.parse(s);
    } catch (_) {
      const a = s.indexOf('{');
      const b = s.lastIndexOf('}');
      if (a >= 0 && b > a) {
        obj = JSON.parse(s.slice(a, b + 1));
      } else {
        throw new Error('model did not return JSON');
      }
    }
    const translatedText = obj && (obj.translatedText || obj.translation || obj.text);
    if (!translatedText || typeof translatedText !== 'string') throw new Error('model JSON missing translatedText');
    return {
      translatedText,
      detectedSourceLang: L.normalizeLangCode(obj.detectedSourceLang || obj.sourceLang || '')
    };
  }

  // ---------------------------------------------------------------------------
  // Engine 2 — Gemini.
  // ---------------------------------------------------------------------------
  async function translateGemini(text, sourceLang, targetLang, contextMessages, apiKey, model) {
    if (!apiKey) throw new Error('Gemini API key missing');
    const m = (model || 'gemini-2.5-flash').trim();
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const body = {
      contents: [{ role: 'user', parts: [{ text: buildLLMPrompt(text, sourceLang, targetLang, contextMessages) }] }],
      generationConfig: { temperature: 0.2, responseMimeType: 'application/json' }
    };
    const res = await fetchWithTimeout(
      url,
      { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) },
      20000
    );
    const raw = await res.text();
    if (!res.ok) throw httpError('Gemini', res, raw);
    const data = JSON.parse(raw);
    const parts = data && data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts;
    const out = (parts || []).map((p) => p.text || '').join('');
    return parseLLMJson(out);
  }

  // ---------------------------------------------------------------------------
  // Engine 3 — OpenAI.
  // ---------------------------------------------------------------------------
  async function translateOpenAI(text, sourceLang, targetLang, contextMessages, apiKey, model) {
    if (!apiKey) throw new Error('OpenAI API key missing');
    const body = {
      model: (model || 'gpt-4o-mini').trim(),
      temperature: 0.2,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: 'You translate chat messages and reply only with JSON.' },
        { role: 'user', content: buildLLMPrompt(text, sourceLang, targetLang, contextMessages) }
      ]
    };
    const res = await fetchWithTimeout(
      'https://api.openai.com/v1/chat/completions',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify(body)
      },
      20000
    );
    const raw = await res.text();
    if (!res.ok) throw httpError('OpenAI', res, raw);
    const data = JSON.parse(raw);
    const content = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
    return parseLLMJson(content);
  }

  // ---------------------------------------------------------------------------
  // Engine 4 — DeepL.
  // ---------------------------------------------------------------------------
  function deeplTarget(code) {
    const n = L.normalizeLangCode(code);
    const map = { en: 'EN-US', pt: 'PT-BR', 'zh-CN': 'ZH-HANS', 'zh-TW': 'ZH-HANT', no: 'NB' };
    return map[n] || n.toUpperCase();
  }

  function deeplSource(code) {
    const n = L.normalizeLangCode(code);
    if (!n || n === 'auto') return '';
    if (n.startsWith('zh')) return 'ZH';
    if (n === 'no') return 'NB';
    return n.toUpperCase();
  }

  function deeplEndpoint(apiKey) {
    return String(apiKey || '').trim().endsWith(':fx')
      ? 'https://api-free.deepl.com/v2/translate'
      : 'https://api.deepl.com/v2/translate';
  }

  async function translateDeepL(text, sourceLang, targetLang, apiKey) {
    if (!apiKey) throw new Error('DeepL API key missing');
    const payload = { text: [String(text)], target_lang: deeplTarget(targetLang) };
    const src = deeplSource(sourceLang);
    if (src) payload.source_lang = src;
    const res = await fetchWithTimeout(
      deeplEndpoint(apiKey),
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `DeepL-Auth-Key ${String(apiKey).trim()}` },
        body: JSON.stringify(payload)
      },
      15000
    );
    const raw = await res.text();
    if (!res.ok) throw httpError('DeepL', res, raw);
    const data = JSON.parse(raw);
    const t = data && data.translations && data.translations[0];
    if (!t || !t.text) throw new Error('DeepL: empty translation');
    return { translatedText: t.text, detectedSourceLang: L.normalizeLangCode(t.detected_source_language || '') };
  }

  // ---------------------------------------------------------------------------
  // Unified entry point.
  // ---------------------------------------------------------------------------
  async function runEngine(engine, req, settings) {
    switch (engine) {
      case 'gemini':
        return translateGemini(req.text, req.sourceLang, req.targetLang, req.contextMessages, settings.geminiApiKey, settings.geminiModel);
      case 'openai':
        return translateOpenAI(req.text, req.sourceLang, req.targetLang, req.contextMessages, settings.openaiApiKey, settings.openaiModel);
      case 'deepl':
        return translateDeepL(req.text, req.sourceLang, req.targetLang, settings.deeplApiKey);
      case 'google_free':
      default:
        return translateGoogleFree(req.text, req.sourceLang, req.targetLang);
    }
  }

  /**
   * request: { text, sourceLang, targetLang, contextMessages?, preferredEngine? }
   * returns: { translatedText, detectedSourceLang, engineUsed, fallbackUsed, cached }
   */
  async function translate(request, settings) {
    const s = settings || {};
    const req = Object.assign({ sourceLang: 'auto' }, request || {});
    const text = String(req.text || '');
    if (!text.trim()) throw new Error('Nothing to translate');
    if (!req.targetLang) throw new Error('Missing target language');
    req.text = text;
    req.targetLang = L.normalizeLangCode(req.targetLang);
    req.sourceLang = L.normalizeLangCode(req.sourceLang || 'auto') || 'auto';
    const engine = req.preferredEngine || s.engine || 'google_free';

    const key = `${engine}|${req.sourceLang}|${req.targetLang}|${text}`;
    const hit = cacheGet(key);
    if (hit) return Object.assign({}, hit, { cached: true });

    let result;
    let engineUsed = engine;
    let fallbackUsed = false;
    try {
      result = await runEngine(engine, req, s);
    } catch (err) {
      const canFallback = engine !== 'google_free' && s.fallbackToFree !== false;
      if (!canFallback) throw err;
      result = await translateGoogleFree(req.text, req.sourceLang, req.targetLang);
      engineUsed = 'google_free';
      fallbackUsed = true;
      result.fallbackReason = (err && err.message) || String(err);
    }
    const out = {
      translatedText: result.translatedText,
      detectedSourceLang: result.detectedSourceLang || '',
      engineUsed,
      fallbackUsed
    };
    if (result.fallbackReason) out.fallbackReason = result.fallbackReason;
    cacheSet(key, out);
    return Object.assign({}, out, { cached: false });
  }

  const api = {
    translate,
    translateGoogleFree,
    translateGemini,
    translateOpenAI,
    translateDeepL,
    buildLLMPrompt,
    parseLLMJson,
    deeplEndpoint,
    deeplTarget,
    clearCache,
    _cacheSize: () => cache.size
  };
  TPanel.Translator = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
