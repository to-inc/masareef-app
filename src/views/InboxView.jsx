import { useState, useRef, useEffect } from 'react';
import { C, FONT_DISPLAY, FONT_UI, NUMERALS, RADIUS, TAP, TYPE, glass, unitSize, SHEET, GLASS_DIVIDER } from '../theme.js';
import { S, DIR, unitFor } from '../i18n/strings.js';
import { money, money2, ABSENT } from '../lib/format.js';

// Every amount carries its unit, EGP included (audit 2026-10-10: was amountWithCurrency's «12.5 EUR» / bare pounds).
// An absent amount stays the glyph alone — no unit beside a figure that does not exist.
const withUnit = (amount, currency) => {
  const base = money(amount);
  return base === ABSENT ? ABSENT : `${base} ${unitFor(currency || 'EGP')}`;
};
import { SectionLabel, Chip, LATIN, ISOLATE, ReadProgress } from '../components/Primitives.jsx';
import { expectedReadMs } from '../state/readTimes.js';
import { OutcomeNote, CategoryActions } from '../components/CategoryPicker.jsx';
import { cardKey, reconcile, remaining, needsHim, headlineFor } from '../state/inboxOutcomes.js';
import { findLookalikes } from '../state/duplicates.js';
import { supportsAction, loadBuild } from '../state/capabilities.js';
import { removeEntry } from '../api/index.js';
import EditSheet from './EditSheet.jsx';
import { jobLabel } from './ReceiptView.jsx';
import { effectiveStage } from '../state/receiptStages.js';
import { photoNeedsHim } from '../state/needsYou.js';
import { thumbUrl, revokeThumb } from '../lib/jobThumb.js';
import PhotoActions from '../components/PhotoActions.jsx';
import { RemovedRow, usePhotoUndo, photoName } from '../components/UndoInPlace.jsx';
import { withGhost } from '../state/photoUndo.js';
import { getDisplayCurrency } from '../state/display.js';
import { outcomeForRemove } from '../state/removeOutcome.js';

/**
 * The Inbox is where the 5-second law is won or lost. Each card is one purchase
 * the bank already told us about; the only thing missing is which category it
 * belongs to. If we guessed it, that is ONE tap on a button big enough to hit
 * without looking.
 *
 * WS3-C (2026-08-03): a card also has to SHOW what became of that tap. It used
 * to vanish optimistically and come back on the next refetch with no trace, so
 * "done" and "the write failed" looked identical — see state/inboxOutcomes.js
 * for the field report. `settled` is that record, keyed by `cardKey`, and it is
 * what makes a confirmed card stay confirmed on screen no matter what the
 * server keeps sending.
 */
/**
 * U4 — DUPLICATE PAIRS (06 §3.9, the Owner's ruling 2026-08-27): «show
 * duplicates… choose which one to keep and which one to remove; if we remove
 * one, the other stays; if we keep one, the other stays.»
 *
 * ——— WHERE PAIRS COME FROM. `findLookalikes` — the ONE detector the Book's
 * report card already rides (state/duplicates.js; test-duplicates owns its
 * semantics) — read over the Inbox's own `pending[]`, because those rows carry
 * a server-authored tab + rowHint: the identity §3.9's guard needs. This is a
 * PROJECTION of the detector's groups into pairs, never a second detector.
 *
 * ——— THE HONEST SUBSET, pinned as such. Actionable pairs exist only among
 * pending rows; booked non-pending rows keep the Book's report-only card
 * (docs/09 §4 hands that removal to human hands until the shell can hand this
 * surface today's rows too — a named residual). Groups of 3+ are legible but
 * NOT pairwise-actionable: §3.9 resolves PAIRS, and choosing an arbitrary
 * pair inside a trio would be a guess about which two are the same expense.
 */
export function pairsFrom(pending) {
  const list = Array.isArray(pending) ? pending : [];
  const report = findLookalikes(list.map((p) => (p && p.match) || null));
  const pairs = [];
  const bigGroups = [];
  for (const g of report.groups) {
    const items = g.rows.map((r) => list[r.at]);
    if (g.rows.length === 2) pairs.push({ key: g.key, tier: g.tier, items, apart: g.apart || 0 });
    else bigGroups.push({ key: g.key, tier: g.tier, count: g.rows.length, items });
  }
  return { pairs, bigGroups, unpriced: report.unpriced };
}

/**
 * Which fields DIFFER between the two rows — the card makes exactly these
 * prominent, because the difference is what the decision turns on. Amount
 * and currency are equal by the detector's own key; the day differs only in a
 * one-day-apart pair; so what can differ is the day, method, words, category.
 */
export function pairDiffs(a, b) {
  const x = a || {};
  const y = b || {};
  const fold = (s) => String(s == null ? '' : s).toLowerCase().replace(/\s+/g, ' ').trim();
  const out = [];
  if (String(x.date || '').trim() !== String(y.date || '').trim()) out.push('date');
  if ((x.method === 'Visa' ? 'Visa' : 'Cash') !== (y.method === 'Visa' ? 'Visa' : 'Cash')) out.push('method');
  if (fold(x.description) !== fold(y.description)) out.push('description');
  if (fold(x.category) !== fold(y.category)) out.push('category');
  return out;
}

