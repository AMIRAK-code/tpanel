/* TPanel landing — small, dependency-free interactions. */
(function () {
  'use strict';
  document.documentElement.classList.add('js');
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  /* Hero word rotor */
  const words = Array.from(document.querySelectorAll('.rotor-word'));
  if (words.length && !reduced) {
    let i = 0;
    setInterval(() => {
      const cur = words[i];
      i = (i + 1) % words.length;
      const next = words[i];
      cur.classList.remove('is-active');
      cur.classList.add('is-leaving');
      next.classList.remove('is-leaving');
      // force restart from below
      next.style.transition = 'none';
      next.style.transform = 'translateY(120%)';
      void next.offsetWidth;
      next.style.transition = '';
      next.style.transform = '';
      next.classList.add('is-active');
      setTimeout(() => cur.classList.remove('is-leaving'), 900);
    }, 2400);
  }

  /* Scroll reveals */
  const io = new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
    });
  }, { threshold: 0.15 });
  document.querySelectorAll('.reveal').forEach((el) => io.observe(el));

  /* Language cloud highlight */
  const langs = Array.from(document.querySelectorAll('.lang-cloud span'));
  if (langs.length && !reduced) {
    let k = 0;
    setInterval(() => {
      langs.forEach((s) => s.classList.remove('hot'));
      langs[k % langs.length].classList.add('hot');
      k += 5;
    }, 900);
  }

  /* Hero demo loop */
  const stage = document.querySelector('.stage');
  const body = document.getElementById('demoBody');
  const text = document.getElementById('demoText');
  const pill = document.getElementById('demoPill');
  const pillText = document.getElementById('demoPillText');
  const tracker = document.getElementById('demoTracker');
  const dot = document.getElementById('demoDot');
  const badge = document.getElementById('demoBadge');
  if (!stage || !text) return;

  const SCRIPT = [
    { en: 'Hey! Are you free for dinner on Friday?', it: 'Ciao! Sei libero per cena venerdì?' },
    { en: "Sounds great, send me the address", it: "Perfetto, mandami l'indirizzo" }
  ];

  function track(el, label) {
    if (!el) { tracker.classList.remove('on'); return; }
    const s = stage.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    tracker.style.left = (r.left - s.left - 6) + 'px';
    tracker.style.top = (r.top - s.top - 6) + 'px';
    tracker.style.width = (r.width + 12) + 'px';
    tracker.style.height = (r.height + 12) + 'px';
    tracker.firstElementChild.textContent = label;
    tracker.classList.add('on');
  }

  function addMsg(dir, str) {
    const m = document.createElement('div');
    m.className = 'msg ' + dir;
    m.textContent = str;
    const t = document.createElement('time');
    t.textContent = dir === 'out' ? '10:43 ✓✓' : '10:44';
    m.appendChild(t);
    body.appendChild(m);
    while (body.children.length > 4) body.removeChild(body.firstElementChild);
    return m;
  }

  function scramble(from, to, dur) {
    const chars = 'abcdefghilmnoprstuvzàèéìòù';
    return new Promise((resolve) => {
      const start = performance.now();
      (function frame(now) {
        const p = Math.min(1, (now - start) / dur);
        const n = Math.round(to.length * p);
        let out = to.slice(0, n);
        for (let i = n; i < Math.max(to.length, from.length * (1 - p)); i++) {
          out += to[i] === ' ' ? ' ' : chars[(Math.random() * chars.length) | 0];
        }
        text.textContent = out;
        if (p < 1) requestAnimationFrame(frame); else { text.textContent = to; resolve(); }
      })(start);
    });
  }

  if (reduced) {
    text.textContent = SCRIPT[0].it;
    return;
  }

  async function run() {
    let idx = 0;
    for (;;) {
      const line = SCRIPT[idx % SCRIPT.length];
      // detect
      dot.classList.add('wait'); badge.textContent = 'Reading chat…';
      track(body.lastElementChild, 'SCAN ▸ INCOMING');
      await sleep(1100);
      dot.classList.remove('wait'); badge.textContent = '✨ Auto: Italian';
      track(body.lastElementChild, 'LANG ▸ IT · ITALIAN');
      await sleep(1300);
      track(document.getElementById('demoInput'), 'INPUT ▸ EN');
      // type
      text.textContent = '';
      for (const ch of line.en) {
        text.textContent += ch;
        await sleep(38 + Math.random() * 50);
      }
      track(document.getElementById('demoInput'), 'PAUSE ▸ 1.0s');
      await sleep(1000);
      // select + translate
      text.classList.add('sel');
      pill.classList.remove('done'); pillText.textContent = 'Translating to Italian…'; pill.hidden = false;
      track(text, 'TRANSLATE ▸ EN → IT');
      await sleep(900);
      await scramble(line.en, line.it, 650);
      text.classList.remove('sel');
      pill.classList.add('done'); pillText.textContent = 'Translated · Enter to send';
      track(text, 'READY ▸ IT');
      await sleep(1600);
      // send
      pill.hidden = true;
      tracker.classList.remove('on');
      addMsg('out', line.it);
      text.textContent = '';
      await sleep(1400);
      addMsg('in', idx % 2 === 0 ? 'Sì! Venerdì alle 20 va benissimo 😄' : 'Via Roma 12. A venerdì!');
      await sleep(900);
      idx++;
    }
  }
  // start when the stage is visible
  const so = new IntersectionObserver((e) => { if (e[0].isIntersecting) { so.disconnect(); run(); } });
  so.observe(stage);
})();
