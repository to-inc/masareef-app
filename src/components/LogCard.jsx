import { useState, useRef } from 'react';
import { C, DIVIDER, FONT_DISPLAY, NUMERALS, TAP, RADIUS, TYPE, glass, unitSize } from '../theme.js';
import { S, DIR, monthByTab, categoryLabel, unitFor, CAPTAIN_INITIALS } from '../i18n/strings.js';
import { money, money2 } from '../lib/format.js';
import { LATIN } from './Primitives.jsx';
import { shouldShowLog, isDismissed, dismiss, logFigures } from '../state/logCard.js';

/**
 * «سجل القبطان» — the closed month, handed up (W-6, contract 06 §2.2).
 *
 * On the first of the month the previous one is finished, and this says what it
 * came to: the total, the three largest categories, and — only if there were any
 * — the rows it could not fully account for. Then it signs off and, once he has
 * read it, it folds to one line for the rest of its week (2026-11-01, ported
 * 2026-12-13), so the Book opens on today and the report stays one tap away.
 *
 * WHAT IT IS NOT, and must never become: there is nothing to drill into, no
 * comparison with the month before, no "you spent more on X", no streak, no
 * target, no advice. It is a report to the captain. The open card holds exactly
 * one button, «تمام»; folded, it is one line that opens it again. Adding a second
 * interactive element to the open card would change what the card IS.
 *
 * It also costs nothing: the data rides on the `summary` every screen already
 * fetches. The card never makes a request of its own, so it cannot slow the one
 * thing this app exists to keep under five seconds.
 */
