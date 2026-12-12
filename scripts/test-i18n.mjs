#!/usr/bin/env node
/**
 * The two locales, and the rule that Arabic is the default.  `npm run check:i18n`
 *
 * THE FAILURE THIS FILE EXISTS FOR. A key added to one locale and forgotten in
 * the other renders `undefined` at whoever is reading — and it renders it
 * silently, in a language the person who added the key does not read. Nobody is
 * going to catch that by eye. So the two key sets are compared, by name, by
 * type, and by ARITY: `logUnpriced: (n) => …` in one file and
 * `logUnpriced: 'x'` in the other is a crash, not a typo, and an arity mismatch
 * prints "[object Object]" or drops the number entirely.
 *
 * And the default: ENGLISH since 2026-12-13 (it was Arabic by CLAUDE.md #6 until
 * Tarek's father asked for English). Every path a no-choice install can take —
 * unset storage, a cleared install, a garbage value, a storage that throws —
 * is asserted to land on English, and a saved Arabic choice to stay Arabic.
 */
import { AR_LOCALE } from '../src/i18n/strings.ar.js';
import { EN_LOCALE } from '../src/i18n/strings.en.js';
import { getLang, setLang, otherLang, applyDocumentLang, LANGS } from '../src/state/lang.js';
import { readFile } from 'node:fs/promises';

let pass = 0;
const failures = [];
const eq = (a, b, label) => {
  if (Object.is(a, b)) { pass++; return; }
  failures.push(`${label}\n      expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`);
};
const ok = (c, label) => eq(!!c, true, label);

const store = (v) => ({ get: () => v, getItem: () => v, setItem(_, x) { v = x; } });

// ——————————————————————— the key sets must be identical
const arKeys = Object.keys(AR_LOCALE.S).sort();
const enKeys = Object.keys(EN_LOCALE.S).sort();
ok(arKeys.length > 100, `the locale is substantial (${arKeys.length} keys) — a trivial one would make the parity check meaningless`);
for (const k of arKeys) {
  if (enKeys.indexOf(k) !== -1) { pass++; continue; }
  failures.push(`"${k}" exists in Arabic and NOT in English — it would render as undefined for an English reader`);
}
for (const k of enKeys) {
  if (arKeys.indexOf(k) !== -1) { pass++; continue; }
  failures.push(`"${k}" exists in English and NOT in Arabic — and Arabic is the language he actually reads`);
}

/**
 * ——————————————————————— SAME TYPE, SAME ARITY.
 *
 * A key that is a template function in one locale and a plain string in the
 * other does not fail loudly: `S.logUnpriced(3)` on a string throws, and
 * `${S.logUnpriced}` on a function prints its SOURCE CODE into the UI. Arity
 * matters for the same reason — `(prev, unit) => …` called as `(prev)` renders
 * "undefined" mid-sentence.
 */
for (const k of arKeys) {
  if (enKeys.indexOf(k) === -1) continue;
  const a = AR_LOCALE.S[k], e = EN_LOCALE.S[k];
  eq(typeof e, typeof a, `"${k}" is the same kind of value in both locales`);
  if (typeof a === 'function' && typeof e === 'function') {
    eq(e.length, a.length, `"${k}" takes the same number of arguments in both locales`);
  }
}

/**
 * ——————————————————————— EVERY TEMPLATE ACTUALLY PRODUCES A STRING.
 * Called with plausible arguments, in both locales — a template that throws or
 * returns undefined is a blank line on his screen.
 */
/**
 * ——— NO KEY DEFINED TWICE. In an object literal the LAST definition silently
 * wins, so a duplicate key is a working feature shadowed by an unrelated one —
 * `batchDone` was defined at line ~245 (three-count settled header) and again
 * at ~335 (one-count outbox toast), and the header rendered the toast's shape
 * while 2,931 assertions stayed green. The runtime object cannot show this
 * (the literal has already collapsed), so the SOURCE is what is checked.
 */
