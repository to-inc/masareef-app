import { useState, useEffect, useRef } from 'react';
import { C, FONT_DISPLAY, RADIUS, SPACE, TAP, TYPE, ICON, glass, FROST, ATMOSPHERE, COMFORT_ZOOM, alpha, THEME_KEY, themeChoice, FIELD_EDGE } from '../theme.js';
import { S, unitFor } from '../i18n/strings.js';
import { Sheet, LangToggle, SectionLabel, LATIN } from '../components/Primitives.jsx';
import { otherDisplayCurrency } from '../state/display.js';
import { METHODS } from '../state/entryPayload.js';
import { getDefaultMethod, setDefaultMethod, getDisplay, setDisplay, debugOn } from '../state/settings.js';
import { supportsAction, loadBuild } from '../state/capabilities.js';
import { debugShot, debugNote, voiceNote } from '../api/index.js';
import { canRecord, createRecorder, sendRecording } from '../state/voiceNote.js';
import { prepareScreenshot } from '../lib/receipt-image.js';
import { newClientId } from '../lib/dates.js';
import { gatherFacts, judge } from '../state/selfCheck.js';
import { setupCode } from '../state/secret.js';
import { getAppName, setAppName, APP_NAME_MAX } from '../state/appName.js';

/**
 * S1 — THE SETTINGS SHEET BEHIND THE COG (Owner field ruling 2026-08-27).
 *
 * ——— WHY IT EXISTS. The header had become a shelf: the language switch and
 * the display-currency toggle sat in the footer of every tab, two controls a
 * person changes about once, spending screen on every screen to serve a
 * moment that almost never comes. The Owner's ruling declutters the header to
 * date · cog · refresh and gives the once-in-a-while controls a HOME — a
 * sheet, one tap away, on every tab.
 *
 * ——— WHAT MOVED, AND WHAT DID NOT. The controls themselves are the
 * Primitives' own `LangToggle`, imported — not a copy; the currency is a € | E£ pair (2026-10-10).
 * Their contracts are untouched by the move:
 *   · the language switch still reloads, because `S` is resolved once at
 *     module load (state/lang.js says why that is the right trade);
 *   · the display currency still flips the Book's lead unit INSTANTLY, no
 *     reload, persisted in `masareef.display.currency` (N1b's law verbatim).
 *     It REORDERS figures the payload already carries and cannot express a
 *     rate — emphasis, never arithmetic (state/display.js).
 * The two stay independent siblings (D23): an Arabic reader may read in
 * euros, and an English one in pounds. The Owner ruled against coupling them.
 *
 * ——— THE DRESS. B4's one Sheet primitive, in the MonthSheet's exact wrapper
 * grammar: a backdrop button honestly labelled (the whole page behind the
 * sheet is the way out), a positioning wrapper that clips the lip square at
 * the screen's bottom edge, and the RADIUS.sheet lip + pinned entrance +
 * reduced-motion instant that belong to the primitive. Named sections only
 * for settings that EXIST — currency & language (S1), and the default method
 * (S2, the Owner's 2026-08-27 ruling); inventing chrome for future ones
 * would be furniture for rooms not built.
 *
 * ——— AND AN EXPLICIT WAY OUT. The month picker closes by backdrop alone;
 * a SETTINGS surface is rarer and less self-evident, so beside the labelled
 * backdrop there is a visible close button he can read. Two exits, one verb.
 */

// The header's cog lives in its own small file so this sheet can load on first open
// (efficiency audit #11); re-exported for the suites that import it from here.
export { SettingsCog } from './SettingsCog.jsx';


/** «screen 393×852 · app 852 · safe 59/34» — what iOS gave the app, read off the device. */
function screenFit() {
  if (typeof window === 'undefined' || typeof document === 'undefined' || !document.body) return '';
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;visibility:hidden;padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom)';
  document.body.appendChild(probe);
  const cs = getComputedStyle(probe);
  const top = parseFloat(cs.paddingTop) || 0, bottom = parseFloat(cs.paddingBottom) || 0;
  probe.remove();
  const gap = getComputedStyle(document.documentElement).getPropertyValue('--ios-gap').trim() || '0px';
  return `screen ${screen.width}×${screen.height} · app ${Math.round(window.innerHeight)} · safe ${Math.round(top)}/${Math.round(bottom)} · gap ${parseInt(gap, 10) || 0}`;
}

