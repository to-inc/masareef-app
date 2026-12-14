#!/usr/bin/env node
/**
 * The app's suite runner, and its DECLARED ASSERTION COUNT.  `npm test`
 *
 * ——— THE FOUNDING SPECIMEN, 2026-08-16, and it was mine.
 *
 * I measured the app suite at 1,871, then fixed a mutation that had survived —
 * which added one assertion — and afterwards re-ran only the single suite and
 * the publish gate. The number I had already quoted was never re-measured. It
 * reached a report, and from there would have reached a release record, as a
 * figure that was true when taken and stale when read. The Planner's count
 * (1,872) caught it, by hand.
 *
 * The backend has had a guard against exactly this since Proposal #0, and it
 * fired TWICE in that same rev — *"declares 952 but 1006 assertions ran"*, then
 * *"declares 1006 but 1011"* — both times before the number could leave the
 * machine. The app had no such guard, so the two halves of one project held
 * their totals to different standards. **That asymmetry was the actual defect;
 * my stale number was only how it surfaced.** (Ruled by Planner 4 the same day.)
 *
 * It catches the boring case, a stale quote, and the case worth more: assertions
 * silently DISAPPEARING. A suite whose file stops being run, a block quietly
 * skipped by an early return, a fixture loop that stops iterating — none of
 * those turn anything red. They lower a number nobody is checking.
 *
 * ——— WHY THIS FILE OWNS BOTH THE LIST AND THE NUMBER.
 *
 * The ruling asked that a reviewer see the bump in the same diff as the
 * assertions that caused it. Keeping SUITES and EXPECTED_ASSERTIONS in one file
 * is the strongest form of that: adding a suite, adding assertions to one, and
 * declaring the new total are edits to files a reviewer is already reading
 * together, and the runner cannot drift from the list it runs.
 *
 * It also fixes a smaller thing the `&&` chain did badly: the chain stopped at
 * the first red suite, so a rev that broke three saw one. This runs them all and
 * reports every failure, then exits non-zero.
 */
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

/**
 * BUMP THIS IN THE SAME COMMIT AS THE ASSERTIONS THAT MOVED IT.
 * If you are here because the run went red: the number below is a claim about
 * the suite, and one of the two is wrong. Neither is automatically the number.
 */
/**
 * 5573 since 2026-08-28 (glass redesign, foundation step). RECONCILED
 * LINE-BY-LINE, not estimated: the single new assertion is A3's, and it is
 * A3 doing its job rather than a test being added. A3 asserts once per file
 * that CONTAINS radius sites; `theme.js` contained none until the glass
 * recipes moved into it, and now contains five — all riding RADIUS tokens,
 * all clean. Measured both ways: with the glass block A3 runs 32 checks,
 * with it removed it runs 31.
 *
 * 5581 the same day: `currencyShort` («ج.م» / «E£») entered both locales, and
 * the i18n suite charges 8 checks for one key — parity in both directions,
 * type, arity and template safety, across two locales. RECONCILED THE SAME
 * WAY: test-i18n runs 2429 with the key and 2421 with it removed in a scratch
 * copy, and it is the ONLY suite whose count moved. The key exists because the
 * design uses the full word beside hero figures and the abbreviation beside
 * row-scale ones — 21 sites out of 21, no exception — and the app had only the
 * hero form.
 *
 * 5586 on 2026-08-29 (glass audit Tier 1, A7 — the harbor split). RECONCILED
 * BY DIFFING EVERY SUITE'S OWN COUNT against the pre-change run: exactly ONE
 * suite moved, test-contrast, 68 -> 73. Nothing else in the board shifted by
 * a single assertion, which is what makes +5 a claim rather than a guess.
 *
 * The +5 is 6 added and 2 removed, and the removals are the point. The suite
 * used to carry `harbor on card - headings` (21px bold, 4.53:1, green) and a
 * `canonical()` for `harbor on shell` excused as "reserved for large/bold per
 * the brief". Both described the 21-23px headings truthfully and the ELEVEN
 * 15px labels sharing that colour not at all — and at 15px the floor is 4.5,
 * where harbor measures 4.53 on card and 4.23 on shell. The app had been
 * shipping that failure with a green board. So the two lines were replaced by
 * five pairs stated at the sizes that actually bind (headings on card and
 * shell, label tier on card and shell, the 12.5px editable marker), plus a
 * sixth assertion: a negative control that fails if `harbor` ever clears
 * 4.5:1 as text, so the split cannot quietly become folklore.
 *
 * 5600 on 2026-08-29 (glass audit Tier 2/3). RECONCILED BY DIFFING EVERY
 * SUITE'S OWN COUNT against the previous run: exactly one entry moved, and it
 * moved from absent to present. The +14 is `test-glass.mjs` in its entirety —
 * a NEW suite, not new assertions inside an old one.
 *
 * It exists because the glass redesign added a whole surface vocabulary to
 * theme.js and no suite owned it. Its load-bearing assertion is A22's: a CSS
 * `filter` other than `none` makes its element the containing block for every
 * `position: fixed` descendant, and this app has nine of those — the nav, the
 * conflict strip, and all three bottom sheets. The design prototype applies
 * the atmosphere tint as `#glass-root { filter }`, an ancestor of everything.
 * Ported here it would re-parent all nine — and `ATMOSPHERE.morning` is
 * `'none'`, so it would test clean under the default and break only under
 * Golden hour and Cool dusk. The guard carries its own positive control, so
 * the absence assertion cannot pass vacuously.
 */
