import { C, RADIUS, TAP, TYPE } from '../theme.js';
import { S } from '../i18n/strings.js';

/**
 * THE BIG UNDO, IN PLACE (Undo design B, Tarek 2026-11-01). It sits on the thing it
 * undoes, not in a bar at the bottom. The ring empties over the six seconds he has,
 * so he can see how long is left; under Reduce Motion it stays full (styles.css).
 */
export function UndoPill({ onUndo, label = S.undo, attrs = {} }) {
  return (
    <button type="button" className="catchip" onClick={onUndo} {...attrs}
      style={{ minHeight: TAP, padding: '0 16px', borderRadius: RADIUS.capsule, background: C.harbor, color: C.onDark,
        fontSize: TYPE.label, fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 8, flex: '0 0 auto' }}>
      <svg aria-hidden="true" focusable="false" width="22" height="22" viewBox="0 0 22 22" style={{ transform: 'rotate(-90deg)', flex: '0 0 auto' }}>
        <circle cx="11" cy="11" r="9" fill="none" stroke="currentColor" strokeOpacity=".35" strokeWidth="2.5" />
        <circle className="undo-ring" cx="11" cy="11" r="9" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
      </svg>
      {label}
    </button>
  );
}
