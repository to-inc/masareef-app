import { reconcile, remaining } from './inboxOutcomes.js';
import { effectiveStage } from './receiptStages.js';
import { cairoParts } from '../lib/dates.js';

/**
 * «NEEDS YOU» — ONE CARD, ON TOP OF THE BOOK, SAYING WHAT IS WAITING FOR HIM
 * (2026-12-13, Fable audit of Dad's setup). The Book is where he lands after 7pm
 * or when nothing is new; anything still waiting on him has to be readable there
 * in one line, one tap from fixing it — not hidden behind a tab he has no reason
 * to open. The card lists SIGNALS, so a later one (a statement to finish, a
 * stalled Shortcut) is one more entry here, not another banner.
 *
 * Counts only, never a nag: nothing is shown when nothing waits, and it never
 * pops up, badges or repeats itself (CLAUDE.md #5).
 */

/** A photo he has to look at: read and ready to check, or one that could not be read. */
export const photoNeedsHim = (j) => !!j && j.stage !== 'dismissed'
  && ['ready', 'failed', 'notReceipt'].includes(effectiveStage(j));

/**
 * @param pending  the server's `pending[]` — ALL of it, older months included:
 *                 an unfiled row from March is as unfiled as today's. Split the way
 *                 the Inbox splits it (Fable audit 2026-12-13: one «8» over a badge
 *                 of 2 read as three different numbers): recent rows — the same count
 *                 as the tab badge — and the older ones behind «Older expenses».
 * @param settled  the Inbox's outcomes, so a row he just filed stops counting at once.
 * @param photos   the photo jobs.
 * @param smsSeen  the server's bank-text heartbeat (`build.smsSeen`, Code.gs noteSms_), null
 *                 when no text has ever arrived — a book with none (Tarek's) shows nothing.
 * @param today    the server's Cairo date (`today_cairo`) — never the phone's clock.
 * @returns [{ key: 'file' | 'older' | 'photos' | 'bank' | 'stuck', count }] — only signals with something in them.
 */
export function needsYouSignals({ pending, settled, photos, smsSeen = null, today = null } = {}) {
  const out = [];
  const list = pending || [];
  const file = remaining(reconcile(list.filter((p) => !p.stale), settled || {}));
  if (file > 0) out.push({ key: 'file', count: file });
  const older = remaining(reconcile(list.filter((p) => p.stale), settled || {}));
  if (older > 0) out.push({ key: 'older', count: older });
  const pics = (photos || []).filter(photoNeedsHim).length;
  if (pics > 0) out.push({ key: 'photos', count: pics });
  // THE QUIET BANK WARNING (queued by Tarek 2026-12-13). Two silent failures of the SMS
  // automation, said once, in a line, never as an alarm: no bank text for days (the
  // automation is off or set to «Ask Before Running»), or the same text again and again
  // (the Shortcut's text box is frozen). Neither is fixed inside the app, so neither row taps.
  const quiet = daysSinceText(smsSeen, today);
  if (quiet > BANK_QUIET_DAYS) out.push({ key: 'bank', count: quiet });
  if (smsSeen && Number(smsSeen.same) >= BANK_SAME_TIMES) out.push({ key: 'stuck', count: Number(smsSeen.same) });
  return out;
}

/** More than this many whole days without a bank text brings the line. */
export const BANK_QUIET_DAYS = 5;
/** Which week of silence a day count falls in (0 = no line). */
export const bankWeek = (days) => (days > BANK_QUIET_DAYS ? 1 + Math.floor((days - BANK_QUIET_DAYS - 1) / 7) : 0);
/** The same text body this many times in a row brings the «stuck» line. */
export const BANK_SAME_TIMES = 3;

/**
 * Whole Cairo days between the last bank text and the server's today; null when either
 * is missing or unreadable (no line — never a guessed number).
 */
export function daysSinceText(smsSeen, today) {
  if (!smsSeen || !smsSeen.at || !today || !today.y) return null;
  const at = new Date(smsSeen.at);
  if (Number.isNaN(at.getTime())) return null;
  const p = cairoParts(at);
  const days = (Date.UTC(today.y, today.m - 1, today.d) - Date.UTC(p.y, p.m - 1, p.d)) / 86400000;
  return days >= 0 ? Math.round(days) : null;
}

