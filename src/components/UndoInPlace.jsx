import { useEffect, useLayoutEffect, useSyncExternalStore } from 'react';
import { C, RADIUS, TAP, TYPE, glass } from '../theme.js';
import { S } from '../i18n/strings.js';
import { ISOLATE } from './Primitives.jsx';
import { photoUndoState, onPhotoUndo, hostRemoved, undoRemove } from '../state/photoUndo.js';
import { jobMerchant } from '../state/receiptStages.js';
import { cairoClock } from '../lib/dates.js';
import { UNDO_MS } from '../lib/constants.js';

/** A photo's name in a list: the shop it read, else the time it was taken, else «Photo». */
export function photoName(job) {
  const at = Number.isFinite(job && job.queuedAt) ? cairoClock(job.queuedAt) : null;
  return jobMerchant(job) || (at ? S.jobPhotoAt(at) : S.jobPhoto);
}

const NONE = { job: null, hosts: 0, until: 0 };
// Before paint in the browser; the server renderer has no layout phase (and nothing to host).
const useBeforePaint = typeof window === 'undefined' ? useEffect : useLayoutEffect;
/** The photo that may still come back, and whether a list is drawing it (state/photoUndo.js). */
export const usePhotoUndo = () => useSyncExternalStore(onPhotoUndo, photoUndoState, () => NONE);

/**
 * THE BIG UNDO, IN PLACE (Undo design B, Tarek 2026-11-01). It sits on the thing it
 * undoes, not in a bar at the bottom. The ring empties over the six seconds he has,
 * so he can see how long is left; under Reduce Motion it stays full (styles.css).
 */
export function UndoPill({ onUndo, label = S.undo, attrs = {}, spentMs = 0 }) {
  return (
    <button type="button" className="catchip" onClick={onUndo} {...attrs}
      style={{ minHeight: TAP, padding: '0 16px', borderRadius: RADIUS.capsule, background: C.harbor, color: C.onDark,
        fontSize: TYPE.label, fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 8, flex: '0 0 auto' }}>
      <svg aria-hidden="true" focusable="false" width="22" height="22" viewBox="0 0 22 22" style={{ transform: 'rotate(-90deg)', flex: '0 0 auto' }}>
        <circle cx="11" cy="11" r="9" fill="none" stroke="currentColor" strokeOpacity=".35" strokeWidth="2.5" />
        {/* `spentMs`: a row drawn again (card reopened, tab back) picks the ring up where the time really is. */}
        <circle className="undo-ring" cx="11" cy="11" r="9" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"
          style={spentMs > 0 ? { animationDelay: `-${Math.round(spentMs)}ms` } : undefined} />
      </svg>
      {label}
    </button>
  );
}

/**
 * A removed photo, folded to one line where its row was. While it is on screen the
 * shell's bottom «Photo removed» bar stands down (layout effect: before paint, so the
 * two never show together).
 */
export function RemovedRow({ job }) {
  useBeforePaint(() => hostRemoved(), []);
  const { until } = usePhotoUndo();
  // Read once per draw: the ring then runs on its own (CSS), from wherever the six seconds stand.
  const spentMs = until ? Math.max(0, UNDO_MS - (until - Date.now())) : 0;
  return (
    <div role="status" aria-live="polite" data-photo-removed
      style={{ ...glass('chip'), borderRadius: RADIUS.row, minHeight: 60, padding: 6, paddingInlineStart: 14, margin: '4px 0 8px',
        display: 'flex', alignItems: 'center', gap: 12 }}>
      <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        <span style={{ fontSize: TYPE.label, fontWeight: 700, color: C.ink }}>{S.photoRemoved}</span>
        <span dir="auto" style={{ fontSize: TYPE.label, color: C.muted, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', ...ISOLATE }}>{photoName(job)}</span>
      </span>
      <UndoPill onUndo={undoRemove} label={S.photoUndo} spentMs={spentMs} attrs={{ 'data-photo-undo': '' }} />
    </div>
  );
}
