import { reconcile, remaining } from './inboxOutcomes.js';
import { effectiveStage } from './receiptStages.js';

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
 * @returns [{ key: 'file' | 'older' | 'photos', count }] — only signals with something in them.
 */
export function needsYouSignals({ pending, settled, photos } = {}) {
  const out = [];
  const list = pending || [];
  const file = remaining(reconcile(list.filter((p) => !p.stale), settled || {}));
  if (file > 0) out.push({ key: 'file', count: file });
  const older = remaining(reconcile(list.filter((p) => p.stale), settled || {}));
  if (older > 0) out.push({ key: 'older', count: older });
  const pics = (photos || []).filter(photoNeedsHim).length;
  if (pics > 0) out.push({ key: 'photos', count: pics });
  return out;
}
