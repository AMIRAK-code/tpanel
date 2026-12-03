/* TPanel — language catalog & helpers (classic script + CommonJS). */
(function (root) {
  'use strict';
  const TPanel = (root.TPanel = root.TPanel || {});

  const LANGUAGES = [
    { code: 'en', name: 'English', native: 'English' },
    { code: 'it', name: 'Italian', native: 'Italiano' },
    { code: 'es', name: 'Spanish', native: 'Español' },
    { code: 'fr', name: 'French', native: 'Français' },
    { code: 'de', name: 'German', native: 'Deutsch' },
    { code: 'pt', name: 'Portuguese', native: 'Português' },
    { code: 'nl', name: 'Dutch', native: 'Nederlands' },
    { code: 'pl', name: 'Polish', native: 'Polski' },
    { code: 'ru', name: 'Russian', native: 'Русский' },
    { code: 'uk', name: 'Ukrainian', native: 'Українська' },
    { code: 'ar', name: 'Arabic', native: 'العربية', rtl: true },
    { code: 'he', name: 'Hebrew', native: 'עברית', rtl: true },
    { code: 'fa', name: 'Persian', native: 'فارسی', rtl: true },
    { code: 'ur', name: 'Urdu', native: 'اردو', rtl: true },
    { code: 'tr', name: 'Turkish', native: 'Türkçe' },
    { code: 'hi', name: 'Hindi', native: 'हिन्दी' },
    { code: 'bn', name: 'Bengali', native: 'বাংলা' },
    { code: 'zh-CN', name: 'Chinese (Simplified)', native: '简体中文' },
    { code: 'zh-TW', name: 'Chinese (Traditional)', native: '繁體中文' },
    { code: 'ja', name: 'Japanese', native: '日本語' },
    { code: 'ko', name: 'Korean', native: '한국어' },
    { code: 'vi', name: 'Vietnamese', native: 'Tiếng Việt' },
    { code: 'th', name: 'Thai', native: 'ไทย' },
    { code: 'id', name: 'Indonesian', native: 'Bahasa Indonesia' },
    { code: 'ms', name: 'Malay', native: 'Bahasa Melayu' },
    { code: 'tl', name: 'Filipino', native: 'Filipino' },
    { code: 'sv', name: 'Swedish', native: 'Svenska' },
    { code: 'no', name: 'Norwegian', native: 'Norsk' },
    { code: 'da', name: 'Danish', native: 'Dansk' },
    { code: 'fi', name: 'Finnish', native: 'Suomi' },
    { code: 'cs', name: 'Czech', native: 'Čeština' },
    { code: 'ro', name: 'Romanian', native: 'Română' },
    { code: 'hu', name: 'Hungarian', native: 'Magyar' },
    { code: 'el', name: 'Greek', native: 'Ελληνικά' },
    { code: 'bg', name: 'Bulgarian', native: 'Български' },
    { code: 'sr', name: 'Serbian', native: 'Српски' },
    { code: 'hr', name: 'Croatian', native: 'Hrvatski' },
    { code: 'sk', name: 'Slovak', native: 'Slovenčina' },
    { code: 'ca', name: 'Catalan', native: 'Català' },
    { code: 'et', name: 'Estonian', native: 'Eesti' },
    { code: 'lv', name: 'Latvian', native: 'Latviešu' },
    { code: 'lt', name: 'Lithuanian', native: 'Lietuvių' },
    { code: 'sl', name: 'Slovenian', native: 'Slovenščina' },
    { code: 'sw', name: 'Swahili', native: 'Kiswahili' },
    { code: 'af', name: 'Afrikaans', native: 'Afrikaans' }
  ];

  const BY_CODE = {};
  LANGUAGES.forEach((l) => (BY_CODE[l.code] = l));

  const ALIASES = {
    iw: 'he', ji: 'yi', in: 'id', jw: 'jv', nb: 'no', nn: 'no',
    zh: 'zh-CN', 'zh-hans': 'zh-CN', 'zh-cn': 'zh-CN', 'zh-sg': 'zh-CN',
    'zh-hant': 'zh-TW', 'zh-tw': 'zh-TW', 'zh-hk': 'zh-TW', 'zh-mo': 'zh-TW',
    fil: 'tl'
  };

  function normalizeLangCode(code) {
    if (!code || typeof code !== 'string') return '';
    let c = code.trim().replace(/_/g, '-');
    if (!c || c === 'und' || c === 'auto') return c === 'auto' ? 'auto' : '';
    const lower = c.toLowerCase();
    if (ALIASES[lower]) return ALIASES[lower];
    if (lower.startsWith('zh-hant')) return 'zh-TW';
    if (lower.startsWith('zh-hans')) return 'zh-CN';
    const base = lower.split('-')[0];
    if (ALIASES[base]) return ALIASES[base];
    return base;
  }

  function areSameLanguage(a, b) {
    const na = normalizeLangCode(a);
    const nb = normalizeLangCode(b);
    if (!na || !nb) return false;
    if (na === nb) return true;
    // Treat Chinese variants as different targets, but Norwegian variants etc. are already merged.
    return false;
  }

  function getLanguageName(code) {
    const n = normalizeLangCode(code);
    if (n === 'auto') return 'Auto-Detect';
    return (BY_CODE[n] && BY_CODE[n].name) || (n ? n.toUpperCase() : 'Unknown');
  }

  function getShortBadge(code) {
    const n = normalizeLangCode(code);
    if (!n) return '';
    if (n === 'zh-CN') return 'ZH';
    if (n === 'zh-TW') return 'ZHT';
    return n.slice(0, 3).toUpperCase();
  }

  function isRTL(code) {
    const n = normalizeLangCode(code);
    return Boolean(BY_CODE[n] && BY_CODE[n].rtl);
  }

  const api = { LANGUAGES, normalizeLangCode, areSameLanguage, getLanguageName, getShortBadge, isRTL };
  TPanel.Languages = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
