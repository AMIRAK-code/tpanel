/* TPanel — Live Chat Playground (demo page logic). */
(function () {
  'use strict';
  const L = window.TPanel.Languages;

  const POOLS = {
    it: ['Ciao! Come stai oggi?', 'Sei libero stasera per andare a cena insieme?', 'Perfetto, ci vediamo alle otto davanti al ristorante.', 'Hai visto il messaggio di Luca? Dice che arriva un po\u2019 più tardi.', 'Grazie mille, sei sempre gentilissimo!'],
    es: ['¡Hola! ¿Cómo va todo?', '¿Podemos revisar el diseño esta tarde?', 'Me encanta la nueva versión, está muy bien hecha.', '¿Te parece bien si hacemos una llamada mañana por la mañana?', 'Gracias por tu ayuda, de verdad.'],
    ja: ['こんにちは！元気ですか？', '今日のミーティングは何時からですか？', '資料を送ってくれてありがとうございます。', '明日の予定はどうですか？', 'わかりました、よろしくお願いします。'],
    fr: ['Bonjour ! Merci de nous avoir contactés.', "Comment puis-je vous aider aujourd'hui ?", 'Pouvez-vous me donner votre numéro de commande, s\u2019il vous plaît ?', 'Je vérifie cela tout de suite.', 'Votre colis sera livré demain matin.'],
    de: ['Hallo! Wie geht es dir?', 'Hast du heute Abend schon etwas vor?', 'Danke für die schnelle Antwort!', 'Wollen wir uns morgen um zehn Uhr treffen?'],
    pt: ['Olá! Tudo bem com você?', 'Você pode me enviar o arquivo hoje?', 'Muito obrigado pela ajuda!', 'Vamos marcar uma reunião amanhã?'],
    ar: ['مرحبا! كيف حالك اليوم؟', 'هل أنت متفرغ هذا المساء؟', 'شكرا جزيلا على مساعدتك!'],
    ko: ['안녕하세요! 잘 지내세요?', '오늘 저녁에 시간 있어요?', '도와주셔서 감사합니다!'],
    ru: ['Привет! Как дела?', 'Ты свободен сегодня вечером?', 'Спасибо большое за помощь!'],
    'zh-CN': ['你好！最近怎么样？', '今天晚上你有空吗？', '非常感谢你的帮助！']
  };

  const CONTACTS = [
    { id: 'marco', name: 'Marco Rossi', lang: 'it', color: '#16a34a', input: 'contenteditable', kind: 'Rich chatbox (contenteditable, like WhatsApp/Discord)' },
    { id: 'sofia', name: 'Sofía Martín', lang: 'es', color: '#db2777', input: 'textarea', kind: 'Textarea chatbox' },
    { id: 'kenji', name: 'Kenji Sato', lang: 'ja', color: '#ea580c', input: 'contenteditable', kind: 'Rich chatbox (contenteditable)' },
    { id: 'camille', name: 'Camille Laurent', lang: 'fr', color: '#2563eb', input: 'input', kind: 'Live support box (<input type="text">)' }
  ];

  const threads = {};
  CONTACTS.forEach((c) => {
    threads[c.id] = { lang: c.lang, poolIdx: 2, messages: [
      { dir: 'in', text: POOLS[c.lang][0], time: '10:41' },
      { dir: 'in', text: POOLS[c.lang][1], time: '10:42' }
    ] };
  });

  let current = CONTACTS[0];
  const $ = (id) => document.getElementById(id);

  function now() {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }

  function renderContacts() {
    const ul = $('contacts');
    ul.textContent = '';
    CONTACTS.forEach((c) => {
      const t = threads[c.id];
      const last = t.messages[t.messages.length - 1];
      const li = document.createElement('li');
      li.className = 'contact' + (c.id === current.id ? ' active' : '');
      li.innerHTML = `<div class="avatar" style="background:${c.color}"></div><div class="meta"><div class="name"></div><div class="preview"></div></div><span class="flag"></span>`;
      li.querySelector('.avatar').textContent = c.name[0];
      li.querySelector('.name').textContent = c.name;
      li.querySelector('.preview').textContent = last ? last.text : '';
      li.querySelector('.flag').textContent = L.getShortBadge(t.lang);
      li.addEventListener('click', () => select(c));
      ul.appendChild(li);
    });
  }

  function renderMessages() {
    const box = $('messages');
    box.textContent = '';
    const day = document.createElement('div');
    day.className = 'day';
    day.textContent = 'Today';
    box.appendChild(day);
    threads[current.id].messages.forEach((m) => {
      const div = document.createElement('div');
      div.className = `msg ${m.dir}`;
      const text = document.createElement('span');
      text.className = 'text';
      text.textContent = m.text;
      text.setAttribute('data-chat-role', m.dir === 'in' ? 'incoming' : 'outgoing');
      text.dir = 'auto';
      div.appendChild(text);
      if (m.orig) {
        const o = document.createElement('span');
        o.className = 'orig';
        o.textContent = `you typed: ${m.orig}`;
        div.appendChild(o);
      }
      const time = document.createElement('span');
      time.className = 'time';
      time.textContent = m.time + (m.dir === 'out' ? ' ✓✓' : '');
      div.appendChild(time);
      box.appendChild(div);
    });
    box.scrollTop = box.scrollHeight;
  }

  function renderHeader() {
    const t = threads[current.id];
    $('hdrAvatar').style.background = current.color;
    $('hdrAvatar').textContent = current.name[0];
    $('hdrName').textContent = current.name;
    $('hdrMeta').textContent = `writes in ${L.getLanguageName(t.lang)} · ${current.kind}`;
    $('partnerLang').value = t.lang;
  }

  let lastTyped = '';
  function renderComposer() {
    const wrap = $('composer');
    wrap.textContent = '';
    let box;
    const placeholder = `Message ${current.name.split(' ')[0]} in English — it will be translated to their language…`;
    if (current.input === 'contenteditable') {
      box = document.createElement('div');
      box.contentEditable = 'true';
      box.setAttribute('role', 'textbox');
      box.setAttribute('aria-label', 'Type a message');
      box.dataset.placeholder = placeholder;
    } else if (current.input === 'textarea') {
      box = document.createElement('textarea');
      box.rows = 1;
      box.placeholder = placeholder;
    } else {
      box = document.createElement('input');
      box.type = 'text';
      box.placeholder = placeholder;
    }
    box.className = 'box';
    box.id = 'composerBox';
    box.spellcheck = true;
    const send = document.createElement('button');
    send.className = 'send';
    send.title = 'Send (Enter)';
    send.textContent = '➤';
    wrap.appendChild(box);
    wrap.appendChild(send);

    const getVal = () => (box.isContentEditable ? box.innerText.replace(/\n$/, '') : box.value);
    const clear = () => {
      if (box.isContentEditable) box.textContent = '';
      else box.value = '';
    };
    box.addEventListener('input', (e) => {
      if (e.isTrusted && !box.__tpanelApplying) lastTyped = getVal();
    });
    const doSend = () => {
      const text = getVal().trim();
      if (!text) return;
      const orig = lastTyped.trim() && lastTyped.trim() !== text ? lastTyped.trim() : '';
      threads[current.id].messages.push({ dir: 'out', text, orig, time: now() });
      lastTyped = '';
      clear();
      renderMessages();
      renderContacts();
      box.focus();
      scheduleReply();
    };
    box.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        doSend();
      }
    });
    send.addEventListener('click', doSend);
    setTimeout(() => box.focus(), 50);
  }

  let replyTimer = null;
  function scheduleReply() {
    clearTimeout(replyTimer);
    replyTimer = setTimeout(addIncoming, 2200);
  }

  function addIncoming() {
    const t = threads[current.id];
    const pool = POOLS[t.lang] || POOLS.it;
    const text = pool[t.poolIdx % pool.length];
    t.poolIdx++;
    t.messages.push({ dir: 'in', text, time: now() });
    renderMessages();
    renderContacts();
    if (window.TPanel && window.TPanel.App) window.TPanel.App.scan();
  }

  function select(c) {
    current = c;
    renderContacts();
    renderHeader();
    renderMessages();
    renderComposer();
    if (window.TPanel && window.TPanel.App) window.TPanel.App.scan();
  }

  function init() {
    const sel = $('partnerLang');
    Object.keys(POOLS).forEach((code) => sel.add(new Option(L.getLanguageName(code), code)));
    sel.addEventListener('change', () => {
      const t = threads[current.id];
      t.lang = sel.value;
      t.poolIdx = 0;
      addIncoming();
      renderHeader();
    });
    $('simulate').addEventListener('click', addIncoming);
    select(CONTACTS[0]);
  }

  init();
})();