export default function LogCard({ prevLog, todayCairo, prevForeign, prevHomeAgg, displayCurrency = 'EGP' }) {
  /**
   * Read once, at mount. Re-reading storage on every render would let a write
   * from another tab flip the card out mid-sentence; this way the only thing
   * that removes it during a session is his own tap.
   */
  const [gone, setGone] = useState(() => isDismissed(todayCairo));

  /**
   * The folded line and the open card replace each other, so the element he tapped
   * leaves the page. `moved` hands focus to whichever arrives (VoiceOver and switch
   * users would otherwise land on the page body) — but only after his own tap, never
   * on first paint. A ref callback, not an effect: this card runs no effects.
   */
  const moved = useRef(false);
  const takeFocus = (el) => { if (el && moved.current) { moved.current = false; el.focus({ preventScroll: true }); } };

  if (!shouldShowLog(prevLog, todayCairo)) return null;

  /**
   * FOLDED, NOT GONE (Tarek, 2026-11-01, Calmer Screens idea 6): once read, the card
   * shrinks to one line, so the Book opens on today's numbers and the month's report
   * is still one tap away. The line opens the card; «تمام» folds it again. The open
   * card still holds exactly one button; the folded line is that card's title, not
   * a notification — it never grows, never counts, and leaves with the week.
   */
  if (gone) {
    return (
      <button
        type="button" className="catchip" data-log-folded aria-expanded={false} ref={takeFocus}
        onClick={() => { moved.current = true; setGone(false); }}
        style={{
          ...glass('chip'), width: '100%', minHeight: TAP, padding: '0 18px', marginBottom: 14,
          display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10,
          color: C.harborInk, fontSize: TYPE.label, fontWeight: 700, textAlign: 'start',
        }}
      >
        <span>{S.logTitle(monthByTab(prevLog.name))}</span>
        <span aria-hidden style={{ color: C.muted }}>{DIR === 'rtl' ? '‹' : '›'}</span>
      </button>
    );
  }

  const line = { display: 'flex', justifyContent: 'space-between', gap: 12, marginTop: 8 };
  const fig = logFigures(prevLog, prevForeign, prevHomeAgg, displayCurrency);
  const num = { fontFamily: FONT_DISPLAY, fontSize: TYPE.body, fontWeight: 650, color: C.ink, ...LATIN, ...NUMERALS };
  const sub = { fontSize: TYPE.label, fontWeight: 700, color: C.muted, marginTop: 14 };
  const amt = (l) => `${money2(l.amount)} ${unitFor(l.currency)}`;

  return (
    <section
      ref={takeFocus} tabIndex={-1}
      className="card-in"
      aria-label={S.logTitle(monthByTab(prevLog.name))}
      style={{
        ...glass('card'),
        padding: '18px 18px 14px', marginBottom: 16,
      }}
    >
      <div style={{ fontSize: TYPE.label, fontWeight: 700, color: C.harborInk }}>
        {S.logTitle(monthByTab(prevLog.name))}
      </div>

      {/* The figure the whole card exists to deliver. Serif, tabular, and the
          only thing on the screen at this size. */}
      <div style={{
        fontFamily: FONT_DISPLAY, fontSize: TYPE.hero, fontWeight: 650, color: C.ink,
        marginTop: 6, ...LATIN, ...NUMERALS,
      }}>
        {money(fig.hero.amount)}
        {/* R4's unit ladder: 22px beside a 40px hero (was 17 — design audit 2026-11-01). */}
        <span data-log-unit style={{ fontSize: unitSize(TYPE.hero), color: C.muted, fontWeight: 500 }}> {fig.hero.currency === 'EGP' ? S.logCurrency : unitFor(fig.hero.currency)}</span>
      </div>

      {/* MORE THAN ONE CURRENCY: each on its own line, then the sum spelled out in
          the unit he reads in — what was paid in it, the rest at the rate stamped
          on each row, what no rate covers (beside, never added), the total. */}
      {fig.each.length > 0 && (
        <div data-log-each>
          <div style={sub}>{S.logEach}</div>
          {fig.each.map((l) => (
            <div key={l.currency} style={line}><span style={num}>{amt(l)}</span></div>
          ))}
        </div>
      )}
      {fig.inHome && (
        <div data-log-inhome>
          <div style={sub}>{S.logInHome(unitFor(fig.inHome.currency))}</div>
          <div style={line}>
            <span style={{ fontSize: TYPE.body, color: C.ink }}>{S.logNative(unitFor(fig.inHome.currency))}</span>
            <span style={num}>{amt({ amount: fig.inHome.native, currency: fig.inHome.currency })}</span>
          </div>
          {fig.inHome.converted > 0 && (
            <div style={line}>
              <span style={{ fontSize: TYPE.body, color: C.ink }}>{S.logConverted}</span>
              <span style={num}>+ {amt({ amount: fig.inHome.converted, currency: fig.inHome.currency })}</span>
            </div>
          )}
          <div style={{ ...line, borderTop: `1px solid ${C.line}`, paddingTop: 8 }}>
            <span style={{ fontSize: TYPE.body, fontWeight: 700, color: C.ink }}>{S.logTotal}</span>
            <span style={num}>{amt({ amount: fig.inHome.total, currency: fig.inHome.currency })}</span>
          </div>
        </div>
      )}
      {fig.unconverted.map((l) => (
        <div key={`nc-${l.currency}`} style={{ fontSize: TYPE.label, color: C.muted, marginTop: 6 }}>
          <b style={{ color: C.ink, ...LATIN }}>{amt(l)}</b>{' '}{S.notConverted}
        </div>
      ))}

      {/* At most three, already ranked and filtered by the server. An empty
          `top` renders nothing at all rather than an empty-state sentence — a
          month with no categorised spending has nothing to list, and saying so
          would be filler. Ranked in the hero's own unit (`fig.top`): euros
          from `homeTop`, pounds only when pounds are the whole month. */}
      <div style={{ marginTop: 14 }}>
        {fig.top && fig.top.list.map((c) => (
          <div key={c.name} style={line}>
            <span style={{ fontSize: TYPE.body, color: C.ink }} dir="auto">{categoryLabel(c.name)}</span>
            <span style={{ fontFamily: FONT_DISPLAY, fontSize: TYPE.body, fontWeight: 650, color: C.ink, ...LATIN, ...NUMERALS }}>
              {fig.top.currency === 'EGP' ? money(c.amount) : amt({ amount: c.amount, currency: fig.top.currency })}
            </span>
          </div>
        ))}
      </div>

      {/**
        * HONEST INCOMPLETENESS, and ONLY when there is something to admit.
        *
        * A month with nothing missing says nothing about missing things — the
        * silence is the good news, and printing "0 مصاريف من غير تمن" would turn
        * a clean month into a line of noise he has to read and dismiss. When
        * they ARE nonzero the total above is knowably short, and the card is
        * required to say so (06 §2.2).
        */}
      {/**
        * THE PLACE HE WENT MOST — the fact that replaced the weekly question.
        *
        * A8 proposed asking him to confirm his biggest day. Tarek killed it
        * ("a bit weird") and asked for something factual instead. This is that:
        * one line, in the report he already receives once a month, stating a
        * true thing about his own book. It asks nothing, compares to nothing,
        * and sets no target — which is what keeps it on the right side of "no
        * gamification, no nagging".
        *
        * OUTSIDE the caveats block, and that was a real bug in the first
        * version: nested with «مصاريف من غير تمن» it would have appeared only in
        * months the app could NOT fully account for — so a clean month, which is
        * the good case and the common one, would silently never get it.
        *
        * The server sends `null` far more often than not: a tie has no "most"
        * in it, and twice is not a habit.
        */}
      {prevLog.mostOften && (
        <div style={{ marginTop: 12, fontSize: TYPE.label, color: C.ink }}>
          {S.logMostOften(prevLog.mostOften.name, prevLog.mostOften.times)}
        </div>
      )}

      {(prevLog.unpriced > 0 || prevLog.undated > 0) && (
        <div style={{ marginTop: 14, fontSize: TYPE.label, color: C.ink, lineHeight: 1.9 }}>
          {prevLog.unpriced > 0 && <div>{S.logUnpriced(prevLog.unpriced)}</div>}
          {prevLog.undated > 0 && <div>{S.logUndated(prevLog.undated)}</div>}
        </div>
      )}

      {/* The Morse beads — A O, the same two letters the icon carries in its
          geometry. A background, so nothing here is read aloud before the
          signature. */}
      <div style={{ ...DIVIDER, height: 4, marginTop: 18, paddingBottom: 0 }} />

      <div style={{ marginTop: 14, fontSize: TYPE.label, color: C.ink, lineHeight: 1.9 }}>
        <div style={{ fontWeight: 700 }}>{S.logTo(CAPTAIN_INITIALS)}</div>
        <div style={{ color: C.muted }}>{S.logSignoff}</div>
      </div>

      <div style={{ display: 'flex', justifyContent: 'flex-start', marginTop: 12 }}>
        <button
          className="catchip"
          onClick={() => { dismiss(todayCairo); moved.current = true; setGone(true); }}
          style={{
            minHeight: TAP, padding: '0 24px', borderRadius: RADIUS.capsule,
            background: 'transparent', border: `1px solid ${C.line}`,
            color: C.ink, fontSize: TYPE.body, fontWeight: 600,
          }}
        >
          {S.logDismiss}
        </button>
      </div>
    </section>
  );
}
