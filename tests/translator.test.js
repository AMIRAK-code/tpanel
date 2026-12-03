'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

require('../src/shared/languages.js');
const Translator = require('../src/background/translator.js');

function jsonResponse(obj, status) {
  return {
    ok: (status || 200) >= 200 && (status || 200) < 300,
    status: status || 200,
    text: async () => JSON.stringify(obj)
  };
}

test('Translator.translateGoogleFree joins multi-segment responses and normalizes source language', async (t) => {
  Translator.clearCache();
  const prevFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = prevFetch;
  });

  let calledUrl = '';
  globalThis.fetch = async (url) => {
    calledUrl = url;
    return jsonResponse([
      [
        ['Ciao! ', 'Hello! '],
        ['Come stai?', 'How are you?']
      ],
      null,
      'en'
    ]);
  };

  const res = await Translator.translate(
    { text: 'Hello! How are you?', sourceLang: 'auto', targetLang: 'it' },
    { engine: 'google_free' }
  );
  assert.ok(calledUrl.includes('translate.googleapis.com/translate_a/single'));
  assert.equal(res.translatedText, 'Ciao! Come stai?');
  assert.equal(res.detectedSourceLang, 'en');
  assert.equal(res.engineUsed, 'google_free');
  assert.equal(res.cached, false);

  // Second identical call hits LRU cache without calling fetch again
  globalThis.fetch = async () => {
    throw new Error('fetch should not be called on cache hit');
  };
  const cached = await Translator.translate(
    { text: 'Hello! How are you?', sourceLang: 'auto', targetLang: 'it' },
    { engine: 'google_free' }
  );
  assert.equal(cached.cached, true);
  assert.equal(cached.translatedText, 'Ciao! Come stai?');
});

test('Translator.translateGemini includes context messages and strips JSON code fences', async (t) => {
  Translator.clearCache();
  const prevFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = prevFetch;
  });

  let capturedBody = null;
  globalThis.fetch = async (_url, init) => {
    capturedBody = JSON.parse(init.body);
    return jsonResponse({
      candidates: [
        {
          content: {
            parts: [
              { text: '```json\n{"translatedText":"Sì, ci vediamo stasera!","detectedSourceLang":"en"}\n```' }
            ]
          }
        }
      ]
    });
  };

  const res = await Translator.translate(
    {
      text: 'Yes, see you tonight!',
      sourceLang: 'auto',
      targetLang: 'it',
      contextMessages: ['Sei libero stasera?']
    },
    { engine: 'gemini', geminiApiKey: 'test-gemini-key', geminiModel: 'gemini-2.5-flash' }
  );
  assert.equal(res.translatedText, 'Sì, ci vediamo stasera!');
  assert.equal(res.detectedSourceLang, 'en');
  assert.equal(res.engineUsed, 'gemini');
  const promptText = capturedBody.contents[0].parts[0].text;
  assert.ok(promptText.includes('Sei libero stasera?'));
});

test('Translator.translateOpenAI parses chat completion JSON', async (t) => {
  Translator.clearCache();
  const prevFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = prevFetch;
  });

  globalThis.fetch = async (url) => {
    assert.equal(url, 'https://api.openai.com/v1/chat/completions');
    return jsonResponse({
      choices: [{ message: { content: '{"translatedText":"¡Hola amigo!","detectedSourceLang":"en"}' } }]
    });
  };

  const res = await Translator.translate(
    { text: 'Hey friend!', sourceLang: 'auto', targetLang: 'es' },
    { engine: 'openai', openaiApiKey: 'sk-test' }
  );
  assert.equal(res.translatedText, '¡Hola amigo!');
  assert.equal(res.engineUsed, 'openai');
});

test('Translator.translateDeepL routes :fx keys to api-free and Pro keys to api.deepl.com', async (t) => {
  Translator.clearCache();
  const prevFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = prevFetch;
  });

  assert.equal(Translator.deeplEndpoint('abc-123:fx'), 'https://api-free.deepl.com/v2/translate');
  assert.equal(Translator.deeplEndpoint('abc-123-pro'), 'https://api.deepl.com/v2/translate');

  let usedUrl = '';
  globalThis.fetch = async (url) => {
    usedUrl = url;
    return jsonResponse({ translations: [{ text: 'Buongiorno!', detected_source_language: 'EN' }] });
  };

  const res = await Translator.translate(
    { text: 'Good morning!', sourceLang: 'auto', targetLang: 'it' },
    { engine: 'deepl', deeplApiKey: 'key:fx' }
  );
  assert.equal(usedUrl, 'https://api-free.deepl.com/v2/translate');
  assert.equal(res.translatedText, 'Buongiorno!');
  assert.equal(res.detectedSourceLang, 'en');
});

test('Translator falls back to google_free when API engine fails and fallbackToFree is enabled', async (t) => {
  Translator.clearCache();
  const prevFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = prevFetch;
  });

  globalThis.fetch = async (url) => {
    if (url.includes('generativelanguage.googleapis.com')) {
      return jsonResponse({ error: { message: 'Quota exceeded' } }, 429);
    }
    return jsonResponse([[['Ciao mondo', 'Hello world']], null, 'en']);
  };

  const res = await Translator.translate(
    { text: 'Hello world', sourceLang: 'auto', targetLang: 'it' },
    { engine: 'gemini', geminiApiKey: 'bad-key', fallbackToFree: true }
  );
  assert.equal(res.translatedText, 'Ciao mondo');
  assert.equal(res.engineUsed, 'google_free');
  assert.equal(res.fallbackUsed, true);
});