/**
 * 5623 on 2026-08-29. The +23 is `test-jsx-comments.mjs`, added because a
 * comment SHIPPED TO THE SCREEN and 5,600 assertions did not notice.
 *
 * In JSX a block comment is only a comment inside an expression container; in
 * children position it is a text node. An annotation landed between `<span>`
 * and `{row.description}` and React painted nine lines of source commentary
 * onto the Today screen, above the merchant name, on the Owner's phone.
 *
 * The new suite compiles every .jsx through Vite and looks for a comment
 * delimiter inside a string literal of the compiled output — which is exactly
 * what the browser is handed. It carries positive controls both ways, and it
 * was proved against the real defect before being trusted.
 */
/**
 * 5659 on 2026-08-30. RECONCILED BY DIFFING EVERY SUITE'S OWN COUNT: exactly
 * two moved. +28 is `test-units.mjs` entire; +8 is `test-i18n.mjs` picking up
 * the parity checks for one new key, `travelApartLead`, in both locales.
 *
 * `test-units.mjs` exists because `currencyShort` («ج.م» / «E£») was added to
 * both locales and rendered by NOTHING for a day, while the Owner's phone
 * showed "0 EGP". The check that let it through was a grep for the string in
 * the built bundle — and the token WAS in the bundle, sitting in a locale
 * object nobody read. PRESENCE IS NOT USE. So every assertion in that file
 * renders a component and reads the output, in BOTH languages, because the
 * defect was seen in English and the suites render Arabic (pin-arabic.mjs).
 *
 * It also carries a dead-key scan, which is what would have caught this on day
 * one. That scan exempts keys reached dynamically (S[`period${Key}`]) and
 * freezes the 24 already-dead keys in a named list, so the existing debt is
 * visible and no NEW dead key can join it.
 */
/**
 * 5465 on 2026-08-30 — a DROP of 194, which is the number this file exists to
 * make someone explain. Reconciled by diffing every suite's own count: exactly
 * one moved, `test-i18n.mjs`, and no suite vanished.
 *
 * 24 dead locale keys were deleted from both locales. i18n runs 8 parity
 * assertions per key (24 × 8 = 192), plus one arity assertion per FUNCTION key
 * — and 2 of the 24 were functions, `receiptQueuedCount` and `outboxPending`.
 * 192 + 2 = 194, to the assertion.
 *
 * The keys were strings for states the app never wired up. A string nothing
 * renders is not a placeholder; it is a claim the screen does not make. The
 * dead-key scan in `test-units.mjs` now enforces zero with no allowlist.
 *
 * One of them needed care: `test-inbox.mjs` asserted a removed disclosure stays
 * removed via `!html.includes(AR.inboxOriginal)`. Deleting that key would have
 * made it `!includes(undefined)` — true for every input, a check that could no
 * longer fail. It pins the literal «الرسالة الأصلية» now.
 */