for (const [name, file] of [['ar', '../src/i18n/strings.ar.js'], ['en', '../src/i18n/strings.en.js']]) {
  const src = await readFile(new URL(file, import.meta.url), 'utf8');
  /**
   * Scoped to the `S` literal — the first version scanned the whole file and
   * promptly reddened on `May:` living in BOTH month-name helper maps, which is
   * two keys in two objects and no shadowing at all. A guard that cries wolf on
   * the first healthy file it meets is a guard that gets switched off; the S
   * literal's own closing `};` at column zero is the honest boundary.
   */
  // The literal is `export const AR = {` / `export const EN = {` — verified
  // against the files, not guessed (the first anchor was guessed, found
  // nothing, and the guard reported itself unable to scan, which is at least
  // the honest failure).
  const open = src.indexOf(`export const ${name.toUpperCase()} = {`);
  const close = src.indexOf('\n};', open);
  if (open === -1 || close === -1) { failures.push(`${name}: cannot locate the ${name.toUpperCase()} literal — the dup-key guard has nothing to scan`); continue; }
  const body = src.slice(open, close);
  const seenKeys = new Map();
  for (const m of body.matchAll(/^  ([A-Za-z_$][\w$]*):/gm)) {
    const k = m[1];
    if (seenKeys.has(k)) failures.push(`${name}.S.${k} is defined twice — the second silently shadows the first`);
    else { seenKeys.set(k, 1); pass++; }
  }
}

const ARGS = { 1: [1], 2: ['July', 'the month'] };

/**
 * ——— THE LOOKUPS THAT MAY HONESTLY ANSWER NOTHING.
 *
 * A TEMPLATE must always render — an `undefined` mid-sentence is a blank line on
 * his screen, which is what the loop below exists to prevent. A LOOKUP is a
 * different animal: `notExpenseReason` maps the server's `not_expense_reason`
 * enum (06 §6) to a sentence, and returns `null` for a value it does not name so
 * the caller falls back to the generic body. That null is the contract, not a
 * hole — a server predating the field, or a reason added later, must not produce
 * an empty paragraph.
 *
 * So these are exempted from "always renders" and given a STRICTER pair of
 * checks instead: every value the contract names must produce real words, and an
 * unknown value must produce exactly `null`, because the caller's fallback is
 * unreachable otherwise. Exempting without replacing would be a check switched
 * off; this is a check made sharper.
 */
const NULLABLE_LOOKUPS = {
  /**
   * The three tiers `findLookalikes` can produce. `null` for anything else, so
   * the card renders nothing rather than an empty label — a lookup with no
   * answer says nothing, exactly like `notExpenseReason`. One convention for
   * both; two would be the second quieter implementation this project keeps
   * paying for.
   */
  dupTier: {
    named: ['same', 'similar', 'different'],
    nulls: ['not_a_tier', undefined, null, ''],
  },
  notExpenseReason: {
    // 'other' is deliberately absent: the enum carries it, and it means "no
    // more specific reason", which is exactly when the generic body is right.
    named: ['balance_screen', 'pending_or_declined', 'incoming', 'menu_or_pricelist'],
    nulls: ['other', 'a_reason_invented_next_year', undefined, null, ''],
  },
  /**
   * The queue row's short form of the same enum (N1). Registered here rather
   * than exempted: the row label falls back to the generic «مش فاتورة» on null
   * exactly as the detail body falls back to its generic paragraph, so the null
   * is load-bearing in both and is checked in both.
   */
  jobNotExpense: {
    named: ['balance_screen', 'pending_or_declined', 'incoming', 'menu_or_pricelist'],
    nulls: ['other', 'a_reason_invented_next_year', undefined, null, ''],
  },
};
for (const [name, loc] of [['ar', AR_LOCALE], ['en', EN_LOCALE]]) {
  for (const k of Object.keys(loc.S)) {
    const v = loc.S[k];
    if (typeof v === 'string') { ok(v.length > 0, `${name}.${k} is not an empty string`); continue; }
    if (typeof v !== 'function') { failures.push(`${name}.${k} is neither a string nor a template`); continue; }
    const nullable = NULLABLE_LOOKUPS[k];
    if (nullable) {
      for (const value of nullable.named) {
        let s2; try { s2 = v(value); } catch { s2 = null; }
        ok(typeof s2 === 'string' && s2.length > 0 && !s2.includes('undefined'),
          `${name}.${k}('${value}') says something true in words`);
      }
      for (const value of nullable.nulls) {
        let s2; try { s2 = v(value); } catch { s2 = 'THREW'; }
        ok(s2 === null,
          `${name}.${k}(${JSON.stringify(value)}) is null, so the caller's fallback is reachable`);
      }
      continue;
    }
    let out;
    try { out = v(...(ARGS[v.length] || [1])); } catch (err) { out = null; }
    ok(typeof out === 'string' && out.length > 0 && !out.includes('undefined'),
      `${name}.${k}(…) renders a real string`);
  }
}

