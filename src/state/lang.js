/**
 * Which language this install speaks (D16b).
 *
 * ENGLISH IS THE DEFAULT since 2026-12-13 (Tarek: «Make it start in English,
 * please» — his father, the app's main reader, wants English only). It used to
 * be Arabic, by law (CLAUDE.md #6, now overridden for the default only). An
 * install that has never been told otherwise speaks English, including one
 * whose storage was wiped. Arabic stays one tap away and is remembered.
 *
 * Checked before the flip: Tarek's own phone already reads English — every one
 * of its 57 daily usage logs (18 Oct – 12 Dec 2026) says lang "en", which under
 * the old Arabic default can only be a SAVED choice, so the flip cannot move it.
 * A phone that saved «ar» keeps Arabic.
 *
 * WHY A RELOAD ON SWITCH, and not a React context.
 *
 * `S` is a module-level import in eight files. Threading a context through all
 * of them would touch every string reference in the app and put the 638
 * assertions that read `S` statically at risk — a large diff for a setting one
 * person changes roughly once. A reload re-imports the chosen locale, costs
 * about a second from the service worker's cache, and cannot leave half the
 * screen in the old language. The switch is a Settings action, not a hot path;
 * the 5-second capture law is untouched by it.
 */
const KEY = 'masareef.lang';

/** The only two values this ever holds. Anything else reads as the default. */
export const LANGS = ['ar', 'en'];
export const DEFAULT_LANG = 'en';

export function getLang(storage) {
  let v = null;
  try {
    const store = storage || (typeof localStorage === 'undefined' ? null : localStorage);
    v = store && store.getItem(KEY);
  } catch { /* private mode or a full quota: no saved choice, so the default */ }
  if (LANGS.indexOf(v) !== -1) return v;
  // The suites' seam (scripts/pin-arabic.mjs): with NO saved choice they read the Arabic
  // screens on purpose. Never set in the app; ignored when a storage is passed in.
  // `import.meta.env.PROD` is true only in a Vite build, so the shipped bundle drops this line.
  if (!import.meta.env?.PROD && !storage && typeof globalThis !== 'undefined'
    && LANGS.indexOf(globalThis.__MASAREEF_TEST_LANG__) !== -1) return globalThis.__MASAREEF_TEST_LANG__;
  return DEFAULT_LANG;
}

export function setLang(lang, storage) {
  const next = LANGS.indexOf(lang) === -1 ? DEFAULT_LANG : lang;
  try {
    const store = storage || (typeof localStorage === 'undefined' ? null : localStorage);
    if (store) store.setItem(KEY, next);
  } catch { /* the switch simply will not persist; nothing else breaks */ }
  return next;
}

export const otherLang = (lang) => (lang === 'en' ? 'ar' : 'en');

/**
 * Applied to <html> at boot, so the direction is set before first paint rather
 * than flipping under him. index.html ships `dir="ltr" lang="en"` — the default
 * — and this only ever has to change it for an install that chose Arabic.
 */
export function applyDocumentLang(locale, doc) {
  const d = doc || (typeof document === 'undefined' ? null : document);
  if (!d || !d.documentElement) return;
  d.documentElement.setAttribute('dir', locale.dir);
  d.documentElement.setAttribute('lang', locale.lang);
}
