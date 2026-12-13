import { C, FONT_DISPLAY, RADIUS, TAP, TYPE, glass } from '../theme.js';
import { S, DIR } from '../i18n/strings.js';

/**
 * The «Needs you» card (state/needsYou.js says why). One row per signal, each a
 * whole-row button to the place that fixes it. Renders nothing when nothing waits.
 */
export default function NeedsYouCard({ signals = [], onFile = null, onOlder = null, onPhotos = null, onHide = null }) {
  if (!signals.length) return null;
  const row = (s) => {
    // The bank lines name something to check on the phone, not a place in the app: plain text, no arrow.
    if (s.key === 'bank' || s.key === 'stuck') {
      return (
        <div key={s.key} data-needs-you-row={s.key} role="note"
          style={{ display: 'flex', alignItems: 'center', minHeight: TAP, padding: '6px 4px', color: C.ink,
            fontSize: TYPE.row, fontWeight: 600, lineHeight: 1.4 }}>
          {s.key === 'bank' ? S.needsYouBank(s.count) : S.needsYouStuck(s.count)}
        </div>
      );
    }
    const text = s.key === 'file' ? S.needsYouFile(s.count) : s.key === 'older' ? S.needsYouOlder(s.count) : S.needsYouPhotos(s.count);
    const go = s.key === 'file' ? onFile : s.key === 'older' ? onOlder : onPhotos;
    return (
      <button key={s.key} data-needs-you-row={s.key} onClick={go || undefined}
        style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, width: '100%',
          minHeight: TAP, padding: '0 4px', background: 'transparent', border: 'none', color: C.ink,
          fontSize: TYPE.row, fontWeight: 600, textAlign: 'start' }}>
        <span>{text}</span>
        <span aria-hidden style={{ color: C.muted }}>{DIR === 'rtl' ? '←' : '→'}</span>
      </button>
    );
  };
  return (
    <section data-needs-you aria-label={S.needsYouTitle}
      style={{ ...glass('card'), borderRadius: RADIUS.card, padding: '12px 14px 6px', marginBottom: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <div style={{ fontFamily: FONT_DISPLAY, fontSize: TYPE.section, fontWeight: 650, color: C.ink }}>{S.needsYouTitle}</div>
        {/* «Hide» (2026-12-13): quiet, but a full 48px target. It comes back when something new arrives. */}
        {onHide && (
          <button data-needs-you-hide onClick={onHide} aria-label={S.needsYouHideLabel}
            style={{ minHeight: TAP, minWidth: TAP, padding: '0 12px', background: 'transparent', border: 'none',
              color: C.muted, fontSize: TYPE.label, fontWeight: 600 }}>
            {S.needsYouHide}
          </button>
        )}
      </div>
      {signals.map(row)}
    </section>
  );
}
