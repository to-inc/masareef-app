import { useState, useMemo, useEffect, useRef } from 'react';
import { C, FONT_DISPLAY, NUMERALS, TAP, RADIUS, TYPE, glass, GRADIENT, STATE_BOX, SELECTED_TINT, SHEET } from '../theme.js';
import { S, categoryLabel, unitFor, headlineUnitFor } from '../i18n/strings.js';
import { shortCategories } from '../state/catOrder.js';
import CategorySign from '../components/CategorySign.jsx';
import CategoryShelves from '../components/CategoryShelves.jsx';
import { money, money2 } from '../lib/format.js';
import { isoToDmy, dmyToIso, cairoParts } from '../lib/dates.js';
import { LATIN, ISOLATE, DateField, CameraIcon } from '../components/Primitives.jsx';
import PhotoPeek from '../components/PhotoPeek.jsx';
import ActionStrip, { StripButton } from '../components/ActionStrip.jsx';
import { UndoPill } from '../components/UndoInPlace.jsx';
import { UNDO_MS } from '../lib/constants.js';
import * as receiptQueue from '../state/receiptQueue.js';
import EditSheet from './EditSheet.jsx';
import { fetchEntries, fixCategory } from '../api/index.js';
import { editPayload } from '../state/fixPayload.js';
import { supportsAction, loadBuild } from '../state/capabilities.js';
import {
  rowKey, isWritable, mergeJobs, initialTicks, toConfirmRows, BATCH_MAX_ROWS,
  outcomeFor, isRetryable, retryRows, unsettledCount, saveBatchUi, restoreUi,
} from '../state/batchDraft.js';

/**
 * «مراجعة الكشف» — one bank screenshot (or several) becomes N candidate rows,
 * he ticks, one confirm writes them (D20).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ITS OWN TRANSIENT SURFACE, ENTERED FROM THE JOB CARD — not الوارد.
 *
 * الوارد means rows ALREADY IN HIS BOOK that need a category. A batch is
 * candidates NOT YET IN THE BOOK, and the difference is the only one that
 * matters under the fail-direction rule: an Inbox row left untouched is still
 * COUNTED — the money is in the book as ❓, and ignoring it costs classification.
 * A batch row left untouched is NOT CAPTURED AT ALL — ignoring it costs the
 * expense. One place would teach one habit whose consequence silently differs,
 * and the wrong half loses money. (Planner 4, CONTRACT-10 Q1.)
 *
 * ——— AND IT IS NOT CAPTURE EITHER.
 *
 * The five-second law governs capture, and capture already happened when he
 * photographed the screen. Review may take longer. But that buys a different
 * obligation: he must be able to match this list against the picture in his
 * hand, LINE BY LINE — which is why rows are one line by default, why they are
 * grouped by day, and why the photos never interleave.
 * ═══════════════════════════════════════════════════════════════════════════
 */
