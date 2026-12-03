'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const Languages = require('../src/shared/languages.js');
const LangDetect = require('../src/shared/lang-detect.js');
const InputController = require('../src/content/input-controller.js');

function makeHarness(opts) {
  const o = opts || {};
  const el = { value: '', __tpanelApplying: false };
  const events = [];
  let mode = null;
  let selected = false;
  let caretCollapsed = false;

  const settings = Object.assign(
    {
      enabled: true,
      autoTranslateInput: true,
      idleDelayMs: 200,
      targetLangMode: 'auto',
      manualTargetLang: 'it',
      disabledHosts: []
    },
    o.settings || {}
  );

  const TextReplacer = {
    getText: (node) => node.value,
    selectAllText: () => {
      selected = true;
      events.push('selectAllText');
      return { left: 10, top: 200, right: 310, bottom: 230, width: 300, height: 30 };
    },
    getSelectionAnchorRect: () => ({ left: 10, top: 200, right: 310, bottom: 230, width: 300, height: 30 }),
    placeCaretAtEnd: () => {
      caretCollapsed = true;
      events.push('placeCaretAtEnd');
    },
    replaceText: async (node, text) => {
      node.__tpanelApplying = true;
      node.value = text;
      events.push(`replaceText:${text}`);
      node.__tpanelApplying = false;
      return true;
    }
  };

  let lastUndo = null;
  const InlineOverlay = {
    showLoading: (_rect, langName, onCancel) => {
      mode = 'loading';
      events.push(`showLoading:${langName}`);
      InlineOverlay._onCancel = onCancel;
    },
    showTranslatedDone: (_rect, src, dst, onUndo) => {
      mode = 'done';
      lastUndo = onUndo;
      events.push(`showTranslatedDone:${src}->${dst}`);
    },
    showError: (_rect, msg) => {
      mode = 'error';
      events.push(`showError:${msg}`);
    },
    hide: () => {
      mode = null;
      events.push('hide');
    },
    getMode: () => mode
  };

  const ctrl = InputController.create({
    TextReplacer,
    InlineOverlay,
    LangDetect,
    Languages,
    getSettings: () => settings,
    translate: o.translate || (async () => ({
      ok: true,
      data: { translatedText: 'Ciao, come stai?', detectedSourceLang: 'en', engineUsed: 'google_free' }
    })),
    scan: o.scan || (() => ({ lang: 'it', confidence: 0.95, incomingMessages: ['Ciao! Come stai oggi?'] })),
    hostname: 'chat.example.com',
    allowUntrusted: true,
    isForced: o.isForced
  });

  return {
    el,
    ctrl,
    events,
    settings,
    getMode: () => mode,
    isSelected: () => selected,
    isCaretCollapsed: () => caretCollapsed,
    getUndo: () => lastUndo
  };
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test('InputController selects text, shows rolling loader, translates and replaces after idle pause', async () => {
  const h = makeHarness();
  h.el.value = 'Hello how are you doing?';
  h.ctrl.handleInput(h.el, { isTrusted: true });

  await wait(240);
  assert.equal(h.isSelected(), true);
  assert.equal(h.el.value, 'Ciao, come stai?');
  assert.equal(h.getMode(), 'done');
  assert.ok(h.events.includes('showLoading:Italian'));
  assert.ok(h.events.includes('replaceText:Ciao, come stai?'));
  assert.ok(h.events.includes('showTranslatedDone:en->it'));
});

test('InputController aborts in-flight translation when user resumes typing or presses Escape', async () => {
  let resolveTx;
  const h = makeHarness({
    translate: () =>
      new Promise((resolve) => {
        resolveTx = resolve;
      })
  });

  h.el.value = 'Hello how are you';
  h.ctrl.handleInput(h.el, { isTrusted: true });
  await wait(240);
  assert.equal(h.getMode(), 'loading');

  // User presses Escape while rolling loader is visible
  h.ctrl.handleKeydown(h.el, { key: 'Escape' });
  assert.equal(h.getMode(), null);
  assert.equal(h.isCaretCollapsed(), true);

  resolveTx({ ok: true, data: { translatedText: 'Ciao come stai', detectedSourceLang: 'en' } });
  await wait(20);
  assert.equal(h.el.value, 'Hello how are you');

  // Now test resuming typing mid-flight
  const h2 = makeHarness({
    settings: { idleDelayMs: 200 },
    translate: () =>
      new Promise((resolve) => {
        setTimeout(() => resolve({ ok: true, data: { translatedText: 'Ciao', detectedSourceLang: 'en' } }), 120);
      })
  });
  h2.el.value = 'Hello there';
  h2.ctrl.handleInput(h2.el, { isTrusted: true });
  await wait(240);
  assert.equal(h2.getMode(), 'loading');

  h2.el.value = 'Hello there friend';
  h2.ctrl.handleKeydown(h2.el, { key: 'f' });
  h2.ctrl.handleInput(h2.el, { isTrusted: true });
  await wait(140);
  assert.equal(h2.el.value, 'Hello there friend');
  h2.ctrl.cancel(h2.el);
});

test('InputController prevents infinite re-translation loops and supports Undo guard', async () => {
  let translateCalls = 0;
  const h = makeHarness({
    translate: async () => {
      translateCalls++;
      return { ok: true, data: { translatedText: 'Ciao, come stai?', detectedSourceLang: 'en' } };
    }
  });

  h.el.value = 'Hello how are you?';
  await h.ctrl.run(h.el);
  assert.equal(translateCalls, 1);
  assert.equal(h.el.value, 'Ciao, come stai?');

  // Re-running on the already-translated output must skip
  const second = await h.ctrl.run(h.el);
  assert.equal(second.skipped, 'already-translated');
  assert.equal(translateCalls, 1);

  // Trigger Undo -> restores original text and guards against immediate re-translation
  const undo = h.getUndo();
  assert.equal(typeof undo, 'function');
  await undo();
  assert.equal(h.el.value, 'Hello how are you?');

  const afterUndo = await h.ctrl.run(h.el);
  assert.equal(afterUndo.skipped, 'reverted');
  assert.equal(translateCalls, 1);
});

test('InputController skips when user already typed in the target language', async () => {
  let translateCalls = 0;
  const h = makeHarness({
    translate: async () => {
      translateCalls++;
      return { ok: true, data: { translatedText: 'Ciao', detectedSourceLang: 'it' } };
    }
  });
  h.el.value = 'Ciao! Sei libero stasera per andare a cena insieme?';
  const res = await h.ctrl.run(h.el);
  assert.equal(res.skipped, 'already-target-language');
  assert.equal(translateCalls, 0);
});

test('InputController pauses during IME composition', async () => {
  const h = makeHarness({ settings: { idleDelayMs: 200 } });
  h.ctrl.handleCompositionStart(h.el);
  h.el.value = 'nihao';
  h.ctrl.handleInput(h.el, { isTrusted: true, isComposing: true });
  await wait(240);
  assert.equal(h.getMode(), null);
  assert.equal(h.el.value, 'nihao');

  h.el.value = 'Hello how are you?';
  h.ctrl.handleCompositionEnd(h.el, { isTrusted: true });
  await wait(240);
  assert.equal(h.el.value, 'Ciao, come stai?');
});

test('InputController does nothing on a switched-off site without chat mode', async () => {
  const h = makeHarness({ settings: { disabledHosts: ['chat.example.com'] } });
  h.el.value = 'Hello how are you doing?';
  h.ctrl.handleInput(h.el, { isTrusted: true });
  await wait(240);
  assert.equal(h.el.value, 'Hello how are you doing?');
  assert.equal(h.isSelected(), false);
});

test('InputController chat mode translates even when TPanel, the site and auto-translate are off', async () => {
  let chatMode = true;
  const h = makeHarness({
    settings: { enabled: false, autoTranslateInput: false, disabledHosts: ['chat.example.com'] },
    isForced: () => chatMode
  });
  h.el.value = 'Hello how are you doing?';
  h.ctrl.handleInput(h.el, { isTrusted: true });
  await wait(240);
  assert.equal(h.el.value, 'Ciao, come stai?');
  assert.ok(h.events.includes('showTranslatedDone:en->it'));

  // switching chat mode off returns to the user's settings (all off here)
  chatMode = false;
  h.el.value = 'See you tomorrow then';
  h.ctrl.handleInput(h.el, { isTrusted: true });
  await wait(240);
  assert.equal(h.el.value, 'See you tomorrow then');
});