/**
 * ——————————————————————— NO ARABIC LEFT IN THE ENGLISH.
 * The way a translation goes half-done is a copy-paste that never got replaced,
 * and it is invisible to anyone reviewing in the other language.
 * (`switchTo` is exempt by design — the toggle is always labelled in the
 * language it switches TO, so the English locale's label is Arabic on purpose.)
 */
const ARABIC = /[؀-ۿ]/;
for (const k of enKeys) {
  const v = EN_LOCALE.S[k];
  const text = typeof v === 'function' ? v(...(ARGS[v.length] || [1])) : v;
  ok(!ARABIC.test(String(text)), `en.${k} carries no untranslated Arabic`);
}
ok(ARABIC.test(EN_LOCALE.switchTo), 'except the toggle label, which is Arabic ON PURPOSE in the English locale');
ok(!ARABIC.test(AR_LOCALE.switchTo), 'and English in the Arabic one — it always names where you are going');

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * WHERE THE TOGGLE LIVES (finding S8 — mount RE-CUT by S1, never deleted).
 *
 * The journey: header (D16b) → footer (S8: the second most prominent control
 * on every screen, for a setting Dad changes exactly zero times) → the
 * Settings sheet behind the header's cog (S1, Owner ruling 2026-08-27).
 *
 * The REQUIREMENT is unchanged and is still what this block asserts: out of
 * the header, and reachable from every tab (SetupView only renders when there
 * are NO stored credentials, so its own toggle covers setup alone). What
 * changed is the position that satisfies it: the toggle lives in the sheet,
 * and the WAY IN — the cog — is the thing that must ride every screen.
 */
{
  const app = await readFile(new URL('../src/App.jsx', import.meta.url), 'utf8');
  let sheet = '';
  try { sheet = await readFile(new URL('../src/views/SettingsSheet.jsx', import.meta.url), 'utf8'); } catch { /* absent reads as '': the asserts below name it */ }
  const header = app.slice(app.indexOf('<header'), app.indexOf('</header>'));
  ok(header.length > 0, 'the header is findable in the source');
  ok(!/<LangToggle/.test(header), 'the language switch is NOT in the header any more');
  ok(/<LangToggle/.test(sheet), 'it lives in the Settings sheet now (S1) — behind the cog, not on every screen\'s footer');
  ok(!/<LangToggle|<CurrencyToggle/.test(app), 'and the shell mounts no stray toggle of its own — the declutter is real');
  /**
   * The WAY IN rides the header, which renders on every tab — and is NOT
   * behind a tab test: `{tab === 'summary' && <SettingsCog/>}` would satisfy
   * the line above and strand him on the Inbox with no way to switch.
   */
  ok(/<SettingsCog/.test(header) && !/tab === '[a-z]+' &&\s*<SettingsCog/.test(app),
    'the cog is in the header and not gated on one tab — that would strand him wherever he happens to be');
}

// ——————————————————————— the locale envelope
for (const [name, loc] of [['ar', AR_LOCALE], ['en', EN_LOCALE]]) {
  eq(loc.WEEK_DAYS.length, 7, `${name}: seven weekday labels`);
  eq(loc.MONTH_LABELS.length, 12, `${name}: twelve month labels`);
  ok(typeof loc.CAPTAIN_INITIALS === 'string' && loc.CAPTAIN_INITIALS.length > 0, `${name}: the captain has initials`);
  eq(typeof loc.monthName, 'function', `${name}: month names are looked up`);
  eq(typeof loc.monthByTab, 'function', `${name}: and so are tab names`);
  // Opaque in, readable out — and an unrecognised tab renders as ITSELF.
  eq(loc.monthByTab('Q1'), 'Q1', `${name}: an unrecognised tab renders as itself, never blank`);
  eq(loc.monthByTab(null), '', `${name}: and a missing one does not become "null"`);
  eq(loc.monthName(''), '', `${name}: an empty month name stays empty`);
}
eq(AR_LOCALE.dir, 'rtl', 'Arabic is right-to-left');
eq(EN_LOCALE.dir, 'ltr', 'English is left-to-right');
eq(AR_LOCALE.monthByTab('Jul'), 'يوليو', 'Jul reads as يوليو');
eq(EN_LOCALE.monthByTab('Jul'), 'July', 'and as July');
ok(AR_LOCALE.CAPTAIN_INITIALS !== EN_LOCALE.CAPTAIN_INITIALS, 'the initials are written in each language');

