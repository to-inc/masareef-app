/**
 * THE SUITES READ THE ARABIC SCREENS, ON PURPOSE (2026-12-13).
 *
 * English became the app's default that day (state/lang.js). Most suites render
 * views in Node and compare them against the ARABIC locale — the harder one
 * (right-to-left, Arabic digits, Egyptian wording), and still one tap away on
 * every phone. Before the flip they got Arabic by default; now they ask for it.
 * check-suites.mjs preloads this (`node --import`) for every suite, so a phone
 * that chose «عربي» stays covered.
 *
 * A global flag rather than a localStorage stub, because several suites install,
 * replace or delete their own localStorage; the flag survives all of that.
 * getLang() honours it only when no storage is passed in, so test-i18n.mjs still
 * asserts the real English default against storages of its own.
 */
globalThis.__MASAREEF_TEST_LANG__ = 'ar';
