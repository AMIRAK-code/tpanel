'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

require('../src/shared/languages.js');
require('../src/shared/lang-detect.js');
const ChatScanner = require('../src/shared/chat-scanner.js');

function makeEl(opts) {
  const o = opts || {};
  const el = {
    innerText: o.text || '',
    textContent: o.text || '',
    _matches: o.matches || [],
    _ancestors: o.ancestors || [],
    _children: o.children || {},
    closest(sel) {
      const parts = sel.split(',').map((s) => s.trim());
      for (const p of parts) {
        if (this._matches.includes(p)) return this;
        for (const anc of this._ancestors) {
          if (anc === p) return { _match: p };
        }
      }
      return null;
    },
    querySelector(sel) {
      return this._children[sel] || null;
    }
  };
  return el;
}

function makeDoc(selectorMap, host) {
  return {
    documentElement: { dir: '' },
    querySelector(sel) {
      const list = selectorMap[sel];
      return list && list.length ? list[0] : null;
    },
    querySelectorAll(sel) {
      return selectorMap[sel] || [];
    },
    _host: host || ''
  };
}

test('ChatScanner separates semantic incoming vs outgoing messages', () => {
  const incoming1 = makeEl({ text: 'Ciao! Come stai oggi?' });
  const incoming2 = makeEl({ text: 'Sei libero stasera per andare a cena insieme?' });
  const outgoingIgnored = makeEl({
    text: 'I am doing great, thanks!',
    ancestors: ['[data-chat-role="outgoing"]']
  });

  const doc = makeDoc({
    '[data-chat-role="incoming"], [data-message-incoming="true"]': [incoming1, incoming2, outgoingIgnored]
  });

  const res = ChatScanner.scanChatScreen(null, doc, { location: { hostname: 'example.com' } });
  assert.equal(res.source, 'semantic');
  assert.equal(res.lang, 'it');
  assert.deepEqual(res.incomingMessages, [
    'Ciao! Come stai oggi?',
    'Sei libero stasera per andare a cena insieme?'
  ]);
});

test('ChatScanner separates WhatsApp .message-in from .message-out', () => {
  const in1 = makeEl({ text: '¡Hola! ¿Cómo va todo?' });
  const in2 = makeEl({ text: '¿Podemos revisar el diseño esta tarde?' });
  const out = makeEl({ text: 'Sure thing, let us check!', ancestors: ['.message-out'] });

  const doc = makeDoc({
    '.message-in': [in1],
    '.message-in span.selectable-text, .message-in [data-pre-plain-text] .selectable-text': [in1, in2, out]
  });

  const res = ChatScanner.scanChatScreen(null, doc, { location: { hostname: 'web.whatsapp.com' } });
  assert.equal(res.source, 'whatsapp');
  assert.equal(res.lang, 'es');
  assert.equal(res.incomingMessages.length, 2);
});

test('ChatScanner separates Telegram .bubble.is-in from .is-out', () => {
  const in1 = makeEl({ text: 'Bonjour ! Merci de nous avoir contactés.' });
  const in2 = makeEl({ text: "Comment puis-je vous aider aujourd'hui ?" });
  const out = makeEl({ text: 'I need help with my order please', ancestors: ['.is-out'] });

  const doc = makeDoc({
    '.bubble.is-in, .Message': [in1],
    '.bubble.is-in .translatable-message, .bubble.is-in .message, .Message:not(.own) .text-content': [in1, in2, out]
  });

  const res = ChatScanner.scanChatScreen(null, doc, { location: { hostname: 'web.telegram.org' } });
  assert.equal(res.source, 'telegram');
  assert.equal(res.lang, 'fr');
  assert.equal(res.incomingMessages.length, 2);
});

test('ChatScanner.classifyByGeometry distinguishes left-aligned incoming vs right-aligned outgoing', () => {
  const col = { left: 100, right: 600 };
  const items = [
    { text: 'Ciao come stai?', rect: { left: 116, right: 280, top: 100, bottom: 130 } },
    { text: 'I am fine thank you!', rect: { left: 390, right: 584, top: 145, bottom: 175 } },
    { text: 'Andiamo a cena stasera?', rect: { left: 116, right: 320, top: 190, bottom: 220 } }
  ];
  const ltr = ChatScanner.classifyByGeometry(items, col, 'ltr');
  assert.deepEqual(ltr.map((i) => i.text), ['Ciao come stai?', 'Andiamo a cena stasera?']);

  // RTL chat reverses side alignment (incoming on right, outgoing on left)
  const rtlItems = [
    { text: 'مرحبا كيف حالك؟', rect: { left: 420, right: 584, top: 100, bottom: 130 } },
    { text: 'I am good!', rect: { left: 116, right: 260, top: 145, bottom: 175 } }
  ];
  const rtl = ChatScanner.classifyByGeometry(rtlItems, col, 'rtl');
  assert.deepEqual(rtl.map((i) => i.text), ['مرحبا كيف حالك؟']);

  // Feed-style layout (no right-aligned outgoing bubbles) returns all items
  const feedItems = [
    { text: 'Hallo Welt!', rect: { left: 120, right: 260, top: 100, bottom: 130 } },
    { text: 'Wie geht es dir?', rect: { left: 120, right: 290, top: 140, bottom: 170 } }
  ];
  const feed = ChatScanner.classifyByGeometry(feedItems, col, 'ltr');
  assert.equal(feed.length, 2);
});