/**
 * ——————————————————————— ENGLISH IS THE DEFAULT (Tarek, 2026-12-13: «Make it start in
 * English, please»). It was Arabic, by law, until that day; every path that could hand
 * a no-choice install anything else is asserted here. A SAVED choice always wins, so a
 * phone that picked «عربي» keeps Arabic and Tarek's (saved English) does not move.
 */
eq(getLang(store(null)), 'en', 'an install that has never chosen speaks English');
eq(getLang(store(undefined)), 'en', 'and so does one whose storage was cleared');
eq(getLang(store('fr')), 'en', 'a value we do not recognise is the default, not a guess');
eq(getLang(store('')), 'en', 'an empty value is the default');
eq(getLang({ getItem() { throw new Error('denied'); } }), 'en',
  'and storage that throws is the default — private mode must not switch his language');
eq(getLang(store('en')), 'en', 'an install that chose English gets English');
eq(getLang(store('ar')), 'ar', 'an install that chose Arabic KEEPS Arabic — the flip moves only phones that never chose');
eq(LANGS.join(','), 'ar,en', 'there are exactly two languages');
ok(globalThis.__MASAREEF_TEST_LANG__ === 'ar' ? getLang(store(null)) === 'en' && getLang(store('en')) === 'en' : true,
  'the suites\' Arabic seam never overrides a passed-in storage (pin-arabic.mjs)');
{
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  ok(/<html dir="ltr" lang="en">/.test(html) && /<title>Masareef<\/title>/.test(html) && /apple-mobile-web-app-title" content="Masareef"/.test(html),
    'index.html ships the default before any script: left-to-right English, named Masareef — no Arabic flash on a fresh phone');
}