export default function BatchReviewView({
  jobs, expired, busy, results, onConfirm, onResnap, onDiscard, onLeave, onReread = null, onEntryChanged = null,
  leftOut = {}, onLeaveOut = () => {},
  bookCurrency = 'EGP',   // an unread currency falls back to the BOOK's unit (audit 2026-10-10)
}) {
  const rows = useMemo(() => mergeJobs(jobs), [jobs]);
  const [saved] = useState(() => restoreUi(rows));
  const [ticks, setTicks] = useState(() => {
    // Saved ticks win — except where the newer rules say a row must start OFF (in the book, or
    // no day yet) and he has not answered that himself (audit 2026-10-20: a draft saved by an
    // older build kept those rows ticked).
    const init = initialTicks(rows);
    const out = { ...init, ...saved.ticks };
    for (const r of rows) {
      const k = rowKey(r);
      const dup = !!(r.dupBook && r.dupBook.checked && r.dupBook.match);
      if (init[k] === false && (dup || !r.date) && !(saved.overridden && saved.overridden[k])
        && !(saved.edits && saved.edits[k] && saved.edits[k].date)) out[k] = false;
    }
    return out;
  });
  const [edits, setEdits] = useState(saved.edits);
  const [open, setOpen] = useState(null);
  const [photos, setPhotos] = useState([]);
  /**
   * A LOGGED ROW OPENS ITS EXPENSE (Tarek, 2026-10-31: «I tried to click this but it
   * didn't take me to the actual expense»). The server answered with the row it wrote
   * (`outcome.entry`); its month is fetched for the TAB name — only the server knows
   * his tab names — and the book's own copy of the row is what the edit card matches.
   */
  const [editing, setEditing] = useState(null);   // { key, item } — the edit card, while open
  const [entryNote, setEntryNote] = useState({});  // key → 'loading' | 'failed' | 'saving' | 'saved'
  const canEditBook = supportsAction(loadBuild(), 'edit_entry');
  const note = (key, v) => setEntryNote((n) => ({ ...n, [key]: v }));
  const resolveItem = async (entry) => {
    const [, m, y] = String(entry.date || '').split('/').map(Number);
    if (!y || !m) return null;
    let a = null;
    try { a = await fetchEntries({ y, m }); } catch { a = null; }
    if (!a || a.ok === false || !a.tab) return null;
    const same = (r) => r && r.date === entry.date && Number(r.amount) === Number(entry.amount) && r.description === entry.description;
    const match = (Array.isArray(a.entries) ? a.entries : []).find(same) || entry;
    return { tab: a.tab, rowHint: `${match.date}|${match.amount}`, match };
  };
  const openEntry = async (key, entry) => {
    note(key, 'loading');
    const item = await resolveItem(entry);
    note(key, item ? null : 'failed');
    if (item) setEditing({ key, item });
  };
  /** A category tap on a logged row: the same `fix_category` the Book's rows use. */
  const fixEntryCategory = async (key, entry, category) => {
    note(key, 'saving');
    const item = await resolveItem(entry);
    let res = null;
    try { res = item ? await fixCategory(editPayload(item, category)) : null; } catch { res = null; }
    if (res && res.ok === true) { note(key, 'saved'); if (onEntryChanged) onEntryChanged(key, { ...entry, category }); }
    else note(key, 'failed');
  };
  // How many of this review's photos the phone still holds (PDFs too) — what «Read again» can resend.
  const [held, setHeld] = useState(0);
  const hashes = jobs.map((j) => j.sourceHash).join('|');
  useEffect(() => {
    let live = true;
    receiptQueue.all().then((items) => {
      if (!live) return;
      const by = new Map(items.map((it) => [it.clientHash || it.id, it]));
      setHeld(jobs.filter((j) => by.has(j.sourceHash)).length);
      setPhotos(jobs.map((j) => by.get(j.sourceHash)).filter((it) => it && it.base64 && it.mediaType !== 'application/pdf')
        .map((it) => ({ hash: it.clientHash || it.id, base64: it.base64 })));
    }).catch(() => {});
    return () => { live = false; };
  }, [hashes]); // eslint-disable-line react-hooks/exhaustive-deps
  const [overridden, setOverridden] = useState(saved.overridden);
  useEffect(() => { saveBatchUi({ ticks, edits, overridden }); }, [ticks, edits, overridden]);

  /**
   * DISCARD WAITS SIX SECONDS, WITH ITS UNDO ON THE CARD (Undo design B, Tarek
   * 2026-11-01; ported 2026-12-13, design A). The review stays, faded, under a
   * «Review discarded» card; nothing is cleared until the ring runs out, then he
   * goes back where he opened the photo. If he leaves first (←, a tab), the review
   * still goes — he asked, and a half-discarded review is the worse surprise — but
   * `stay` means he is never moved from where he went. «Done — back to the book»
   * (onDiscard('book')) clears nothing he still needs and stays immediate.
   */
  const [discarding, setDiscarding] = useState(false);
  const pendingDiscard = useRef(false);
  const discardNow = useRef(onDiscard);
  discardNow.current = onDiscard;
  const cardRef = useRef(null);
  useEffect(() => {
    if (!discarding) return undefined;
    // The bottom Discard sits under 30 rows: bring the card and its Undo to him, and give
    // the Undo the focus the now-inert Discard button just lost (Fable audit, 2026-12-13).
    const card = cardRef.current;
    if (card) {
      if (card.scrollIntoView) card.scrollIntoView({ block: 'center' });
      const undo = card.querySelector('button');
      if (undo) undo.focus({ preventScroll: true });
    }
    const commit = (dest) => { if (pendingDiscard.current) { pendingDiscard.current = false; discardNow.current(dest); } };
    const t = setTimeout(() => commit(), UNDO_MS);
    // He closes the app inside the six seconds: a killed page runs no timer, so do it now —
    // he asked, and «not logged yet» must not greet him tomorrow for a review he threw away.
    const away = () => { if (document.visibilityState === 'hidden') commit(); };
    window.addEventListener('pagehide', away);
    document.addEventListener('visibilitychange', away);
    return () => {
      clearTimeout(t); window.removeEventListener('pagehide', away); document.removeEventListener('visibilitychange', away);
      commit('stay');
    };
  }, [discarding]);
  const discard = () => { setEditing(null); pendingDiscard.current = true; setDiscarding(true); };
  const undoDiscard = () => { pendingDiscard.current = false; setDiscarding(false); };
  const discardedCard = discarding && (
    <div ref={cardRef} role="status" aria-live="polite" data-batch-discarded
      style={{ ...glass('card'), minHeight: 150, padding: 18, marginBottom: 14,
        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 6, textAlign: 'center' }}>
      <div style={{ fontSize: TYPE.body, fontWeight: 700, color: C.ink }}>{S.batchDiscarded}</div>
      {/* `held`, not `photos`: every photo the phone holds for it goes, PDFs included. */}
      {S.batchDiscardedLong(held) && <div style={{ fontSize: TYPE.label, color: C.muted }}>{S.batchDiscardedLong(held)}</div>}
      <div style={{ marginTop: 6 }}><UndoPill onUndo={undoDiscard} label={S.batchUndo} attrs={{ 'data-batch-undo': '' }} /></div>
    </div>
  );

  const settled = !!results;
  // `overridden` rides into the wire as `dupAck` — without it the override
  // button was a pixel that changed nothing: the server refuses a book
  // duplicate unless the request says the flag was SHOWN and overruled (D18a).
  const chosen = useMemo(
    () => (settled
      /**
       * AFTER A SETTLE THE SCREEN IS ABOUT WHAT IS LEFT (docs/05 `6139886`
       * loose thread). A `book_duplicate` refused at CONFIRM time — not at
       * extraction time, where the pre-settle panel already answers it — had no
       * door at all: the override panel rendered only before the settle, so his
       * one recovery was to photograph the statement again. The book moves
       * between the extraction and the write (an SMS lands, a Shortcut fires),
       * so that second refusal is the one that hits rows which looked clean.
       *
       * Only refusals he has overridden and rows he never sent may ride; a
       * written row cannot be re-sent from here at all.
       */
      ? retryRows(rows, results, overridden, edits, ticks, { leftOut, bookCurrency })
      : toConfirmRows(rows, ticks, edits, { overridden, bookCurrency })),
    [settled, results, rows, ticks, edits, overridden, bookCurrency, leftOut],
  );

  /**
   * WHAT IS STILL NOT IN HIS BOOK — the same number the Book screen shows, from
   * the same function, because a rule enforced at one render site is not
   * enforced. The settled header states three counts about what HAPPENED; this
   * states what is still OUTSTANDING, and after a partial confirm those are
   * different sentences.
   */
  // Before a settle it counts what the discard would throw away (Tarek, 2026-10-22: «no way
  // to dismiss» — the unsent screen's only control was «Log N»).
  const outstanding = unsettledCount({ rows, settled: settled ? results : null, leftOut });

  /**
   * WHAT HE IS ABOUT TO WRITE, BEFORE HE READS A ROW — and it moves as he ticks.
   * Fourteen rows with the total only on the button means committing to a number
   * he assembled in his head.
   *
   * Grouped by currency and never summed across them, for the same reason the
   * Book's travel line is: euros and pounds do not add.
   */
  const chosenTotals = useMemo(() => {
    const by = new Map();
    for (const r of rows) {
      if (ticks[rowKey(r)] !== true) continue;
      const e = edits[rowKey(r)] || {};
      const amt = Number(e.amount != null ? e.amount : r.amount);
      if (!isFinite(amt)) continue;
      const cur = e.currency || r.currency || 'EGP';
      by.set(cur, (by.get(cur) || 0) + Math.abs(amt));
    }
    return [...by.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1));
  }, [rows, ticks, edits]);

  const totalSeen = jobs.reduce((n, j) => n + (Number(j.entriesTotal) || (j.entries || []).length), 0);
  const truncated = totalSeen > rows.length;

  const setAll = (on) => {
    const next = {};
    for (const r of rows) {
      if (!isWritable(r.row_status)) continue;
      // A twin is never swept ON — the first copy carries the purchase, and a
      // second tick writes it twice. «اختار الكل» must not undo that.
      // Nor a row with no day yet (the server refuses it), nor one he chose to leave out.
      const k = rowKey(r);
      next[k] = on ? !r.twinOf && !blockedByDup(r, overridden) && !!(r.date || (edits[k] && edits[k].date)) && !leftOut[k] : false;
    }
    setTicks(next);
  };

  if (expired) return discardedCard || <Expired onResnap={onResnap} onDiscard={discard} busy={busy} />;

  // Day sections, in the merged order — never re-sorted after confirm.
  const days = [];
  for (const r of rows) {
    const d = r.date || '';
    if (!days.length || days[days.length - 1].date !== d) days.push({ date: d, rows: [] });
    days[days.length - 1].rows.push(r);
  }

  return (
    <div>
      {discardedCard}
      {/* While a discard waits, the review shows faded under its card and takes no taps. */}
      <div aria-hidden={discarding || undefined} inert={discarding ? '' : undefined} style={discarding ? { opacity: 0.35, pointerEvents: 'none' } : undefined}>
      {/* G06 (v4 tokens): the statement's total and select/clear on ONE glass card. */}
      <div style={{ ...glass('card'), padding: '18px 14px 14px', marginBottom: 14 }}>
      <div style={{ textAlign: 'center', padding: settled ? 0 : '0 0 12px' }}>
        {settled ? (
          <>
            <div style={{ fontFamily: FONT_DISPLAY, fontSize: 26, fontWeight: 650 }}>
              {S.batchSettled(results.written, results.skipped, results.errored)}
            </div>
            {/**
              * THREE COUNTS ABOUT WHAT HAPPENED ARE NOT A STATEMENT ABOUT WHAT
              * IS LEFT. «10 logged ✓ · 2 already there» reads as finished, and
              * two of those rows may be expenses the server refused and nobody
              * wrote. This says so, in the same words the Book screen uses.
              */}
            {outstanding > 0 && (
              <div style={{ fontSize: TYPE.label, color: C.conflictInk, marginTop: 4, fontWeight: 600 }}>
                {S.batchWaiting(outstanding)}
              </div>
            )}
          </>
        ) : (
          <>
            <div style={{ fontFamily: FONT_DISPLAY, fontSize: 38, fontWeight: 650, ...NUMERALS, ...LATIN, lineHeight: 1.05 }}>
              {chosenTotals.length
                // R4: a hero names its unit in full («EGP»/«جنيه»); every amount carries one.
                ? chosenTotals.map(([cur, amt]) => `${money2(amt)} ${headlineUnitFor(cur)}`).join(' · ')
                : '—'}
            </div>
            <div style={{ fontSize: TYPE.label, color: C.muted, marginTop: 3 }}>
              {S.batchCount(chosen.length, rows.length)}
            </div>
          </>
        )}
      </div>

      {/* THE PHOTOS, to check rows against (Tarek, 2026-10-20 — the eye). Shown while the phone
          still holds them (the receipt queue); a photo it no longer holds simply has no eye. */}
      {/* AND THE WAYS OUT, at the top where he looks (Tarek, 2026-10-31: «how can I discard
          this?» — Discard sat under the last row, behind the dock). «Read again» sends the
          photos for a fresh read and takes him to them; Discard clears the review and its photos. */}
      {/* Version A (2026-10-31): the photos, «Read again» and «Discard» on ONE strip. Past three
          photos each eye is just its number, so the strip still fits one line. */}
      <ActionStrip data-batch-photos style={{ marginBottom: 10 }} items={[
        ...photos.map((p, i) => {
          const label = photos.length > 3 ? String(i + 1) : photos.length > 1 ? `${S.receiptPhoto} ${i + 1}` : S.receiptPhoto;
          return { key: p.hash, icon: 'eye', label, aria: `${S.receiptSeePhoto} ${i + 1}`,
            render: (it) => <PhotoPeek key={p.hash} base64={p.base64} trigger={(open) => <StripButton item={{ ...it, onTap: open, attrs: { 'data-photo-peek': '' } }} />} /> };
        }),
        onReread && held > 0 && { key: 'reread', icon: 'again', label: S.photoReadAgain, aria: S.batchReread, disabled: busy, onTap: onReread, attrs: { 'data-batch-reread': '' } },
        { key: 'discard', icon: 'trash', label: S.batchDiscardShort, aria: S.batchDiscard, tone: 'muted', sep: true, disabled: busy || discarding, onTap: discard, attrs: { 'data-batch-discard-top': '' } },
      ]} />

      {!settled && (
        <div style={{ display: 'flex', gap: 7 }}>
          {[[S.batchAll, true], [S.batchNone, false]].map(([label, on]) => (
            <button
              key={label} className="catchip" onClick={() => setAll(on)}
              style={{
                // A3: 42 -> TAP. These are the Select all / Clear all buttons —
            // the same pair A3 names at GLASS :539/:540.
            ...glass('chip'), flex: 1, minHeight: TAP, color: C.ink, fontSize: TYPE.label, fontWeight: 600,
              }}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      </div>

      {days.map((day) => (
        <div key={day.date || 'undated'}>
          <div style={{ fontSize: TYPE.label, fontWeight: 700, color: C.muted, margin: '14px 2px 7px' }}>
            {/* Statement rows carry ISO dates; he reads d/M/yyyy (it used to print «2026-08-26»). */}
            <span style={LATIN}>{day.date ? (isoToDmy(day.date) || day.date) : '—'}</span>
          </div>
          {day.rows.map((r) => (
            <Row
              key={rowKey(r)} row={r}
              ticked={ticks[rowKey(r)] === true}
              outcome={settled ? outcomeFor(results, r) : null}
              edit={edits[rowKey(r)]}
              isOpen={open === rowKey(r)}
              overrode={!!overridden[rowKey(r)]}
              onToggleOpen={() => setOpen(open === rowKey(r) ? null : rowKey(r))}
              {...(() => {
                const o = settled ? outcomeFor(results, r) : null;
                if (!(canEditBook && o && o.entry && (o.status === 'written' || o.status === 'duplicate'))) return {};
                return { onOpenEntry: () => openEntry(rowKey(r), o.entry), onFixEntry: (c) => fixEntryCategory(rowKey(r), o.entry, c) };
              })()}
              entryNote={entryNote[rowKey(r)] || null}
              left={!!leftOut[rowKey(r)]}
              onTick={(on) => {
                setTicks((t) => ({ ...t, [rowKey(r)]: on }));
                if (on && leftOut[rowKey(r)]) onLeaveOut(rowKey(r), false);   // ticking again un-decides it
              }}
              onLeaveOut={() => { onLeaveOut(rowKey(r), true); setTicks((t) => ({ ...t, [rowKey(r)]: false })); }}
              onOverride={() => {
                setOverridden((o) => ({ ...o, [rowKey(r)]: true }));
                setTicks((t) => ({ ...t, [rowKey(r)]: true }));
              }}
              onPick={(cat) => setEdits((e) => ({ ...e, [rowKey(r)]: { ...(e[rowKey(r)] || {}), category: cat } }))}
              onMethod={(m) => setEdits((e) => ({ ...e, [rowKey(r)]: { ...(e[rowKey(r)] || {}), method: m } }))}
              onDate={(iso) => {
                setEdits((e) => ({ ...e, [rowKey(r)]: { ...(e[rowKey(r)] || {}), date: iso } }));
                // A picked day ticks the row; clearing it unticks (it would only be refused).
                setTicks((t) => ({ ...t, [rowKey(r)]: batchDayOk(iso) }));
              }}
            />
          ))}
        </div>
      ))}

      {/**
        * SILENT TRUNCATION IS FORBIDDEN. `entries_total` above what arrived means
        * half his screenshot is missing, and the list would otherwise read as
        * complete. It says so, and says what to do about it.
        *
        * B4b VERDICT: STATIC — exempt from the Sheet by the ruled test, the
        * same one that ruled the MonthScreen caveat footnote static.
        * `truncated` derives from the jobs prop, which is settled before this
        * view mounts (jobs change only from ReceiptView, which REPLACES this
        * screen), so the note renders WITH the list on its first paint and
        * can never appear into the flow later. A static surface must not
        * pretend to arrive — an entrance on it would claim a change that did
        * not happen.
        */}
      {truncated && (
        <p style={{
          fontSize: TYPE.label, color: C.ink, ...glass('advisory'), borderRadius: RADIUS.glassWell,
          borderRadius: RADIUS.row, padding: '9px 12px', marginTop: 12, textAlign: 'center', lineHeight: 1.6,
        }}>
          {S.batchTruncated(rows.length, totalSeen)}
        </p>
      )}

      {/**
        * ═══ THE FOOTER, AND WHY «BACK» IS NOT ALWAYS ONE BUTTON ═══
        *
        * The settled screen used to offer exactly one control — «Done — back to
        * the book» — and it called `onDiscard`, which DESTROYS the draft. On a
        * clean batch that is right and there is nothing to lose. On a batch with
        * refusals it threw away rows the server had never written, from a button
        * whose word for it was «Done». (The same shape the verification pass
        * caught one level up: a whole-batch refusal rendering as a DONE screen
        * whose only exit destroyed the unwritten draft.)
        *
        * So: while anything is still outstanding, leaving KEEPS the draft — that
        * is what makes the Book's waiting count answerable tomorrow — and
        * discarding is a separate, second control that names what it destroys.
        * When nothing is outstanding the two collapse back into one button,
        * because there is then no difference between them.
        */}
      <div style={{ paddingTop: 14 }}>
        <button
          className="bigbtn"
          onClick={settled
            ? (chosen.length ? () => onConfirm(chosen)
              : outstanding > 0 ? onLeave : () => onDiscard('book'))
            : () => onConfirm(chosen)}
          disabled={busy || (!chosen.length && !settled) || chosen.length > BATCH_MAX_ROWS}
          style={{
            width: '100%', minHeight: 58, borderRadius: RADIUS.row, fontSize: TYPE.action, fontWeight: 700,
            /**
             * AMBER — this screen's primary action (ruled 2026-08-19).
             *
             * The accent is one PER SCREEN, not one per app. It was pinned to
             * EntryView by file, which enforced a global-once reading by accident
             * and would mean only one screen in the app could ever have a primary
             * action. This button writes N rows into his book in a single
             * irreversible tap — the highest-consequence control here — and
             * rendering it in harbour made it read as secondary, inverting the
             * hierarchy amber exists to encode.
             *
             * It is warm when it WRITES and cool when it merely leaves, before
             * and after a settle alike: the accent tracks the consequence, not
             * the position on the screen.
             */
            background: chosen.length && !busy ? GRADIENT.amber : (settled ? C.card : C.line),
            // Same rim as the keypad's commit: amber needs a boundary against
            // the shell (theme.js `amberRim`), and this is the higher-stakes of
            // the two buttons — it writes N rows in one tap.
            border: `1px solid ${chosen.length && !busy ? C.amberRim : C.line}`,
            color: chosen.length && !busy ? C.amberInk : C.ink,
          }}
        >
          {busy ? S.batchSending
            : chosen.length > BATCH_MAX_ROWS ? S.batchOverCap(chosen.length, BATCH_MAX_ROWS)
              : chosen.length ? S.batchConfirm(chosen.length)
                : settled ? (outstanding > 0 ? S.batchLeave : S.batchBack)
                  : S.batchNothing}
        </button>

        {/**
          * DISCARD IS ITS OWN ACT, and it says the price out loud. It appears
          * once there is a price to say — on a fully-written batch the button
          * above already is this one. Before a settle it is always there: it is
          * the screen's only way out (Tarek, 2026-10-22, «it's a little bit stuck»).
          */}
        {(!settled || outstanding > 0) && (
          <button
            className="catchip" onClick={discard} disabled={busy} data-batch-discard-bottom
            style={{
              marginTop: 10, width: '100%', minHeight: TAP, borderRadius: RADIUS.row,
              ...glass('chip'), borderRadius: RADIUS.row,
              color: C.muted, fontSize: TYPE.label,
            }}
          >
            {outstanding > 0 ? S.batchDiscardWaiting(outstanding) : S.batchDiscard}
          </button>
        )}
      </div>
      {editing && editing.item && (
        <EditSheet
          item={editing.item}
          onClose={() => setEditing(null)}
          onSaved={(entry) => { if (onEntryChanged) onEntryChanged(editing.key, entry); }}
          canRemove={supportsAction(loadBuild(), 'remove_entry')}
          onRemoved={() => { if (onEntryChanged) onEntryChanged(editing.key, null); setEditing(null); }}
        />
      )}
      </div>
    </div>
  );
}

/**
 * U3 — THE ROW'S EFFECTIVE METHOD: what the chip STATES and what the wire
 * will SEND, one answer (06 §3.10.2 — «batch rows default to Card»; the
 * Owner's 2026-08-27 ruling: a bank statement's rows are card movements by
 * definition; an explicit cash hint on the row is EVIDENCE and outranks the
 * presumption; his tap outranks everything).
 *
 * ⚠️ THIS IS A MIRROR OF `toConfirmRows`' method expression, not a second
 * opinion — the builder computes mid-loop and cannot be imported as a rule.
 * A mirror is the two-readers hazard by construction, so the U3 oracle
 * EXECUTES both sides over the whole hint × defaultMethod × edit matrix and
 * fails on the first divergence. Change either side and that suite is where
 * the drift surfaces. Exported for exactly that reason.
 */
export const effectiveMethod = (row, edit) =>
  (edit && edit.method)
  || (row.payment_hint === 'cash' ? 'Cash' : (row.defaultMethod || 'Visa'));

/** One tap, the other value — a two-value chooser needs a flip, not a menu. */
const otherMethod = (m) => (m === 'Visa' ? 'Cash' : 'Visa');

/**
 * The label is never the value (state/entryPayload.js owns that story): the
 * chip renders a LOOKUP of the wire value it holds, per locale.
 */
const methodLabel = (m) => (m === 'Visa' ? S.methodCard : S.methodCash);

/**
 * A duplicate that has not been deliberately overridden blocks the tick.
 *
 * `inBatch` and a book `match` both block; `checked:false` does NOT — that is
 * §3.5 and the fail-direction rule: the dedupe gate fails OPEN because it
 * protects capture, and "we could not look" is not evidence of a duplicate.
 * Unticking there would be the app inventing a suspicion it does not hold.
 */
function blockedByDup(row, overridden) {
  if (overridden && overridden[rowKey(row)]) return false;
  if (row.twinOf) return true;
  const d = row.dupBook;
  return !!(d && d.checked && d.match);
}

/**
 * ⚠️ `outcomeOf` USED TO LIVE HERE. It is `outcomeMap`/`outcomeFor` in
 * `state/batchDraft.js` now — unmoved in behaviour, including the length guard
 * that returns NOTHING rather than sliding answers one place along. It moved
 * because the unsettled COUNT needs the same mapping, and two readers of one
 * mapping is the shape that has cost this project the most: the «This week 0»
 * gate held at the headline while the metric cards printed «▼100%» in smaller
 * type from their own copy of the question.
 */

/** The reason a non-writable row is on screen at all, in words. */
function statusNote(row) {
  switch (row.row_status) {
    case 'declined': return { text: S.batchDeclined, tone: 'bad' };
    case 'incoming': return { text: S.batchIncoming, tone: 'bad' };
    case 'pending': return { text: S.batchPending, tone: 'warn' };
    case 'roundup': return { text: S.batchRoundup(row.aggregate_count), tone: 'warn' };
    case 'unclear': return { text: S.batchUnclear, tone: 'warn' };
    default: return null;
  }
}

/** The earliest day a statement row may carry: the server's SLIP_DATE_BACK_DAYS (60). */
function batchMinDate() {
  const t = cairoParts();
  const d = new Date(Date.UTC(t.y, t.m - 1, t.d - 60));
  return d.toISOString().slice(0, 10);
}

/** A picked day the server will take (iOS's picker ignores min/max): today−60 … today. */
function batchDayOk(iso) {
  const t = cairoParts();
  const today = `${t.y}-${String(t.m).padStart(2, '0')}-${String(t.d).padStart(2, '0')}`;
  return !!iso && iso >= batchMinDate() && iso <= today;
}

function Row({ row, ticked, outcome, edit, isOpen, overrode, left = false, onToggleOpen, onOpenEntry = null, onFixEntry = null, entryNote = null, onTick, onLeaveOut, onOverride, onPick, onMethod, onDate }) {
  /**
   * Per-row, collapsing when the row closes — 27 chips left open on every row
   * would turn the reconciliation list back into the five-row grid EntryView
   * retired. A picked category that lives outside SHORT_LIST renders via the
   * `category === c` highlight once expanded; the collapsed view already shows
   * the chosen name in the row's chip line.
   */
  const [catsOpen, setCatsOpen] = useState(false);
  // «Don't log it» removes the button he pressed; focus returns to the row (audit 2026-10-20).
  const titleRef = useRef(null);
  const writable = isWritable(row.row_status);
  const note = statusNote(row);
  const dup = row.dupBook;
  const bookDup = dup && dup.checked && dup.match;
  const unchecked = dup && dup.checked === false;
  // A logged row shows what his BOOK holds — after an edit, the edited category.
  const category = (outcome && outcome.entry && outcome.entry.category) || (edit && edit.category) || row.category;
  const method = effectiveMethod(row, edit);
  const settled = !!outcome;

  /**
   * ——— A REFUSAL AT CONFIRM TIME IS STILL A QUESTION FOR HIM.
   *
   * `book_duplicate` is the only outcome an override answers, because `dupAck`
   * is the only thing the server is waiting for. The row was NOT written; the
   * server found a match in his book and stopped, which is the dedupe gate
   * doing its job — and «two identical coffees in one day are two coffees» is
   * why the gate asks rather than decides.
   *
   * The evidence is the server's own match when it sent one (§3.5 `dupBook`),
   * and the extraction-time match otherwise. Never a fabricated row: if neither
   * exists he gets the sentence and the choice, with no box pretending to show
   * him something we do not have.
   */
  const retryable = isRetryable(outcome);
  const awaitingRetry = retryable && overrode;
  const matchRow = settled
    ? ((outcome.dupBook && outcome.dupBook.match) || (bookDup ? dup.match : null))
    : (bookDup ? dup.match : null);
  const showOverride = (settled ? retryable : !!bookDup) && !overrode;
  // Nothing to open is nothing to tap: a written row's title is not a control.
  // A LOGGED row opens too (Tarek, 2026-10-31): its category, and «Edit» for the rest.
  const logged = !!onOpenEntry;
  const canOpen = !settled || showOverride || logged;
  const tap = onToggleOpen;
  const TitleTag = canOpen ? 'button' : 'div';

  const tone = {
    bad: { fg: C.conflictInk, bg: C.conflictBg },
    warn: { fg: C.sandInk, bg: C.sand },
  };

  // G06 (v4 tokens): a row is glass; its STATE picks the tier — written/failed
  // keep their state tints, a duplicate is the terracotta alert glass, a row
  // that can never be written is quiet chip glass.
  const surface = settled
    ? (outcome.status === 'written' ? { background: STATE_BOX.ok.bg, border: `1px solid ${STATE_BOX.ok.border}` }
      : outcome.status === 'error' ? { background: STATE_BOX.error.bg, border: `1px solid ${STATE_BOX.error.border}` }
        : glass('advisory'))
    : !writable ? glass('chip')
      : (bookDup || row.twinOf) ? glass('alert') : glass('card');

  return (
    <div style={{
      ...surface,
      borderRadius: RADIUS.row, marginBottom: 7,
      opacity: settled && outcome.status !== 'written' ? 0.75 : 1,
    }}>
      {/* The WHOLE row opens it, not only its words (usage audit 2026-10-29: 16 dead
          taps on the blank space and the amount). The name stays the one accessible
          control; the tick and the method chip stop their tap here. */}
      <div data-batch-row-hit onClick={canOpen ? tap : undefined}
        style={{ display: 'flex', alignItems: 'center', gap: 11, padding: '10px 12px', minHeight: 56, cursor: canOpen ? 'pointer' : undefined }}>
        {/**
          * A NON-WRITABLE ROW HAS NO TICK AT ALL — not a disabled one. A control
          * he cannot use is a question about why; the reason is in words instead.
          */}
        {settled ? (
          <span style={{
            flex: '0 0 26px', textAlign: 'center',
            color: awaitingRetry ? C.harbor : C.muted, fontWeight: awaitingRetry ? 700 : 400,
          }}>
            {awaitingRetry ? '✓'
              : outcome.status === 'written' ? '✓' : outcome.status === 'error' ? '!' : '·'}
          </span>
        ) : writable ? (
          <button
            onClick={(e) => { e.stopPropagation(); onTick(!ticked); }}
            role="checkbox"
            aria-checked={ticked}
            aria-label={row.merchant_display || row.description || ''}
            style={{
              // R3 (Tarek 2026-10-09): a 48pt target around the 30px box — the
              // −9px margin keeps its footprint at 30, so the row does not move;
              // the extra reach sits in the row's padding and the 11px gap.
              flex: `0 0 ${TAP}px`, width: TAP, height: TAP, margin: -9, padding: 0,
              display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'transparent',
            }}
          >
            <span aria-hidden style={{
              // geometry exemption (ruling 4): a 30px checkbox — its radius is
              // bounded by its own dimensions, and a surface token would clamp
              // it toward a circle: an affordance change, not a style.
              width: 30, height: 30, borderRadius: 8, boxSizing: 'border-box',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              // Unticked edge in muted (6.4:1), not line (1.35:1): duplicates and undated rows START
              // unticked, so this empty box is the thing to find (audit 2026-10-20).
              border: `2px ${ticked ? 'solid' : 'dashed'} ${ticked ? C.harbor : C.muted}`,
              background: ticked ? C.harbor : 'transparent',
              color: C.onDark, fontSize: 16, fontWeight: 700,
            }}>
              {ticked ? '✓' : ''}
            </span>
          </button>
        ) : (
          <span style={{ flex: '0 0 30px', textAlign: 'center', color: C.muted, fontSize: TYPE.action }}>✕</span>
        )}

        <div style={{ flex: 1, minWidth: 0 }}>
          {/* G06: the name owns the first line; its hit area is padded out to the
              48pt floor and pulled back with a negative margin, so the row does
              not grow. It is the row's one keyboard / VoiceOver door to open. */}
          <TitleTag
            ref={titleRef}
            onClick={canOpen ? (e) => { e.stopPropagation(); tap(); } : undefined}
            aria-expanded={canOpen && tap === onToggleOpen ? isOpen : undefined}
            data-batch-logged={logged ? '' : undefined}
            style={{ display: 'block', width: '100%', textAlign: 'start', background: 'transparent',
              padding: canOpen ? '13px 0' : 0, margin: canOpen ? '-13px 0' : 0 }}
          >
            <span style={{
              // maxWidth: inside a <button> a block child sizes to its TEXT, not
              // to the button — the name overflowed under the method chip, hidden
              // while the chip was opaque and shown through it once it was glass.
              display: 'block', maxWidth: '100%', fontSize: TYPE.body, fontWeight: 600,
              whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', ...ISOLATE,
            }}>
              {/* Printed AS THE BANK PRINTED IT, truncation included — that is what
                  lets him match this list against the picture in his hand.
                  UX pass 2026-08-30: `dir="auto"` REMOVED, same defect and same fix
                  as the Book ledger row. The bank prints merchant names in Latin,
                  so `dir="auto"` resolved this block LTR and drifted it to the row's
                  LEFT while its own status/category meta stayed at the RIGHT — one
                  batch row split across the card. ISOLATE still orders the glyphs;
                  inheriting the paragraph direction puts the name at the start edge,
                  above its meta, in both locales. */}
              {row.merchant_display || row.description || '—'}
            </span>
          </TitleTag>
          {/* The second line, as G06 draws it: state · category · [method]. A tap
              on it reaches the row's own handler above. */}
          <div
            style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', fontSize: TYPE.label, color: C.muted, marginTop: 2 }}
          >
            {/**
              * FOUR ANSWERS, FOUR SENTENCES. `duplicate` means WE wrote this row
              * on an earlier attempt — it is in his book. `book_duplicate` means
              * the server refused and wrote NOTHING. One is finished and the
              * other is waiting for him, and the old code gave both «was already
              * logged», which hides a possibly-real expense behind a word that
              * says it is handled. (The same «two cases must never render
              * identically» rule that keeps «we could not check» apart from «we
              * checked and it is clean».)
              */}
            {settled && (
              <b style={{
                color: awaitingRetry ? C.harbor
                  : outcome.status === 'written' ? C.settledInk : C.conflictInk,
              }}>
                {awaitingRetry ? S.batchRetryPending
                  : outcome.status === 'removed' ? S.batchRemoved
                  : outcome.status === 'written' ? S.batchWritten
                    : outcome.status === 'error' ? S.batchErrored
                      : outcome.status === 'book_duplicate' ? S.batchRefusedDup
                        : S.batchSkippedDup}
              </b>
            )}
            {!settled && note && (
              <span style={{
                padding: '2px 8px', borderRadius: RADIUS.capsule, fontWeight: 700,
                background: tone[note.tone].bg, color: tone[note.tone].fg,
              }}>{note.text}</span>
            )}
            {!settled && row.twinOf && <span style={{ color: C.conflictInk, fontWeight: 700 }}>{S.batchDupBatch}</span>}
            {!settled && bookDup && <span style={{ color: C.conflictInk, fontWeight: 700 }}>{S.batchDupBook}</span>}
            {/**
              * «WE COULD NOT LOOK» IS NOT «WE LOOKED AND IT IS CLEAN» (§3.5).
              * The row keeps its default — unticking would invent a suspicion —
              * and differs in WORDS. The two must never render identically.
              */}
            {left && !(settled && outcome && (outcome.status === 'written' || outcome.status === 'duplicate')) && (
              <b data-batch-left style={{ color: C.muted }}>{S.batchLeftOut}</b>
            )}
            {!settled && !left && unchecked && <span>{dup.reason === 'no_date' ? S.batchDupNoDate : S.batchDupUnchecked}</span>}
            {!settled && writable && !category && (
              <span style={{ padding: '2px 8px', borderRadius: RADIUS.capsule, background: C.mist, fontWeight: 700 }}>
                {S.batchNeedCategory}
              </span>
            )}
            {category && <span dir="auto">{categoryLabel(category)}</span>}
            {entryNote && entryNote !== 'saved' && (
              <span data-batch-entry-note style={{ color: entryNote === 'failed' ? C.conflictInk : C.muted }}>
                {entryNote === 'failed' ? S.batchOpenFailed : S.batchOpening}
              </span>
            )}

          {/**
            * U3 — THE METHOD CHIP, on the collapsed row (§3.10.2: the review
            * screen SHOWS the chip; a tap still overrides). Pre-selected to
            * Card through `effectiveMethod` — the same answer the wire sends —
            * and one tap flips it, riding the SAME edits overlay the category
            * picker uses, into the one wire builder. It exists exactly where
            * the decision is live: a written row's method is a fact in his
            * book, a non-writable row's is a method on money that will not
            * move — neither gets a control.
            */}
            {!settled && writable && (
              <button
                className="catchip"
                onClick={(e) => { e.stopPropagation(); onMethod(otherMethod(method)); }}
                aria-label={`${S.entryMethod}: ${methodLabel(method)}`}
                style={{
                  // R3: a 48pt target around a G06-sized pill — 6px of the
                  // extra reach sits above, 18px below in the row's own padding.
                  minHeight: TAP, margin: '-6px 0 -18px', padding: '6px 0 18px',
                  background: 'transparent', display: 'inline-flex', alignItems: 'flex-start',
                }}
              >
                <span style={{ padding: '2px 9px', borderRadius: RADIUS.capsule, background: C.mist,
                  color: C.ink, fontSize: TYPE.label, fontWeight: 700, whiteSpace: 'nowrap' }}>
                  {methodLabel(method)}
                </span>
              </button>
            )}
          </div>
        </div>

        {/* A null amount renders —, never 0. An aggregate has no single figure. */}
        <span style={{ fontFamily: FONT_DISPLAY, fontSize: 16.5, fontWeight: 650, ...LATIN, ...NUMERALS }}>
          {/* The unit rides the row whenever it is not the home default —
              'UNKNOWN' included, rendered as ؟: a figure whose currency nobody
              read must not sit indistinguishable from pounds, because ticking
              it writes it as pounds (server rule: UNKNOWN → EGP). */}
          {row.amount == null ? '—'
            : `${money2(Math.abs(row.amount))} ${row.currency === 'UNKNOWN' ? '؟' : unitFor(row.currency || 'EGP')}`}
        </span>
      </div>

      {/* NO DATE READ — he picks the day here, before sending or after the server refused it
          (bad_date); without it the row could never reach his book from this screen. */}
      {/* Also when the server refused a date it READ (older than 60 days, a misread year). */}
      {writable && onDate && (settled ? (outcome.status === 'error' && outcome.error === 'bad_date') : !row.date) && (
        <label data-batch-date style={{ display: 'block', padding: '0 12px 12px', fontSize: TYPE.label, fontWeight: 700, color: edit && edit.date ? C.muted : C.conflictInk }}>
          {S.batchPickDay}
          <DateField value={edit && edit.date ? isoToDmy(edit.date) : ''} invalid={!(edit && edit.date)} min={batchMinDate()}
            onChange={(dmy) => onDate(dmyToIso(dmy) || undefined)}
            style={{ display: 'block', width: '100%', marginTop: 6, boxSizing: 'border-box', padding: '0 12px',
              borderRadius: RADIUS.inset, border: `1px solid ${C.line}`, background: C.card, color: C.ink, fontSize: 16, fontWeight: 400 }} />
        </label>
      )}

      {isOpen && canOpen && (
        <div style={{ padding: '0 12px 12px' }}>
          {/**
            * THE MATCHED ROW ITSELF, so he judges rather than trusts — and the
            * override REPLACES the tick rather than sitting beside it, which is
            * the shape already proven on the SMS duplicate.
            *
            * THE SAME PANEL SERVES BOTH REFUSALS, deliberately. The pre-settle
            * one answers what the extraction found; the post-settle one answers
            * what the WRITE found, and until now only the first had a door — so
            * a row refused at confirm could be captured only by photographing
            * the statement again. Two panels would be two places for one rule to
            * drift apart in.
            */}
          {showOverride && (
            <>
              {/* No evidence, no evidence box — the sentence and the choice
                  stand on their own rather than framing an empty space. */}
              {matchRow && (
                <>
                  <div style={{ fontSize: TYPE.label, fontWeight: 600, color: C.conflictInk }}>{S.batchDupBookIntro}</div>
                  {/* TYPE.label, not caption (design audit 2026-11-01): ruling 2 — the book's row is shown only here. */}
                  <div data-dup-evidence style={{
                    background: C.shell, border: `1px solid ${C.line}`, borderRadius: RADIUS.inset,
                    padding: '9px 11px', fontSize: TYPE.label, marginTop: 6, lineHeight: 1.6, ...ISOLATE,
                  }} dir="auto">
                    <span style={LATIN}>{matchRow.date}</span> · {matchRow.description} ·{' '}
                    <span style={LATIN}>{money(matchRow.amount)} {unitFor(matchRow.currency || 'EGP')}</span>
                  </div>
                </>
              )}
              {/* TWO WAYS OUT, side by side (Tarek, 2026-10-20: «there should be another button
                  saying Discard … if I don't want to log it»): leave it out — the expected
                  answer to a duplicate, so it leads — or log it anyway. */}
              <div style={{ display: 'flex', gap: 8, marginTop: 9 }}>
                <button
                  data-batch-discard className="catchip" onClick={() => {
                    onLeaveOut(); onToggleOpen();
                    requestAnimationFrame(() => titleRef.current && titleRef.current.focus && titleRef.current.focus());
                  }}
                  style={{
                    flex: 1, minHeight: TAP, borderRadius: RADIUS.row,
                    background: C.harbor, border: 'none', color: C.onDark, fontSize: 15, fontWeight: 700,
                  }}
                >
                  {S.batchLeaveOut}
                </button>
                <button
                  className="catchip" onClick={onOverride}
                  style={{
                    flex: 1, minHeight: TAP, borderRadius: RADIUS.row,
                    background: C.card, border: `1px solid ${C.conflictLine}`,
                    color: C.conflictInk, fontSize: 15, fontWeight: 700,
                  }}
                >
                  {S.batchSaveAnyway}
                </button>
              </div>
            </>
          )}
          {/* «save anyway» on a duplicate brings the picker back — it used to land as ❓ (audit 2026-10-10) */}
          {logged && (
            <button data-batch-edit-entry className="catchip" onClick={onOpenEntry}
              style={{ ...glass('chip'), width: '100%', minHeight: TAP, marginBottom: 8, color: C.ink, fontSize: TYPE.label, fontWeight: 700 }}>
              {S.batchEditEntry}
            </button>
          )}
          {((!settled && writable && (!bookDup || overrode)) || logged) && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {/**
                * FIELD-FOUND (Tarek, 2026-08-24, first real batch): the picker
                * offered SHORT_LIST with no way out — six base categories, and
                * his six per-install extras plus fifteen others simply
                * UNREACHABLE on the one screen classifying a whole bank
                * statement. EntryView had solved this (showAll) the day the
                * chip grid shipped; the pattern just never crossed files. Same
                * expansion here, per row.
                */}
              {/* The full list unfolds on shelves (2026-11-01); collapsed, the short list below. */}
              {catsOpen && (
                <CategoryShelves selected={category} wrap={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {(cats) => cats.map((c) => (
                <button
                  key={c} className="catchip" onClick={() => (logged ? onFixEntry(c) : onPick(c))} disabled={logged && entryNote === 'saving'}
                  style={{
                    // A3: 44 -> TAP, senior touch floor.
                    padding: '9px 13px', minHeight: TAP, borderRadius: RADIUS.capsule,
                    ...glass('chip'), ...(category === c ? { background: SELECTED_TINT, border: SHEET.pickedRim } : null),
                    color: C.ink,
                    fontSize: TYPE.label, fontWeight: category === c ? 700 : 500,
                    display: 'inline-flex', alignItems: 'center', gap: 7, paddingInlineStart: 6,
                  }}
                  dir="auto"
                >
                  <CategorySign category={c} size={26} />
                  <span>{category === c ? '✓ ' : ''}{categoryLabel(c)}</span>
                </button>
                  ))}
                </CategoryShelves>
              )}
              {(catsOpen ? [] : shortCategories()).map((c) => (
                <button
                  key={c} className="catchip" onClick={() => (logged ? onFixEntry(c) : onPick(c))} disabled={logged && entryNote === 'saving'}
                  style={{
                    // A3: 44 -> TAP, senior touch floor.
                    padding: '9px 13px', minHeight: TAP, borderRadius: RADIUS.capsule,
                    ...glass('chip'), ...(category === c ? { background: SELECTED_TINT, border: SHEET.pickedRim } : null),
                    color: C.ink,
                    fontSize: TYPE.label, fontWeight: category === c ? 700 : 500,
                    display: 'inline-flex', alignItems: 'center', gap: 7, paddingInlineStart: 6,
                  }}
                  dir="auto"
                >
                  <CategorySign category={c} size={26} />
                  <span>{category === c ? '✓ ' : ''}{categoryLabel(c)}</span>
                </button>
              ))}
              {!catsOpen && (
                <button
                  className="catchip" onClick={() => setCatsOpen(true)}
                  style={{
                    // A3: 44 -> TAP, senior touch floor.
                    padding: '9px 13px', minHeight: TAP, borderRadius: RADIUS.capsule,
                    background: 'transparent', color: C.harborInk,
                    border: `1px dashed ${C.harbor}`, fontSize: TYPE.label, fontWeight: 600,
                  }}
                >
                  {S.more}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * THE EXTRACTION EXPIRED — his edits did not.
 *
 * The server's reading lives six hours (Apps Script's ceiling). His ticks and
 * corrections are the expensive part and are kept locally for as long as he
 * likes; only the cheap part expires. So this never silently drops the draft and
 * never sends it hoping — it says what happened and offers one fresh read, after
 * which his edits re-attach by index.
 */
function Expired({ onResnap, onDiscard, busy }) {
  return (
    <div style={{ textAlign: 'center', paddingTop: 40 }}>
      <div data-geometry="empty-state-illustration" style={{ fontSize: 44 }}>🧾</div>
      <p style={{ fontSize: 16, lineHeight: 1.7, color: C.ink, margin: '12px auto 18px', maxWidth: 300 }}>
        {S.batchExpired}
      </p>
      <button
        className="bigbtn" onClick={onResnap} disabled={busy}
        style={{
          width: '100%', minHeight: 56, borderRadius: RADIUS.row, background: GRADIENT.harbor,
          color: C.onDark, fontSize: 17, fontWeight: 700,
          display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10,
        }}
      >
        {busy ? S.batchSending : <><CameraIcon />{S.batchResnap}</>}
      </button>
      <button
        className="catchip" onClick={onDiscard}
        style={{
          marginTop: 10, minHeight: TAP, padding: '0 16px', borderRadius: RADIUS.row,
          background: 'transparent', border: `1px solid ${C.line}`, color: C.muted, fontSize: TYPE.label,
        }}
      >
        {S.batchDiscard}
      </button>
    </div>
  );
}