/**
 * The server's answer → the pair's state. Strict `ok === true`; a replayed
 * remove answers ok too (`already` — a settled outcome). `unknown_action` is
 * the ENGINE state — the deployed backend has no `remove_entry` yet, and the
 * voice door's era taught what a client does about a verb the server lacks:
 * say so, honestly, and light nothing that can only fail.
 */
export { outcomeForRemove } from '../state/removeOutcome.js';

export default function InboxView({
  pending, settled = {}, onConfirm, onConfirmMany,
  // The header's photos switch: the «Photos» list's open state lives in the shell, so
  // the button and the list's own header always agree. Absent (suites), the list keeps its own.
  photosOpen, onPhotosToggle, photosAsked = true,
  /**
   * U4 — the serving backend's advertisement (fail closed) and the pairs'
   * outcome seed, both in the house SSR pattern: props defaulting to the live
   * reads, so a suite renders every state without a storage shim and the
   * live app is unmoved.
   */
  build = loadBuild(),
  initialPairOutcomes = null,
  onResolved = null,
  /**
   * E-002 — the review card's edit door. A pending row carries the SERVER's
   * own tab + rowHint + match, the exact identity EditSheet posts, so this is
   * the Book's door re-used — not a second editor. After a save the list
   * refetches (`onEdited`): the server's re-read is the truth, not a guess.
   */
  onEdited = null,
  initialEditing = null,
  initialStaleOpen = false, // SSR seam: render the older group unfolded
  photos = [],               // the receipt queue — «Photos being processed» (2026-10-10)
  onOpenPhoto = null,
}) {
  const [editing, setEditing] = useState(initialEditing);
  // v4 P6: «سيبها لبعدين» moves a card to the END of the queue; it writes nothing.
  const [skipped, setSkipped] = useState([]);
  // E-011 — rows he removed from the edit sheet leave the list at once; the
  // refetch (`onEdited`) then makes it the server's word, not ours.
  const [removedHere, setRemovedHere] = useState(() => new Set());
  const canEdit = supportsAction(build, 'edit_entry');
  const openEdit = canEdit ? (item) => setEditing(item) : null;
  /**
   * What happened to each PAIR, keyed by the detector's own group key. A
   * `done` outcome carries `removedKey` — the removed row's settle key — and
   * that row leaves the list below, so the headline counts the screen it
   * heads. (The tab badge is App-owned and catches up on its next refetch —
   * a named residual, not a silent one.)
   */
  const [pairOutcomes, setPairOutcomes] = useState(initialPairOutcomes || {});
  const dup = pairsFrom(pending);
  const removedKeys = new Set(
    Object.values(pairOutcomes)
      .filter((o) => o && o.status === 'done' && o.removedKey)
      .map((o) => o.removedKey),
  );
  const rows = reconcile(pending, settled).filter((r) => !removedKeys.has(r.key) && !removedHere.has(r.key));
  // A row can sit in two one-day-apart pairs. Once it is removed in one, the other pair
  // would offer it again as if it were still there — so that pair leaves the screen
  // (audit 2026-12-13). A pair with an outcome of its own stays, to show what happened.
  const livePairs = dup.pairs.filter((pair) => pairOutcomes[pair.key]
    || !pair.items.some((it) => it && (removedKeys.has(cardKey(it)) || removedHere.has(cardKey(it)))));

  const canRemove = supportsAction(build, 'remove_entry');
  const resolvePair = async (pair, removeIdx) => {
    const target = pair.items[removeIdx];
    if (!target) return;
    setPairOutcomes((s) => ({ ...s, [pair.key]: { status: 'saving' } }));
    let res = null;
    let threw = false;
    try {
      // The pending row's OWN identity, echoed — tab + rowHint are
      // server-authored, match is the optimistic-concurrency claim. No
      // sourceHash is invented: pending[] carries none (§2.2), and §3.9's
      // guard is «like edit_entry», whose guard is the match itself.
      res = await removeEntry({ tab: target.tab, rowHint: target.rowHint, match: target.match });
    } catch { threw = true; }
    const out = outcomeForRemove(res, threw);
    if (out.status === 'done') {
      out.removedKey = cardKey(target);
      out.removedIdx = removeIdx;
    }
    setPairOutcomes((s) => ({ ...s, [pair.key]: out }));
    if (out.status === 'done' && onResolved) onResolved(pair, target);
  };

  if (rows.length === 0) {
    // The «Photos» list can open on an empty To review too — the header's photos
    // button lands here, and it landed on nothing (Tarek's debug send, 2026-10-13).
    return (
      <div>
      <PhotosBar jobs={photos} onOpen={onOpenPhoto} open={photosOpen} onToggle={onPhotosToggle} showEmpty={photosAsked} />
      {/* ONE QUEUE (design audit 2026-10-18, UX 4): «All logged» only when nothing
          needs him — a photo ready to check or one that could not be read does. */}
      {!photosNeedHim(photos) && (
      <div data-all-logged style={{ textAlign: 'center', paddingTop: 72 }}>
        <div data-geometry="empty-state-illustration" style={{ fontSize: 52 }}>🍵</div>
        <div style={{ fontFamily: FONT_DISPLAY, fontSize: TYPE.section, fontWeight: 650, color: C.harborInk, marginTop: 10 }}>
          {S.inboxEmptyTitle}
        </div>
        <div style={{ color: C.muted, fontSize: TYPE.body, marginTop: 8, lineHeight: 1.6, maxWidth: 280, marginInline: 'auto' }}>
          {S.inboxEmptyBody}
        </div>
      </div>
      )}
      </div>
    );
  }

  // The server tags anything older than PENDING_STALE_DAYS. Fresh rows are the
  // daily list; stale ones live behind one card. Burying today's two purchases
  // under forty months-old travel rows would turn a 5-second chore into a
  // backlog — which is the exact friction the whole design exists to prevent.
  const fresh = rows.filter((r) => !r.item.stale);
  const stale = rows.filter((r) => r.item.stale);
  /**
   * THE HEADLINE COUNTS EVERY ROW, INCLUDING THE FOLDED ONES (finding S3).
   *
   * It used to count `fresh` while the tab badge counted all of `pending`, so
   * the app showed a red 4 over a list headed «2 عمليات مستنية». Both numbers
   * were defensible and together they were a contradiction on the home screen —
   * the same class of thing `needsHim` exists to make impossible between the
   * badge, the header and the buttons.
   *
   * Counting everything here is the honest direction rather than teaching the
   * badge to count fresh: the four rows all need him, and the two that are old
   * are folded, not cancelled. The arithmetic is now visible on one screen —
   * two cards, plus «مصاريف قديمة (2)» right under them, equals the four the
   * badge claims.
   */
  /**
   * v4 P6 (R18) — REVIEW ONE AT A TIME. The queue is the fresh rows that still
   * need him, in their own order, with anything he skipped moved to the end.
   * Filing the focus card settles it and the next one slides in. The bulk
   * «file all N» button is DROPPED in focus mode (R18).
   */
  const needing = fresh.filter((r) => needsHim(r.outcome));
  const queue = focusQueue(needing, skipped);
  const current = queue[0] || null;
  const total = fresh.length;
  const position = total - needing.length + 1;
  const head = headlineFor(fresh);
  const FINISHED = { saving: S.cardSaving, queued: S.cardQueued, done: S.reviewDone, waiting: S.reviewDone };

  return (
    <div>
      <PhotosBar jobs={photos} onOpen={onOpenPhoto} open={photosOpen} onToggle={onPhotosToggle} showEmpty={photosAsked} />
      {(livePairs.length > 0 || dup.bigGroups.length > 0) && (
        <div style={{ marginBottom: 6 }}>
          <SectionLabel>{S.dupPairTitle}</SectionLabel>
          {livePairs.map((pair) => (
            <PairCard
              key={pair.key}
              pair={pair}
              outcome={pairOutcomes[pair.key] || null}
              canRemove={canRemove}
              onRemove={(idx) => resolvePair(pair, idx)}
            />
          ))}
          {dup.bigGroups.map((g) => (
            <GroupCard key={g.key} group={g} />
          ))}
        </div>
      )}

      {total > 0 && current && (
        <>
          {/* «1 من 3» and its dots — where he is, never a score. */}
          <div aria-live="polite" style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 10, fontSize: TYPE.label, color: C.muted, fontWeight: 600 }}>
            {S.reviewProgress(Math.min(position, total), total)}
            {total <= 8 && (
              <span aria-hidden style={{ display: 'flex', gap: 5 }}>
                {fresh.map((r, i) => (
                  // geometry exemption (ruling 4): progress dots — a 6px pill, its corner bounded by its height
                  <span key={r.key} style={{ width: i === Math.min(position, total) - 1 ? 18 : 6, height: 6, borderRadius: 3, background: i === Math.min(position, total) - 1 ? C.harbor : SHEET.handle }} />
                ))}
              </span>
            )}
          </div>
          <div style={{ position: 'relative', paddingTop: 22 }}>
            {queue.length > 1 && (
              // The card behind says «more are waiting» — nothing else.
              <div aria-hidden style={{ ...glass('peek'), position: 'absolute', insetInline: 14, top: 34, bottom: -12 }} />
            )}
            <PendingCard
              key={current.key}
              item={current.item}
              outcome={current.outcome}
              onConfirm={onConfirm}
              onOpenEdit={openEdit}
              onSkip={queue.length > 1 ? () => setSkipped((sk) => [...sk.filter((k) => k !== current.key), current.key]) : null}
              focus
            />
          </div>
        </>
      )}
      {total > 0 && !current && (
        <div aria-live="polite" style={{ textAlign: 'center', padding: '40px 0 24px', fontFamily: FONT_DISPLAY, fontSize: TYPE.section, fontWeight: 650, color: C.harborInk }}>
          {FINISHED[head.kind]}
        </div>
      )}

      {/**
        * JUST FILED (Tarek's ruling, 2026-10-10 — amends R18's «a filed card
        * leaves»): one card is still reviewed at a time, but a filed card stays
        * UNDER the next one, correctable, until he swipes it away (or «Clear»).
        * A mis-tap used to vanish with the card; the only way back was the Book.
        */}
      {fresh.filter((r) => r.outcome && (r.outcome.status === 'done' || r.outcome.status === 'already')).map((r) => (
        <PendingCard key={r.key} item={r.item} outcome={r.outcome} onConfirm={onConfirm} onOpenEdit={openEdit}
          onDismiss={() => setRemovedHere((s) => new Set(s).add(r.key))} />
      ))}

      {stale.length > 0 && <StaleGroup rows={stale} onConfirm={onConfirm} onOpenEdit={openEdit} initialOpen={initialStaleOpen}
        onDismiss={(key) => setRemovedHere((s) => new Set(s).add(key))} />}

      {editing && (
        <EditSheet
          item={editing}
          onClose={() => setEditing(null)}
          onSaved={() => { if (onEdited) onEdited(); }}
          canRemove={canRemove}
          onRemoved={(it) => {
            setRemovedHere((s) => new Set(s).add(cardKey(it)));
            setEditing(null);
            if (onEdited) onEdited();
          }}
        />
      )}
    </div>
  );
}