{
  const langSrc = await readFile(new URL('../src/state/lang.js', import.meta.url), 'utf8');
  ok(/if \(!import\.meta\.env\?\.PROD && !storage/.test(langSrc), 'the suites\' Arabic seam is compiled out of the shipped app (Vite sets PROD; verified absent from the bundle 2026-12-13)');
  const mainSrc = await readFile(new URL('../src/main.jsx', import.meta.url), 'utf8');
  ok(mainSrc.indexOf('applyDocumentLang({ dir: DIR, lang: getLang() })') !== -1 && mainSrc.indexOf('applyDocumentLang({ dir: DIR') < mainSrc.indexOf('loadLocale()'),
    'a phone that chose Arabic is turned right-to-left before anything renders — no mirrored first frame');
}
{
  const s = store(null);
  eq(setLang('ar', s), 'ar', 'choosing Arabic is honoured');
  eq(getLang(s), 'ar', 'and it persists');
  eq(setLang('klingon', s), 'en', 'choosing nonsense falls back to the default…');
  eq(getLang(s), 'en', '…and persists THAT, rather than leaving the old value');
}
eq(otherLang('ar'), 'en', 'the toggle offers English from Arabic');
eq(otherLang('en'), 'ar', 'and Arabic from English');

// ——————————————————————— the document is told, so direction is set before paint
{
  const el = { attrs: {}, setAttribute(k, v) { this.attrs[k] = v; } };
  applyDocumentLang(EN_LOCALE, { documentElement: el });
  eq(el.attrs.dir, 'ltr', 'English sets the document LTR');
  eq(el.attrs.lang, 'en', 'and names the language, for the screen reader');
  applyDocumentLang(AR_LOCALE, { documentElement: el });
  eq(el.attrs.dir, 'rtl', 'Arabic sets it back to RTL');
  eq(el.attrs.lang, 'ar', 'and says so');
  applyDocumentLang(AR_LOCALE, null);
  pass++;   // reaching here is the assertion: no document, no crash
}

// Design audit 2026-11-01 — a tab's name dropped into a sentence after «في» read as
// broken Arabic («افتح الصور في للمراجعة»). A tab name inside a sentence is quoted.
{
  const { AR } = await import('../src/i18n/strings.ar.js');
  const said = Object.entries(AR).flatMap(([k, v]) => (typeof v === 'function' ? [1, 2].map((n) => [k, String(v(n))]) : typeof v === 'string' ? [[k, v]] : []));
  const bad = said.filter(([, v]) => /في للمراجعة/.test(v)).map(([k]) => k);
  if (bad.length === 0) pass++; else failures.push(`«في للمراجعة» reads as broken Arabic — quote the tab name: ${[...new Set(bad)].join(', ')}`);
}

// Design audit 2026-11-01 — one icon language: the camera and the mic are line icons in
// the app, so their emoji (📷 🎙) may not sit in a button label or its spoken name.
{
  const { AR } = await import('../src/i18n/strings.ar.js');
  const { EN } = await import('../src/i18n/strings.en.js');
  const bad = [['ar', AR], ['en', EN]].flatMap(([l, o]) => Object.entries(o).filter(([, v]) => /[📷🎙]/u.test(typeof v === 'function' ? String(v(1)) : String(v))).map(([k]) => `${l}.${k}`));
  if (bad.length === 0) pass++; else failures.push(`📷/🎙 emoji in labels beside line icons: ${bad.join(', ')}`);
}

// Tarek, 2026-12-12 — «the name Masareef is not clicking with my dad». The app's name is
// a per-phone setting (state/appName.js): Dad's phone shows a name of his own, typed on the phone.
{
  const { getAppName, setAppName, withAppName, applyDocumentName, NAMED_KEYS } = await import('../src/state/appName.js');
  const mem = () => { const m = {}; return { getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: (k) => { delete m[k]; } }; };
  const st = mem();
  eq(getAppName(st), null, 'appName: a fresh phone has no custom name (the default shows)');
  eq(setAppName('  Captain Finances ', st), 'Captain Finances', 'appName: saving trims the name');
  eq(getAppName(st), 'Captain Finances', 'appName: the saved name reads back');
  eq(setAppName('   ', st), null, 'appName: a blank save clears it…');
  eq(getAppName(st), null, 'appName: …and the default name is back');
  eq(getAppName({ getItem() { throw new Error('x'); } }), null, 'appName: a storage that throws falls back to the default');
  const name = 'Captain Finances';
  const en = withAppName(EN_LOCALE.S, name);
  eq(en.appName, name, 'appName: English header name');
  eq(en.setupTitle, 'Set up Captain Finances', 'appName: English setup title');
  eq(en.coachTitle, 'Put Captain Finances on your home screen', 'appName: English install coach title');
  ok(NAMED_KEYS.every((k) => !String(en[k]).includes('Masareef')), 'appName: no screen that names the app says «Masareef» on Dad\'s phone');
  eq(en.tabBook, EN_LOCALE.S.tabBook, 'appName: every other string is untouched');
  const ar = withAppName(AR_LOCALE.S, name);
  eq(ar.appName, name, 'appName: Arabic header name too');
  eq(ar.inboxOldTitle(2), AR_LOCALE.S.inboxOldTitle(2), 'appName: «مصاريف» the ordinary word (expenses) is NOT rewritten');
  ok(withAppName(EN_LOCALE.S, null) === EN_LOCALE.S, 'appName: no custom name = the locale exactly as shipped');
  const meta = { v: 'مصاريف', setAttribute(_, x) { this.v = x; } };
  const doc = { title: 'مصاريف', querySelector: (q) => (q === 'meta[name="apple-mobile-web-app-title"]' ? meta : null) };
  applyDocumentName(name, doc);
  ok(doc.title === name && meta.v === name, 'appName: the tab title and the name iOS offers at «Add to Home Screen» follow it');
  const src = await readFile(new URL('../src/i18n/strings.js', import.meta.url), 'utf8');
  ok(/S = withAppName\(L\.S, getAppName\(\)\)/.test(src), 'appName: the locale is resolved WITH the phone\'s name, so every screen follows it');
  const sheet = await readFile(new URL('../src/views/SettingsSheet.jsx', import.meta.url), 'utf8');
  ok(/<AppNameRow \/>/.test(sheet), 'appName: Settings has the «App name» field');
  const setupSrc = await readFile(new URL('../src/views/SetupView.jsx', import.meta.url), 'utf8');
  ok(/<AppNameRow /.test(setupSrc) && !/SettingsSheet/.test(setupSrc.split('\n').filter((l) => l.startsWith('import')).join('\n')), 'appName: Setup has the field too (Safari, before «Add to Home Screen»), without pulling in the lazy Settings sheet');
  const main = await readFile(new URL('../src/main.jsx', import.meta.url), 'utf8');
  ok(/applyDocumentName\(S\.appName\)/.test(main), 'appName: boot applies the name to the page');
  ok(/const english = getLang\(\) === 'en';/.test(main), 'English only: the load-failure screen drops its Arabic line when English is chosen');
}

const report = failures.length
  ? `❌ ${failures.length} / ${pass + failures.length} i18n checks failed:\n  - ${failures.join('\n  - ')}`
  : `✅ all ${pass} i18n checks passed`;
console.log(report);
process.exit(failures.length ? 1 : 0);