/**
 * SCREENSHOTS FOR DEBUGGING — A SMALL FORM (Tarek, 2026-10-13: «upload
 * screenshots for debugging … to a Google Drive folder», then «make it like a
 * form, with an area for submitting context»). Choose one or several, say what
 * is wrong, Send. One send shares a batch name on the Drive, so the photos and
 * the note sit together in «Debug screenshots». The note box shows when the
 * server can save notes (`debug_note`); the form when it can save photos.
 */
export function DebugShots({ send = debugShot, sendNote = debugNote, prepare = prepareScreenshot, withNote = true }) {
  const [files, setFiles] = useState([]);
  const [note, setNote] = useState('');
  const [state, setState] = useState(null);   // null | {i,n} | {sent,failed}
  const [thumbs, setThumbs] = useState([]);
  // Object URLs for the chosen photos, revoked when the choice changes or the sheet closes.
  useEffect(() => {
    if (typeof URL === 'undefined' || !URL.createObjectURL) return undefined;
    const urls = files.map((f) => URL.createObjectURL(f));
    setThumbs(urls);
    return () => urls.forEach((u) => URL.revokeObjectURL(u));
  }, [files]);
  const busy = !!state && state.n != null;
  const words = withNote ? note.trim() : '';
  const canSend = !busy && (files.length > 0 || !!words);
  const submit = async () => {
    const batch = newClientId().replace(/[^A-Za-z0-9]/g, '').slice(0, 8);
    const n = files.length + (words ? 1 : 0);
    let sent = 0, failed = 0, i = 0;
    const one = async (fn) => {
      setState({ i: ++i, n });
      try { const r = await fn(); if (r && r.ok) sent++; else failed++; } catch (err) { failed++; }
    };
    if (words) await one(() => sendNote({ note: words, batch }));
    for (let k = 0; k < files.length; k++) {
      await one(async () => {
        const shot = await prepare(files[k]);
        return send({ image: shot.base64, mediaType: shot.mediaType, clientId: newClientId(), batch, index: k + 1 });
      });
    }
    setState({ sent, failed });
    if (!failed) { setFiles([]); setNote(''); }
  };
  const box = { width: '100%', boxSizing: 'border-box', borderRadius: RADIUS.row, border: `1px solid ${C.line}`, background: C.card, color: C.ink };
  return (
    <div data-debug-shots style={{ marginTop: SPACE.gap }}>
      <SectionLabel>{S.debugShotsTitle}</SectionLabel>
      <label className="catchip" style={{ ...box, display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: TAP,
        fontSize: TYPE.row, fontWeight: 650, opacity: busy ? 0.6 : 1, pointerEvents: busy ? 'none' : undefined }}>
        {files.length ? S.debugShotsChosen(files.length) : S.debugShotsChoose}
        <input type="file" accept="image/*" multiple disabled={busy} style={{ display: 'none' }}
          onChange={(e) => { const f = Array.from(e.target.files || []); e.target.value = ''; if (f.length) { setFiles(f); setState(null); } }} />
      </label>
      {thumbs.length > 0 && (
        <div style={{ display: 'flex', gap: 8, marginTop: 8, overflowX: 'auto' }}>
          {/* GEOMETRY EXEMPTION (ruling 4): 44px thumbnails, their corner bounded by their size */}
          {thumbs.map((u, k) => <img key={u} src={u} alt={S.debugShotsThumb(k + 1)} style={{ width: 44, height: 44, objectFit: 'cover', borderRadius: 8, flex: '0 0 auto' }} />)}
        </div>
      )}
      {withNote && (
        <textarea data-debug-note value={note} onChange={(e) => setNote(e.target.value)} disabled={busy} rows={3} maxLength={4000}
          placeholder={S.debugShotsNote} aria-label={S.debugShotsNote} dir="auto"
          style={{ ...box, marginTop: 8, padding: '10px 12px', fontSize: 16, fontFamily: 'inherit', lineHeight: 1.45, resize: 'vertical' }} />
      )}
      <button data-debug-send onClick={submit} disabled={!canSend}
        style={{ width: '100%', minHeight: TAP, marginTop: 8, borderRadius: RADIUS.row, fontSize: TYPE.row, fontWeight: 700,
          background: canSend ? C.harbor : C.line, color: canSend ? C.onDark : C.muted, border: 'none' }}>
        {busy ? S.debugShotsSending(state.i, state.n) : S.debugShotsSend}
      </button>
      {/* «1 of 3, 2 of 3» as a bar (debug send 8a33117f, 2026-10-18), and nothing
          else under the button until there is an outcome to say. */}
      {busy && (
        <div role="progressbar" data-send-progress aria-valuemin={0} aria-valuemax={state.n} aria-valuenow={state.i - 1}
          aria-label={S.debugShotsSending(state.i, state.n)}
          style={{ height: 8, borderRadius: RADIUS.capsule, background: alpha(C.ink, 0.12), overflow: 'hidden', marginTop: 8 }}>
          <div className="read-bar" style={{ height: '100%', width: `${Math.round(((state.i - 0.5) / state.n) * 100)}%`, background: C.harbor, borderRadius: RADIUS.capsule, transition: 'width 250ms linear' }} />
        </div>
      )}
      {state && state.n == null && (
        <div role="status" aria-live="polite" style={{ fontSize: TYPE.label, color: state.failed ? C.conflictInk : C.muted, marginTop: 6, lineHeight: 1.5 }}>
          {state.failed ? S.debugShotsFailed(state.failed) : S.debugShotsSent(state.sent)}
        </div>
      )}
    </div>
  );
}