function StaleGroup({ rows, onConfirm, onOpenEdit, initialOpen = false, onDismiss = null }) {
  const [open, setOpen] = useState(initialOpen);
  return (
    <div style={{ marginTop: 14 }}>
      {/* v4 P6: one 56px sand-glass row; the WHOLE row is the target (R3) — the
          chevron is decoration. It opens the drawer of older expenses. */}
      <button
        className="catchip"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        style={{
          ...glass('advisory'), borderRadius: RADIUS.glassWell, width: '100%', minHeight: 56, padding: '8px 16px',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, color: C.ink, textAlign: 'start',
        }}
      >
        <span style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
          <span style={{ fontSize: TYPE.label, fontWeight: 700 }}>{S.inboxOldTitle(remaining(rows))}</span>
          {/* TYPE.label, not caption (design audit 2026-11-01): ruling 2 — the only place this is explained. */}
          <span data-old-body style={{ fontSize: TYPE.label, fontWeight: 500, color: C.muted }}>{open ? S.inboxOldHide : S.inboxOldBody}</span>
        </span>
        <span aria-hidden style={{ fontSize: TYPE.row, fontWeight: 700, color: C.muted }}>{open ? '⌄' : DIR === 'rtl' ? '‹' : '›'}</span>
      </button>
      {open && (
        <div style={{ marginTop: 12 }}>
          {rows.map((row) => (
            <PendingCard key={row.key} item={row.item} outcome={row.outcome} onConfirm={onConfirm} onOpenEdit={onOpenEdit}
              onDismiss={onDismiss ? () => onDismiss(row.key) : null} />
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * ONE PAIR, ONE DECISION (§3.9). Both rows fully legible — day, method,
 * amount, words — with the DIFFERING fields set heavier, because the
 * difference is what the decision turns on. Each row offers «شيل الصف ده»;
 * removing either one IS keeping the other («keep this» and «remove that»
 * are the same decision from opposite ends — the Owner's exact logic), and
 * the body sentence says so in words. The swipe is an affordance; the
 * buttons are the floor. No colour celebrates and nothing counts a streak:
 * resolving a duplicate is bookkeeping.
 */
/** A horizontal swipe of at least 56px that moved at least twice as far across as down. */
export const isSwipe = (dx, dy) => dx >= 56 && dx >= 2 * dy;

function PairCard({ pair, outcome, canRemove, onRemove }) {
  const touch = useRef(null);
  const [a, b] = pair.items;
  const diffs = pairDiffs(a && a.match, b && b.match);
  const status = outcome && outcome.status;
  const decided = status === 'done' || status === 'gone' || status === 'engine';
  const offerButtons = canRemove && !decided && status !== 'saving';

  const start = (idx) => (e) => {
    const t = e.touches && e.touches[0];
    touch.current = { idx, x: t ? t.clientX : 0, y: t ? t.clientY : 0 };
  };
  const end = (idx) => (e) => {
    const t = touch.current;
    touch.current = null;
    if (!t || t.idx !== idx || !offerButtons) return;
    const c = e.changedTouches && e.changedTouches[0];
    // E-006: a swipe is mostly sideways. A diagonal scroll travels as far down
    // as across, and used to remove a row on its way past.
    const dx = c ? Math.abs(c.clientX - t.x) : 0;
    const dy = c ? Math.abs(c.clientY - t.y) : 0;
    if (isSwipe(dx, dy)) onRemove(idx);
  };

  const advisory = (words) => (
    <div style={{
      marginTop: 8, padding: '9px 11px', borderRadius: RADIUS.inset,
      background: C.sand, border: `1px solid ${C.line}`,
      fontSize: TYPE.label, color: C.ink, lineHeight: 1.5,
    }}>
      {words}
    </div>
  );

  const rowPanel = (item, idx) => {
    const m = (item && item.match) || {};
    const removedThis = status === 'done' && outcome.removedIdx === idx;
    return (
      <div
        key={idx}
        onTouchStart={offerButtons ? start(idx) : undefined}
        onTouchEnd={offerButtons ? end(idx) : undefined}
        style={{
          marginTop: 8, padding: '9px 11px', borderRadius: RADIUS.inset,
          background: C.card, opacity: removedThis ? 0.55 : 1,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'baseline' }}>
          <span
            dir="auto"
            style={{
              fontSize: TYPE.label, color: C.ink,
              fontWeight: diffs.indexOf('description') !== -1 ? 800 : 600,
              minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', ...ISOLATE,
            }}
          >
            {m.description || S.dupNoDescription}
          </span>
          <span style={{ fontFamily: FONT_DISPLAY, fontSize: TYPE.label, fontWeight: 700, color: C.ink, flexShrink: 0, ...LATIN, ...NUMERALS }}>
            {withUnit(m.amount, m.currency)}
          </span>
        </div>
        {/* Row meta — the method chip is the usual difference, and the two
            chips' own skins (mist vs sand) already set the pair apart. */}
        <div style={{ fontSize: TYPE.caption, color: C.muted, marginTop: 4, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <Chip kind={m.method} small label={m.method === 'Visa' ? S.metricVisa : S.metricCash} />
          <span style={{ ...LATIN, fontWeight: diffs.indexOf('date') !== -1 ? 800 : 400, color: diffs.indexOf('date') !== -1 ? C.ink : undefined }}>{m.date}</span>
        </div>
        {removedThis && (
          <div style={{ fontSize: TYPE.label, color: C.muted, marginTop: 6 }}>{S.dupPairRemoved}</div>
        )}
        {status === 'done' && !removedThis && (
          <div style={{ fontSize: TYPE.label, fontWeight: 700, color: C.settledInk, marginTop: 6 }}>{S.dupPairSurvives}</div>
        )}
        {offerButtons && (
          <button
            onClick={() => onRemove(idx)}
            style={{
              width: '100%', minHeight: TAP, marginTop: 8, borderRadius: RADIUS.inset,
              background: C.shell, border: `1px solid ${C.line}`,
              color: C.ink, fontSize: TYPE.label, fontWeight: 700,
            }}
          >
            {S.dupPairRemove}
          </button>
        )}
      </div>
    );
  };

  return (
    <div style={{
      padding: '13px 15px', borderRadius: RADIUS.row, marginBottom: 10,
      background: C.conflictBg, border: `1px solid ${C.conflictLine}`,
    }}>
      {/* The tier in words — a percentage would invite trust the detector
          has no basis to produce (state/duplicates.js's own law). */}
      <div style={{ color: C.muted, fontSize: TYPE.label, fontWeight: 700 }}>{pair.apart ? S.dupApart(pair.tier) : S.dupTier(pair.tier)}</div>
      <div style={{ color: C.ink, fontSize: TYPE.label, marginTop: 4, lineHeight: 1.55 }}>{S.dupPairBody}</div>
      {rowPanel(a, 0)}
      {rowPanel(b, 1)}
      {status === 'saving' && (
        <div style={{ fontSize: TYPE.label, color: C.muted, marginTop: 8 }}>{S.cardSaving}</div>
      )}
      {status === 'failed' && (
        <div style={{ fontSize: TYPE.label, color: C.conflictInk, marginTop: 8 }}>{S.dupPairFailed}</div>
      )}
      {status === 'offline' && advisory(S.editOffline)}
      {status === 'gone' && (
        <div style={{ fontSize: TYPE.label, color: C.ink, marginTop: 8, lineHeight: 1.5 }}>{S.dupPairGone}</div>
      )}
      {/**
        * The door the server does not have yet — the voice button's own era:
        * the pair is SHOWN (detection is the client's knowledge), the state is
        * said honestly, and no control posts into the void. Fires both when
        * the advertisement is absent (fail closed) and when a stale capability
        * cache let a press through to an `unknown_action` answer.
        */}
      {(!canRemove || status === 'engine') && advisory(S.dupNeedsEngine)}
      {status === 'conflict' && (
        <div style={{
          marginTop: 8, padding: '9px 11px', borderRadius: RADIUS.inset,
          background: C.card, border: `1px solid ${C.conflictLine}`,
        }}>
          <div style={{ fontSize: TYPE.label, fontWeight: 700, color: C.conflictInk }}>{S.editConflict}</div>
          <div style={{ fontSize: TYPE.label, color: C.ink, marginTop: 3 }}>
            {S.cardConflictIs}{' '}
            <span dir="auto" style={ISOLATE}>{outcome.current ? outcome.current.description : ''}</span>{' '}
            <span style={{ fontWeight: 700, ...LATIN, ...NUMERALS }}>
              {outcome.current ? withUnit(outcome.current.amount, outcome.current.currency) : ''}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Three or more alike: LEGIBLE, counted, and handed to the sheet — §3.9
 * resolves pairs, and an arbitrary pair inside a trio would be a guess about
 * which two are the same expense. No control here acts.
 */
function GroupCard({ group }) {
  return (
    <div style={{
      padding: '13px 15px', borderRadius: RADIUS.row, marginBottom: 10,
      background: C.conflictBg, border: `1px solid ${C.conflictLine}`,
    }}>
      <div style={{ color: C.muted, fontSize: TYPE.label, fontWeight: 700 }}>{S.dupTier(group.tier)}</div>
      <div style={{ color: C.ink, fontSize: TYPE.label, marginTop: 4, lineHeight: 1.55 }}>{S.dupGroupBig(group.count)}</div>
      {group.items.map((item, i) => {
        const m = (item && item.match) || {};
        return (
          <div key={i} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, marginTop: 6 }}>
            <span dir="auto" style={{ fontSize: TYPE.label, color: C.ink, ...ISOLATE }}>{m.description || S.dupNoDescription}</span>
            <span style={{ fontSize: TYPE.label, fontWeight: 700, color: C.ink, ...LATIN, ...NUMERALS }}>
              {withUnit(m.amount, m.currency)}
            </span>
          </div>
        );
      })}
    </div>
  );
}

/**
 * THE REVIEW QUEUE (v4 P6): rows that still need him, in their own order, with
 * the ones he skipped moved to the END in the order he skipped them. Pure — the
 * skip writes nothing anywhere; it only changes what comes next.
 */
export function focusQueue(needing, skipped) {
  return [
    ...needing.filter((r) => !skipped.includes(r.key)),
    ...skipped.map((k) => needing.find((r) => r.key === k)).filter(Boolean),
  ];
}

/**
 * ONE EXPENSE ON A GLASS CARD (v4 P6). Method · date, the shop, the amount with
 * its unit, then the picker (the guess, then «ولا…» and the 2×2 grid). In focus
 * mode the card closes on «سيبها لبعدين» (skip — writes nothing) beside «عدّل».
 */
function PendingCard({ item, outcome, onConfirm, onOpenEdit = null, onSkip = null, focus = false, onDismiss = null }) {
  const p = item.match;
  // Dimmed only while a write is in flight or queued — a LOGGED card stays at
  // full strength, because it can still be changed (CategoryActions).
  const inert = !!outcome && (outcome.status === 'saving' || outcome.status === 'queued');
  /**
   * A LOGGED card can be swiped away (Tarek, 2026-10-10: «allow me to swipe it
   * away after it has been logged»). It writes nothing: the row is already in
   * his sheet, and the next refetch drops it from the list on the server's word.
   * The card follows the finger; past isSwipe it slides off. «Clear» is the
   * button floor for the same act. A card still needing him never swipes.
   */
  const clearable = !!onDismiss && !!outcome && (outcome.status === 'done' || outcome.status === 'already');
  const touch = useRef(null);
  const [dx, setDx] = useState(0);
  const [gone, setGone] = useState(false);
  const clear = () => { setGone(true); setTimeout(onDismiss, 220); };
  const swipe = clearable ? {
    onTouchStart: (e) => { const t = e.touches[0]; touch.current = { x: t.clientX, y: t.clientY }; },
    onTouchMove: (e) => {
      const t = touch.current, c = e.touches[0];
      if (t && Math.abs(c.clientX - t.x) > Math.abs(c.clientY - t.y)) setDx(c.clientX - t.x);
    },
    onTouchEnd: (e) => {
      const t = touch.current, c = e.changedTouches[0];
      touch.current = null;
      if (t && isSwipe(Math.abs(c.clientX - t.x), Math.abs(c.clientY - t.y))) clear(); else setDx(0);
    },
  } : {};
  return (
    <div
      className="card-in"
      {...swipe}
      style={{
        ...glass('card'), position: 'relative', padding: focus ? '26px 22px 18px' : 18, marginBottom: 14,
        opacity: gone ? 0 : inert ? 0.62 : 1,
        transform: gone ? `translateX(${dx < 0 ? '-' : ''}110%)` : dx ? `translateX(${dx}px)` : undefined,
        transition: touch.current ? 'none' : 'opacity .2s ease, transform .2s ease',
      }}
    >
      {/* caption (ruling 2): row meta — method chip, date, travel flag — restates the row */}
      <div style={{ fontSize: TYPE.caption, color: C.muted, fontWeight: 600, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <Chip kind={p.method} small label={p.method === 'Visa' ? S.metricVisa : S.metricCash} />
        <span style={LATIN}>{p.date}</span>
        {/* Only a REAL foreign currency is travel; an unpriced row has currency null. */}
        {/* …and never his own book's unit: on his euro book every euro row is home (audit r4). */}
        {p.currency && p.currency !== 'EGP' && p.currency !== getDisplayCurrency() ? <span>{S.travel}</span> : null}
      </div>
      <div style={{ fontSize: TYPE.section, fontWeight: 650, marginTop: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', ...ISOLATE, display: 'block' }} dir="auto">
        {p.description}
      </div>
      {/* A row he never priced has NO amount: «—», never a «0» he never wrote. */}
      <div style={{ fontFamily: FONT_DISPLAY, fontSize: TYPE.amountReview, fontWeight: 650, lineHeight: 1.1, marginTop: 6, color: C.ink, ...NUMERALS, ...LATIN, display: 'block', textAlign: DIR === 'rtl' ? 'right' : 'left' }}>
        {/* display:block — a short name and the amount shared one line («MobilePay20.00 €», audit r4) */}
        {p.amount == null ? '—' : money2(p.amount)}
        {p.amount != null && (
          <span style={{ fontFamily: FONT_UI, fontSize: unitSize(TYPE.hero), fontWeight: 600, color: C.muted }}> {unitFor(p.currency || 'EGP')}</span>
        )}
      </div>

      <OutcomeNote outcome={outcome} />

      <CategoryActions guess={item.guess} outcome={outcome} onPick={(c) => onConfirm(item, c)} />

      {(onSkip || onOpenEdit || clearable) && (
        <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
          {clearable && (
            <button onClick={clear}
              style={{ flex: 1, minHeight: TAP, background: 'transparent', color: C.muted, fontSize: TYPE.label, fontWeight: 600, borderRadius: RADIUS.capsule }}>
              {S.reviewClear}
            </button>
          )}
          {onSkip && (
            <button onClick={onSkip}
              style={{ flex: 1, minHeight: TAP, background: 'transparent', color: C.muted, fontSize: TYPE.label, fontWeight: 600, borderRadius: RADIUS.capsule }}>
              {S.reviewSkip}
            </button>
          )}
          {/* E-002 — fix the amount, currency, method, date or wording in place.
              Gated fail-closed on the server advertising `edit_entry` (§3.7). */}
          {onOpenEdit && (
            <button
              onClick={() => onOpenEdit(item)}
              style={{ flex: 1, minHeight: TAP, borderRadius: RADIUS.capsule, background: 'transparent', color: C.harborInk, fontSize: TYPE.label, fontWeight: 700 }}
            >
              {S.editOpen}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export { cardKey };

/**
 * «PHOTOS BEING PROCESSED» (Tarek, 2026-10-10: «all the photos that are being
 * processed should go somewhere… a little bar… a toggle dropdown list»). One
 * glass row on To review: how many photos are being read and how many are ready;
 * it opens into the list. A row opens that photo on the receipt screen — a ready
 * one straight onto its check card. Closed photos are not listed.
 */
/**
 * THE HEADER'S PHOTOS SHORTCUT (Tarek, 2026-10-13: «a button next to the settings
 * button … that takes us directly to the queue»). Same glass circle as the cog;
 * a small count while photos are being read or waiting for him.
 */
export function PhotosShortcut({ jobs = [], onOpen, active = false }) {
  const st = jobs.filter((j) => j && j.stage !== 'dismissed').map((j) => effectiveStage(j));
  const n = st.filter((x) => x === 'queued' || x === 'reading' || x === 'ready').length;
  // While a photo is being read the button says so by itself — a turning ring
  // (Refactoring UI pass, 2026-10-16: an icon alone has to carry its state).
  const reading = st.some((x) => x === 'queued' || x === 'reading');
  return (
    <button data-photos-shortcut onClick={onOpen} aria-pressed={active} aria-label={n ? `${S.photosTitle} · ${n}` : S.photosTitle} aria-busy={reading ? 'true' : undefined}
      style={{ ...glass('chip'), position: 'relative', minHeight: TAP, minWidth: TAP, borderRadius: RADIUS.capsule,
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center', color: C.ink,
        // ON reads as a switch that is on: harbor fill, white mark (the Cash/Card chooser's grammar).
        ...(active ? { background: C.harbor, color: C.onDark, border: `1px solid ${C.harbor}` } : null) }}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
        <path d="M7 3.5h11.5A2.5 2.5 0 0 1 21 6v10" />
        <rect x="3" y="7" width="14" height="13.5" rx="2.5" />
        <circle cx="8" cy="11.5" r="1.4" />
        <path d="M3.5 18.5l4-4 3 3 2-2 4 4" />
      </svg>
      {reading && (
        <svg data-photos-reading className="spin" aria-hidden="true" focusable="false" viewBox="0 0 52 52"
          style={{ position: 'absolute', inset: -2, width: 'calc(100% + 4px)', height: 'calc(100% + 4px)', pointerEvents: 'none' }}>
          <circle cx="26" cy="26" r="24" fill="none" stroke={active ? C.onDark : C.harbor} strokeWidth="2.5" strokeLinecap="round" strokeDasharray="38 113" />
        </svg>
      )}
      {n > 0 && (
        <span aria-hidden style={{ position: 'absolute', top: 0, insetInlineEnd: 0, minWidth: 20, height: 20, padding: '0 5px',
          borderRadius: RADIUS.capsule, background: active ? C.onDark : C.harbor, color: active ? C.harbor : C.onDark, fontSize: TYPE.caption, fontWeight: 800, lineHeight: '20px', textAlign: 'center', ...LATIN }}>{n}</span>
      )}
    </button>
  );
}

/** Photos that need him: read and waiting to be checked, or not readable. */
// One predicate, shared with the Book's «Needs you» card (state/needsYou.js).
export const photosNeedHim = (jobs = []) => jobs.some(photoNeedsHim);

export function PhotosBar({ jobs = [], onOpen = null, initialOpen = false, open: shellOpen, onToggle, showEmpty = true }) {
  const [ownOpen, setOwnOpen] = useState(initialOpen);
  const open = shellOpen === undefined ? ownOpen : shellOpen;
  const setOpen = (v) => (onToggle && shellOpen !== undefined ? onToggle() : setOwnOpen(v));
  const live = jobs.filter((j) => j && j.stage !== 'dismissed');
  // A photo just removed stays in its place, folded, with its Undo (design B, 2026-12-13).
  const { job: removed } = usePhotoUndo();
  // A dismissed photo was never on this list (it filters them out): no ghost for it — the bar covers it.
  const list = withGhost(live, removed && removed.stage !== 'dismissed' ? removed : null);
  const stages = live.map((j) => effectiveStage(j));
  const busy = stages.filter((st) => st === 'queued' || st === 'reading').length;
  const ready = stages.filter((st) => st === 'ready').length;
  // ONLY WHEN THERE ARE PHOTOS (Tarek, 2026-11-01, Calmer Screens idea 4; ported 2026-12-13):
  // an empty card took the best spot on To review to say «nothing is being read». The
  // 2026-10-11 need («I don't know where the button is») is kept by the header's photos
  // button, which is always there: tapped, it opens this card, which then says so.
  // `showEmpty` is false when the list was opened FOR him (a ← from his last saved photo).
  if (!list.length && !(open && showEmpty)) return null;
  return (
    /* ONE card, not a card with a second card under it (Refactoring UI pass,
       2026-10-16): the list unfolds inside the same glass as its header,
       separated by a hairline. */
    <div data-photos-bar style={{ ...glass('card'), borderRadius: RADIUS.glassWell, marginBottom: 14, overflow: 'hidden' }}>
      <button className="catchip" onClick={() => setOpen(!open)} aria-expanded={open}
        style={{ background: 'transparent', width: '100%', minHeight: 56, padding: '8px 16px',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, color: C.ink, textAlign: 'start' }}>
        <span style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
          <span style={{ fontSize: TYPE.label, fontWeight: 700 }}>{busy ? S.photosBusyTitle(busy) : S.photosTitle}</span>
          <span style={{ fontSize: TYPE.label, fontWeight: 500, color: C.muted }}>{live.length ? S.photosSummary(live.length, ready) : S.photosEmpty}</span>
        </span>
        <span aria-hidden style={{ fontSize: TYPE.row, fontWeight: 700, color: C.muted }}>{open ? '⌄' : DIR === 'rtl' ? '‹' : '›'}</span>
      </button>
      {open && (
        <div data-photos-list style={{ borderTop: GLASS_DIVIDER, padding: '4px 16px' }}>
          {list.length ? list.map((j) => (j === removed ? <RemovedRow key={j.id} job={j} />
            : <PhotoRow key={j.id} job={j} stage={stages[live.indexOf(j)]} onOpen={onOpen} />))
            : <div style={{ fontSize: TYPE.label, color: C.muted, padding: '12px 0', lineHeight: 1.5 }}>{S.photosEmptyHow}</div>}
        </div>
      )}
    </div>
  );
}

function PhotoRow({ job, stage, onOpen }) {
  const [thumb, setThumb] = useState(null);
  // Created in an effect and revoked on unmount — an unrevoked URL pins its Blob.
  useEffect(() => {
    if (!job.base64 || job.mediaType === 'application/pdf') return undefined;
    const url = thumbUrl(job.base64);
    setThumb(url);
    return () => revokeThumb(url);
  }, [job.base64]);
  const name = photoName(job);
  return (
    <div data-photo-row style={{ padding: '0 0 6px' }}>
    <button className="catchip" onClick={onOpen ? () => onOpen(job) : undefined} disabled={!onOpen}
      style={{ width: '100%', minHeight: TAP, display: 'flex', alignItems: 'center', gap: 12, padding: '8px 0',
        background: 'transparent', textAlign: 'start', color: C.ink }}>
      {/* GEOMETRY EXEMPTION (ruling 4): a 40px photo thumbnail, its corner bounded by its size */}
      <span style={{ width: 40, height: 40, borderRadius: 8, flex: '0 0 auto', background: C.shell, overflow: 'hidden' }}>
        {thumb && <img src={thumb} alt={S.jobThumbAlt} style={{ width: 40, height: 40, objectFit: 'cover', display: 'block' }} />}
        {job.mediaType === 'application/pdf' && <span aria-hidden style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: 40, fontSize: TYPE.row }}>📄</span>}
      </span>
      <span style={{ display: 'flex', flexDirection: 'column', minWidth: 0, flex: 1 }}>
        <span style={{ fontSize: TYPE.label, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', ...ISOLATE }} dir="auto">{name}</span>
        <span style={{ fontSize: TYPE.label, color: stage === 'ready' ? C.harborInk : C.muted, fontWeight: stage === 'ready' ? 700 : 500 }}>{jobLabel(job, stage)}</span>
        {stage === 'reading' && (
          <span style={{ display: 'block', marginTop: 6 }}>
            <ReadProgress thin startedAt={job.readingAt || job.queuedAt} expectedMs={expectedReadMs()} label={jobLabel(job, stage)} />
          </span>
        )}
      </span>
      {onOpen && <span aria-hidden style={{ color: C.muted }}>{DIR === 'rtl' ? '‹' : '›'}</span>}
    </button>
    {/* Every photo: see it, save it, try now / read again, remove (2026-10-31). */}
    <PhotoActions job={job} stage={stage} />
    </div>
  );
}