/**
 * 5497 on 2026-08-30. All +32 is `test-units.mjs` (28 → 60); no other suite
 * moved and none vanished.
 *
 * It grew because it had a hole the size of three screens. It rendered only the
 * DEFAULT period, so it passed while the WEEK screen still said "0 EGP" — that
 * aside is `PeriodBlock`, a different component with its own currency
 * rendering, and nothing in the suite ever reached it. It now renders today,
 * week, month AND year, in both languages, and again with the display currency
 * set to EUR — which is the Owner's own setting and the only configuration in
 * which the home total appears as an aside at all.
 *
 * Re-proved: reverting the one-line fix fails six of those assertions by name.
 */
/**
 * 5499 on 2026-08-30. +2, all of it `test-book`, and nothing vanished: the two
 * assertions added when the LEAD rule was refined — one pinning the unit the
 * lead lands in, one asserting Dad's install directly instead of inferring it
 * from a default that no longer implies it.
 */
/**
 * 5509 on 2026-08-30. +10, all of it `check-lead.mjs` joining the board — a
 * new suite, no existing count moved.
 *
 * It asserts the one thing a currency setting can get wrong in a way the
 * setting itself will never admit: that the LARGEST figure on a screen is a
 * figure and not a zero. Making EUR the default put «0 EUR» in 40px type over
 * a month holding 123,110.68 EGP. Measured against a real captured payload,
 * per period, in both languages, with controls that fail if the fixture ever
 * stops containing the case under test.
 */
/**
 * 5510 on 2026-08-30. +1: one contrast pin for the header bar, which became a
 * harbor→harborInk gradient in the UI pass. It pins the LIGHTEST stop, because
 * that is what white text has to clear — the design first drew this bar with
 * the ﹢ button's #4E8CB4 light stop, where white measures 3.66:1 and fails
 * every text size on it.
 */
/**
 * 5519 on 2026-08-30. +9 against the declared 5510, and both halves accounted
 * for: +1 contrast, pinning white on the batch advisory's new Review pill at
 * its lightest stop, and +8 i18n parity for the one new key that pill needed
 * (`batchReview`). No suite moved otherwise and none vanished.
 */
/**
 * 5545 on 2026-08-30. +9, all i18n, nothing vanished: the one new key
 * `methodAllZero`. It is FUNCTION-valued, so it costs 8 parity assertions plus
 * the arity check — the same arithmetic the 24 dead-key deletion established
 * in reverse.
 */
/**
 * 7026 on 2026-10-31. +43, each suite checked against the stashed tree, nothing
 * vanished: +40 i18n parity for five new keys (`jobStalled`, `photoSave`,
 * `photoSaved`, `photoSaveFailed`, `photoTryNow`); +1 names, +1 jsx-comments and
 * +1 chunk-A3 radius, all for the one new file components/PhotoActions.jsx.
 */
/**
 * 7042 on 2026-10-31 (second pass). +16, all i18n, nothing vanished: the two new
 * keys `photoRemove` and `batchReread` (the renamed `batchNone` costs nothing).
 */
/**
 * 7050 on 2026-10-31 (third pass). +8, all test-queue (118 → 126), nothing
 * vanished: each way a read can stall lands on its own name and is reported —
 * orphan (2), lease (4), network stays `offline` (1), a refused write never spins (1).
 */
/**
 * 7082 on 2026-10-31 (fourth pass). +32, all i18n (3366 → 3398), nothing vanished:
 * `batchEditEntry`, `batchRemoved`, `batchOpening`, `batchOpenFailed`. The
 * test-batch canOpen assertion was re-cut in place (count unchanged).
 */