/**
 * «قول رأيك» — ONE BIG BUTTON (Tarek, 2026-11-27: «feedback must be very simple for Dad,
 * maybe just recording his voice»). Tap: it listens. Tap again: it sends. A failed send
 * keeps the recording for «Send again»; a refused microphone says what to do instead.
 * The logic is state/voiceNote.js; the suite is scripts/test-voice-note.mjs.
 */
export function VoiceNote({ send = voiceNote, makeRecorder = createRecorder, tickMs = 1000 }) {
  const [phase, setPhase] = useState('idle');   // idle | asking | recording | sending | sent | failed | nomic
  const [secs, setSecs] = useState(0);
  const rec = useRef(null), take = useRef(null), batch = useRef(null), tick = useRef(null);
  useEffect(() => () => { if (tick.current) clearInterval(tick.current); if (rec.current) rec.current.cancel(); }, []);
  const deliver = async () => {
    setPhase('sending');
    const r = await sendRecording(take.current, { send, batch: batch.current });
    setPhase(r && r.ok ? 'sent' : 'failed');
    if (r && r.ok) take.current = null;
  };
  const finish = async () => {
    if (tick.current) clearInterval(tick.current);
    tick.current = null;
    const r = rec.current; rec.current = null;
    take.current = r ? await r.stop() : null;
    if (take.current) await deliver(); else setPhase('idle');
  };
  const begin = async () => {
    batch.current = newClientId().replace(/[^A-Za-z0-9]/g, '').slice(0, 8);
    setSecs(0); setPhase('asking');
    const r = makeRecorder({ onLimit: () => finish() });
    try { await r.start(); } catch { setPhase('nomic'); return; }
    rec.current = r; setPhase('recording');
    const t0 = Date.now();
    tick.current = setInterval(() => setSecs(Math.round((Date.now() - t0) / 1000)), tickMs);
  };
  const onTap = phase === 'recording' ? finish : phase === 'failed' ? deliver : begin;
  const busy = phase === 'asking' || phase === 'sending';
  const live = phase === 'recording';
  const clock = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
  const words = live ? S.voiceStop(clock) : phase === 'sending' ? S.voiceSending : phase === 'failed' ? S.voiceRetry : S.voiceTitle;
  return (
    <div data-voice-note data-phase={phase} style={{ marginTop: SPACE.gap }}>
      <button onClick={onTap} disabled={busy} aria-pressed={live}
        style={{ width: '100%', minHeight: TAP * 1.6, borderRadius: RADIUS.row, border: 'none',
          display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12,
          background: live ? C.conflictInk : C.harbor, color: C.onDark, fontSize: TYPE.section, fontWeight: 700, opacity: busy ? 0.7 : 1 }}>
        <svg aria-hidden="true" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" focusable="false">
          {live ? <rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor" />
            : <><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></>}
        </svg>
        <span>{words}</span>
      </button>
      <div role="status" aria-live="polite" style={{ fontSize: TYPE.label, lineHeight: 1.6, marginTop: 8,
        color: phase === 'failed' || phase === 'nomic' ? C.conflictInk : C.muted }}>
        {phase === 'sent' ? S.voiceSent : phase === 'failed' ? S.voiceFailed : phase === 'nomic' ? S.voiceNoMic : S.voiceHint}
      </div>
    </div>
  );
}

