'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const Languages = require('../src/shared/languages.js');
const LangDetect = require('../src/shared/lang-detect.js');

test('Languages.normalizeLangCode normalizes aliases and regional variants', () => {
  assert.equal(Languages.normalizeLangCode('zh-Hans'), 'zh-CN');
  assert.equal(Languages.normalizeLangCode('zh-CN'), 'zh-CN');
  assert.equal(Languages.normalizeLangCode('zh'), 'zh-CN');
  assert.equal(Languages.normalizeLangCode('zh-Hant'), 'zh-TW');
  assert.equal(Languages.normalizeLangCode('zh-HK'), 'zh-TW');
  assert.equal(Languages.normalizeLangCode('pt-BR'), 'pt');
  assert.equal(Languages.normalizeLangCode('pt_PT'), 'pt');
  assert.equal(Languages.normalizeLangCode('iw'), 'he');
  assert.equal(Languages.normalizeLangCode('en-US'), 'en');
  assert.equal(Languages.normalizeLangCode('it-IT'), 'it');
  assert.equal(Languages.normalizeLangCode('auto'), 'auto');
  assert.equal(Languages.normalizeLangCode('und'), '');
});

test('Languages.areSameLanguage compares normalized codes', () => {
  assert.equal(Languages.areSameLanguage('en-US', 'en-GB'), true);
  assert.equal(Languages.areSameLanguage('pt-BR', 'pt'), true);
  assert.equal(Languages.areSameLanguage('zh-CN', 'zh-TW'), false);
  assert.equal(Languages.areSameLanguage('it', 'es'), false);
  assert.equal(Languages.areSameLanguage('', 'en'), false);
});

test('LangDetect.detectLocal detects non-Latin scripts accurately', () => {
  assert.equal(LangDetect.detectLocal('こんにちは！元気ですか？').lang, 'ja');
  assert.equal(LangDetect.detectLocal('안녕하세요! 오늘 저녁에 시간 있어요?').lang, 'ko');
  assert.equal(LangDetect.detectLocal('你好，今天晚上你有空吗？').lang, 'zh-CN');
  assert.equal(LangDetect.detectLocal('請問你們今天幾點開門？').lang, 'zh-TW');
  assert.equal(LangDetect.detectLocal('مرحبا كيف حالك اليوم؟').lang, 'ar');
  assert.equal(LangDetect.detectLocal('Привет, как дела сегодня?').lang, 'ru');
});

test('LangDetect.detectLocal detects Latin-script languages even on short chat lines', () => {
  const cases = [
    ['Hey how are you doing tonight?', 'en'],
    ['Ciao! Sei libero stasera per andare a cena insieme?', 'it'],
    ['¡Hola amigo! ¿Podemos revisar el diseño esta tarde?', 'es'],
    ["Bonjour ! Merci de nous avoir contactés aujourd'hui.", 'fr'],
    ['Hallo! Wie geht es dir heute Abend?', 'de'],
    ['Olá, tudo bem com você? Muito obrigado!', 'pt']
  ];
  for (const [text, expected] of cases) {
    const res = LangDetect.detectLocal(text);
    assert.equal(res.lang, expected, `Expected "${text}" to detect ${expected}, got ${res.lang}`);
    assert.ok(res.confidence >= 0.7, `Expected high confidence for "${text}", got ${res.confidence}`);
  }
});

test('LangDetect.detectConversationLanguage ignores trailing interjections and weights recency', () => {
  const res = LangDetect.detectConversationLanguage([
    'Ciao! Come stai oggi?',
    'Sei libero stasera per andare a cena insieme?',
    'ok',
    'haha'
  ]);
  assert.equal(res.lang, 'it');
  assert.equal(res.sampleText, 'Sei libero stasera per andare a cena insieme?');
  assert.equal(res.messagesUsed, 2);

  // Recency favors newer messages if the chat partner switches languages
  const switched = LangDetect.detectConversationLanguage([
    'Hey are you ready for the call?',
    'Bonjour, pouvons-nous parler en français maintenant ?',
    'Merci beaucoup pour votre réponse rapide !'
  ]);
  assert.equal(switched.lang, 'fr');
});
