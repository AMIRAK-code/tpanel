/* TPanel — fast offline language detection tuned for short chat messages. */
(function (root) {
  'use strict';
  const TPanel = (root.TPanel = root.TPanel || {});
  const Languages = TPanel.Languages || (typeof require === 'function' ? require('./languages.js') : null);
  const norm = (c) => (Languages ? Languages.normalizeLangCode(c) : c);

  // ---------------------------------------------------------------------------
  // Latin-script language profiles: word lists in three weight tiers.
  // ---------------------------------------------------------------------------
  const PROFILES = {
    en: {
      strong: "the you are that with have this what hello thanks thank please i'm don't it's i'll you're can't won't didn't doesn't isn't we're they're let's tonight would should could",
      normal: 'and for how hey hi is my your will can be was not do yes just so but we they about from there of to see today tomorrow free good great sure know want going doing meet time later sorry really all me if our get been were when where why which who some any much many very also only well right yeah nice cool love work send call think dinner morning night',
      weak: 'i a in it at an on or no come'
    },
    it: {
      strong: "ciao grazie stasera buongiorno buonasera perché anch'io prego allora adesso piacere insieme vuoi possiamo sei siamo sono molto anche questo questa gli della delle nella cosa domani oggi",
      normal: "non che per una uno stai come il lo le di del dei ho hai ha mi ti ci ma bene cena andare fare tutto dove quando io tu lui lei noi voi loro scusa ora ancora libero nel alla al va mio mia tuo tua niente sempre qui così",
      weak: 'e è la a si con da in no'
    },
    es: {
      strong: 'hola qué está estás gracias cómo también mañana amigo podemos puedes quiero vamos dónde cuándo usted tengo tienes porque buenos buenas días muy pero eso esto revisar diseño',
      normal: 'que para como los las del el es un una por sí yo tú mi te se lo le nos todo bien hoy tarde noche ahora hacer esta este son somos hay ya más cuando donde nada siempre aquí así',
      weak: 'y de la en con no a'
    },
    fr: {
      strong: "bonjour salut merci c'est vous avec pour dans aujourd'hui pourquoi comment très suis êtes j'ai puis-je ça votre notre aider oui qu'il n'est d'accord bonsoir",
      normal: 'est pas que le les des du et un une je tu il elle nous ils ne on ce qui mais non bien demain quoi où sont avoir faire au aux sur mon ton ma ta rien toujours ici beaucoup',
      weak: 'de la a en'
    },
    de: {
      strong: 'und ich nicht ist für auf hallo danke bitte heute morgen auch aber sind bin bist haben habe hast können noch schon sehr doch geht dir mir mich dich warum wir',
      normal: 'sie mit der die das ein eine du ihr es zu den dem von wie was wo ja nein gut oder kann mal nur dann wann hier jetzt gerne',
      weak: 'in so an'
    },
    pt: {
      strong: 'olá não você vocês obrigado obrigada muito amanhã também agora tenho isso isto vamos boa bom meu minha tudo oi está estou',
      normal: 'para com os as do da dos das é um uma no na que eu ele ela nós mas sim bem hoje como onde quando porque fazer tem esta este dia noite nada sempre aqui',
      weak: 'o a de e em'
    },
    nl: {
      strong: 'het niet ik jij hallo hoi bedankt dank goed ook maar nog wel heb hebt jullie vandaag alsjeblieft graag een',
      normal: 'de en van je is dat die wat hoe met op voor zijn ben kan kunnen wij we morgen',
      weak: 'in'
    },
    pl: {
      strong: 'się że cześć dzień dobry dziękuję proszę bardzo jestem jesteś możemy dzisiaj jutro gdzie kiedy czy',
      normal: 'nie jest jak co tak ale ja ty mnie',
      weak: 'i to na w z do mi'
    },
    tr: {
      strong: 'için merhaba nasılsın evet hayır teşekkür teşekkürler çok iyi bugün yarın nerede şimdi değil',
      normal: 've bir bu ne ben sen var yok mı ama gibi',
      weak: 'de da mi'
    },
    sv: {
      strong: 'och jag inte hej tack bra imorgon idag också vad hur',
      normal: 'det att är ett du vi med på för som har kan men',
      weak: 'en så'
    },
    ro: {
      strong: 'și este să în bună mulțumesc foarte mâine unde când sunt ești',
      normal: 'nu cu pe ce eu ea noi bine azi',
      weak: 'la de da el tu'
    },
    id: {
      strong: 'yang tidak saya kamu anda dengan untuk selamat terima kasih bisa sudah belum akan juga mau bagaimana kabar',
      normal: 'dan di ini itu apa ada ke dari hari',
      weak: ''
    },
    vi: {
      strong: 'không tôi bạn của được này chào cảm ơn',
      normal: 'là có và',
      weak: ''
    },
    cs: {
      strong: 'děkuji prosím dobrý ahoj dnes zítra jsem jsi velmi',
      normal: 'je se že jak co ano ale já my vy kde kdy den',
      weak: 'a na to v s z do ne ty'
    }
  };

  const TIER_WEIGHTS = { strong: 2.2, normal: 1, weak: 0.35 };
  const WORD_TABLE = {}; // word -> [{lang, w}]
  Object.keys(PROFILES).forEach((lang) => {
    Object.keys(TIER_WEIGHTS).forEach((tier) => {
      const list = (PROFILES[lang][tier] || '').split(/\s+/).filter(Boolean);
      list.forEach((word) => {
        (WORD_TABLE[word] = WORD_TABLE[word] || []).push({ lang, w: TIER_WEIGHTS[tier] });
      });
    });
  });
  // "come" is a common English verb too, but much more frequent in Italian chat.
  // (Already: it normal, en weak.)

  const CHAR_FEATURES = [
    { re: /ñ/g, w: { es: 2.2 } },
    { re: /[¿¡]/g, w: { es: 3 } },
    { re: /ß/g, w: { de: 3 } },
    { re: /[ãõ]/g, w: { pt: 2.5 } },
    { re: /[łąęśźżń]/g, w: { pl: 2.5 } },
    { re: /[ğış]/g, w: { tr: 2.5 } },
    { re: /[șțşţă]/g, w: { ro: 2.5 } },
    { re: /[řůě]/g, w: { cs: 2.5 } },
    { re: /[čšž]/g, w: { cs: 1, pl: 0.3 } },
    { re: /å/g, w: { sv: 2.2 } },
    { re: /œ/g, w: { fr: 2.5 } },
    { re: /ç/g, w: { fr: 1, pt: 1, tr: 0.5 } },
    { re: /[êâô]/g, w: { fr: 1, pt: 0.7 } },
    { re: /[îûëïÿ]/g, w: { fr: 1.2 } },
    { re: /ò/g, w: { it: 1.8 } },
    { re: /ì/g, w: { it: 2 } },
    { re: /ù/g, w: { it: 1.2, fr: 0.6 } },
    { re: /è/g, w: { it: 1, fr: 1 } },
    { re: /à/g, w: { it: 0.8, fr: 0.8, pt: 0.4 } },
    { re: /[áíóú]/g, w: { es: 0.8, pt: 0.7, cs: 0.3 } },
    { re: /é/g, w: { fr: 0.8, es: 0.5, pt: 0.5 } },
    { re: /ä/g, w: { de: 1.2, sv: 1 } },
    { re: /ö/g, w: { de: 1, sv: 1, tr: 0.6 } },
    { re: /ü/g, w: { de: 1.3, tr: 0.8 } },
    { re: /[ạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹđơư]/g, w: { vi: 3 } }
  ];

  const SUFFIXES = [
    { re: /zion[ei]$/, w: { it: 2 } },
    { re: /ción$|ciones$/, w: { es: 2.5 } },
    { re: /ção$|ções$|ões$/, w: { pt: 2.5 } },
    { re: /(eux|aux|eaux)$/, w: { fr: 1 } },
    { re: /(ung|heit|keit|lich|chen)$/, w: { de: 1.4 } },
    { re: /ing$/, w: { en: 0.9 } },
    { re: /(etto|etta|ino|ina|issimo)$/, w: { it: 0.6 } },
    { re: /(ado|ada|idos|amos)$/, w: { es: 0.4, pt: 0.3 } },
    { re: /^sch/, w: { de: 0.6 } }
  ];

  // ---------------------------------------------------------------------------
  // Non-Latin script detection.
  // ---------------------------------------------------------------------------
  const SCRIPT_RANGES = [
    { key: 'kana', re: /[\u3040-\u30ff\u31f0-\u31ff]/g },
    { key: 'hangul', re: /[\uac00-\ud7af\u1100-\u11ff\u3130-\u318f]/g },
    { key: 'han', re: /[\u4e00-\u9fff\u3400-\u4dbf]/g },
    { key: 'arabic', re: /[\u0600-\u06ff\u0750-\u077f]/g },
    { key: 'cyrillic', re: /[\u0400-\u04ff]/g },
    { key: 'hebrew', re: /[\u0590-\u05ff]/g },
    { key: 'greek', re: /[\u0370-\u03ff]/g },
    { key: 'devanagari', re: /[\u0900-\u097f]/g },
    { key: 'bengali', re: /[\u0980-\u09ff]/g },
    { key: 'thai', re: /[\u0e00-\u0e7f]/g },
    { key: 'latin', re: /[a-zA-Z\u00c0-\u024f\u1e00-\u1eff]/g }
  ];
  const TRADITIONAL_HINT = /[們個這來說對時會學國還過點開關見麼為與後體機發現問題經濟電話謝]/g;
  const SIMPLIFIED_HINT = /[们个这来说对时会学国还过点开关见么为与后体机发现问题经济电话谢]/g;

  function countMatches(text, re) {
    re.lastIndex = 0;
    const m = text.match(re);
    return m ? m.length : 0;
  }

  function detectScript(text) {
    const counts = {};
    let total = 0;
    SCRIPT_RANGES.forEach((s) => {
      const n = countMatches(text, s.re);
      counts[s.key] = n;
      total += n;
    });
    if (!total) return null;
    const nonLatin = total - counts.latin;
    if (nonLatin / total < 0.3) return null; // mostly Latin

    if (counts.kana > 0) return { lang: 'ja', confidence: 0.97 };
    if (counts.hangul > 0 && counts.hangul >= counts.han) return { lang: 'ko', confidence: 0.97 };
    if (counts.han > 0 && counts.han >= nonLatin * 0.5) {
      const trad = countMatches(text, TRADITIONAL_HINT);
      const simp = countMatches(text, SIMPLIFIED_HINT);
      return { lang: trad > simp ? 'zh-TW' : 'zh-CN', confidence: 0.93 };
    }
    let best = null;
    let bestN = 0;
    ['arabic', 'cyrillic', 'hebrew', 'greek', 'devanagari', 'bengali', 'thai'].forEach((k) => {
      if (counts[k] > bestN) {
        bestN = counts[k];
        best = k;
      }
    });
    switch (best) {
      case 'arabic':
        if (/[ٹڈڑںےھ]/.test(text)) return { lang: 'ur', confidence: 0.9 };
        if (/[پچژگ]|ی/.test(text) && !/[ةى]/.test(text)) return { lang: 'fa', confidence: 0.88 };
        return { lang: 'ar', confidence: 0.95 };
      case 'cyrillic':
        if (/[іїєґ]/i.test(text)) return { lang: 'uk', confidence: 0.93 };
        if (/[ђћџљњј]/i.test(text)) return { lang: 'sr', confidence: 0.9 };
        return { lang: 'ru', confidence: 0.92 };
      case 'hebrew': return { lang: 'he', confidence: 0.97 };
      case 'greek': return { lang: 'el', confidence: 0.97 };
      case 'devanagari': return { lang: 'hi', confidence: 0.95 };
      case 'bengali': return { lang: 'bn', confidence: 0.97 };
      case 'thai': return { lang: 'th', confidence: 0.98 };
      default: return null;
    }
  }

  // ---------------------------------------------------------------------------
  // Cleaning & tokenizing.
  // ---------------------------------------------------------------------------
  function cleanMessageForDetection(text) {
    if (!text) return '';
    let t = String(text);
    t = t.replace(/```[\s\S]*?```/g, ' ').replace(/`[^`]*`/g, ' ');
    t = t.replace(/\bhttps?:\/\/\S+|\bwww\.\S+/gi, ' ');
    t = t.replace(/\S+@\S+\.\S+/g, ' ');
    t = t.replace(/(^|\s)[@#][\w.-]+/g, ' ');
    t = t.replace(/\b\d{1,2}[:.]\d{2}(\s?[ap]\.?m\.?)?\b/gi, ' ');
    t = t.replace(/[’`´]/g, "'");
    // keep letters (any script), marks, apostrophes, hyphen and Spanish ¿¡
    t = t.replace(/[^\p{L}\p{M}'\-¿¡\s]/gu, ' ');
    t = t.replace(/\s+/g, ' ').trim();
    return t;
  }

  function tokenize(cleaned) {
    const m = cleaned.toLowerCase().match(/[\p{L}\p{M}]+(?:['-][\p{L}\p{M}]+)*/gu);
    return m || [];
  }

  const INTERJECTIONS = new Set(
    'ok okay okk k kk kkk lol lool lmao lmfao rofl haha hahaha hahahaha hehe hehehe hihi jaja jajaja jeje xd xdd wow woww hmm hmmm hm mm mmm ah ahh oh ohh uh um uhm omg brb ty thx np yay yey aha ehm eh mhm'.split(' ')
  );

  function isInterjection(text) {
    const tokens = tokenize(cleanMessageForDetection(text));
    if (!tokens.length) return true;
    return tokens.every((t) => INTERJECTIONS.has(t) || /^(ha|he|hi|ja|je|ah|xd)+h?$/.test(t));
  }

  // ---------------------------------------------------------------------------
  // Local detection.
  // ---------------------------------------------------------------------------
  function scoreLatin(cleaned) {
    const lower = cleaned.toLowerCase();
    const tokens = tokenize(cleaned);
    const scores = {};
    const add = (lang, w) => (scores[lang] = (scores[lang] || 0) + w);

    tokens.forEach((tok) => {
      const hits = WORD_TABLE[tok];
      if (hits) hits.forEach((h) => add(h.lang, h.w));
      if (tok.length >= 4) {
        SUFFIXES.forEach((s) => {
          if (s.re.test(tok)) Object.keys(s.w).forEach((l) => add(l, s.w[l]));
        });
      }
    });
    CHAR_FEATURES.forEach((f) => {
      const n = Math.min(3, countMatches(lower, f.re));
      if (n) Object.keys(f.w).forEach((l) => add(l, f.w[l] * n));
    });
    return { scores, tokenCount: tokens.length };
  }

  function detectLocal(text) {
    const cleaned = cleanMessageForDetection(text);
    if (!cleaned) return { lang: '', confidence: 0, scores: {} };
    const script = detectScript(cleaned);
    if (script) return Object.assign({ scores: { [script.lang]: 1 } }, script);

    const { scores } = scoreLatin(cleaned);
    const ranked = Object.keys(scores)
      .map((l) => [l, scores[l]])
      .sort((a, b) => b[1] - a[1]);
    if (!ranked.length || ranked[0][1] <= 0) return { lang: '', confidence: 0, scores };
    const top = ranked[0][1];
    const second = ranked[1] ? ranked[1][1] : 0;
    const share = top / (top + second);
    const evidence = Math.min(1, top / 3);
    const confidence = Math.max(0, Math.min(0.99, share * (0.4 + 0.6 * evidence)));
    return { lang: ranked[0][0], confidence: Number(confidence.toFixed(3)), scores };
  }

  /** Blend chrome.i18n.detectLanguage (if present) with local detection. */
  function detectWithBrowserAPI(text) {
    const local = detectLocal(text);
    const i18n = root.chrome && root.chrome.i18n && root.chrome.i18n.detectLanguage;
    if (!i18n || local.confidence >= 0.75) return Promise.resolve(Object.assign({ source: 'local' }, local));
    return new Promise((resolve) => {
      try {
        root.chrome.i18n.detectLanguage(String(text), (res) => {
          const best = res && res.languages && res.languages[0];
          if (best && res.isReliable && best.percentage >= 70 && cleanMessageForDetection(text).length >= 12) {
            const lang = norm(best.language);
            if (lang && lang !== 'und') {
              const agree = local.lang && local.lang === lang;
              return resolve({ lang, confidence: agree ? 0.95 : 0.8, source: 'browser' });
            }
          }
          resolve(Object.assign({ source: 'local' }, local));
        });
      } catch (_) {
        resolve(Object.assign({ source: 'local' }, local));
      }
    });
  }

  const DEFAULT_RECENCY = [1.0, 0.85, 0.7, 0.55, 0.4, 0.3];

  /**
   * messages: array of strings or { text, recencyWeight } in chronological order
   * (oldest first). The newest message receives the highest default weight.
   */
  function detectConversationLanguage(messages, options) {
    const opts = options || {};
    const detect = opts.detect || detectLocal;
    const list = (messages || [])
      .map((m) => (typeof m === 'string' ? { text: m } : m))
      .filter((m) => m && m.text && String(m.text).trim());
    const totals = {};
    let sampleText = '';
    let sampleLang = '';
    let used = 0;
    const n = list.length;
    for (let i = n - 1; i >= 0; i--) {
      const m = list[i];
      if (isInterjection(m.text)) continue;
      const idxFromNewest = n - 1 - i;
      const w = typeof m.recencyWeight === 'number'
        ? m.recencyWeight
        : DEFAULT_RECENCY[Math.min(idxFromNewest, DEFAULT_RECENCY.length - 1)];
      const det = detect(m.text);
      if (!det || !det.lang) continue;
      const lang = norm(det.lang);
      const contrib = w * Math.max(0.2, det.confidence || 0);
      totals[lang] = (totals[lang] || 0) + contrib;
      used++;
      if (!sampleText) {
        sampleText = String(m.text).trim().slice(0, 140);
        sampleLang = lang;
      }
    }
    const ranked = Object.keys(totals).sort((a, b) => totals[b] - totals[a]);
    if (!ranked.length) return { lang: '', confidence: 0, sampleText: '', messagesUsed: 0 };
    const sum = ranked.reduce((acc, l) => acc + totals[l], 0);
    const lang = ranked[0];
    const confidence = Math.min(0.99, (totals[lang] / sum) * Math.min(1, totals[lang] / 0.6));
    if (sampleLang !== lang) {
      for (let i = n - 1; i >= 0; i--) {
        const d = detect(list[i].text);
        if (d && norm(d.lang) === lang) {
          sampleText = String(list[i].text).trim().slice(0, 140);
          break;
        }
      }
    }
    return { lang, confidence: Number(confidence.toFixed(3)), sampleText, messagesUsed: used };
  }

  const api = {
    cleanMessageForDetection,
    tokenize,
    isInterjection,
    detectScript,
    detectLocal,
    detectWithBrowserAPI,
    detectConversationLanguage
  };
  TPanel.LangDetect = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