/**
 * SETTINGS IN SHORT GROUPS (design audit 2026-10-18): each group is one line —
 * its name and what it is set to — and opens with a tap (the platform's own
 * <details>, so it is keyboard- and VoiceOver-native). Currency & language, the
 * one he changes most, starts open.
 */
const lookWord = (o) => S[`look${String(o)[0].toUpperCase()}${String(o).slice(1)}`] || o;

function Group({ title, summary, open = false, children }) {
  return (
    <details data-settings-group open={open} style={{ marginTop: SPACE.gap, borderTop: `1px solid ${C.line}`, paddingTop: 4 }}>
      {/* It must LOOK like a button (debug send 68e257ec, «Doesn't look like a button»):
          the whole row is the target, with a chevron in a glass disc that turns when open. */}
      <summary className="catchip" style={{ listStyle: 'none', cursor: 'pointer', minHeight: TAP + 8, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, borderRadius: RADIUS.row, padding: '4px 4px 4px 0' }}>
        <span style={{ fontSize: TYPE.row, fontWeight: 700, color: C.ink }}>{title}</span>
        <span style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
          <span style={{ fontSize: TYPE.label, color: C.muted, textAlign: 'end', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{summary}</span>
          <span aria-hidden className="set-chev" style={{ ...glass('chip'), width: 36, height: 36, flex: '0 0 auto', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', color: C.harborInk }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" focusable="false"><path d="M6 9l6 6 6-6" /></svg>
          </span>
        </span>
      </summary>
      <div style={{ paddingTop: 6 }}>{children}</div>
    </details>
  );
}

export default function SettingsSheet({ displayCurrency, onFlipCurrency, onClose, build = loadBuild() }) {
  const [look, setLook] = useState(() => getDisplay());
  const theme = themeChoice();
  // A dialog behaves like one (audit 2026-10-20): focus lands on Close when it opens — not on the
  // page-wide backdrop — and Escape closes it.
  const closeRef = useRef(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;                 // the shell passes a fresh arrow each render
  useEffect(() => {
    if (closeRef.current) closeRef.current.focus({ preventScroll: true });
    const onKey = (e) => { if (e.key === 'Escape') onCloseRef.current(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  /**
   * S2 — the DEFAULT METHOD (06 §3.10.3). Owned HERE rather than threaded
   * from the shell: the language toggle already set the precedent (a control
   * that owns its own persisted preference), and nothing else in the app
   * re-renders on this value — EntryView reads it fresh at each visit through
   * `entryDefaultMethod`. State and storage move together through the one
   * setter, which also coerces (a label can never be stored as the value).
   */
  const [defaultMethod, setDefaultMethodState] = useState(() => getDefaultMethod());
  const methodLabel = (m) => (m === 'Visa' ? S.methodCard : S.methodCash);
  return (
    <>
      {/* The way out: the whole page behind the sheet, honestly labelled. */}
      <button
        onClick={onClose}
        aria-label={S.settingsClose}
        tabIndex={-1} aria-hidden="true"
        style={{ position: 'fixed', inset: 0, zIndex: 44, background: 'transparent', cursor: 'default' }}
      />
      {/**
        * The wrapper only POSITIONS AND CLIPS (MonthSheet's pattern, which is
        * the Toast's: the sheet motion animates `transform`, so positioning
        * must not). RADIUS.sheet lip above, square below — the surface runs
        * one lip-depth past the wrapper's bottom and the clip squares it, so
        * the lip shows exactly where a lip means something.
        */}
      <div
        style={{
          position: 'fixed', insetInline: 0, bottom: 0, zIndex: 45,
          borderRadius: `${RADIUS.sheet}px ${RADIUS.sheet}px 0 0`,
          overflow: 'hidden',
        }}
      >
        <Sheet
          role="dialog" aria-modal="true"
          aria-label={S.settingsTitle}
          style={{
            background: C.card, border: `1px solid ${C.line}`,
            padding: `6px ${SPACE.gutter}px calc(${SPACE.cardPad}px + env(safe-area-inset-bottom, 0px) + ${RADIUS.sheet}px)`,
            marginBottom: -RADIUS.sheet,
            maxHeight: '70vh', overflowY: 'auto', overscrollBehavior: 'contain',
            // The lift off the page — an ink-tinted veil, no new hue (§3);
            // the MonthSheet's own, verbatim.
            boxShadow: '0 -12px 32px rgba(44, 67, 86, 0.18)',
          }}
        >
          {/* The title row: what this surface is, and the readable way out. PINNED
              (Tarek's debug send 2026-10-13, «Make it sticky»): it stays at the top
              while the sheet scrolls, so «Close» is always one tap away. It spans the
              sheet's padding so the rows scroll under a solid band, not around it. */}
          <div
            data-settings-head
            style={{
              display: 'flex', alignItems: 'center', justifyContent: 'space-between',
              gap: SPACE.gap, padding: `10px ${SPACE.gutter}px 8px`,
              position: 'sticky', top: -6, zIndex: 2, background: C.card,
              marginInline: -SPACE.gutter, marginTop: -6, paddingTop: 16,
              borderBottom: `1px solid ${C.line}`,
            }}
          >
            <div style={{ fontFamily: FONT_DISPLAY, fontSize: TYPE.section, fontWeight: 650, color: C.ink }}>
              {S.settingsTitle}
            </div>
            <button
              ref={closeRef}
              onClick={onClose}
              style={{
                minHeight: TAP, padding: '0 18px', borderRadius: RADIUS.capsule,
                background: 'transparent', border: `1px solid ${C.line}`,
                color: C.ink, fontSize: TYPE.label, fontWeight: 700,
              }}
            >
              {S.settingsClose}
            </button>
          </div>

          {/* «قول رأيك» first, above every group: the one thing Dad may come here for (2026-11-27). */}
          {supportsAction(build, 'voice_note') && canRecord() && <VoiceNote />}

          {/* ═══ the ONE named section — currency & language ═══ */}
          <Group title={S.settingsLangCurrency} summary={`${S.langName} · ${unitFor(displayCurrency)}`} open>

            {/* The language switch — same contract it has today (it reloads;
                state/lang.js owns the why). Row label + the primitive. */}
            <div
              style={{
                display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                gap: SPACE.gap, minHeight: TAP,
              }}
            >
              <span style={{ fontSize: TYPE.row, color: C.ink }}>{S.settingsLanguage}</span>
              <LangToggle subtle />
            </div>

            {/* The name this phone shows (Dad's has its own). Saving
                reloads, like the language switch — the name is resolved with the locale. */}
            <AppNameRow />

            {/* The display currency — N1b's control, mount moved, law intact:
                flips the lead unit in place, persisted per install. */}
            <div
              style={{
                display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                gap: SPACE.gap, minHeight: TAP, marginTop: SPACE.gap,   // spacing audit 2026-10-10: was 2px under Language
              }}
            >
              <span style={{ fontSize: TYPE.row, color: C.ink }}>{S.settingsCurrency}</span>
              {/* € | E£ — both units on show, the one he reads in raised, like the Look
                  controls below (Tarek, 2026-10-10). A single chip naming the CURRENT
                  unit never said that tapping it switched to the other. */}
              <div role="group" aria-label={S.settingsCurrency}
                style={{ display: 'flex', gap: 4, ...glass('well'), borderRadius: RADIUS.capsule, padding: 4, flex: '0 0 auto' }}>
                {['EUR', 'EGP'].map((c) => {
                  const on = displayCurrency === c;
                  return (
                    // The side he would tap names the ACTION («read in €») — the
                    // 2026-08-25 currency-control ruling, kept on the pair.
                    <button key={c} className="catchip" aria-pressed={on} aria-label={on ? S.currencyName(c) : S.readInUnit(unitFor(c))}
                      onClick={on ? undefined : () => { if (otherDisplayCurrency(displayCurrency) === c) onFlipCurrency(); }}
                      style={{ minWidth: 64, minHeight: TAP, fontSize: TYPE.label,
                        ...(on ? glass('raised') : { background: 'transparent', borderRadius: RADIUS.capsule }),
                        color: on ? C.ink : C.muted, fontWeight: on ? 700 : 600 }}>
                      {unitFor(c)}
                    </button>
                  );
                })}
              </div>
            </div>

            {/**
              * The quiet caption — TYPE.label, NOT caption(13): ruling 2
              * reserves 13 for annotations that DUPLICATE information shown
              * elsewhere, and this sentence is the ONLY place the control's
              * meaning is stated. Muted is quiet enough; small would be
              * unreadable, which is a different thing.
              */}
            <div
              style={{
                fontSize: TYPE.label, color: C.muted, lineHeight: 1.45,
                margin: '10px 0 2px',
              }}
            >
              {S.settingsCurrencyNote}
            </div>
          </Group>

          {/* ═══ R10 — the look: frost, atmosphere, comfort zoom (state/settings.js) ═══ */}
          <Group title={S.settingsLook} summary={`${S[`theme${theme[0].toUpperCase()}${theme.slice(1)}`]} · ${lookWord(look.frost)} · ${Math.round(look.zoom * 100)}%`}>
            {/* NIGHT (2026-10-18): Auto follows the phone; the app reloads into the palette. */}
            <div data-theme-switch style={{ marginBottom: 12 }}>
              <div style={{ fontSize: TYPE.label, color: C.muted, fontWeight: 600, marginBottom: 6 }}>{S.themeLabel}</div>
              <div role="group" aria-label={S.themeLabel} style={{ display: 'flex', gap: 4, ...glass('well'), borderRadius: RADIUS.capsule, padding: 4 }}>
                {['auto', 'light', 'night'].map((o) => (
                  <button key={o} className="catchip" aria-pressed={theme === o}
                    onClick={() => { if (theme === o) return; try { localStorage.setItem(THEME_KEY, o); } catch { /* stays as it is */ } window.location.reload(); }}
                    style={{ flex: 1, minHeight: TAP, fontSize: TYPE.label,
                      ...(theme === o ? glass('raised') : { background: 'transparent', borderRadius: RADIUS.capsule }),
                      color: theme === o ? C.ink : C.muted, fontWeight: theme === o ? 700 : 600 }}>
                    {S[`theme${o[0].toUpperCase()}${o.slice(1)}`]}
                  </button>
                ))}
              </div>
            </div>
            {[['frost', S.frostLabel, Object.keys(FROST)], ['atmosphere', S.atmosphereLabel, Object.keys(ATMOSPHERE)]].map(([key, label, opts]) => (
              <div key={key} style={{ marginBottom: 12 }}>
                <div style={{ fontSize: TYPE.label, color: C.muted, fontWeight: 600, marginBottom: 6 }}>{label}</div>
                <div role="group" aria-label={label} style={{ display: 'flex', gap: 4, ...glass('well'), borderRadius: RADIUS.capsule, padding: 4 }}>
                  {opts.map((o) => (
                    <button key={o} className="catchip" aria-pressed={look[key] === o}
                      onClick={() => setLook(setDisplay({ ...look, [key]: o }))}
                      style={{ flex: 1, minHeight: TAP, fontSize: TYPE.label,
                        ...(look[key] === o ? glass('raised') : { background: 'transparent', borderRadius: RADIUS.capsule }),
                        color: look[key] === o ? C.ink : C.muted, fontWeight: look[key] === o ? 700 : 600 }}>
                      {S[`look${o[0].toUpperCase()}${o.slice(1)}`]}
                    </button>
                  ))}
                </div>
              </div>
            ))}
            <div style={{ fontSize: TYPE.label, color: C.muted, fontWeight: 600, marginBottom: 6 }}>{S.zoomLabel}</div>
            <div role="group" aria-label={S.zoomLabel} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              {[[-1, S.zoomSmaller, 'A−'], [1, S.zoomBigger, 'A+']].map(([dir, words, glyph], i) => {
                const next = Math.round((look.zoom + dir * COMFORT_ZOOM.step) * 100) / 100;
                const can = next >= COMFORT_ZOOM.min && next <= COMFORT_ZOOM.max;
                const btn = (
                  <button key={dir} className="catchip" disabled={!can} aria-label={words}
                    onClick={() => setLook(setDisplay({ ...look, zoom: next }))}
                    style={{ ...glass('chip'), minHeight: TAP, minWidth: TAP + 12, color: can ? C.ink : C.muted, fontSize: TYPE.row, fontWeight: 700 }}>
                    <span aria-hidden>{glyph}</span>
                  </button>
                );
                return i === 0 ? btn : [
                  <span key="v" aria-live="polite" style={{ flex: 1, textAlign: 'center', fontSize: TYPE.row, fontWeight: 700, direction: 'ltr' }}>{Math.round(look.zoom * 100)}%</span>,
                  btn,
                ];
              })}
            </div>
          </Group>

          {/* ═══ S2 — the default method (06 §3.10.3) ═══ */}
          <Group title={S.settingsDefaultMethod} summary={methodLabel(defaultMethod)}>
            {/* Its own words (Tarek, 2026-10-10): this sets how NEW entries start —
                «How you paid» read like a fact about some past expense. */}
            {/**
              * The EntryView chooser's own grammar, verbatim: options from
              * METHODS (the wire vocabulary — also the sheet's columns),
              * labels looked up per option, harbor for the chosen one (the
              * one warm action stays the keypad's). The tap persists THROUGH
              * the setter so state and storage cannot disagree, and the
              * setter's coercion means no label ever becomes the value.
              */}
            <div style={{ display: 'flex', gap: SPACE.gap }} role="group" aria-label={S.settingsDefaultMethod}>
              {METHODS.map((m) => (
                <button
                  key={m}
                  className="catchip"
                  onClick={() => setDefaultMethodState(setDefaultMethod(m))}
                  aria-pressed={defaultMethod === m}
                  style={{
                    flex: 1, minHeight: TAP, padding: '12px 0', borderRadius: RADIUS.row,
                    fontSize: TYPE.row, fontWeight: 700,
                    background: defaultMethod === m ? C.harbor : C.card,
                    color: defaultMethod === m ? C.onDark : C.ink,
                    border: `1px solid ${defaultMethod === m ? C.harbor : C.line}`,
                  }}
                >
                  {methodLabel(m)}
                </button>
              ))}
            </div>
          </Group>
          <Group title={S.settingsHelp} summary={`${S.appVersion} ${typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : 'dev'}`}>
          <SelfCheck />
          <SaveSetup />
          {supportsAction(build, 'debug_shot') && <DebugShots withNote={supportsAction(build, 'debug_note')} />}
          {/* Which build this phone runs — the commit it was built from (E-017). */}
          {/* Only the commit is Latin; «النسخة» reads in its own direction (audit 2026-10-10). */}
          <div style={{ marginTop: SPACE.gap, textAlign: 'center', fontSize: TYPE.label, color: C.muted }}>
            {S.appVersion} <span style={LATIN}>{typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : 'dev'}</span>
            {/* E-017 diagnostics: the screen against the space iOS actually gave the
                app. A gap here IS the strip. Debug-only — a readout for us, not him (audit 2026-10-10). */}
            {debugOn() && <div style={{ marginTop: 2 }} dir="ltr">{screenFit()}</div>}
          </div>
          </Group>
        </Sheet>
      </div>
    </>
  );
}

/**
 * «COPY MY SETUP» (Tarek, 2026-11-01, Q1 · B): the setup as one code for his password
 * manager, so a phone that ever clears the app is set up again with one paste. The code
 * is never shown on screen — it goes to the clipboard on his tap. Hidden without a setup.
 */
export function SaveSetup({ code = setupCode(), copy = (t) => navigator.clipboard.writeText(t) }) {
  const [state, setState] = useState('idle'); // idle | copied | failed
  if (!code) return null;
  const run = async () => {
    try { await copy(code); setState('copied'); } catch { setState('failed'); }
  };
  return (
    <div data-save-setup style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: SPACE.gap }}>
      <button className="catchip" onClick={run}
        style={{ minHeight: TAP, borderRadius: RADIUS.row, ...glass('chip'), color: C.ink, fontSize: TYPE.label, fontWeight: 700 }}>
        {S.setupCopy}
      </button>
      <span aria-live="polite" style={{ fontSize: TYPE.label, color: state === 'failed' ? C.conflictInk : C.muted, lineHeight: 1.6 }}>
        {state === 'copied' ? S.setupCopied : state === 'failed' ? S.setupCopyFailed : S.setupCopyHint}
      </span>
      {/* The clipboard refused: the code, selected, for a press-and-hold Copy — never a dead end. */}
      {state === 'failed' && (
        <input data-setup-code readOnly dir="ltr" value={code} aria-label={S.setupCopy} onFocus={(e) => e.target.select()} autoFocus
          style={{ width: '100%', boxSizing: 'border-box', padding: '12px', borderRadius: RADIUS.row, border: `1.5px solid ${FIELD_EDGE}`, background: C.card, color: C.ink, fontSize: TYPE.label }} />
      )}
    </div>
  );
}

/**
 * «CHECK THE APP» (2026-10-25): the phone tests itself — server, clock, stuck photos and
 * entries, offline copy, storage — and says each in one line, green / amber / red.
 * Read-only (one ping). The logic is state/selfCheck.js, where the suite tests it.
 */
function SelfCheck() {
  const [rows, setRows] = useState(null);
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try { setRows(judge(await gatherFacts(), S)); } finally { setBusy(false); }
  };
  // No amber here: amber is each screen's one primary action (S1.25); a warning is the warm sand ink.
  const tone = { ok: { dot: C.settledInk, label: '✓' }, warn: { dot: C.sandInk, label: '!' }, bad: { dot: C.conflictInk, label: '✕' } };
  return (
    <div data-self-check style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: SPACE.gap }}>
      <button className="catchip" onClick={run} disabled={busy} aria-busy={busy}
        style={{ minHeight: TAP, borderRadius: RADIUS.row, ...glass('chip'), color: C.ink, fontSize: TYPE.label, fontWeight: 700 }}>
        {busy ? S.checkRunning : rows ? S.checkAgain : S.checkTitle}
      </button>
      {rows && (
        <ul aria-live="polite" style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
          {rows.map((r) => (
            <li key={r.key} data-check={r.key} data-tone={r.tone}
              style={{ display: 'grid', gridTemplateColumns: '24px 1fr', gap: 10, alignItems: 'start', fontSize: TYPE.label, color: C.ink, lineHeight: 1.5 }}>
              {/* GEOMETRY EXEMPTION (ruling 2): the mark's text size is 12 inside a 22px disc — a glyph sized by its disc, not reading type. */}
              <span aria-hidden="true" style={{ width: 22, height: 22, borderRadius: RADIUS.capsule, background: tone[r.tone].dot, color: C.card,
                display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 700, marginTop: 1 }}>{tone[r.tone].label}</span>
              <span>{r.text}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Settings → «App name»: one field and Save. Blank + Save goes back to the default. */
export function AppNameRow() {
  const [name, setName] = useState(() => getAppName() || '');
  const save = () => { setAppName(name); window.location.reload(); };
  return (
    <form onSubmit={(e) => { e.preventDefault(); save(); }}
      style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: SPACE.gap }}>
      <label htmlFor="app-name" style={{ fontSize: TYPE.row, color: C.ink }}>{S.settingsAppName}</label>
      <div style={{ display: 'flex', gap: SPACE.gap }}>
        <input id="app-name" value={name} maxLength={APP_NAME_MAX} placeholder={S.appName}
          autoComplete="off" autoCapitalize="words" onChange={(e) => setName(e.target.value)}
          style={{ flex: 1, minWidth: 0, minHeight: TAP, boxSizing: 'border-box', padding: '0 14px', borderRadius: RADIUS.row,
            border: `1.5px solid ${FIELD_EDGE}`, background: C.card, color: C.ink, fontSize: TYPE.body, outline: 'none' }} />
        <button type="submit"
          style={{ minHeight: TAP, padding: '0 18px', borderRadius: RADIUS.capsule, background: 'transparent',
            border: `1px solid ${C.line}`, color: C.ink, fontSize: TYPE.label, fontWeight: 700 }}>
          {S.settingsAppNameSave}
        </button>
      </div>
    </form>
  );
}