/**
 * HIDING THE CARD (Tarek's ruling 2026-12-13: «yes let him hide it»).
 *
 * «Hide» stores the counts as they stood (`mark`). The card stays away while nothing
 * is new and comes back ON ITS OWN the moment something is. Nothing else is hidden:
 * the tab badge and the Inbox's «Older expenses» are untouched.
 *
 * WHAT «NEW» MEANS, measured in three numbers (Fable audit 2026-12-13):
 *   file   — recent unfiled rows (the badge's count): a new purchase raises it;
 *   rows   — ALL unfiled rows, recent + older: a row that merely AGES from recent to
 *            older (the server's 14-day cutoff) leaves it unchanged — comparing
 *            «older» on its own brought the card back over nothing new, once per row;
 *   photos — photos to check;
 *   bank   — the bank line's WEEK of silence (1 for days 6–12, 2 for 13–19, …; 0 when
 *            no line): the line appearing is new, and so is each further week while the
 *            silence lasts — a hidden card comes back once a week, never every morning
 *            (ruled 2026-12-13: hiding must not silence a dead automation for good);
 *   stuck  — 1 while the «stuck» line shows, else 0.
 * Any of them rising above its mark brings the card back.
 *
 * The mark FOLLOWS EACH COUNT DOWN (`lowerMark`): hide at 40 rows, file 5, and the mark
 * becomes 35 — so one new transfer brings the card back instead of hiding behind rows
 * he no longer has. Photos are lowered only once their list has loaded (it comes from
 * the phone's own store a moment after the first render; an early 0 would be false).
 *
 * KNOWN LIMIT: counts, not rows. One row filed straight in the sheet and one new row
 * arriving between two refreshes leave every count equal, so the card stays hidden;
 * the tab badge still shows the new one. Storing row keys would close it — not worth
 * it unless he says the card missed something.
 */
const HIDE_KEY = 'masareef.needsYouHidden';
const KEYS = ['file', 'rows', 'photos', 'bank', 'stuck'];
const store = (s) => s || (typeof localStorage === 'undefined' ? null : localStorage);
const countOf = (signals, k) => (signals.find((s) => s.key === k) || {}).count || 0;
const countsOf = (signals) => ({
  file: countOf(signals, 'file'),
  rows: countOf(signals, 'file') + countOf(signals, 'older'),
  photos: countOf(signals, 'photos'),
  bank: bankWeek(countOf(signals, 'bank')),
  stuck: countOf(signals, 'stuck') > 0 ? 1 : 0,
});

export function readHidden(storage) {
  try {
    const st = store(storage);
    const v = st && JSON.parse(st.getItem(HIDE_KEY) || 'null');
    return v && typeof v === 'object' ? Object.fromEntries(KEYS.map((k) => [k, Math.max(0, Number(v[k]) || 0)])) : null;
  } catch { return null; }   // unreadable → not hidden: showing too much beats hiding something real
}

export function writeHidden(mark, storage) {
  try { const st = store(storage); if (st) { if (mark) st.setItem(HIDE_KEY, JSON.stringify(mark)); else st.removeItem(HIDE_KEY); } } catch { /* stays in memory only */ }
  return mark;
}

/** The mark to store on «Hide»: what the card says right now. */
export const markFor = (signals) => countsOf(signals || []);

/** Show the card? Never hidden → yes (when there is anything); hidden → only if something is new. */
export function cardVisible(signals, mark) {
  if (!signals || !signals.length) return false;
  if (!mark) return true;
  const now = countsOf(signals);
  return KEYS.some((k) => now[k] > mark[k]);
}

/** The mark after things were dealt with: each count's mark comes down to it, never up. */
export function lowerMark(mark, signals, { photosLoaded = false } = {}) {
  if (!mark) return mark;
  const now = countsOf(signals || []);
  const next = {
    file: Math.min(mark.file, now.file),
    rows: Math.min(mark.rows, now.rows),
    photos: photosLoaded ? Math.min(mark.photos, now.photos) : mark.photos,
    bank: Math.min(mark.bank, now.bank),
    stuck: Math.min(mark.stuck, now.stuck),
  };
  return KEYS.every((k) => next[k] === mark[k]) ? mark : next;
}