/**
 * 2026-10-31 · 7082 → 7100, version A (Tarek's pick): every photo's actions on one icon strip.
 * +16 i18n (seven new labels, five retired: jobByHand, jobCheck, jobReadAgain, photoSave, jobRetry),
 * +1 names and +1 jsx-comment for the new ActionStrip.jsx. Checked per suite against the stashed tree;
 * chips, refactor-ui and p8 re-cut to the strip without losing an assertion.
 */
/**
 * 2026-11-01 · 7156 → 7182, PWA life audit: +9 pwa-life (new suite: storage kept, the stalled
 * photo reported, update check on return, one statement batch id), +16 i18n (checkKeptOk/No),
 * +1 names (storageKeep.js). Checked per suite against the stashed tree; nothing vanished.
 */
/**
 * 2026-11-01 · 7182 → 7227, «Copy my setup» (Tarek’s Q1 · B): +5 pwa-life (S1–S5: the code
 * round-trips, junk is refused, Setup fills from it, Settings never shows it, a refused clipboard shows it), +40 i18n (five
 * strings). Checked per suite against the stashed tree; nothing vanished.
 * 7227 → 7233 (design audit 2026-11-01): +2 type-floor (update prompt, photo queue heading at 15),
 * +2 logcard (isolated shop name, 22px hero unit), +2 i18n (no «في للمراجعة», no 📷/🎙 beside line
 * icons). Each failed against the stashed tree before its fix.
 */
