/**
 * THE NAME THIS INSTALL WEARS (Tarek, 2026-12-12: «the name Masareef is not
 * clicking with my dad»). Dad's phone shows a name of its own (typed there, never in this public repo);
 * Tarek's keeps «Masareef». Same build, one server each, so the name is a
 * per-phone setting, like the language — stored on the phone, empty = default.
 *
 * It is applied where the locale is resolved (i18n/strings.js), so every screen
 * that says the app's name (header on setup, «Set up …», the install coach)
 * follows it without touching those views. Changing it reloads, as the
 * language switch does.
 */
const KEY = 'masareef.appName';
export const APP_NAME_MAX = 40;

const store = (s) => s || (typeof localStorage === 'undefined' ? null : localStorage);

export function getAppName(storage) {
  try {
    const st = store(storage);
    const v = st && st.getItem(KEY);
    return typeof v === 'string' && v.trim() ? v.trim().slice(0, APP_NAME_MAX) : null;
  } catch { return null; }
}

/** Empty or blank clears it (back to the default name). Returns what is now stored. */
export function setAppName(name, storage) {
  const v = String(name == null ? '' : name).trim().slice(0, APP_NAME_MAX);
  try {
    const st = store(storage);
    if (st) { if (v) st.setItem(KEY, v); else st.removeItem(KEY); }
  } catch { /* will not persist; nothing else breaks */ }
  return v || null;
}

/**
 * The locale's strings with the custom name put in. Only the keys that name
 * the app are touched: in Arabic «مصاريف» is also the ordinary word for
 * "expenses", so a blanket replace would rewrite real sentences.
 */
export const NAMED_KEYS = ['appName', 'setupTitle', 'coachTitle'];
export function withAppName(S, name) {
  if (!name || name === S.appName) return S;
  const out = { ...S };
  for (const k of NAMED_KEYS) out[k] = String(S[k]).split(S.appName).join(name);
  return out;
}

/** Tab title, and the name iOS pre-fills at «Add to Home Screen». */
export function applyDocumentName(name, doc) {
  const d = doc || (typeof document === 'undefined' ? null : document);
  if (!d || !name) return;
  d.title = name;
  const meta = d.querySelector && d.querySelector('meta[name="apple-mobile-web-app-title"]');
  if (meta) meta.setAttribute('content', name);
}
