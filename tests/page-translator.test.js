'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

require('../src/shared/languages.js');
require('../src/shared/lang-detect.js');
const PageTranslator = require('../src/content/page-translator.js');

function makeNode(text, tag, closestMatches) {
  return {
    nodeValue: text,
    parentElement: {
      tagName: tag || 'P',
      closest(sel) {
        if (!closestMatches || !closestMatches.length) return null;
        const parts = sel.split(',').map((s) => s.trim());
        for (const p of parts) {
          if (closestMatches.includes(p)) return { _match: p };
        }
        return null;
      }
    }
  };
}

function makeDoc(nodes, blocks, htmlLang) {
  let idx = 0;
  const attrs = {};
  return {
    documentElement: {
      lang: htmlLang || '',
      setAttribute(k, v) { attrs[k] = v; },
      removeAttribute(k) { delete attrs[k]; },
      getAttribute(k) { return attrs[k]; }
    },
    body: {
      innerText: (blocks || []).map((b) => b.innerText || b.textContent || '').join(' ')
    },
    querySelectorAll() {
      return blocks || [];
    },
    createTreeWalker() {
      return {
        nextNode() {
          return idx < nodes.length ? nodes[idx++] : null;
        }
      };
    }
  };
}

test('PageTranslator.collectTextNodes skips script, code, inputs, notranslate, and TPanel UI', () => {
  const valid1 = makeNode('  Benvenuti sul nostro sito web!  ', 'H1');
  const valid2 = makeNode('Questo articolo spiega come funziona.', 'P');
  const skipScript = makeNode('const x = 1;', 'SCRIPT');
  const skipCode = makeNode('console.log("hi")', 'CODE');
  const skipTextarea = makeNode('User draft text', 'TEXTAREA');
  const skipNoTranslate = makeNode('BrandName', 'SPAN', ['.notranslate']);
  const skipUI = makeNode('Translating…', 'SPAN', ['#tpanel-top-host']);
  const skipNums = makeNode('12345', 'SPAN');

  const doc = makeDoc([valid1, valid2, skipScript, skipCode, skipTextarea, skipNoTranslate, skipUI, skipNums]);
  const collected = PageTranslator.collectTextNodes(doc);
  assert.deepEqual(collected, [valid1, valid2]);
});

test('PageTranslator.translatePage translates batches, preserves edge whitespace, and restores originals', async () => {
  const n1 = makeNode('  Ciao mondo!  ', 'H1');
  const n2 = makeNode('Come stai oggi?', 'P');
  const doc = makeDoc([n1, n2]);

  const progressCalls = [];
  const translateFn = async ({ text }) => {
    const out = text
      .replace('Ciao mondo!', 'Hello world!')
      .replace('Come stai oggi?', 'How are you today?');
    return { ok: true, data: { translatedText: out, detectedSourceLang: 'it' } };
  };

  const res = await PageTranslator.translatePage(doc, 'en', translateFn, (p) => progressCalls.push(p));
  assert.equal(res.count, 2);
  assert.equal(n1.nodeValue, '  Hello world!  ');
  assert.equal(n2.nodeValue, 'How are you today?');
  assert.equal(doc.documentElement.getAttribute('data-tpanel-page-translated'), 'en');
  assert.equal(PageTranslator.isPageTranslated(), true);
  assert.ok(progressCalls.some((p) => p.done === p.total));

  PageTranslator.restorePage(doc);
  assert.equal(n1.nodeValue, '  Ciao mondo!  ');
  assert.equal(n2.nodeValue, 'Come stai oggi?');
  assert.equal(doc.documentElement.getAttribute('data-tpanel-page-translated'), undefined);
  assert.equal(PageTranslator.isPageTranslated(), false);
});

test('PageTranslator.translatePage falls back to per-node translation if batch markers are altered', async () => {
  const n1 = makeNode('Bonjour tout le monde', 'H1');
  const n2 = makeNode('Merci beaucoup', 'P');
  const doc = makeDoc([n1, n2]);

  let calls = 0;
  const translateFn = async ({ text }) => {
    calls++;
    if (text.includes('⟦TP')) {
      return { ok: true, data: { translatedText: 'Broken response without markers' } };
    }
    if (text === 'Bonjour tout le monde') return { ok: true, data: { translatedText: 'Hello everyone' } };
    return { ok: true, data: { translatedText: 'Thank you very much' } };
  };

  await PageTranslator.translatePage(doc, 'en', translateFn);
  assert.equal(calls, 3);
  assert.equal(n1.nodeValue, 'Hello everyone');
  assert.equal(n2.nodeValue, 'Thank you very much');
  PageTranslator.restorePage(doc);
});

test('PageTranslator.detectPageLanguage detects language from article blocks and falls back to html lang', () => {
  const doc = makeDoc([], [
    { innerText: 'Ciao! Questo è un articolo molto interessante sulla cucina italiana.' },
    { innerText: 'Stasera prepariamo la pasta insieme.' }
  ]);
  const det = PageTranslator.detectPageLanguage(doc);
  assert.equal(det.lang, 'it');

  const fallbackDoc = makeDoc([], [], 'es-ES');
  const detFallback = PageTranslator.detectPageLanguage(fallbackDoc);
  assert.equal(detFallback.lang, 'es');
});