// 7241 on 2026-11-01 (share-sheet photos): +7 test-held-photos, +1 test-names for the
// new src/state/heldPhotos.js (80 → 81 measured against main in a stash).
// 7423 on 2026-11-27 («قول رأيك» voice note + the book's own categories): +9 test-voice-note,
// +65 test-i18n for the eight voice strings, +1 test-names for src/state/voiceNote.js — measured
// suite by suite against origin/main (4169273, 7348) in a clean worktree.
// 7460 on 2026-12-12: +37, nothing vanished — per-phone app name:
// +35 i18n (19 appName checks + 8 parity × 2 keys), +1 test-shell (S.29 the field), +1 test-names (state/appName.js).
// 7466 on 2026-12-13: +6, nothing vanished — Fable audit fixes: the name field in its own file (+1 names,
// +1 jsx-comments, +1 A3 radius scan pick it up), +1 i18n (Setup shows it), +2 test-shell (S.30 focus ring, dir=auto; S.31 Setup renders the field).
// 7471 on 2026-12-13: +5, nothing vanished — English is the default: test-i18n re-cut to the new law,
// +1 a saved Arabic choice stays, +1 the suites' Arabic seam never beats a passed-in storage, +1 index.html ships English, +2 Fable audit (seam compiled out; rtl set before first paint).
// 7506 on 2026-12-13: +40, nothing vanished — «Needs you» card + Dad's opening count + whole-year ❓:
// +26 i18n (3 keys), +8 tier-3, +2 test-shell (S.32/S.33), +2 names, +1 jsx-comments, +1 A3 (two new files).
// 7516 on 2026-12-13: +10, nothing vanished — Fable audit of «Needs you»: recent and older counts
// split like the Inbox (+9 i18n for needsYouOlder, +1 tier-3 «only older rows → only the older line»).
// 7521 on 2026-12-13: the English default (7471) and «Needs you» (+50) together.
// 7551 on 2026-12-13: +30, nothing vanished — «Needs you» can be hidden (Tarek: «yes let him hide it»):
// +16 i18n (needsYouHide, needsYouHideLabel), +13 tier-3 (mark, return, lowering, storage), +1 test-shell (S.34).
// 7564 on 2026-12-13: +13, nothing vanished — Fable audit of Hide: ageing is not «new», photos come back,
// Undo toast (+8 i18n needsYouHidden, +5 tier-3).
// 7567 on 2026-12-13: +3, nothing vanished — test-book 141→144: each Book row leads with its category sign (loose casing still finds it), empty and ❓ show one dashed square each, a row still on the phone wears its sign too.
// 7571 on 2026-12-13: +4, nothing vanished — test-logcard 87→91: read → folded to one line (+3), the fold's two taps pinned
// from source (+2), «already read → not shown» dropped with shouldShowLog's dead parameter (−1).
// 7575 on 2026-12-13: +4, nothing vanished — test-inbox 178→182: an empty Photos card shows only when he opened it
// (PH.1b), a busy list folds as before (PB.switch.busy), a list opened FOR him draws no empty card (PB.unasked ×2).
// 7595 on 2026-12-13: +20, nothing vanished — Discard waits six seconds with its Undo: +17 i18n (batchDiscarded,
// batchDiscardedLong), +1 each from the per-file scanners on the new components/UndoInPlace.jsx (names, jsx-comments, A3 radius).
// 7603 on 2026-12-13: +8 i18n (batchUndo — «رجوع» read as «go back» under «اتمسحت»; Fable audit of the discard wait).
// 7609 on 2026-12-13: +6, nothing vanished — Undo in place for a removed photo: test-inbox 182→187 (withGhost by time ×4,
// the folded row), +1 names scanner on the new state/photoUndo.js.
// 7618 on 2026-12-13: +9 — Fable audit of Undo in place: +8 i18n (photoUndo «رجّع الصورة»), +1 test-inbox (no ghost for a dismissed photo).
// 7651 on 2026-12-13: +33, nothing vanished — the quiet bank warning on «Needs you»: +17 i18n (needsYouBank, needsYouStuck),
// +15 tier-3 (Cairo-day count, >5 days, stuck ≥3, no guessed numbers, Hide flags), +1 test-shell (S.35 plain-text rows).
// 7655 on 2026-12-13: +4 — Fable audit of the bank warning: +3 tier-3 (same day 0, future → no line, both lines), +1 i18n
// (needsYouStuck became a counted function).
// 7657 on 2026-12-13: +2 tier-3 — ruled: a hidden card with the bank line comes back once a week while the silence lasts.
// 7659: +2 tier-3 (Fable): the daily lowering keeps the weekly mark; a previous-build mark never sticks hidden.
// 7699 on 2026-12-13 (audit item b, look-alikes one day apart): +22 duplicates (APART.1–19, KEEP.A1–3),
// +3 book (the card says «One day apart», shows both days, two cash coffees stay silent),
// +6 u4 (an apart pending pair is one pair, its day is a named difference, the card says so; ×2 locales),
// +9 i18n (dupApart, a new counted function).
// 7707: +8 (Fable audit): +4 duplicates (same Visa text two days is silent, 31 Feb, New Year, a pair's key survives
// an unrelated row), +4 u4 (a chain is two pairs; a shared row removed in one pair leaves the other; ×2 locales).
// 7710 on 2026-12-14: +3 test-queue — an offline-failed read goes back in the queue by itself; a stalled one waits;
// capped at three automatic tries (Fable audit).
const EXPECTED_ASSERTIONS = 7710;

/** In the order they run. Adding a file here is adding it to `npm test`. */
const SUITES = [
  'test-names.mjs',   // 2026-10-10: two crashes in one day from undefined names
  'test-capture-nav.mjs', // 2026-11-02: ← returns where the photo came from; Photos only opens
  'test-format.mjs',
  'test-i18n.mjs',
  'test-refresh.mjs',
  'test-recent.mjs',
  'test-book.mjs',
  'test-batch.mjs',
  'test-duplicates.mjs',
  'test-priorities.mjs',
  'test-tier3.mjs',
  'test-entry.mjs',
  'test-dock.mjs',
  'test-receipt-dup.mjs',
  'test-accountability.mjs',
  'honest-render.mjs',
  'test-chips.mjs',
  'test-glass.mjs',
  'test-jsx-comments.mjs',
  'test-units.mjs',
  'check-lead.mjs',
  'test-queue.mjs',
  'test-inbox.mjs',
  'test-type-floor.mjs',
  'test-categories.mjs',
  'test-contrast.mjs',
  'test-logcard.mjs',
  'test-icons.mjs',
  'test-chunk-n1.mjs',
  'test-chunk-a1.mjs',
  'test-chunk-a2.mjs',
  'test-chunk-a6.mjs',
  'test-chunk-a3.mjs',
  'test-chunk-a4.mjs',
  'test-chunk-a5.mjs',
  'test-chunk-a7.mjs',
  'test-chunk-a9.mjs',
  'test-chunk-a10.mjs',
  'test-chunk-a12.mjs',
  // N3/N4/N5 retired 2026-10-09 — v4 P4 redrew the New screen; their surviving laws live in test-chunk-p4.mjs
  'test-chunk-p4.mjs',
  'test-chunk-p8.mjs',
  'test-shell.mjs',
  'test-chunk-n6.mjs',
  'test-chunk-n7.mjs',
  'test-chunk-e3.mjs',
  'test-chunk-b1.mjs',
  'test-chunk-b2.mjs',
  'test-chunk-b3.mjs',
  'test-chunk-b4.mjs',
  'test-chunk-b5.mjs',
  'test-chunk-b6.mjs',
  'test-chunk-c1.mjs',
  'test-chunk-c2.mjs',
  'test-mock-parity.mjs',
  'test-chunk-e1.mjs',
  'test-chunk-e2.mjs',
  'test-chunk-e4.mjs',
  'test-chunk-e5.mjs',
  'test-chunk-e6.mjs',
  'test-chunk-e7.mjs',
  'test-chunk-a4b.mjs',
  'test-chunk-b4b.mjs',
  'test-chunk-a13.mjs',
  'test-chunk-s1.mjs',
  'test-chunk-w1.mjs',
  'test-chunk-u1.mjs',
  'test-chunk-u4.mjs',
  'test-chunk-s2.mjs',
  'test-chunk-u3.mjs', 'test-chunk-pred.mjs', 'test-chunk-home-series.mjs', 'test-refactor-ui.mjs', 'test-usage.mjs', 'test-night.mjs', 'test-pwa-life.mjs', 'test-held-photos.mjs', 'test-voice-note.mjs',
];

const here = dirname(fileURLToPath(import.meta.url));
let total = 0;
const broken = [];
const unreadable = [];

for (const suite of SUITES) {
  // Every suite reads the Arabic locale explicitly (pin-arabic.mjs): English is the default since 2026-12-13.
  const run = spawnSync(process.execPath, ['--import', join(here, 'pin-arabic.mjs'), join(here, suite)], { encoding: 'utf8' });
  process.stdout.write(run.stdout || '');
  if (run.stderr) process.stderr.write(run.stderr);

  if (run.status !== 0) {
    broken.push(suite);
    continue;                       // a red suite's count is not evidence of anything
  }
  /**
   * Read the count from the suite's OWN report line. A suite that passes without
   * printing one is not quietly worth zero — it is a suite this runner cannot
   * account for, and it says so rather than lowering the total in silence.
   */
  const m = /✅ all ([\d,]+) /.exec(run.stdout || '')
    || /✅ CHUNK-[A-Za-z0-9]+-GREEN · ([\d,]+) checks/.exec(run.stdout || '');
  if (!m) { unreadable.push(suite); continue; }
  total += Number(m[1].replace(/,/g, ''));
}

if (broken.length) {
  console.log(`\n❌ ${broken.length} suite(s) failed: ${broken.join(', ')}`);
  process.exit(1);
}
if (unreadable.length) {
  console.log(`\n❌ ${unreadable.length} suite(s) passed WITHOUT a countable report line: `
    + `${unreadable.join(', ')} — the total cannot be trusted while a suite is unaccounted for`);
  process.exit(1);
}

if (total !== EXPECTED_ASSERTIONS) {
  // Verbatim the backend's sentence, so the two harnesses speak one language.
  console.log(`\n❌ EXPECTED_ASSERTIONS declares ${EXPECTED_ASSERTIONS} but ${total} assertions ran `
    + `— bump EXPECTED_ASSERTIONS, or find the tests that vanished`);
  process.exit(1);
}

console.log(`\n✅ ${SUITES.length} suites · ${total} assertions · declared count matches`);
