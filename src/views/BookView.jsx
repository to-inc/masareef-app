import { Fragment, useState, useEffect, useCallback, useRef, useLayoutEffect } from 'react';
import {
  C, METHOD, FONT_DISPLAY, FONT_UI, NUMERALS, TAP, TYPE, RADIUS, SPACE, GLYPH, MOTION, unitSize, glass, GLASS_DIVIDER, SELECTED_TINT, PHONE_ROW_BG, GRADIENT,
} from '../theme.js';
import { S, DIR, monthName, monthByTab, categoryLabel, WEEK_DAYS, MONTH_LABELS, unitFor } from '../i18n/strings.js';
import { METRICS } from '../lib/constants.js';
import { money, money2, moneyRound } from '../lib/format.js';
import { periodTotals, comparisonOf, seriesFor, lastIdxOf, comb, sumTo, typicalBand, inReadingUnit, catsInReadingUnit, homeOffPlot, rollingWeek } from '../lib/series.js';
import { PRIORITY_GROUPS, groupOf } from '../lib/priorities.js';
import { hasForeign, mayCompare, foreignLines, unsizedForeign } from '../state/foreign.js';
import { leadAndAsides, allInLead, unconvertedLines, getDisplayCurrency, HOME_CURRENCY } from '../state/display.js';
import { fetchEntries, removeEntry, keepLookalike } from '../api/index.js';
import { outcomeForRemove } from '../state/removeOutcome.js';
import { findLookalikes, lookalikeCounts, likeness } from '../state/duplicates.js';
import { loadKept, keepRow, withoutKept } from '../state/keptLookalikes.js';
import { canonCategory, sameCategory } from '../state/catOrder.js';
import CategorySign from '../components/CategorySign.jsx';
import { TopCategories, PeriodSummary, CategoryCompare, PriorityLens, MonthStack } from '../components/Charts.jsx';
import { Chip, LATIN, ISOLATE, SectionLabel, Rail, Sheet, CountUp } from '../components/Primitives.jsx';
import { OutcomeNote, CategoryActions } from '../components/CategoryPicker.jsx';
import { cardKey, needsHim } from '../state/inboxOutcomes.js';
import { monthStrip, monthsFor, filterEntries, undatedIn, sortForDisplay, parseSheetDate, weekWindow, lastWeekWindow, recentDays, dayKey } from '../state/recent.js';
import { bookPeriods, rowsSource, travelOf, egpTotalOf, needsCategory } from '../state/book.js';
import NeedsYouCard from '../components/NeedsYouCard.jsx';
import { getSheetUrl } from '../state/secret.js';
import { lensOpen as loadLensOpen, setLensOpen } from '../state/lens.js';
import { supportsAction, loadBuild } from '../state/capabilities.js';
import LogCard from '../components/LogCard.jsx';
import EditSheet from './EditSheet.jsx';
import { setBookPeriod, track } from '../state/usage.js';

/**
 * THE UNIT HOLDS A FIXED SLOT in a list row (Refactoring UI pass, 2026-10-16):
 * the digits are already equal-width, but «€» and «E£» are not, so a column of
 * amounts ended at different places. A slot as wide as the widest mark (ج.م)
 * lines every figure's last digit up, row under row.
 */
/** What the Book keeps while the app is open (efficiency audit 2026-10-18, #5). */
const BOOK_MONTHS = new Map();
// Layout timing in the browser; a plain effect in a static render (no warning there).
const useLayoutIfClient = typeof window !== 'undefined' ? useLayoutEffect : useEffect;
const BOOK_LAST = { period: null };

/** Calendar arithmetic on civil dates (no clock involved). */
const shiftDays = (ymd, n) => {
  const t = new Date(Date.UTC(ymd.y, ymd.m - 1, ymd.d + n));
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() };
};

/**
 * THE WEEK SCREEN'S DAY BUTTONS (Tarek, 2026-10-18: «I open the week tab because I
 * want to see what I spent yesterday, and then I see nothing»). One swipeable row:
 * This week · Last week · Today · Yesterday · Fri 16 … two weeks back. The choice
 * narrows the list and «Where it went»; the week's figure and chart stay the week's.
 */
export function WeekDays({ today, pick, onPick }) {
  const days = recentDays(today, 14);
  const name = (ymd, i) => (i === 0 ? S.dayToday : i === 1 ? S.dayYesterday
    : `${WEEK_DAYS[new Date(Date.UTC(ymd.y, ymd.m - 1, ymd.d)).getUTCDay()]} ${ymd.d}`);
  /**
   * MOTION 5 — THE CHOICE SLIDES (design audit 2026-10-18): one harbor pill moves
   * to the chosen button instead of two fills swapping, the period switch's rule.
   * Measured after layout; until then (and in a static render) the chosen button
   * wears the fill itself, so nothing is ever unmarked.
   */
  const refs = useRef(new Map());
  const [box, setBox] = useState(null);
  const key = pick === null ? 'null' : String(pick);
  useLayoutIfClient(() => {
    const el = refs.current.get(key);
    if (!el) { setBox(null); return; }
    setBox({ x: el.offsetLeft, w: el.offsetWidth });
    const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (el.scrollIntoView) el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: still ? 'auto' : 'smooth' });
  }, [key]);
  const chip = (k, label, on) => (
    <button key={String(k)} ref={(el) => { if (el) refs.current.set(String(k), el); }} className="catchip" aria-pressed={on}
      onClick={() => onPick(on && k !== null ? null : k)}
      // No backdrop blur here: blurred glass inside the rail's fading scroll mask draws a dark
      // ring on WebKit (Tarek's screenshot, 18 Oct) — the same glass, unblurred.
      style={{ ...glass('chip'), backdropFilter: 'none', WebkitBackdropFilter: 'none', ...(on ? (box ? { background: 'transparent', color: C.onDark, borderColor: 'transparent', boxShadow: 'none' } : { background: C.harbor, color: C.onDark, borderColor: C.harbor }) : { color: C.ink }),
        position: 'relative', zIndex: 1, minHeight: TAP, padding: '0 16px', flex: '0 0 auto', whiteSpace: 'nowrap', fontSize: TYPE.label, fontWeight: on ? 700 : 600, ...NUMERALS,
        transition: `color ${MOTION.move}ms ${MOTION.easeSettle}` }}>
      {label}
    </button>
  );
  return (
    <Rail data-week-days role="group" aria-label={S.weekDaysLabel} style={{ gap: 8, paddingBottom: 2, marginBottom: 14, position: 'relative' }}>
      {box && (
        <span aria-hidden data-week-pill style={{ position: 'absolute', top: 0, left: 0, height: TAP, width: box.w, borderRadius: RADIUS.capsule,
          background: C.harbor, transform: `translateX(${box.x}px)`, zIndex: 0,
          transition: `transform ${MOTION.move}ms ${MOTION.easeSettle}, width ${MOTION.move}ms ${MOTION.easeSettle}` }} />
      )}
      {chip(null, S.thisWeek, pick === null)}
      {chip('last', S.lastWeek, pick === 'last')}
      {days.map((ymd, i) => chip(dayKey(ymd), name(ymd, i), pick === dayKey(ymd)))}
    </Rail>
  );
}

const ROW_UNIT = { display: 'inline-block', minWidth: '2.2em', paddingInlineStart: 4, textAlign: 'start' };

/**
 * «الدفتر» — THE BOOK. One list at four zooms (finding M1).
 *
 * ——— WHAT THIS REPLACED, and why it was two screens.
 *
 * «اليوم» and «الأخير» showed the SAME SIX ROWS. Opened one after the other in
 * the running app they were the identical dataset in two visual languages: one
 * as a five-column spreadsheet, one as cards. They had two segmented controls
 * offering different periods (اليوم had السنة, الأخير did not), and the ❓ marker
 * was tappable in one and inert in the other. Two destinations, one question,
 * and a pause every time about which to open.
 *
 * The spreadsheet lost, and it lost on measurement rather than taste: five
 * columns on a 375px screen wrapped `Elect. Recharge`, `Personal expenses`,
 * `Café de Flore` and `12.5 EUR` onto two lines each and collided its own
 * headers, while a quarter of the width went to a date column printing
 * `17/8/2026` six times on a screen titled «النهاردة».
 *
 * ——— THE ORDER, which is finding M5.
 *
 * He opens this to ask "how much, and is that normal?" The old month screen
 * answered chart → cards → two caveats → three lines of instruction →
 * categories, with the figure itself buried inside a card whose label was
 * truncated to «كل المصاري…». The order here is the answer order:
 *
 *     THE FIGURE  →  ONE SENTENCE  →  the chart  →  where it went  →  the rows
 *
 * ——— AND EVERY ❓ IS A DOOR (finding M6).
 *
 * The old «اليوم» printed the gap as a red mark that did nothing, while the same
 * row one tab over was one tap from fixed. Here a row without a category is a
 * button, on every period, using the same picker the Inbox uses.
 */
/**
 * B1 — THE MOTION LAW'S GUARD, AS A HOOK.
 *
 * styles.css guards its class-based transitions under the
 * `prefers-reduced-motion` media query, but an INLINE transition outranks any
 * class rule, so the guard for inline motion must live where the style does.
 * The pill's transition collapses to an instant state change when the person
 * asked the OS for less motion — the position still updates, the content is
 * never hidden; only the travel between the two states is skipped.
 *
 * Subscribed, not merely read: flipping the OS setting mid-session takes
 * effect on the next slide rather than on the next launch. Old WebKit exposes
 * `addListener` only; there the guard degrades to its mount-time answer
 * rather than crashing the Book.
 */
const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';
const prefersReducedMotion = () =>
  typeof matchMedia !== 'undefined' && matchMedia(REDUCED_MOTION).matches;
function useReducedMotion() {
  const [reduced, setReduced] = useState(prefersReducedMotion);
  useEffect(() => {
    if (typeof matchMedia === 'undefined') return undefined;
    const mq = matchMedia(REDUCED_MOTION);
    const onChange = () => setReduced(!!mq.matches);
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    }
    return undefined;
  }, []);
  return reduced;
}

/**
 * N7 — the four groups' icons, beside their words and never instead of them
 * (north-star §4.5: «icon PLUS word, never icon-only»). The WORDS come from
 * `S.lensGroup` — the lens's own vocabulary, one copy — so a chip and the
 * lens panel can never disagree about what a group is called. The icons are
 * presentation constants, exactly like the map they decorate: re-drawable at
 * any time, touching nothing stored.
 */
/**
 * The priority chips' icons are LINE ICONS in the app's one stroke (1.8, round),
 * like the camera, clip and photos marks — not emoji (design audit 2026-10-18).
 * Each value is an SVG path on a 24-unit grid.
 */
export const PRIORITY_ICONS = {
  essentials: 'M4 11l8-7 8 7v9h-5v-6h-6v6H4z',
  health: 'M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.5-7 10-7 10z',
  joy: 'M12 3.5l2.3 5.1 5.6.6-4.2 3.8 1.2 5.5L12 15.7l-4.9 2.8 1.2-5.5-4.2-3.8 5.6-.6z',
  projects: 'M4 8.5h16V19H4zM9 8.5V5.5h6v3M4 13h16',
};
export function PriorityIcon({ k }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true" focusable="false" style={{ marginInlineEnd: 6, flex: '0 0 auto' }}>
      <path d={PRIORITY_ICONS[k]} />
    </svg>
  );
}

export default function BookView({
  data, settled = {}, onEdit, onGoToInbox, onBusyChange, onRowRemoved = null,
  // Photos being read, and the way to them (usage audit 2026-10-20): the Book says so itself.
  photoJobs = [], onOpenPhotos = null, needsYou = [], onOpenOlder = null, onHideNeedsYou = null,
  unsettledBatch = 0, onOpenBatch, phoneRows = [],
  /**
   * N7 — the filter's seed, for the same reason PeriodBlock takes
   * `policyOpen`: the chips live behind taps SSR cannot make, and a suite
   * must render the FILTERED screen, not trust the event plumbing.
   */
  initialPriorityFilter = null,
  /**
   * The install's reading unit (D23). A PROP rather than a module read inside
   * `PeriodBlock`, so a suite can render the same week in either unit without a
   * storage shim — and so there is exactly one place the choice enters the
   * screen. Defaults to `DEFAULT_DISPLAY_CURRENCY` (EUR since the Owner's
     * 2026-08-30 ruling), NOT the book's unit as it once did. Dad's install
     * is still unmoved, by a different mechanism: the lead follows the MONEY,
     * so a book whose rows are in pounds leads in pounds whatever is chosen.
   */
  displayCurrency = getDisplayCurrency(),
  /**
   * A13 — the period's seed, in `initialPriorityFilter`'s exact pattern and
   * for its exact reason: the year screen lives behind a tab press SSR
   * cannot make, and the axis's accessible names are a fact about the
   * RENDERED screen, not about event plumbing — three of this project's bugs
   * were correct components mounted with the wrong props. Defaults to the
   * screen he opens; nothing about the live app moves.
   */
  initialPeriod = 'today',
  /**
   * U1 — the serving backend's advertisement, for gating the edit door
   * (§3.7: `actions` contains `edit_entry`, fail closed — the dictation
   * button's own law). A PROP defaulting to the cached ping answer, so a
   * suite can render both sides of the gate without a storage shim.
   */
  build = loadBuild(),
  /**
   * U1 — the opened row's seed, in the same house pattern: the edit door
   * lives inside a row's tapped-open panel, which SSR cannot tap open.
   */
  initialOpenKey = null,
  /** SSR seam: the server-authored live tab (an effect cannot run under SSR). */
  initialLiveTab = '',
}) {
  // The period survives leaving the Book (efficiency audit #5) unless a suite seeds one.
  const [period, setPeriodState] = useState(() => (initialPeriod === 'today' && BOOK_LAST.period) || initialPeriod);
  const setPeriod = (p) => { BOOK_LAST.period = p; setPeriodState(p); };
  /**
   * N7 — WHICH PRIORITY GROUP THE LIST IS READ THROUGH, or null for all of it.
   * A lens over the rows, never a claim about them: the chips are always on
   * screen stating which one is pressed, and the count line restates the
   * result in words, so a filtered list can never pass for a complete one.
   */
  const [priorityFilter, setPriorityFilter] = useState(initialPriorityFilter);
  const [catPick, setCatPick] = useState(null);
  /** N6 — whether the month sheet is up. The heading is its only opener. */
  const [pickerOpen, setPickerOpen] = useState(false);
  /**
   * N6 — THE BROWSED MONTH'S ANSWER, whole: the chosen month's rows and the
   * month-before's, kept WITH the ref they answer. The render gate compares
   * this ref against `browsing` so a slower month's data can never dress the
   * head of a faster tap — the same months-don't-match law the loading state
   * enforces for the rows, applied to the figure above them.
   */
  const [browsed, setBrowsed] = useState(null);
  /**
   * THE PRIORITIES LENS'S OPEN STATE — read once, at the top, with every other
   * hook. Never below a branch: a `useEffect` under an early return is what took
   * the whole app out on launch with «rendered more hooks than during the
   * previous render», and hook ORDER is invisible to a pure suite and to SSR.
   */
  const [lensIsOpen, setLensIsOpen] = useState(() => loadLensOpen());
  const [metric, setMetric] = useState('all');
  const [browsing, setBrowsing] = useState(null);   // a specific {y,m}, or null
  const [fetched, setFetched] = useState([]);
  const [fetchedTab, setFetchedTab] = useState('');
  /**
   * THE LIVE MONTH'S TAB, SERVER-AUTHORED (06 §3.2: «never constructed»).
   * Today rows come from the summary, which names the month for DISPLAY
   * («September») — not the sheet tab («Sep»). Posting the display name made
   * every Book-row edit answer «could not find the row». The `entries` answer
   * carries the resolved tab; read it once per summary and echo it.
   */
  const [liveTab, setLiveTab] = useState(initialLiveTab);
  const [loadingRows, setLoadingRows] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [sortBy, setSortBy] = useState('date');   // 'date' | 'amount' | 'name'
  const [filterOpen, setFilterOpen] = useState(false);
  /**
   * THE FETCH SEQUENCE — answers are only as ordered as the network feels like.
   *
   * Field-found (Tarek, 2026-08-24): he tapped July, then June seconds later.
   * Two reads in flight; whichever resolves LAST wins the screen, and a cold
   * closed-month read takes 15–25 s while a cached one takes two — so July's
   * answer landing after June's would render July's rows under June's chip.
   * Every await below checks it still holds the latest ticket and otherwise
   * drops its answer unrendered. Last-tap-wins, not last-network-wins.
   */
  const fetchSeq = useRef(0);
  /**
   * CLOSED MONTHS DO NOT CHANGE UNDER HIM MID-SESSION — his book is append-at-
   * the-current-month — so a browsed month is kept for the session and a
   * return visit renders instantly instead of re-paying the Apps Script round
   * trip. The CURRENT month is deliberately never cached here: it is the one
   * that grows, and the server's own 60 s blob is the freshness authority.
   * Session-lifetime only (a ref, not storage): a new visit re-reads truth.
   */
  // At MODULE level (efficiency audit #5): leaving the Book and coming back keeps
  // what was read. Closed months keep forever; the current month keeps only for
  // the summary it was read beside (a new summary — after any write — reads it again).
  const monthCache = useRef(BOOK_MONTHS);
  // Which summary last seeded the month cache: a NEWER summary's rows replace what is there
  // (audit 2026-10-20 — a closed month seeded once was otherwise never refreshed).
  const seededFor = useRef(null);
  const [undated, setUndated] = useState(0);
  const [open, setOpen] = useState(initialOpenKey);
  /**
   * THE WEEK SCREEN'S DAY (Tarek, 2026-10-18: «I want to go to certain days, like
   * yesterday or even last Wednesday»). null = this week; 'last' = last week; a
   * dayKey = that one day. The day buttons and a tapped chart bar both set it.
   */
  const [dayPick, setDayPick] = useState(null);
  useEffect(() => { setDayPick(null); }, [period]);   // leaving Week forgets the day
  useEffect(() => { setBookPeriod(period); }, [period]);   // the usage diary names «book:week»
  useEffect(() => { if (dayPick !== null) track('week_pick', { day: dayPick === 'last' ? 'last' : 'day' }); }, [dayPick]);
  useEffect(() => { setCatPick(null); }, [period, browsing]);   // «Where it went» picks are per screen
  /**
   * U1 — which row's edit sheet is up ({item, key}), and the rows the sheet
   * has ALREADY fixed this session, keyed by the row's settle key and holding
   * the SERVER's re-read snapshot. The overlay renders only what the sheet
   * said it wrote — never the draft — and it is self-retiring: the next fetch
   * delivers the edited row, whose content builds a NEW key, so the stale
   * entry simply stops matching anything.
   */
  const [editing, setEditing] = useState(null);
  const [editedRows, setEditedRows] = useState({});
  // Read once — it cannot change while he is looking at the screen.
  const [sheetUrl] = useState(() => getSheetUrl());
  // B1 — with every other hook, at the top, never below a branch (the same
  // hook-order law the lens state above states in full).
  const reducedMotion = useReducedMotion();

  const today = data.today_cairo;
  // Which weekday slot 0 of the week series is (2026-10-18): Monday on his book.
  const weekStart = data.week && data.week.startDow === 1 ? 1 : 0;
  const weekLabels = weekStart ? WEEK_DAYS.slice(1).concat(WEEK_DAYS[0]) : WEEK_DAYS;
  const liveWeekIndex = (new Date(Date.UTC(today.y, today.m - 1, today.d)).getUTCDay() - weekStart + 7) % 7;
  const thisWeek = today ? weekWindow(today, weekStart) : null;
  const lastWeek = today ? lastWeekWindow(today, weekStart) : null;
  const inWeekPick = (list) => list.filter((r) => {
    const k = dayKey(parseSheetDate(r && r.date));
    if (k === null || !thisWeek) return false;
    if (typeof dayPick === 'number') return k === dayPick;
    const w = dayPick === 'last' ? lastWeek : thisWeek;
    return k >= dayKey(w.from) && k <= dayKey(w.to);
  });

  /**
   * Today's rows ride on the `summary` every screen already fetched; week and
   * month need their own read. That split is `rowsSource`, stated once so this
   * component cannot drift into fetching a period it already has in hand — a
   * needless Apps Script cold start on the screen he opens most.
   */
  const needsFetch = rowsSource(period, browsing) === 'fetch';
  useEffect(() => {
    if (!today) return undefined;
    // The summary names the month's tab (server 20261018+): no extra call. Older
    // servers still get the one-off read (efficiency audit 2026-10-18, #4).
    if (data.month && data.month.tab) { setLiveTab(data.month.tab); return undefined; }
    let live = true;
    fetchEntries({ y: today.y, m: today.m })
      .then((a) => { if (live && a && a.ok !== false && a.tab) setLiveTab(a.tab); })
      .catch(() => {});
    return () => { live = false; };
  }, [today && today.y, today && today.m, data.month && data.month.tab]);

  const load = useCallback(async (force) => {
    /**
     * THE TICKET IS CLAIMED FIRST, EVEN WHEN NOTHING WILL BE FETCHED — the
     * verification pass refuted the first version here: the !needsFetch return
     * sat ABOVE the claim, so tapping «النهاردة» during a cold June read issued
     * no new ticket, the abandoned June fetch still held the latest one, and on
     * resolve it wrote June's rows, tab and undated count into a screen now
     * showing Today — while the spinner it had set stayed up for the whole 20 s.
     * "Last tap wins" only holds if every tap takes a ticket, fetching or not.
     */
    const ticket = ++fetchSeq.current;
    if (!needsFetch || period === 'year') {
      // The year renders no row list (a 12-month scroll is a scroll he
      // abandons), so fetching for it would be a paid Apps Script read nothing
      // displays — and its undated note would be scoped to one month, a wrong
      // number on a screen about twelve.
      setLoadingRows(false);
      // Audit 2026-10-10: a failed Week load or a Month's undated note must not
      // follow him to Today, whose rows are already in hand.
      setLoadError(false);
      setUndated(0);
      return true;
    }
    if (force) {
      // The header refresh button means "read it AGAIN" — serving the session
      // cache from it would make the one control that promises freshness the
      // one place staleness hides.
      monthCache.current.clear();
    }
    const isClosed = (ref) => !(ref.y === today.y && ref.m === today.m);
    const cacheKey = (ref) => `${ref.y}_${ref.m}${isClosed(ref) ? '' : `@${data.serverTime || ''}`}`;
    // The summary carries this month's and last month's rows (2026-10-20, «combine the opening
    // calls into one»): seeded under the same keys, so opening the Book asks for nothing more.
    // A forced refresh skips them — it promises a fresh read.
    if (!force && Array.isArray(data.rows)) {
      const newer = seededFor.current !== (data.serverTime || '');
      for (const r of data.rows) {
        if (r && r.ok !== false && Array.isArray(r.entries) && (newer || !monthCache.current.has(cacheKey(r)))) monthCache.current.set(cacheKey(r), r);
      }
      seededFor.current = data.serverTime || '';
    }
    try {
      /**
       * N6 — a browsed month is fetched WITH the month before it, because the
       * chosen month is compared against ITS OWN predecessor — June against
       * May, never against whatever the live screen happens to compare with.
       * The cache makes the second read free on a revisit.
       */
      const months = browsing ? [browsing, monthBefore(browsing)] : monthsFor(period === 'year' ? 'month' : period, today, weekStart);
      /**
       * LOADING IS A STATE THE SCREEN ADMITS TO. The old code kept the previous
       * rows on screen while the next month loaded — so a slow read left August
       * rendered under a tapped June for twenty seconds, which on a phone reads
       * as "the months do not match the transactions", because that is exactly
       * what the screen said. Stale rows presented as current are a confident
       * wrong answer; «loading» is a true one.
       */
      const allCached = months.every((ref) => monthCache.current.has(cacheKey(ref)));
      if (!allCached) setLoadingRows(true);
      const answers = await Promise.all(months.map(async (ref, i) => {
        const hit = monthCache.current.get(cacheKey(ref));
        if (hit) return hit;
        try {
          const a = await fetchEntries(ref);
          if (a && Array.isArray(a.entries)) {
            monthCache.current.set(cacheKey(ref), a);
          }
          return a;
        } catch (err) {
          /**
           * ONLY THE COMPARISON MONTH MAY FAIL QUIETLY (N6). The month HE
           * CHOSE failing is the screen's failure and rethrows into the catch
           * below; the month-before exists only to stand beside it, and
           * refusing to show June because May was unreachable would punish
           * the answer for the loss of its context. Its absence renders AS
           * absence: null series, so the screen says «no comparison» in
           * words rather than inventing a quiet month of zeros.
           */
          if (browsing && i === 1) return null;
          throw err;
        }
      }));
      // A superseded answer is DROPPED, whole — rendering it would put the
      // slower month's rows under the faster tap's chip.
      if (ticket !== fetchSeq.current) return true;
      /**
       * A WELL-FORMED {ok:false} IS A REAL ANSWER, NOT ZERO ROWS. The transport
       * throws only on transport failure; a server refusal resolves normally —
       * and flat-mapping it to [] rendered «no expenses this month» over a
       * month the server had just REFUSED to read: the honest-render law
       * violated for a whole month at once (verification finding). A refusal
       * renders as a refusal. (The browsed comparison month is the one
       * exception, same reasoning as its transport failure above.)
       */
      if (answers.some((a, i) => a && a.ok === false && !(browsing && i === 1))) {
        setFetched([]); setFetchedTab(''); setUndated(0); setBrowsed(null);
        setLoadError(true); setLoadingRows(false);
        return false;
      }
      setLoadError(false);
      if (browsing) {
        const chosen = answers[0];
        const rowsIn = chosen && Array.isArray(chosen.entries) ? chosen.entries : [];
        const before = answers[1];
        setFetched(sortForDisplay(rowsIn));
        // The CHOSEN month's tab — the edit path posts against it, and the
        // server requires date equality within the named tab.
        setFetchedTab((chosen && chosen.tab) || '');
        setBrowsed({
          ref: browsing,
          entries: rowsIn,
          // A refused/unreachable comparison month is NULL — absence, never [].
          prevEntries: before && before.ok !== false && Array.isArray(before.entries) ? before.entries : null,
        });
        setUndated(0);
        setLoadingRows(false);
        return true;
      }
      setBrowsed(null);
      // Each row remembers ITS month's tab (audit r2: a week spanning two months had
      // no single tab, so every fix/edit was refused). Non-enumerable, so the row's
      // fields — the server's match fingerprint — are untouched.
      const all = answers.flatMap((a) => (a && Array.isArray(a.entries) ? a.entries : [])
        .map((e) => (e && typeof e === 'object' && a.tab ? Object.defineProperty(e, '_tab', { value: a.tab, enumerable: false, configurable: true }) : e)));
      const shown = filterEntries(all, period === 'week' ? 'fortnight' : period, today, weekStart);
      setFetched(sortForDisplay(shown));
      setFetchedTab(answers.length === 1 && answers[0] ? answers[0].tab || '' : '');
      // Counted from the rows ON SCREEN: a week spanning two months is assembled
      // from two responses and neither one's figure describes it.
      setUndated(period === 'month' ? 0 : undatedIn(all));
      setLoadingRows(false);
      return true;
    } catch {
      // Losing signal in Cairo is normal. Keep what is on screen and say nothing
      // it cannot back up — the shell's offline banner is the one that speaks.
      if (ticket === fetchSeq.current) { setLoadingRows(false); setLoadError(true); }
      return false;
    }
  }, [period, browsing, today && today.y, today && today.m, today && today.d, data.serverTime, needsFetch, weekStart]);

  useEffect(() => { load(); }, [load]);
  // The header's refresh button reloads THIS view's data while it is showing.
  useEffect(() => { if (onBusyChange) onBusyChange(() => load(true)); }, [onBusyChange, load]);

  /**
   * AN EDIT INVALIDATES THE CACHED MONTH IT TOUCHED. The cache's premise —
   * closed months do not change mid-session — is falsified by exactly one
   * actor: him, editing a browsed row. Without this, a fixed ❓ kept showing
   * as ❓ from the cache for the rest of the session, and the refresh button
   * (now force=true) was the only exit.
   */
  const editThenBust = useCallback((item, category) => {
    if (browsing) monthCache.current.delete(`${browsing.y}_${browsing.m}`);
    return onEdit(item, category);
  }, [browsing, onEdit]);

  /**
   * U1 — the edit door, gated on the ADVERTISEMENT (§3.7's client law, the
   * dictation button's own): absent means UNSUPPORTED, and no control is
   * mounted that can only post into the void.
   */
  const canEdit = supportsAction(build, 'edit_entry');
  const openEditSheet = useCallback((item, key) => setEditing({ item, key }), []);
  const onEditSaved = useCallback((key, entry) => {
    setEditedRows((s) => ({ ...s, [key]: entry }));
    // The cache's premise — closed months do not change mid-session — is
    // falsified by his own edit, exactly as the category door already knows.
    if (browsing) monthCache.current.delete(`${browsing.y}_${browsing.m}`);
  }, [browsing]);

  const fetchedOrToday = needsFetch ? fetched : sortForDisplay(data.today.entries || []);
  /**
   * SORTING (Tarek, 2026-08-24). Three orders, stated in words. Date stays the
   * default and the definition stays `sortForDisplay`'s — one definition of
   * display order, not two. Amount: largest first, UNPRICED ROWS LAST BUT
   * PRESENT (an absent amount is `—`, not zero, so it cannot be ordered among
   * numbers — hiding it would be the quiet version of «This week 0»). Name:
   * locale compare, so Arabic descriptions sort as Arabic.
   */
  /**
   * «WHERE IT WENT» — the bird's-eye view on a book read in its own unit
   * (Tarek, 2026-10-10). Week: from the week's own rows (a tapped day narrows
   * it to that day). Month: the server's per-category home figures (MonthScreen
   * hands them in). Year: the server's `year.homeCats`. Each row is valued as
   * the server values it: native at face, stamped at its stamp, else not at all.
   */
  const bookHome = (data && data.month && data.month.homeAgg && data.month.homeAgg.currency) || null;
  const birdsOn = !!bookHome && bookHome !== 'EGP' && displayCurrency === bookHome;
  // With «Where it went» on there are no method cards to pick «Card» again — so
  // the chart reads All (audit r2: a tap during loading stranded it on Card).
  useEffect(() => { if (birdsOn && metric !== 'all') setMetric('all'); }, [birdsOn, metric]);
  // A category pick lives only as long as its control is on screen (audit r2).
  useEffect(() => { setCatPick(null); }, [displayCurrency, dayPick, priorityFilter]);
  const rowHome = (r) => (r && r.currency === bookHome && typeof r.amount === 'number' ? r.amount
    : r && typeof r.home === 'number' ? r.home : null);
  const tally = (list) => {
    const by = {};
    for (const r of list) {
      const x = rowHome(r);
      if (x == null) continue;
      const k = canonCategory(r.category) || '❓';
      by[k] = (by[k] || 0) + x;
    }
    return Object.entries(by).map(([name, amount]) => ({ name, amount }));
  };
  const topCats = (items, pickable) => (
    <TopCategories items={items} unit={unitFor(bookHome)}
      onPick={pickable ? setCatPick : null} picked={pickable ? catPick : null} />
  );
  const sorted = sortBy === 'date' ? fetchedOrToday
    : [...fetchedOrToday].sort(sortBy === 'amount'
      ? (a, b) => {
        const an = typeof a.amount === 'number' ? a.amount : null;
        const bn = typeof b.amount === 'number' ? b.amount : null;
        if (an === null && bn === null) return 0;
        if (an === null) return 1;
        if (bn === null) return -1;
        return bn - an;
      }
      : (a, b) => String(a.description || '').localeCompare(String(b.description || ''), undefined, { sensitivity: 'base' }));

  /**
   * N7 — THE FILTER APPLIES AFTER THE SORT, so «largest first» means largest
   * of what is shown. `groupOf` is the ratified map's own reader — a ❓ row
   * and an unplaced category belong to NO group, so every filter drops them:
   * a chip may not adopt money nobody has placed. Their door back is clearing
   * the filter, which is always one tap and always visible.
   */
  const byPriority = (priorityFilter
    ? sorted.filter((r) => groupOf(r && r.category) === priorityFilter)
    : sorted)
    // «Where it went»: a tapped category narrows the list too (2026-10-10).
    .filter((r) => !catPick || !birdsOn || (catPick === '❓' ? !canonCategory(r && r.category) : sameCategory(r && r.category, catPick)));
  // The Week screen shows this week, last week, or one day (dayPick) — the rows
  // were read for the whole fortnight, so every choice is already in hand.
  // This week's list keeps going back through the fortnight already read (Tarek, 2026-10-20:
  // «it should go all the way back»), each older day under its «Last Sunday» header. The figure,
  // chart and «Where it went» above stay this week's. A fuller version would page further back on scroll.
  // A priority or a «Where it went» category narrows to THIS week again (audit 2026-10-20): its
  // count and total must match the figure above, which is this week's.
  const rows = period !== 'week' ? byPriority
    : dayPick === null && !priorityFilter && !catPick ? byPriority.filter((r) => dayKey(parseSheetDate(r && r.date)) !== null)
      : inWeekPick(byPriority);

  /**
   * v4 P5 — ROWS STILL ON THE PHONE (held for undo, or waiting for the network).
   * Today only, and only on the live day — never under a browsed month. They are
   * drawn marked and their sum is NAMED in the hero, not folded in silently.
   */
  // Audit 2026-10-10: only rows DATED today — a cash entry queued offline last
  // night, or an older receipt, is not today's spending. (Undated = today.)
  const isToday = (i) => {
    const p = i.payload || {};
    const d = parseSheetDate(p.entryDate || p.dateStr);
    return !d || !today || (d.y === today.y && d.m === today.m && d.d === today.d);
  };
  const phone = period === 'today' && !browsing ? phoneRows.filter(isToday).map((i) => {
    const p = i.payload || {};
    return {
      id: i.id, held: !!i.held, description: p.description || categoryLabel(p.category), category: p.category,
      method: p.method, amount: Number(p.amount), currency: p.currency || 'EGP', date: p.entryDate || p.dateStr,
    };
  }) : [];
  const periods = bookPeriods();
  const activeIdx = Math.max(0, periods.indexOf(period));
  /** N6 — the current month IS the live screen; any other month browses. */
  const chooseMonth = (ref) => {
    setPickerOpen(false);
    setBrowsing(ref.y === today.y && ref.m === today.m ? null : ref);
  };

  const seg = (key) => (
    <button
      key={key}
      onClick={() => { setBrowsing(null); setPickerOpen(false); setPeriod(key); }}
      aria-pressed={period === key}
      style={{
        // The fill lives on the sliding pill behind this row (B1); a second
        // fill here would ghost the pill mid-slide. `position: relative`
        // paints the label above the pill.
        flex: 1, minHeight: TAP, padding: '11px 0', borderRadius: RADIUS.capsule,
        background: 'transparent', position: 'relative',
        color: period === key ? C.ink : C.muted,
        fontSize: TYPE.label, fontWeight: period === key ? 700 : 600,
      }}
    >
      {S[`period${key[0].toUpperCase()}${key.slice(1)}`]}
    </button>
  );

  return (
    <div>
      {/* The closed month, handed over on the first of the next one (W-6). */}
      <LogCard key={today ? `${today.y}-${today.m}` : 'none'} prevLog={data.month && data.month.prevLog} todayCairo={today}
        prevForeign={data.month && data.month.prevForeign} prevHomeAgg={data.month && data.month.prevHomeAgg}
        displayCurrency={displayCurrency} />

      {/* «Needs you» (2026-12-13): what waits on him, one tap from fixing it. Empty → nothing. */}
      <NeedsYouCard signals={needsYou} onFile={onGoToInbox} onOlder={onOpenOlder || onGoToInbox} onPhotos={onOpenPhotos} onHide={onHideNeedsYou} />

      {/* READING, SAID ON THE BOOK (usage audit 2026-10-20: To review was opened and left
          within a second, to check on a photo). While one is read, a quiet line here does it. */}
      {(() => {
        const busy = photoJobs.filter((j) => j && (j.stage === 'queued' || j.stage === 'reading')).length;
        if (!busy) return null;
        return (
          <button data-book-reading className="catchip" onClick={onOpenPhotos || undefined}
            style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', minHeight: TAP, marginBottom: 10, padding: '0 14px',
              ...glass('plate'), borderRadius: RADIUS.capsule, color: C.ink, fontSize: TYPE.label, fontWeight: 600, textAlign: 'start' }}>
            <svg className="spin" width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="9" fill="none" stroke={C.harbor} strokeWidth="2.5" strokeLinecap="round" strokeDasharray="20 40" /></svg>
            {S.photosBusyTitle(busy)}
          </button>
        );
      })()}
      {/* v4 P3: the track is a pressed glass well; the selected period a raised white capsule. */}
      <div style={{ display: 'flex', position: 'relative', ...glass('well'), borderRadius: RADIUS.capsule, padding: 4, marginBottom: 14, gap: 2 }}>
        {/**
          * B1 — THE SLIDING HARBOR PILL (north-star §4.2: the highest-leverage
          * motion in the app — he switches periods constantly). ONE indicator
          * that RELOCATES, so the eye carries the selection from the old
          * period to the new instead of watching two fills swap. Decoration
          * only (aria-hidden): the buttons' own aria-pressed stays the truth.
          *
          * The width is the control's inner quarter (padding 8, three 2px
          * gaps); each step is one pill-width plus one gap. In RTL the first
          * period sits at the RIGHT, so the step runs negative — the same
          * physical-direction trap as the Rail's mask, answered the same way.
          * MOTION.move/easeOut because this is a relocation within a screen;
          * the reduced-motion guard collapses it to an instant jump.
          */}
        <div
          aria-hidden="true"
          style={{
            position: 'absolute', top: 4, bottom: 4, insetInlineStart: 4,
            width: `calc((100% - ${8 + (periods.length - 1) * 2}px) / ${periods.length})`,
            ...glass('raised'),
            transform: `translateX(calc(${(DIR === 'rtl' ? -1 : 1) * activeIdx} * (100% + 2px)))`,
            transition: reducedMotion ? 'none' : `transform ${MOTION.move}ms ${MOTION.easeOut}`,
          }}
        />
        {periods.map(seg)}
      </div>

      {/**
        * B2's PERIOD HALF (the shell leaf keys tab swaps; this keys period
        * swaps): a new key remounts the period subtree, so the entrance
        * plays — and the chart's once-per-mount draw correctly re-runs on a
        * genuine period change (B3's documented dependency), never on a poke.
        */}
      <div key={browsing ? `${browsing.y}-${browsing.m}` : period} className="view-in">
      {period === 'today' && (
        <TodayHead
          totals={data.today.totals} entries={data.today.entries} onGoToInbox={onGoToInbox} phone={phone}
          homeAgg={data.today.homeAgg} displayCurrency={displayCurrency}
          unsettledBatch={unsettledBatch} onOpenBatch={onOpenBatch}
        />
      )}

      {period === 'week' && today && (
        <WeekDays today={today} pick={dayPick} onPick={setDayPick} />
      )}
      {/* WHAT THE CHOICE IS (debug send 9a2bf8cc, «Not updating»): a picked day or last
          week says its own total and count at once, above the week's figure. */}
      {period === 'week' && dayPick !== null && !loadingRows && (() => {
        const picked = inWeekPick(sorted);
        const sum = picked.reduce((t, r) => { const x = rowHome(r); return x == null ? t : t + x; }, 0);
        const name = dayPick === 'last' ? S.lastWeek
          : (() => { const i = recentDays(today, 14).findIndex((d) => dayKey(d) === dayPick); const d = recentDays(today, 14)[i];
            return i === 0 ? S.dayToday : i === 1 ? S.dayYesterday : d ? `${WEEK_DAYS[new Date(Date.UTC(d.y, d.m - 1, d.d)).getUTCDay()]} ${d.d}` : ''; })();
        return (
          <div data-pick-card className="row-land" style={{ ...glass('card'), padding: '12px 16px', marginBottom: 14, display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 }}>
            <span style={{ minWidth: 0 }}>
              <span style={{ display: 'block', fontSize: TYPE.row, fontWeight: 700, color: C.ink }}>{name}</span>
              <span style={{ display: 'block', fontSize: TYPE.label, color: C.muted }}>{S.pickCount(picked.length)}</span>
            </span>
            {bookHome && (
              <b style={{ fontFamily: FONT_DISPLAY, fontSize: TYPE.section, color: C.ink, whiteSpace: 'nowrap', ...LATIN, ...NUMERALS }}>
                <CountUp value={Math.round(sum * 100) / 100} format={moneyRound} />
                <span style={{ fontFamily: FONT_UI, fontWeight: 600, color: C.muted, fontSize: unitSize(TYPE.section) }}>{` ${unitFor(bookHome)}`}</span>
              </b>
            )}
          </div>
        );
      })()}
      {/* A NEW WEEK opens on last week (2026-10-18: «When it's a new week … here's
          your preview of your last week»): on its first day, one card with last
          week's total and the way to its days. */}
      {period === 'week' && liveWeekIndex === 0 && dayPick === null && (() => {
        const hv = inReadingUnit(data.week, displayCurrency, HOME_CURRENCY);
        const total = hv.period && hv.period.prev ? sumTo(comb(hv.period.prev.Visa || [], hv.period.prev.Cash || [])) : 0;
        if (!(total > 0)) return null;
        return (
          <div data-new-week style={{ ...glass('plate'), padding: '14px 16px', marginBottom: 14, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <span style={{ minWidth: 0 }}>
              <span style={{ display: 'block', fontSize: TYPE.row, fontWeight: 700, color: C.ink }}>{S.newWeekTitle}</span>
              <span style={{ display: 'block', fontSize: TYPE.label, color: C.muted }}>
                {S.newWeekBody} <b style={{ color: C.ink, ...LATIN, ...NUMERALS }}>{moneyRound(total)} {unitFor(hv.unit)}</b>
              </span>
            </span>
            <button className="catchip" onClick={() => setDayPick('last')}
              style={{ ...glass('chip'), minHeight: TAP, padding: '0 16px', flex: '0 0 auto', fontSize: TYPE.label, fontWeight: 700, color: C.harborInk }}>
              {S.seeLastWeek}
            </button>
          </div>
        );
      })()}
      {period === 'week' && (
        <PeriodBlock
          data={data.week} labels={weekLabels} liveIndex={liveWeekIndex}
          metric={metric} setMetric={setMetric}
          names={{ cur: S.thisWeek, prev: S.lastWeek }} showBars
          displayCurrency={displayCurrency}
          onRange={(r) => setDayPick(r && thisWeek ? dayKey(shiftDays(thisWeek.from, r.a)) : null)}
          weekPick={typeof dayPick === 'number' && thisWeek && dayPick >= dayKey(thisWeek.from) && dayPick <= dayKey(thisWeek.to)
            ? [0, 1, 2, 3, 4, 5, 6].find((i) => dayKey(shiftDays(thisWeek.from, i)) === dayPick) : null}
          birdsEye={birdsOn && !loadingRows && !loadError
            ? <><RollingWeek month={data.month} todayD={today.d} displayCurrency={displayCurrency} />{topCats(tally(inWeekPick(sorted)), true)}</>
            : null}
        />
      )}

      {!browsing && period === 'month' && (
        <MonthScreen
          live
          data={data} metric={metric} setMetric={setMetric} onGoToInbox={onGoToInbox}
          displayCurrency={displayCurrency}
          lensOpen={lensIsOpen}
          onToggleLens={() => setLensIsOpen((v) => setLensOpen(!v))}
          onPickMonth={() => setPickerOpen(true)}
          birdsEye={birdsOn ? (cv) => (cv.inHome
            ? topCats([...cv.cats.map((c) => ({ name: c.name, amount: c.now })),
              { name: '❓', amount: (cv.uncategorized && cv.uncategorized.total) || 0 }], true)
            : null) : null}
        />
      )}

      {/**
        * N6 — A BROWSED MONTH IS A WHOLE MONTH SCREEN, not rows under a live
        * head. The old shape kept August's figure and chart above June's rows
        * — the months-don't-match lie at the top of the screen while the
        * loading state was killing it at the bottom. Now the live block
        * stands down and the chosen month renders through the SAME
        * MonthScreen, from `browsedMonthData` — sums of his own fetched rows
        * — compared against the month before the CHOSEN one (May under June,
        * never a hardwired July).
        *
        * Gated on the answer CARRYING the browsed ref: a slower month's data
        * can never dress a faster tap's head, and before the answer lands
        * the ⌛ below is the only claim on screen.
        */}
      {period === 'month' && browsing && !loadingRows && !loadError
        && browsed && browsed.ref.y === browsing.y && browsed.ref.m === browsing.m && (
        <MonthScreen
          data={browsedMonthData(browsing, browsed.entries, browsed.prevEntries, today, displayCurrency,
            (data && data.month && data.month.homeAgg && data.month.homeAgg.currency) || null)}
          metric={metric} setMetric={setMetric} onGoToInbox={onGoToInbox}
          displayCurrency={displayCurrency}
          lensOpen={lensIsOpen}
          onToggleLens={() => setLensIsOpen((v) => setLensOpen(!v))}
          onPickMonth={() => setPickerOpen(true)}
          birdsEye={birdsOn ? (cv) => (cv.inHome
            ? topCats([...cv.cats.map((c) => ({ name: c.name, amount: c.now })),
              { name: '❓', amount: (cv.uncategorized && cv.uncategorized.total) || 0 }], true)
            : null) : null}
        />
      )}

      {period === 'year' && (
        <PeriodBlock
          data={data.year} labels={MONTH_LABELS} liveIndex={today.m - 1}
          metric={metric} setMetric={setMetric}
          names={{ cur: String(today.y), prev: String(today.y - 1) }} showBars
          displayCurrency={displayCurrency}
          /**
           * A13 — the axis SPOKEN in full. The visible initials stay (A12's
           * thinning is visual law), but as accessible names they collide —
           * Arabic ي×3, أ×3, م×2 — and E1 made these twelve labels the one
           * axis whose labels are CONTROLS, so a reader hears three
           * indistinguishable «ي» buttons. The week keeps no ariaLabels:
           * its day names are furniture, not controls.
           */
          ariaLabels={MONTH_WORDS}
          // The year's ❓ money is the gap between its euro total and the named
          // categories — listed, so the shares are of everything (audit r2).
          birdsEye={birdsOn && data.year.homeCats && data.year.homeAgg
            ? topCats([...Object.entries(data.year.homeCats).map(([name, amount]) => ({ name, amount })),
              { name: '❓', amount: Math.round(((Number(data.year.homeAgg.total) || 0)
                - Object.values(data.year.homeCats).reduce((t, v) => t + (Number(v) || 0), 0)) * 100) / 100 }], false)
            : null}
        />
      )}
      </div>

      {/**
        * THE MONTH BROWSER, under «الشهر» only — it is the control for choosing
        * WHICH month's rows to read, and it has no meaning under a week or a
        * year. Reverse-chronological since S9.
        */}
      {period === 'month' && (
        <Rail style={{ gap: 8, padding: '14px 0 10px' }}>
          <span style={{ fontSize: TYPE.label, color: C.muted, alignSelf: 'center', whiteSpace: 'nowrap', marginInlineEnd: 4 }}>
            {S.recentMonths}
          </span>
          {monthStrip(today).map((ref) => {
            const active = browsing && browsing.m === ref.m && browsing.y === ref.y;
            return (
              <button
                key={`${ref.y}-${ref.m}`}
                className="catchip"
                onClick={() => setBrowsing(active ? null : ref)}
                aria-pressed={!!active}
                style={{
                  minHeight: TAP, padding: '0 14px', borderRadius: RADIUS.capsule, whiteSpace: 'nowrap', flex: '0 0 auto',
                  background: active ? C.harbor : C.card,
                  border: `1px solid ${active ? C.harbor : C.line}`,
                  color: active ? C.onDark : C.ink, fontSize: TYPE.label, fontWeight: active ? 700 : 500,
                }}
              >
                {monthByTab(MONTH_ABBR[ref.m - 1])}
                {ref.y !== today.y && (
                  // Chip years are one of ruling 2's NAMED caption sites — the
                  // year duplicates what the strip's position already says.
                  // A8: `opacity: 0.7` deleted. Caption tier already carries
                  // the recession; a dimmer on top of it put the year at ~3.4:1.
                  <span style={{ fontSize: TYPE.caption, marginInlineStart: 5, ...LATIN }}>{ref.y}</span>
                )}
              </button>
            );
          })}
        </Rail>
      )}

      {/* Gated on !loadingRows with everything else: during a cold July read
          this used to show JUNE's name above July's active chip — the exact
          months-don't-match lie the loading state was added to kill. */}
      {browsing && fetchedTab && !loadingRows && <SectionLabel>{monthByTab(fetchedTab)}</SectionLabel>}

      {/**
        * Real information at the prose floor — a caveat he must be able to
        * read is never caption material. A SAND ADVISORY SURFACE, and it
        * rides B4's Sheet (the Wave-3 residual, honored): the note is not on
        * screen until the fetch answers, so it ARRIVES — lip and entrance are
        * the primitive's, never a second hand-rolled copy, and it keeps its
        * meaning border like every advisory surface (A2's doctrine).
        */}
      {undated > 0 && !loadingRows && period !== 'year' && (
        <Sheet style={{
          fontSize: TYPE.label, color: C.ink, ...glass('advisory'), borderRadius: RADIUS.glassWell,
          padding: '8px 12px', margin: '10px 0', lineHeight: 1.6, textAlign: 'center',
        }}>
          {S.recentUndatedNote(undated)}
        </Sheet>
      )}

      {/**
        * N7 — PRIORITIES BECOME NAVIGATION (north-star §4.5, the Owner's GAP
        * 4): the ratified lens's four groups as filter chips over the list.
        * Icon PLUS word, at the senior tap floor, riding the shared Rail (the
        * N2 affordance — no hand-rolled overflow). They render only where
        * there are rows to filter: four filters over an empty day would be
        * furniture claiming a job.
        *
        * The count line below them restates a FILTERED list in words — a
        * lens that shows three rows says «3 expenses in Essentials», so a
        * subset can never pass for the whole list. No filter, no count: a
        * count of the unfiltered list would restate the list.
        */}
      {/**
        * ONE FILTER BUTTON (design audit 2026-10-18, «build the day ledger»): sort and
        * the four priorities lived in two rows of chips above the list. They now sit
        * behind one «Filter» row that says what is on — the list starts right under it.
        * The platform's <details>, so it is a real button for touch, keyboard and VoiceOver.
        */}
      {period !== 'year' && !loadingRows && !loadError && sorted.length > 0 && (
        <details data-book-filter open={filterOpen} onToggle={(e) => setFilterOpen(e.currentTarget.open)} style={{ marginTop: 10 }}>
          <summary className="catchip" style={{ listStyle: 'none', cursor: 'pointer', minHeight: TAP, display: 'inline-flex', alignItems: 'center', gap: 8,
            ...glass('chip'), borderRadius: RADIUS.capsule, padding: '0 16px', color: C.ink, fontSize: TYPE.label, fontWeight: 700 }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" focusable="false"><path d="M4 6h16M7 12h10M10 18h4" /></svg>
            {S.filterLabel}
            {(priorityFilter || sortBy !== 'date') && (
              <span style={{ fontWeight: 600, color: C.muted }}>
                · {[priorityFilter ? S.lensGroup(priorityFilter) : null, sortBy !== 'date' ? S.sortName(sortBy) : null].filter(Boolean).join(' · ')}
              </span>
            )}
          </summary>
        <Rail style={{ gap: 8, padding: '10px 0 4px' }}>
          {PRIORITY_GROUPS.map((g) => {
            const active = priorityFilter === g.key;
            return (
              <button
                key={g.key}
                className="catchip"
                onClick={() => setPriorityFilter(active ? null : g.key)}
                aria-pressed={active}
                style={{
                  minHeight: TAP, padding: '0 14px', borderRadius: RADIUS.capsule,
                  whiteSpace: 'nowrap', flex: '0 0 auto',
                  display: 'inline-flex', alignItems: 'center',
                  // v4: a glass chip; chosen = the harbor tint + ink 700, as on the bar.
                  ...glass('chip'), ...(active ? { background: SELECTED_TINT } : null),
                  color: C.ink, fontSize: TYPE.label, fontWeight: active ? 700 : 500,
                }}
              >
                <PriorityIcon k={g.key} />
                {S.lensGroup(g.key)}
              </button>
            );
          })}
        </Rail>
        <div style={{ display: 'flex', gap: 7, alignItems: 'center', marginTop: 6, flexWrap: 'wrap' }}>
          <span style={{ color: C.muted, fontSize: TYPE.label, fontWeight: 700 }}>{S.sortLabel}</span>
          {['date', 'amount', 'name'].map((k) => (
            <button
              key={k} onClick={() => setSortBy(k)} aria-pressed={sortBy === k}
              style={{
                // A3: 34 -> TAP. Three <button aria-pressed> sort controls; the
                // senior touch floor governs them like any other control.
                minHeight: TAP, padding: '4px 12px', borderRadius: RADIUS.capsule, fontSize: TYPE.label,
                ...glass('chip'), ...(sortBy === k ? { background: SELECTED_TINT } : null),
                color: C.ink, fontWeight: sortBy === k ? 700 : 600,
              }}
            >
              {S.sortName(k)}
            </button>
          ))}
        </div>
        </details>
      )}
      {period !== 'year' && !loadingRows && !loadError && priorityFilter && sorted.length > 0 && rows.length > 0 && (
        <div style={{ fontSize: TYPE.label, color: C.muted, margin: '2px 2px 0' }}>
          {S.priorityCount(rows.length, S.lensGroup(priorityFilter))}
        </div>
      )}

      {/**
        * THE ROWS. The YEAR has none on purpose: twelve months of them is not a
        * list he reads, it is a scroll he abandons, and every one of them is one
        * tap away under «الشهر».
        */}
      {period !== 'year' && !loadingRows && !loadError && (
        <Lookalikes rows={rows} sheetUrl={sheetUrl}
          canKeepOnSheet={supportsAction(build, 'keep_lookalike')}
          // Keyed by the rows' content: when the list changes (a removal, a refresh)
          // the card starts fresh — per-row remove state is by position (audit r4).
          key={rows.map((r) => `${r && r.date}|${r && r.amount}|${r && r.description}`).join('¦')}
          /**
           * «Remove this row» on each look-alike (Tarek, 2026-10-10: «you need to give
           * me some sort of a button to delete the duplicates»). The same server verb
           * as the edit sheet's remove: the row MOVES to the sheet's Removed tab.
           */
          onRemove={supportsAction(build, 'remove_entry') ? async (at) => {
            const row = rows[at];
            if (!row) return { status: 'gone' };
            let res = null; let threw = false;
            try {
              res = await removeEntry({ tab: row._tab || (needsFetch ? fetchedTab : liveTab), rowHint: `${row.date}|${row.amount}`, match: row });
            } catch { threw = true; }
            const out = outcomeForRemove(res, threw);
            if (out.status === 'done') {
              if (browsing) monthCache.current.delete(`${browsing.y}_${browsing.m}`);
              if (onRowRemoved) onRowRemoved();
              load(true);
            }
            return out;
          } : null}
          onPick={(at) => {
          // The panel and the list below are built from the SAME `rows`, so `at` names the
          // list row; it opens there, scrolled into view, with its Edit and Delete.
          const el = document.querySelector(`[data-at="${at}"]`);
          if (!el) return;
          setOpen(decodeURIComponent(el.dataset.rowkey));
          setTimeout(() => el.scrollIntoView({ block: 'center', behavior: reducedMotion ? 'auto' : 'smooth' }), 60);
        }} />
      )}
      {/**
        * LOADING IS SAID, NOT PAPERED OVER. The alternative — the previous
        * month's rows under this month's chip — is the screenshot that filed
        * this bug.
        */}
      {period !== 'year' && loadingRows && (
        <div style={{ textAlign: 'center', paddingTop: 48, color: C.muted }}>
          {/* A picture sized as geometry (GLYPH), not a headline (theme.js). */}
          <div style={{ fontSize: GLYPH.spot }}>⌛</div>
          <div style={{ fontSize: TYPE.body, marginTop: 8 }}>{S.rowsLoading}</div>
        </div>
      )}
      {period !== 'year' && !loadingRows && loadError && (
        <div style={{ textAlign: 'center', paddingTop: 48, color: C.muted }}>
          <div style={{ fontSize: GLYPH.spot }}>🌫</div>
          <div style={{ fontSize: TYPE.body, marginTop: 8 }}>{S.rowsLoadFailed}</div>
        </div>
      )}
      {period !== 'year' && !loadingRows && !loadError && (
        <RowList
          rows={rows} settled={settled} onEdit={editThenBust} phone={phone}
          dayHeaders={period !== 'today' && sortBy === 'date'} today={today}
          dayAmount={(list) => {
            if (birdsOn) { let t = 0; let any = false; for (const r of list) { const x = rowHome(r); if (x != null) { t += x; any = true; } } return any ? { sum: t, unit: unitFor(bookHome) } : null; }
            let t = 0; let any = false; for (const r of list) { if ((r.currency || HOME_CURRENCY) === displayCurrency && typeof r.amount === 'number') { t += r.amount; any = true; } }
            return any ? { sum: t, unit: unitFor(displayCurrency) } : null;
          }}
          open={open} setOpen={setOpen}
          canEdit={canEdit} onOpenEdit={openEditSheet} edited={editedRows}
          /**
            * ⚠️ TODAY'S ROWS NEVER BORROW A BROWSED MONTH'S TAB — refuted into
            * this form by the verification pass. `fetchedTab` survives leaving
            * the months browser (nothing refetches on the way back to
            * «النهاردة»), so the old `fetchedTab || current` fallback aimed
            * every Today category edit at JUNE's tab after a June visit; the
            * server requires date equality within the named tab, so each edit
            * answered `row_not_found` — «editing doesn't work», with no error
            * anywhere. The tab is chosen by WHERE THE ROWS CAME FROM, not by
            * what was fetched most recently.
            */
          tabName={needsFetch
            ? fetchedTab
            : liveTab}
          /**
            * THE DATE IS DROPPED UNDER «النهاردة» (finding S5). The old grid
            * printed `17/8/2026` once per row on a screen whose title already
            * says which day it is — a quarter of the width spent restating the
            * heading six times. Under a week or a month the date is the one
            * thing distinguishing the rows, so it stays.
            */
          showDate={period !== 'today' && sortBy !== 'date'}   // under a day header the date is said once, by the header
          emptyTitle={period === 'today' && !priorityFilter ? S.todayEmptyTitle : null}
          /**
            * N7 — AN EMPTIED FILTER IS A SENTENCE NAMING ITS OWN ZERO
            * («History: 0»). The generic empty line would claim the PERIOD is
            * empty — it is not; only the chosen group is, and the sentence
            * says which. A period that is GENUINELY empty keeps its ordinary
            * words whatever chip is pressed, because there the plain claim is
            * the true one.
            */
          emptyBody={priorityFilter && sorted.length > 0
            ? S.priorityEmpty(S.lensGroup(priorityFilter))
            : (period === 'today' ? S.todayEmptyBody : S.recentEmpty)}
        />
      )}

      {/**
        * «افتح الشيت ↗» (finding A7).
        *
        * The whole trust proposition of this app is that his sheet is untouched
        * and still his. Until now that was ASSERTED, in a subtitle. One link
        * makes it verifiable in a tap — the cheapest trust move available, and
        * the only one that lets him check the app against the book rather than
        * taking its word.
        *
        * RENDERED ONLY WHEN THERE IS A REAL URL to open. A link that goes
        * nowhere, or to the wrong document, damages precisely the thing it
        * exists to prove — so with nothing stored there is no link, and
        * `getSheetUrl` refuses anything that is not an https Google Sheets
        * address.
        */}
      {sheetUrl && (
        <a
          href={sheetUrl}
          target="_blank"
          rel="noopener noreferrer"
          style={{
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            minHeight: TAP, marginTop: 16, borderRadius: RADIUS.row,
            color: C.harborInk, fontSize: TYPE.label, fontWeight: 600, textDecoration: 'none',
          }}
        >
          {S.openTheSheet}
        </a>
      )}

      {/* N6 — the month sheet, opened only by the month heading's own tap. */}
      {pickerOpen && period === 'month' && (
        <MonthSheet
          today={today}
          browsing={browsing}
          onChoose={chooseMonth}
          onClose={() => setPickerOpen(false)}
        />
      )}

      {/* U1 — the edit sheet, opened only from a row's own panel. The key
          rides the closure at MOUNT, so the overlay can never land under a
          different row than the one whose panel opened the sheet. */}
      {editing && (
        <EditSheet
          item={editing.item}
          onClose={() => setEditing(null)}
          onSaved={(entry) => onEditSaved(editing.key, entry)}
          canRemove={supportsAction(build, 'remove_entry')}
          onRemoved={() => {
            // E-011 — the removed row's month is no longer what was cached.
            if (browsing) monthCache.current.delete(`${browsing.y}_${browsing.m}`);
            setEditing(null);
            if (onRowRemoved) onRowRemoved();
          }}
        />
      )}
    </div>
  );
}

const MONTH_ABBR = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * A13 — the year axis's SPOKEN vocabulary: the same twelve slots said in full
 * through the app's existing month words (`monthByTab` — no new i18n key, the
 * same lookup the months rail rides). Built once at module scope: the locale
 * binds at load, so these words cannot drift from the language of the screen
 * they name. Handed to PairedBars as accessible names only — the VISUAL
 * initials are `MONTH_LABELS`'s and do not change.
 */
const MONTH_WORDS = MONTH_ABBR.map((t) => monthByTab(t));

/** N6 — which month a chosen month is compared against: its own predecessor. */
export function monthBefore(ref) {
  return ref.m === 1 ? { y: ref.y - 1, m: 12 } : { y: ref.y, m: ref.m - 1 };
}

// Calendar arithmetic only (day 0 of the next month), never "now" — the same
// UTC-as-a-calendar rule state/recent.js runs on.
const daysInMonth = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();

// The server's English month names (they mirror his tab names) — the SAME
// vocabulary `monthName` localizes, so a browsed month's head renders exactly
// like a live one's.
const MONTH_FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
  'August', 'September', 'October', 'November', 'December'];

/**
 * ONE MONTH'S ROWS, FOLDED INTO THE MONTH PAYLOAD'S OWN SHAPE (chunk N6).
 *
 * Every figure here is a SUM OF ROWS THAT ARRIVED — the browsed head may
 * emphasize and arrange, never invent. The shape's honesty rules, restated at
 * the site because each one has already been a shipped bug somewhere:
 *
 *  · a closed month's quiet day is a TRUE ZERO — the book says nothing was
 *    spent, and that is data (rest-day grammar, north-star §5);
 *  · the CURRENT month's future days are NULL — a day that has not happened
 *    is an absence, and zeros there would drag the cumulative line flat
 *    across the rest of the period;
 *  · a foreign row's money NEVER joins an EGP sum (D8) — it rides the same
 *    `{count, byCurrency}` shape the live month uses, so `mayCompare` and the
 *    asides work unchanged on the browsed path;
 *  · an unpriced row is a COUNT, not a zero; an undated row's money is
 *    off-plot (in the total, not on the curve) exactly like the live month's;
 *  · ❓ money is `uncategorized`, never a category — so the accountability
 *    list reconciles: categories + ❓ = the month, by construction.
 */
function monthSums(rows, ref, todayCairo) {
  const n = daysInMonth(ref.y, ref.m);
  const isCurrent = !!todayCairo && ref.y === todayCairo.y && ref.m === todayCairo.m;
  const live = isCurrent ? Math.min(todayCairo.d, n) : n;
  const perDay = () => Array.from({ length: n }, (_, i) => (i < live ? 0 : null));
  const cur = { Visa: perDay(), Cash: perDay() };
  const undated = { count: 0, Visa: 0, Cash: 0 };
  let unpriced = 0;
  let foreignCount = 0;
  const uncategorized = { count: 0, total: 0 };
  const cats = new Map();
  for (const e of Array.isArray(rows) ? rows : []) {
    if (!e) continue;
    if (e.currency && e.currency !== 'EGP') { foreignCount++; continue; }
    if (e.amount == null || e.amount === '' || !isFinite(Number(e.amount))) { unpriced++; continue; }
    const amt = Number(e.amount);
    const method = e.method === 'Visa' ? 'Visa' : 'Cash';
    const d = parseSheetDate(e.date);
    if (d && d.y === ref.y && d.m === ref.m && d.d <= n) {
      // `|| 0` here is GEOMETRY, not fabrication: a row dated on a slot the
      // null-padding left open (a future day of the current month) makes that
      // day real by carrying money into it.
      cur[method][d.d - 1] = (cur[method][d.d - 1] || 0) + amt;
    } else {
      undated.count += 1;
      undated[method] += amt;
    }
    if (needsCategory(e)) { uncategorized.count += 1; uncategorized.total += amt; }
    else {
      const k = String(e.category).trim();
      cats.set(k, (cats.get(k) || 0) + amt);
    }
  }
  return {
    cur,
    undated,
    unpriced,
    uncategorized,
    cats,
    foreign: {
      count: foreignCount,
      byCurrency: Object.fromEntries(travelOf(rows).map((t) => [t.currency, t.amount])),
    },
  };
}

/**
 * THE BROWSED MONTH'S WHOLE PAYLOAD — the chosen month against the month
 * BEFORE it (N6's «never always-July»). A comparison month we could not read
 * arrives as `prevEntries: null` and renders as ABSENCE: all-null series, a
 * null foreign shape — so the screen says «no comparison» in words rather
 * than comparing against a confident month of zeros nobody fetched.
 */
/**
 * A browsed month IN HIS UNIT (2026-10-10). The same population as monthSums,
 * valued as the server's homeAgg values a row: money already in `unit` at face,
 * other money at its STAMPED home value (`row.home`, sent by the server), and
 * unstamped money left out and named per currency — never converted here.
 */
function homeMonthSums(rows, ref, todayCairo, unit) {
  const n = daysInMonth(ref.y, ref.m);
  const isCurrent = !!todayCairo && ref.y === todayCairo.y && ref.m === todayCairo.m;
  const live = isCurrent ? Math.min(todayCairo.d, n) : n;
  const perDay = () => Array.from({ length: n }, (_, i) => (i < live ? 0 : null));
  const cur = { Visa: perDay(), Cash: perDay() };
  const byMethod = { Visa: 0, Cash: 0 };
  const cats = new Map();
  const unvalued = {};
  let total = 0, uncatTotal = 0;
  for (const e of Array.isArray(rows) ? rows : []) {
    if (!e) continue;
    const amt = Number(e.amount);
    const val = (e.currency === unit && e.amount != null && isFinite(amt)) ? amt
      : (e.home != null && isFinite(Number(e.home)) ? Number(e.home) : null);
    if (val == null) {
      if (e.amount != null && isFinite(amt) && e.currency) unvalued[e.currency] = (unvalued[e.currency] || 0) + amt;
      continue;
    }
    const method = e.method === 'Visa' ? 'Visa' : 'Cash';
    total += val; byMethod[method] += val;
    const d = parseSheetDate(e.date);
    if (d && d.y === ref.y && d.m === ref.m && d.d <= n && cur[method][d.d - 1] != null) cur[method][d.d - 1] += val;
    if (needsCategory(e)) uncatTotal += val;
    else { const k = String(e.category).trim(); cats.set(k, (cats.get(k) || 0) + val); }
  }
  const r2 = (x) => Math.round(x * 100) / 100;
  for (const m of ['Visa', 'Cash']) cur[m] = cur[m].map((v) => (v == null ? null : r2(v)));
  const agg = { currency: unit, total: r2(total), unstamped: { count: 0, total: null, byCurrency: unvalued },
    byMethod: { Visa: { total: r2(byMethod.Visa) }, Cash: { total: r2(byMethod.Cash) } } };
  return { cur, cats, agg, uncatTotal: r2(uncatTotal) };
}

export function browsedMonthData(ref, entries, prevEntries, todayCairo, unit = null, bookHome = null) {
  const before = monthBefore(ref);
  const c = monthSums(entries, ref, todayCairo);
  const p = prevEntries ? monthSums(prevEntries, before, todayCairo) : null;
  const nullMonth = () => {
    const n = daysInMonth(before.y, before.m);
    const mk = () => Array.from({ length: n }, () => null);
    return { Visa: mk(), Cash: mk() };
  };
  const names = new Set([...c.cats.keys(), ...(p ? p.cats.keys() : [])]);
  const out = {
    month: {
      cur: c.cur,
      prev: p ? p.cur : nullMonth(),
      /**
       * Q2 (Owner ruling 2026-08-27): the YEAR RIDES THE HEADING on a browsed
       * month outside the current year. The year travels as its own field —
       * appending it to the name here would break monthName()'s English→Arabic
       * lookup at render — and it is present ONLY when it differs from today's
       * year, so the live head and current-year browsing stay just «أغسطس».
       */
      names: {
        cur: MONTH_FULL[ref.m - 1],
        prev: MONTH_FULL[before.m - 1],
        ...(ref.y !== todayCairo.y ? { curY: ref.y } : {}),
        ...(before.y !== todayCairo.y ? { prevY: before.y } : {}),
      },
      undated: c.undated,
      unpriced: { count: c.unpriced },
      uncategorized: c.uncategorized,
      foreign: c.foreign,
      prevForeign: p ? p.foreign : null,
      prevLog: null,
    },
    // Stable order; `prev` is null — absent, never 0 — when the comparison
    // month itself is absent.
    monthCats: [...names].sort().map((name) => ({
      name,
      now: c.cats.get(name) || 0,
      prev: p ? (p.cats.get(name) || 0) : null,
    })),
  };
  // In his unit (the book's home unit, not pounds): the same month, valued as the
  // server values the current one — homeSeries/homeAgg/home category figures, so
  // the charts, the headline and the category lists all read in euros.
  if (unit && bookHome && unit === bookHome && unit !== 'EGP') {
    const hc = homeMonthSums(entries, ref, todayCairo, unit);
    const hp = prevEntries ? homeMonthSums(prevEntries, before, todayCairo, unit) : null;
    out.month.homeAgg = hc.agg;
    out.month.prevHomeAgg = hp ? hp.agg : null;
    out.month.homeSeries = { currency: unit, cur: hc.cur, prev: hp ? hp.cur : nullMonth() };
    out.month.uncategorized = { ...out.month.uncategorized, homeTotal: hc.uncatTotal };
    const hn = new Set([...names, ...hc.cats.keys(), ...(hp ? hp.cats.keys() : [])]);
    out.monthCats = [...hn].sort().map((name) => {
      const row = out.monthCats.find((x) => x.name === name) || { name, now: 0, prev: p ? 0 : null };
      return { ...row, homeNow: hc.cats.get(name) || 0, homePrev: hp ? (hp.cats.get(name) || 0) : 0 };
    });
  }
  return out;
}

/**
 * N6 — THE MONTH SHEET (north-star §4.4: «the month heading becomes a picker
 * (serif month sheet)»; the Owner's GAP 3: «we can't go anyway back»).
 *
 * An ADVISORY surface, and it dresses like one: `line`-bordered, `RADIUS.sheet`
 * lip — one step softer than the cards it slides over (TOKEN RULING 4b). The
 * months are the CURRENT YEAR's, newest first (the monthStrip's own order —
 * the month he stands in is the first under his thumb), and only months the
 * year has reached: a future month has no data to open. Serif faces, because
 * these are the display vocabulary's own month names.
 *
 * Choosing is the caller's business (`onChoose(ref)`), so this stays a dumb
 * surface a suite can render alone. The ENTRANCE is B4's Sheet primitive —
 * adopted in Wave 4 (the ledger's «Sheet adoption» residual): the surface,
 * its lip and its arrival are the one pinned sheet, never a hand-rolled twin.
 */
export function MonthSheet({ today, browsing, onChoose, onClose }) {
  const months = [];
  for (let m = today.m; m >= 1; m--) months.push({ y: today.y, m });
  return (
    <>
      {/* The way out: the whole page behind the sheet, honestly labelled. */}
      <button
        onClick={onClose}
        aria-label={S.monthPickerClose}
        style={{ position: 'fixed', inset: 0, zIndex: 44, background: 'transparent', cursor: 'default' }}
      />
      {/**
        * The wrapper only POSITIONS AND CLIPS (the Toast's own pattern: the
        * sheet motion animates `transform`, so positioning must not). A
        * bottom sheet is flush with the screen's bottom edge by geometry, and
        * this wrapper states that SILHOUETTE — RADIUS.sheet lip above, square
        * below. The Sheet primitive's identity lip rounds all four corners,
        * so the surface is let run one lip-depth past the wrapper's bottom
        * (negative margin, matching extra padding) and the clip squares it —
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
        role="dialog"
        aria-label={S.monthPickerTitle}
        style={{
          ...glass('sheet'), // the Sheet primitive owns its lip radius
          padding: `6px ${SPACE.gutter}px calc(${SPACE.cardPad}px + env(safe-area-inset-bottom, 0px) + ${RADIUS.sheet}px)`,
          marginBottom: -RADIUS.sheet,
          maxHeight: '70vh', overflowY: 'auto', overscrollBehavior: 'contain',
          // The lift off the page — an ink-tinted veil, no new hue (§3).
          boxShadow: '0 -12px 32px rgba(44, 67, 86, 0.18)',
        }}
      >
        <div style={{ fontSize: TYPE.label, fontWeight: 700, color: C.muted, padding: '10px 0 6px' }}>
          {S.monthPickerTitle}
        </div>
        {months.map((ref) => {
          const active = browsing
            ? (browsing.y === ref.y && browsing.m === ref.m)
            : (ref.y === today.y && ref.m === today.m);
          return (
            <button
              key={ref.m}
              onClick={() => onChoose(ref)}
              aria-pressed={active}
              style={{
                display: 'flex', width: '100%', minHeight: TAP, alignItems: 'center',
                padding: '0 10px', borderRadius: RADIUS.row, textAlign: 'start',
                background: active ? C.harbor : 'transparent',
                color: active ? C.onDark : C.ink,
                fontFamily: FONT_DISPLAY, fontSize: TYPE.section, fontWeight: 650,
              }}
            >
              <span>{monthByTab(MONTH_ABBR[ref.m - 1])}</span>
            </button>
          );
        })}
      </Sheet>
      </div>
    </>
  );
}

/**
 * TODAY'S ANSWER — the figure, and the two things that qualify it (finding S4).
 *
 * The old screen printed «فيزا 1,149.75» and «كاش 260» in two cards and NO
 * total, on the screen whose entire job is telling him what today came to. He
 * added them himself.
 *
 * THE TRAVEL LINE IS BESIDE THE FIGURE, NEVER INSIDE IT. A non-EGP row is
 * written into his sheet as `"12.5 EUR"` text and is excluded from every EGP sum
 * by D8 — correctly, since adding euros to pounds is not arithmetic. The old
 * screen's exclusion was silent, which meant a day with a foreign purchase
 * showed a total that was quietly missing one. Naming it is the honest-render
 * law applied to a sum rather than to a null.
 */

/**
 * «MIGHT BE THE SAME EXPENSE TWICE» — a report, and only ever a report.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * IT OFFERS NO WAY TO REMOVE ANYTHING, AND THAT IS THE CONSTITUTION SPEAKING.
 * docs/09 §4: row deletion is human-only, and the backend has no delete
 * capability and never will. So this card ends at a sentence and a link INTO his
 * sheet; the removing is done by him, in his own book, with both rows in front
 * of him. `state/duplicates.js` cannot act either — its suite asserts that.
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * IT SUGGESTS AND NEVER ASSERTS, because two identical coffees on one day is a
 * real pattern, not an error. Every string here is "look at these", never
 * "these are duplicates" — the same reason `dupBook` flags a receipt instead of
 * refusing it (06 §3.4). The system does not know which of two true-looking rows
 * is the mistake; the man holding the phone does.
 *
 * Runs over the rows ALREADY ON SCREEN — no extra read, and the population it
 * examined is the one he is looking at, so the card can never describe a month
 * he is not on.
 */
function Lookalikes({ rows, sheetUrl, onPick = null, onRemove = null, canKeepOnSheet = false }) {
  // Per-row remove state: undefined → «Remove this row», 'confirm' → asks once more,
  // then the server's outcome. Two taps, so a stray tap never costs a row.
  const [rm, setRm] = useState({});
  const [kept, setKept] = useState(() => loadKept());
  const report = withoutKept(findLookalikes(rows), kept);
  const counts = lookalikeCounts(report);
  if (!counts.groups) return null;              // the ordinary case is silence

  return (
    <div style={{
      ...glass('alert'), marginTop: 14, padding: '13px 15px',
    }}>
      <div style={{ color: C.conflictInk, fontSize: TYPE.label, fontWeight: 700 }}>
        {S.dupTitle(counts.rows)}
      </div>
      <div style={{ color: C.ink, fontSize: TYPE.label, marginTop: 4, lineHeight: 1.55 }}>
        {S.dupBody}
      </div>

      {report.groups.map((g) => (
        <div key={g.key} style={{
          // A small inner panel sitting on the conflict card — RADIUS.inset's
          // own definition.
          marginTop: 10, padding: '9px 11px', borderRadius: RADIUS.inset,
          background: C.card,
        }}>
          {/* The tier is stated in words — a percentage would invite him to
              trust a number this has no basis to produce. */}
          <div style={{ color: C.muted, fontSize: TYPE.label, fontWeight: 700 }}>
            {g.apart ? S.dupApart(g.tier) : S.dupTier(g.tier)}
          </div>
          {g.rows.map((r, i) => {
            // A row that resembles NONE of its group-mates shares only the day and the
            // amount — said beside it, so «Same description» never covers it (field
            // report 2026-10-10: «Lilla Floranna Stockmann» listed under two «HSL»).
            const odd = g.rows.length > 2 && g.rows.every((o, j) => j === i || likeness(r, o) === 'different');
            return (
              <Fragment key={`${g.key}#${i}`}>
              <button
                onClick={onPick ? () => onPick(r.at) : undefined} disabled={!onPick}
                style={{
                  // Tappable (Tarek, 2026-10-10: «why are these unclickable»): opens THIS row in
                  // the list below, where Edit and Delete live — the panel still never decides.
                  width: '100%', minHeight: TAP, display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                  gap: 10, marginTop: 2, padding: '0 2px', background: 'transparent', textAlign: 'start',
                }}>
                <span style={{ color: odd ? C.muted : C.ink, fontSize: TYPE.label, ...ISOLATE }}>
                  {r.description || S.dupNoDescription}
                  {odd && <span style={{ color: C.muted }}>{' '}{S.dupOdd}</span>}
                  {/* One day apart: which day each one is on is the whole question. */}
                  {g.apart && <span data-dup-day style={{ display: 'block', color: C.muted, ...LATIN }}>{`${r.date} · ${r.method === 'Visa' ? S.metricVisa : S.metricCash}`}</span>}
                </span>
                <span style={{ color: C.ink, fontSize: TYPE.label, fontWeight: 700, whiteSpace: 'nowrap', ...NUMERALS, ...LATIN }}>
                  {r.amount == null ? '—' : `${money2(r.amount)} ${unitFor(r.currency || HOME_CURRENCY)}`}
                </span>
                {/* Outside the LTR figure, and pointing the reading way (audit r2). */}
                {onPick && <span aria-hidden style={{ color: C.muted, fontWeight: 400 }}>{DIR === 'rtl' ? '‹' : '›'}</span>}
              </button>
              {onRemove && (() => {
                const k = `${g.key}#${r.at}`;
                const st = rm[k];
                if (st && typeof st === 'object' && st.status !== 'saving') {
                  const word = st.status === 'done' ? S.dupPairRemoved : st.status === 'gone' ? S.dupPairGone
                    : st.status === 'engine' ? S.dupNeedsEngine : S.dupPairFailed;
                  return <div style={{ fontSize: TYPE.label, color: st.status === 'done' ? C.settledInk : C.conflictInk, margin: '0 2px 6px' }}>{word}</div>;
                }
                return (
                  <div style={{ margin: '0 2px 6px', display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                    {st === 'confirm' && <div style={{ fontSize: TYPE.label, color: C.ink, flexBasis: '100%' }}>{S.removeConfirm}</div>}
                    {/* «Keep this»: a real second purchase — it leaves this card (2026-10-11). */}
                    {!st && (
                      <button onClick={() => setKept(keepRow(r, canKeepOnSheet ? keepLookalike : null))}
                        style={{ minHeight: TAP, padding: '0 14px', borderRadius: RADIUS.capsule, fontSize: TYPE.label, fontWeight: 700,
                          color: C.harborInk, background: 'transparent', border: `1px solid ${C.line}` }}>
                        {S.dupKeep}
                      </button>
                    )}
                    <button
                      disabled={!!st && typeof st === 'object'}
                      onClick={async () => {
                        if (st !== 'confirm') { setRm((m) => ({ ...m, [k]: 'confirm' })); return; }
                        setRm((m) => ({ ...m, [k]: { status: 'saving' } }));
                        const out = await onRemove(r.at);
                        setRm((m) => ({ ...m, [k]: out }));
                      }}
                      style={{
                        minHeight: TAP, padding: '0 14px', borderRadius: RADIUS.capsule, fontSize: TYPE.label, fontWeight: 700,
                        color: C.conflictInk, background: st === 'confirm' ? C.conflictBg : 'transparent',
                        border: `1px solid ${C.conflictLine}`,
                      }}
                    >
                      {st && typeof st === 'object' ? S.cardSaving : S.dupPairRemove}
                    </button>
                  </div>
                );
              })()}
              </Fragment>
            );
          })}
        </div>
      ))}

      {/**
        * WHAT IT DID NOT EXAMINE, IT SAYS. An unpriced row has nothing to match
        * on, so it is never grouped — and a detector that silently skipped part
        * of its population would be a check that cannot fail on what it dropped.
        */}
      {report.unpriced > 0 && (
        <div style={{ color: C.muted, fontSize: TYPE.label, marginTop: 9 }}>
          {S.dupUnpriced(report.unpriced)}
        </div>
      )}

      {/* His sheet, for a closer look. (Each row above can also be removed, on his
          two taps — Owner ruling 2026-10-10.) */}
      {sheetUrl && (
        <a
          href={sheetUrl} target="_blank" rel="noreferrer"
          style={{
            display: 'inline-block', marginTop: 11, minHeight: TAP, lineHeight: '30px',
            color: C.harborInk, fontSize: TYPE.label, fontWeight: 700, textDecoration: 'underline',
          }}
        >
          {S.dupOpenSheet}
        </a>
      )}
    </div>
  );
}

/**
 * THE ROLLING WEEKLY AVERAGE, above «Where it went» on the Week screen (Tarek,
 * 2026-10-13). Read in the same unit as the rest of the screen; says so plainly
 * until there is a full week to average.
 */
export function RollingWeek({ month, todayD, displayCurrency }) {
  const mv = inReadingUnit(month, displayCurrency, HOME_CURRENCY);
  const r = rollingWeek(mv.period, todayD);
  if (!r) return null;
  return (
    <div data-rolling-week style={{ ...glass('plate'), padding: '12px 16px', marginBottom: SPACE.section }}>
      {r.days < 7 ? (
        <div style={{ fontSize: TYPE.label, color: C.muted, lineHeight: 1.5 }}>{S.rollingSoon}</div>
      ) : (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10 }}>
          <span>
            <span style={{ fontSize: TYPE.row, fontWeight: 650, color: C.ink }}>{S.rollingTitle}</span>
            <span style={{ display: 'block', fontSize: TYPE.label, color: C.muted }}>{S.rollingSpan(r.days)}</span>
          </span>
          <span style={{ whiteSpace: 'nowrap' }}>
            <b style={{ fontFamily: FONT_DISPLAY, fontSize: TYPE.row, color: C.ink, ...LATIN, ...NUMERALS }}>{moneyRound(r.avg)}</b>
            <span style={{ fontFamily: FONT_UI, fontWeight: 600, color: C.muted, fontSize: unitSize(TYPE.label) }}>{` ${unitFor(mv.unit)}`}</span>
          </span>
        </div>
      )}
    </div>
  );
}

function TodayHead({ totals: sheetTotals, entries, onGoToInbox, unsettledBatch = 0, onOpenBatch, phone = [], homeAgg = null, displayCurrency = HOME_CURRENCY }) {
  // v4 P5: EGP money still on the phone joins the day's figure — and the caption
  // under the hero says exactly how much of it has not reached the sheet.
  const onPhoneEgp = phone.filter((r) => r.currency === 'EGP' && isFinite(r.amount));
  const notYet = onPhoneEgp.reduce((a, r) => a + r.amount, 0);
  const totals = {
    ...sheetTotals,
    Visa: Number(sheetTotals?.Visa || 0) + onPhoneEgp.filter((r) => r.method === 'Visa').reduce((a, r) => a + r.amount, 0),
    Cash: Number(sheetTotals?.Cash || 0) + onPhoneEgp.filter((r) => r.method !== 'Visa').reduce((a, r) => a + r.amount, 0),
  };
  const egp = egpTotalOf(totals);
  const travel = travelOf(entries);
  const unknown = (entries || []).filter((e) => needsCategory(e)).length;

  /**
   * A10 — WHEN THE NUMBER WOULD MISLEAD, THE TRUE SENTENCE LEADS (§8b,
   * RATIFIED 2026-08-25).
   *
   * A day spent entirely abroad has an EGP total of 0, and «0» in the largest
   * type on the screen tells a retired man he spent nothing on a day he sat in
   * a café in Nice — the «This week 0» defect (D23) arriving on the Today
   * head's own data path (per-row `travel`, not the server's `foreign`).
   *
   * The selection is `leadAndAsides`, CONSUMED rather than reimplemented: it
   * can only reorder sums that already exist — each currency summed over its
   * OWN rows by `travelOf` — and it cannot express a rate, which is what keeps
   * Boundary 8 (no synthetic conversion) structurally unreachable from here.
   *
   * The rule fires ONLY when the EGP figure is zero AND sized foreign money
   * exists. A day with real EGP money leads EGP exactly as before — the number
   * does not mislead — and a genuinely empty day leads its TRUE zero: a zero
   * he really spent is a fact, not a fabrication. (An unpriced foreign row
   * cannot trigger the lead either — there is no figure to headline — but it
   * never restores a bare «0» here because there is no bare 0: the zero always
   * stands beside whatever the day carried.)
   */
  const misleads = egp === 0 && travel.length > 0;
  let { lead, asides } = leadAndAsides(
    egp,
    { count: travel.length, byCurrency: Object.fromEntries(travel.map((t) => [t.currency, t.amount])) },
    misleads ? travel[0].currency : HOME_CURRENCY,
  );
  /**
   * Audit 2026-10-10: on a book read in another unit (his euros) Today leads
   * all-in, exactly as Week/Month/Year do (PeriodBlock) — it used to lead in
   * pounds and list his euros as «travel, kept apart». Same zero rule: the
   * all-in figure leads only when it has money or nothing else does.
   */
  const allIn = allInLead(homeAgg, displayCurrency);
  const useAllIn = !!allIn && !!homeAgg.byMethod && (Number(allIn.amount) > 0 || !(Number(lead.amount) > 0));
  const remainder = useAllIn ? unconvertedLines(homeAgg) : [];
  // Entries still on the phone in the reading unit join the figure, exactly as
  // pound ones do on Dad's book — and the caption names them (audit r2).
  const onPhoneHome = useAllIn ? phone.filter((r) => r.currency === displayCurrency && isFinite(r.amount)) : [];
  const notYetHome = onPhoneHome.reduce((a, r) => a + r.amount, 0);
  if (useAllIn) {
    const add = (m) => onPhoneHome.filter((r) => (m === 'Visa' ? r.method === 'Visa' : r.method !== 'Visa')).reduce((a, r) => a + r.amount, 0);
    lead = { ...allIn, amount: (Number(allIn.amount) || 0) + notYetHome };
    totals.Visa = (Number(homeAgg.byMethod.Visa && homeAgg.byMethod.Visa.total) || 0) + add('Visa');
    totals.Cash = (Number(homeAgg.byMethod.Cash && homeAgg.byMethod.Cash.total) || 0) + add('Cash');
  }
  const pairUnit = useAllIn ? unitFor(displayCurrency) : S.currencyShort;
  const leadsHome = useAllIn || lead.currency === HOME_CURRENCY;

  return (
    <div style={{ textAlign: 'center', padding: '14px 0 16px' }}>
      {/* v4 P3: the caption names the figure; «N things today» is gone — the
          big number is the only hero. */}
      <div style={{ fontSize: TYPE.label, fontWeight: 600, color: C.muted }}>{S.todaySpent}</div>
      <div style={{ fontFamily: FONT_DISPLAY, fontSize: TYPE.heroBook, fontWeight: 650, ...NUMERALS, ...LATIN, lineHeight: 1.1, marginTop: 4 }}>
        <CountUp value={lead.amount} format={money} />
        {/**
          * A4 — the unit rides the figure: inline, NON-serif, muted, at the
          * floored ratio (`unitSize`, ruling 5). It used to sit on the meta
          * line below, which is «on its own line» — the exact arrangement §3
          * forbids. EGP keeps its word («جنيه»/EGP, `S.currency`); a foreign
          * lead keeps its code, exactly as his sheet writes it (D8).
          */}
        {/* R4's fixed ladder: 22px is the hero step (unitSize(TYPE.hero)); v4 P3 draws 20, R4 wins. */}
        <span style={{ fontSize: unitSize(TYPE.hero), fontFamily: FONT_UI, fontWeight: 600, color: C.muted }}>
          {' '}{unitFor(lead.currency)}
        </span>
      </div>
      <div style={{ fontSize: TYPE.label, color: C.muted, marginTop: 10, display: 'flex', gap: 18, justifyContent: 'center', flexWrap: 'wrap' }}>
        {/**
          * A5 (HANDOFF:56): the unit rides these two as well. They read as a
          * pair with the hero above them, and the hero may be in ANOTHER
          * currency — on a foreign-led day the screen showed "24.04 EUR" over
          * "Card 0  Cash 0", with nothing to say the 0 was EGP. The law has no
          * exception clause, and this is the site that proves why.
          */}
        <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>{/* geometry exemption (ruling 4): an 8px legend square, its 2px corner bounded by its size */}<span aria-hidden style={{ width: 8, height: 8, borderRadius: 2, background: C.harbor }} />{S.metricVisa} <b style={{ color: C.ink, fontFamily: FONT_DISPLAY, ...LATIN }}>{money2(totals.Visa)}</b>
          <span style={{ fontSize: unitSize(TYPE.label), color: C.muted }}>{' '}{pairUnit}</span></span>
        <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>{/* geometry exemption (ruling 4): an 8px legend square, its 2px corner bounded by its size */}<span aria-hidden style={{ width: 8, height: 8, borderRadius: 2, background: C.muted }} />{S.metricCash} <b style={{ color: C.ink, fontFamily: FONT_DISPLAY, ...LATIN }}>{money2(totals.Cash)}</b>
          <span style={{ fontSize: unitSize(TYPE.label), color: C.muted }}>{' '}{pairUnit}</span></span>
      </div>
      {notYet > 0 && (
        <div data-not-in-sheet style={{ fontSize: TYPE.label, color: C.muted, marginTop: 8 }}>
          {S.notInSheetYet(`${money2(notYet)} ${unitFor('EGP')}`)}
        </div>
      )}
      {notYetHome > 0 && (
        <div data-not-in-sheet style={{ fontSize: TYPE.label, color: C.muted, marginTop: 8 }}>
          {S.notInSheetYet(`${money2(notYetHome)} ${unitFor(displayCurrency)}`)}
        </div>
      )}
      {/* Only when there IS one. A day with no foreign spending says nothing
          about foreign spending — the silence is the ordinary case. */}
      {remainder.map((l) => (
        <div key={`nc-${l.currency}`} style={{ fontSize: TYPE.label, color: C.muted, marginTop: 6 }}>
          <b style={{ color: C.ink, ...LATIN }}>{moneyRound(l.amount)} {unitFor(l.currency)}</b>{' '}{S.notConverted}
        </div>
      ))}
      {!useAllIn && leadsHome && travel.length > 0 && (
        <div style={{ fontSize: TYPE.label, color: C.muted, marginTop: 6 }}>
          {S.travel} {travel.map((t) => (
            <span key={t.currency} style={{ ...LATIN, marginInlineStart: 4 }}>{money(t.amount)} {unitFor(t.currency)}</span>
          ))} — {S.travelApart}
        </div>
      )}
      {/**
        * A FOREIGN LEAD NEVER STANDS ALONE (N1b's law, arriving here): every
        * other currency the day touched — the true EGP zero included — is
        * stated beside it, and «لوحدها» still rides the foreign money, which
        * is excluded from every EGP sum whichever line it leads.
        */}
      {!leadsHome && (
        <div style={{ fontSize: TYPE.label, color: C.muted, marginTop: 6 }}>
          {S.travelApartLead} · {asides.map((a) => (
            <span key={a.currency} style={{ marginInlineStart: 4 }}>
              {S.andAlso} <b style={{ color: C.ink, ...LATIN }}>{money(a.amount)} {unitFor(a.currency)}</b>
            </span>
          ))}
        </div>
      )}
      {/**
        * EXPENSES NOT YET LOGGED — money missing from his book, said out loud on
        * the screen he opens every evening. Silence here is the same defect as
        * «This week 0»: a screen that looks complete while something real is
        * absent from it. Distinct from «محتاجين نوع» below, and deliberately so —
        * that one is money IN the book needing a label; this is money that is
        * not in the book at all.
        */}
      {unsettledBatch > 0 && onOpenBatch && (
        <button
          onClick={onOpenBatch}
          style={{
            marginTop: 12, minHeight: TAP, borderRadius: RADIUS.row, padding: '8px 8px 8px 16px',
            ...glass('advisory'), borderRadius: RADIUS.glassWell,
            color: C.sandInk, fontSize: TYPE.label, fontWeight: 700,
            display: 'flex', alignItems: 'center', gap: 12, width: '100%', textAlign: 'start',
          }}
        >
          <span style={{ flex: 1, minWidth: 0 }}>{S.batchWaiting(unsettledBatch)}</span>
          {/**
            * THE ACTION, SAID OUT LOUD. The whole row has always been the
            * button, which is true and was invisible: a sand block of bold
            * text reads as a NOTICE, and a notice about money missing from his
            * book is exactly the thing he must not scroll past.
            *
            * `harbor → harborInk` because white on it has to clear 4.5:1 at
            * TYPE.label, and harbor at 4.53 is the lightest stop that does —
            * the ﹢ button's lighter pair measures 3.66 and would not.
            *
            * A span, not a nested <button>: the row is one target, and a
            * button inside a button is invalid HTML and a second tab stop for
            * one act.
            */}
          <span
            aria-hidden="true"
            style={{
              flexShrink: 0, minHeight: 40, display: 'flex', alignItems: 'center',
              padding: '0 16px', borderRadius: RADIUS.capsule,
              // GRADIENT.harbor (harbor → harborDeep): harborInk turns LIGHT at night (1.94:1 under white).
              background: GRADIENT.harbor,
              color: C.onDark, fontSize: TYPE.label, fontWeight: 600,
            }}
          >
            {S.batchReview}
          </span>
        </button>
      )}

      {unknown > 0 && (
        // v4 P3: one 56px terracotta-glass row — the count at the start, the action at the end.
        <button
          onClick={onGoToInbox}
          aria-label={S.todayNeedCategory(unknown)}
          style={{
            ...glass('alert'), marginTop: 22, minHeight: 56, width: '100%', padding: '0 16px',
            display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10,
            color: C.conflictInk, fontWeight: 700,
          }}
        >
          <span style={{ fontSize: TYPE.body }}>{S.uncatCount(unknown)}</span>
          <span style={{ fontSize: TYPE.label }}>{S.uncatAction(unknown)}</span>
        </button>
      )}
    </div>
  );
}

/**
 * E7 — THE WORD-FIRST HEADLINE'S BUILDER, and why it takes a `basis`.
 *
 * The head may lead with a factual sentence in WORDS («أخف من يوليو»,
 * «Heavier than last week») — an OBSERVATION the NO-NAGGING law allows
 * (north-star §6.2: state, never praise, blame or advise). But words are
 * EARNED BY THE DATA: stage 1's only honest comparison is the last period at
 * the same point, so `'last'` is the only basis this builder accepts. The
 * «than your usual» sentence needs E6's typical band wired into the head —
 * real P25–P75 history, not a phrase — and until that integration lands the
 * `'typical'` basis returns null HERE, structurally, so no call site can buy
 * the words early. The band case slots in as one more accepted basis; it is
 * added by re-cutting the E7 oracle's refusal pin, never by loosening it.
 *
 * An UNNAMED basis is refused too: the call site must state what earned the
 * sentence, or there is no sentence. Directions come from `comparisonOf` —
 * anything it would not produce builds nothing.
 */
export function headlineWords(direction, prevName, basis) {
  if (basis !== 'last') return null;
  if (direction === 'down') return S.headLighter(prevName);
  if (direction === 'up') return S.headHeavier(prevName);
  if (direction === 'same') return S.sameAs(prevName);
  return null;
}

/**
 * A CHARTED PERIOD, answer-first (finding M5).
 *
 * The figure and the sentence come from `periodTotals` — the SAME call the
 * metric cards inside `PeriodSummary` make, so the headline and the card can
 * never disagree about the period's total.
 */
/**
 * EXPORTED for the same reason `MonthScreen` is: a period sits behind a tab
 * press no server render can make, and the «This week 0» defect is precisely the
 * class where every function is correct and the SCREEN is wrong. A suite that
 * can only read this file's source text cannot see a percentage being rendered.
 */
export function PeriodBlock({
  data, labels = [], liveIndex = -1, metric = 'all', setMetric = () => {},
  names = { cur: '', prev: '' }, showBars = false, offPlot, footnote,
  displayCurrency = HOME_CURRENCY, birdsEye = null,
  /**
   * A7 — seeds the policy disclosure open so a static renderer can reach the
   * detail behind the one-line compression. SSR cannot tap; this is the same
   * pattern as CumulativeChart's `peekOpen`, for the same reason.
   */
  policyOpen = false,
  /**
   * N6 — when the Month screen wires this, the heading becomes the DOOR to
   * the months sheet. Absent (weeks, years, suites that render the block
   * alone), the heading stays a plain label claiming nothing it cannot do.
   */
  onPickMonth,
  /**
   * E3 — only the MONTH asks for its window in words; «days 1–24» is
   * month-grammar and a week's sentence already names its whole self.
   */
  monthWindow = false,
  // E5 — the Month screen's two-panel stack, threaded through to the summary.
  stack = null,
  // A13 — the axis's spoken layer (full words, index-aligned with `labels`),
  // threaded untouched to PeriodSummary. Only the year call site passes it.
  ariaLabels = null,
  onRange = null,
  weekPick = null,
}) {
  const totals = periodTotals(data, METRICS, offPlot || {});
  const shown = totals[metric] || totals.all;
  /**
   * THE «THIS WEEK 0» RULE, APPLIED BEFORE THE PERCENTAGE IS COMPUTED.
   *
   * A week spent entirely abroad has an EGP total of zero and would render «0»
   * beside «▼100%» — telling him he spent nothing in a week he spent two hundred
   * euros. `mayCompare` is consulted FIRST rather than used to suppress a
   * percentage afterwards, so there is no path on which the misleading figure
   * exists at all.
   */
  const foreign = data && data.foreign;
  const prevForeign = data && data.prevForeign;
  const lines = foreignLines(foreign);
  const unsized = unsizedForeign(foreign);
  const cmp = mayCompare(foreign, prevForeign) ? comparisonOf(shown.now, shown.prevAt) : null;

  /**
   * WHICH UNIT LEADS (D23, chunk N1b).
   *
   * «This week 0» over a real 80 EUR week was every figure true and the subject
   * wrong. The headline's unit now follows his LIFE rather than the ledger's
   * history — and this is a REORDERING of two sums the server already computed,
   * each over its own rows. Nothing here converts; `leadAndAsides` cannot even
   * express a rate, and the suite pins that the only figures on screen are the
   * ones the payload carried.
   */
  /**
   * D27 — THE ALL-IN FIGURE WINS WHERE THE SERVER COMPUTED ONE.
   *
   * `leadAndAsides` selects among the per-currency sums, each over its own rows;
   * `homeAgg.total` is the server's sum of native + converted, every converted
   * row at the rate recorded on that row at its own date. Where the second
   * exists for the unit he is reading in, it is strictly more of the period
   * than the first, in the same unit, from the same arithmetic.
   *
   * ⚠️ AND THE ASIDES GO WITH IT. Once those rows are converted they are INSIDE
   * the total, so «and with them 123,120 E£» would read as money beside the
   * headline while being money within it — the one way this screen could newly
   * lie. What survives beside the figure is `unstamped` alone: money the total
   * genuinely does not cover, which is the only remainder there is.
   *
   * When the server sends no `homeAgg` — Dad's book, and his own until this
   * build is deployed — nothing changes at all: `allIn` is null and the naive
   * selection stands, tri-state, exactly as it shipped.
   */
  const homeAgg = data && data.homeAgg;
  const allIn = allInLead(homeAgg, displayCurrency);
  const naive = leadAndAsides(shown.now, foreign, displayCurrency);
  /**
   * ⚠️ AND A ZERO STILL NEVER WINS THE HERO. The all-in figure is NOT exempt
   * from the law that put it here.
   *
   * Caught by `check-lead` on the first run of this change, which is exactly
   * what that suite is for: on a book whose rows are all still unstamped,
   * `homeAgg.total` is a truthful 0 — every native euro row summed, and none of
   * them exist — and letting it lead reproduced «This week 0» over a month
   * holding 123,110.68 EGP. The same defect, arriving through the fix for it.
   *
   * So the all-in figure leads only when it HAS money, or when nothing else
   * does either and the screen honestly reads zero.
   */
  const useAllIn = !!allIn
    && (Number(allIn.amount) > 0 || !(Number(naive.lead.amount) > 0));
  const lead = useAllIn ? allIn : naive.lead;
  const asides = useAllIn ? [] : naive.asides;
  const remainder = useAllIn ? unconvertedLines(homeAgg) : [];
  /**
   * D27 — A EURO PERIOD CAN BE COMPARED TO A EURO PERIOD. `prevHomeAgg` is the
   * same aggregate over the previous window, so when both exist in the unit he
   * is reading, the comparison is like for like and the refusal is no longer
   * earned. Absent it, nothing changes and the refusal stands.
   */
  const prevHomeAgg = data && data.prevHomeAgg;
  const homeComparable = !!useAllIn && !!prevHomeAgg
    && prevHomeAgg.currency === displayCurrency
    && isFinite(Number(prevHomeAgg.total));
  /**
   * A PERCENTAGE MUST DESCRIBE THE NUMBER ABOVE IT.
   *
   * The comparison is computed from the EGP series, so under a EUR headline it
   * would be a confident statement about the ASIDE — read, inevitably, as being
   * about the figure it sits under. There is no euro history to compare against
   * until D23's backend half lands, so the honest output is no percentage and a
   * line saying why, rather than silence or a number about the wrong thing.
   */
  const leadsHome = lead.currency === HOME_CURRENCY;
  /**
   * ═══ W1 — THE CHART NEVER DRAWS A ZERO IT DOES NOT MEAN (Owner field
   * ruling 2026-08-27: «This week vs Last week · in EGP», live line flat on
   * the baseline, marker «0», under a 160 EUR week). ═══
   *
   * The head above tells that week truthfully — «160 EUR», aside «0 EGP» —
   * and the chart below then RE-told it as «nothing happened». Every figure
   * true, the picture a lie: the «This week 0» class (A10/N1b) arriving
   * through geometry instead of type, on the screen he opens for reassurance.
   *
   * THE VERDICT IS DERIVED, NEVER RE-DERIVED. `leadsHome` is the same
   * `leadAndAsides` selection the head just consumed (foreign-led means the
   * lead is not the book's unit), `hasForeign` is the same gate that already
   * refused the comparison, and `totals.all.now` is the same figure the head
   * and the cards print — including off-plot (undated) money, because
   * `periodTotals` already carries it. A period is foreign-led with a zero
   * EGP total exactly when the head says so; a second derivation over the
   * series is how the two would drift apart.
   *
   * BOTH DIRECTIONS ARE LAW. The moment the period has ANY EGP money the
   * chart returns exactly as it is today — a mixed week's EGP story is real.
   * And under an EGP lead the flat zero STAYS DRAWN: it matches the «0» the
   * headline states beside the euros, so card and chart agree (Dad's install
   * is unmoved). `hasForeign` is part of «foreign-led»'s meaning, not an
   * extra condition: a truly empty period read in EUR is not led anywhere —
   * its zero is meant, and honest absence is not this rule's business.
   *
   * What renders instead is PeriodSummary's one quiet sentence, inside the
   * same chart card — the doctrine at that site. A EUR line is NOT drawn in
   * its place: by-day home-unit data does not exist in the payload (D23
   * stage 2, deferred behind the supervised backfill), and a euro curve
   * faked from the aggregate is Boundary 8 wearing a chart.
   */
  const homeZeroMisleads = !leadsHome && hasForeign(foreign) && totals.all.now === 0;
  /**
   * A7 — THE FOREIGN-MONEY ESSAY IS ONE MUTED LINE, ITS DETAIL ONE TAP AWAY.
   *
   * Two rules can suppress the comparison here — foreign money in either
   * period, a lead unit with no history — and each used to state its own
   * sentence, stacked, on the screen he opens for reassurance. The rules are
   * unchanged; only their PROSE compresses: one line (`S.whyNoCompare`) that
   * is true under every suppression, with the full sentences behind its tap.
   * The FIGURES never compress — asides and the unsized count are money, not
   * policy, and folding money away would spend honesty to buy calm.
   */
  /**
   * EURO AGAINST EURO (Tarek, 2026-10-10: «make it compare my euros like the
   * cards»). When the headline leads in his reading unit and the server sends
   * that unit's series, the comparison is euro-to-euro at the SAME POINT of the
   * period — read off the same series the chart draws — so the foreign-money
   * policy has nothing to refuse: there is no second unit in the sentence.
   */
  const hv = inReadingUnit(data, displayCurrency, HOME_CURRENCY);
  const compareInHome = hv.inHome && useAllIn && lead.currency === displayCurrency;
  const homeTotals = compareInHome ? periodTotals(hv.period, METRICS, homeOffPlot(hv.period)) : null;
  const homeShown = homeTotals ? (homeTotals[metric] || homeTotals.all) : null;
  const cmpShown = compareInHome ? comparisonOf(homeShown.now, homeShown.prevAt) : (cmp && leadsHome ? cmp : null);
  const policySuppressed = !compareInHome && (hasForeign(foreign) || hasForeign(prevForeign) || !leadsHome);
  const [whyOpen, setWhyOpen] = useState(!!policyOpen);

  /**
   * E7 — THE WORDS THE HEAD LEADS WITH, built only where the comparison was
   * honestly earned. `cmp` is already null wherever the comparison is refused
   * (foreign money in either window, missing history — the mayCompare gate,
   * CONSUMED and never re-derived), and a foreign lead has no history in its
   * own unit — so the sentence rides `cmp && leadsHome`, the exact gate the
   * percentage below rides. Same words in, same words out: there is no path
   * on which the head observes what the arithmetic refused.
   */
  const headWords = cmpShown ? headlineWords(cmpShown.direction, names.prev, 'last') : null;
  // A week's first day compares one morning with a whole day: no line at all then.
  const firstDayOfWeek = labels.length === 7 && liveIndex === 0;

  /**
   * E3 — THE WINDOW, IN WORDS, DERIVED FROM THE SAME ARRAYS THE MATHS USED.
   *
   * `prevAt` is the previous period at the SAME POINT — `cumsum(prev)` at
   * `min(lastIdxOf(cur), prev.length - 1)` — and until now that fact lived
   * only in series.js. «أقل من يوليو بـ12%» on the 24th reads as
   * August-vs-all-of-July to anyone who has not read the arithmetic: a true
   * figure under a wrong subject. So the window is restated in words, from
   * the SAME derivation (`lastIdxOf`, the same clamp), which is what keeps
   * the words and the percentage incapable of disagreeing.
   *
   * Three shapes, ruled: a clipped previous month → «days 1–24 vs July
   * 1–24» (the clamp guarantees both windows are the same length); a WHOLE
   * shorter previous month (the February case) → «days 1–30 vs all of
   * February» — never «February 1–30», days February does not have; whole
   * against whole → NO qualifier, because nothing about it is partial.
   */
  let windowLine = null;
  if (monthWindow) {
    const curAll = seriesFor(data.cur, 'all');
    const prevAll = seriesFor(data.prev, 'all');
    const li = lastIdxOf(curAll);
    if (curAll[li] != null && prevAll.length > 0) {
      const prevIdx = Math.min(li, prevAll.length - 1);
      const curWhole = li === curAll.length - 1;
      const prevWhole = prevIdx === prevAll.length - 1;
      if (li === 0) windowLine = null;   // «days 1–1» on the 1st says nothing (audit r2)
      else if (!prevWhole) windowLine = S.windowWords(li + 1, names.prev);
      else if (!curWhole) windowLine = S.windowWordsWholePrev(li + 1, names.prev);
    }
  }

  return (
    <>
      {/* G04 (v4 tokens): the month's head — picker, headline, total, note — on ONE glass card. */}
      <div style={{ ...glass('card'), textAlign: 'center', padding: '14px 16px 16px', marginBottom: 14 }}>
        {/* Stat anatomy (A4): the label above, muted, at the prose floor. */}
        {onPickMonth ? (
          /**
           * N6 — «August» IS THE DOOR to the months (GAP 3: «we can't go
           * anyway back»). A real button at the senior floor; the chevron is
           * ruling 2's caption grammar — it duplicates the affordance the
           * button already is.
           */
          <button
            onClick={onPickMonth}
            aria-haspopup="dialog"
            style={{
              minHeight: TAP, background: 'transparent', padding: '0 12px',
              display: 'inline-flex', alignItems: 'center', gap: 6,
            }}
          >
            <span style={{ fontSize: TYPE.label, color: C.muted }}>{names.cur}</span>
            <span aria-hidden="true" style={{ fontSize: TYPE.caption, color: C.muted }}>▾</span>
          </button>
        ) : (
          <div style={{ fontSize: TYPE.label, color: C.muted }}>{names.cur}</div>
        )}
        {/**
          * E7 — WORD-FIRST (data-F12; the Owner's Gentler grammar): where the
          * comparison is honestly available, the head leads with the factual
          * sentence IN WORDS — «أخف من يوليو» — and the figure stands beside
          * it, one size down from the hero it introduces. An observation,
          * never a judgment: the words state a direction the arithmetic
          * already earned, and everywhere the comparison is refused this
          * line simply does not exist — no sentence, not a hedged one.
          */}
        {/* FIGURE FIRST (design audit 2026-10-18, Tarek: «proceed with all»): the words that
            led the head («Lighter than Last week») now sit in the one small line under
            the figure — what he can act on is read first, the comparison second. */}
        <div style={{ fontFamily: FONT_DISPLAY, fontSize: TYPE.hero, fontWeight: 650, ...NUMERALS, ...LATIN, lineHeight: 1.05 }}>
          <CountUp value={lead.amount} format={moneyRound} />
          {/**
            * A4 — the unit ALWAYS rides the figure now: inline, NON-serif,
            * muted, at the floored ratio (`unitSize`, ruling 5). A bare 80
            * where euros are meant is §6.0's hazard reaching through the human
            * instead of through the wire — and a bare 350 where pounds are
            * meant was the same hazard's quiet twin. EGP keeps its word
            * (`S.currency`); a foreign lead keeps its code, as the sheet does.
            */}
          <span style={{ fontSize: unitSize(TYPE.hero), fontFamily: FONT_UI, fontWeight: 600, color: C.muted }}>
            {' '}{unitFor(lead.currency)}
          </span>
        </div>
        {/**
          * ONE SENTENCE, and it is not drawn when it cannot be earned.
          * `comparisonOf` returns null where there is no comparison figure or the
          * previous period was zero — against which every change is "infinitely
          * more". Rendering «▲ ∞%» there is the kind of confident nonsense the
          * honest-render law exists to stop.
          */}
        {/**
          * NEVER A BARE TOTAL. Where foreign money exists the EGP figure is a
          * PART of the period, and may only appear accompanied by what it
          * excludes — one line per currency, never summed across them.
          */}
        {(asides.length > 0 || unsized > 0 || remainder.length > 0) && (
          <div style={{ fontSize: TYPE.label, color: C.muted, marginTop: 6, lineHeight: 1.7 }}>
            {/**
              * EVERY CURRENCY THE PERIOD TOUCHED, MINUS THE ONE LEADING. This
              * used to be «the foreign lines», which was the same list only
              * while EGP always led. Now that the lead can move, the aside is
              * whatever the lead is not — including the POUNDS, which is what
              * keeps a «0 EUR» headline honest. D23's own worked example is
              * «80 EUR · and with it 0 EGP»: the zero was never the defect, a
              * zero standing ALONE was.
              */}
            {asides.map((l) => (
              <span key={l.currency} style={{ marginInlineEnd: 10 }}>
                {S.andAlso} <b style={{ color: C.ink, ...LATIN }}>{moneyRound(l.amount)} {unitFor(l.currency)}</b>
              </span>
            ))}
            {/* Money we know is there and cannot size — said, not implied, and
                NOT behind the tap: a count of money is a figure, not policy. */}
            {unsized > 0 && <div style={{ fontSize: TYPE.label }}>{S.foreignUnsized(unsized)}</div>}
            {/**
              * D27 — THE REMAINDER THE FIGURE ABOVE DOES NOT COVER.
              *
              * Stated, never implied, and never folded in: these rows carry no
              * rate, so including them would mean inventing one. This is the
              * line that keeps an all-in total from being a quiet lie on a book
              * whose history predates the stamps — 44 of his 72 August rows on
              * the day this shipped.
              */}
            {remainder.map((l) => (
              <div key={`nc-${l.currency}`} style={{ fontSize: TYPE.label }}>
                <b style={{ color: C.ink, ...LATIN }}>{moneyRound(l.amount)} {unitFor(l.currency)}</b>
                {' '}{S.notConverted}
              </div>
            ))}
          </div>
        )}

        {/**
          * A7 — the ONE policy line a screen may state, and it is a DOOR. The
          * full sentences (which rule refused the comparison, and why that is
          * the honest refusal) live behind it; the tap toggles them the way
          * the same-point marker explains itself on tap (A6).
          */}
        {policySuppressed && (
          <button
            onClick={() => setWhyOpen((v) => !v)}
            aria-expanded={whyOpen}
            style={{
              minHeight: TAP, padding: '0 12px', marginTop: 2,
              background: 'transparent', color: C.muted, fontSize: TYPE.label,
            }}
          >
            {S.whyNoCompare}
          </button>
        )}
        {/**
          * The detail behind the door is one of theme.js's NAMED advisory
          * surfaces («the foreign-money notes»), and it dresses as one: sand,
          * with its meaning border. It was not on screen a moment ago — his
          * tap raises it — so it arrives as B4's Sheet, the one pinned
          * entrance (the Wave-3 Sheet-adoption residual, honored here). Ink,
          * not muted: the prose floor's contrast is measured on sand for ink
          * (test-contrast's «sand chip label» pair), and a sentence he asked
          * to read is body information, not annotation.
          */}
        {policySuppressed && whyOpen && (
          <Sheet style={{
            fontSize: TYPE.label, color: C.ink, ...glass('advisory'), borderRadius: RADIUS.glassWell,
            padding: '8px 12px', lineHeight: 1.7, marginTop: 2,
          }}>
            {(hasForeign(foreign) || hasForeign(prevForeign)) && <div>{S.foreignNoCompare}</div>}
            {!leadsHome && <div>{S.noCompareInUnit(unitFor(lead.currency))}</div>}
          </Sheet>
        )}

        {firstDayOfWeek ? null : cmpShown ? (
          /**
           * The arithmetic detail under the words. Direction `same` states no
           * percentage — its whole sentence is the head's word-first line now
           * (E7), and repeating it here would be the same fact twice on one
           * screen — so this block renders only what the words do NOT carry:
           * the percentage with its «was» figure, and E3's window qualifier.
           */
          (
          <div data-head-compare style={{ fontSize: TYPE.body, marginTop: 6 }}>
            {cmpShown.direction === 'same'
              ? <span>{headWords}</span>
              : (
                <>
                  {cmpShown.direction === 'down' ? S.lessThan(names.prev) : S.moreThan(names.prev)}{' '}
                  {/**
                    * A5 — NEUTRAL DELTAS (north-star §5: «deltas carry no
                    * moral color»; boundary 4). This bold used to turn
                    * settled-green going down and conflict-red going up, which
                    * is a VERDICT on his own spending: red meaning spent-more
                    * makes information into sin, and the words already carry
                    * the direction. Body ink, both directions, always.
                    */}
                  <b style={{ color: C.ink, ...LATIN }}>{cmpShown.pct}%</b>
                  <span style={{ color: C.muted, fontSize: TYPE.label }}> ({S.wasThen} <span style={LATIN}>{moneyRound(cmpShown.prevAt)} {unitFor(lead.currency)}</span>)</span>
                </>
              )}
            {/**
              * E3 — the qualifier renders ONLY under a sentence it qualifies:
              * a suppressed or absent comparison has no percentage for these
              * words to be about.
              */}
            {windowLine && (
              <div style={{ fontSize: TYPE.label, color: C.muted, marginTop: 2, ...NUMERALS }}>
                {windowLine}
              </div>
            )}
          </div>
          )
        ) : policySuppressed ? null : (compareInHome ? homeShown : shown) && (compareInHome ? homeShown : shown).prevAt === 0 ? null : (
          /* A REAL zero last period says nothing worth a line under the figure
             («was 0 € — Last week»), so it is not printed (Refactoring UI pass,
             Tarek 2026-10-16; this replaces audit r2's worded zero). «No data»
             still says so — that one is a fact about the book. */
          <div style={{ fontSize: TYPE.label, color: C.muted, marginTop: 6 }}>
            {S.noComparison(names.prev)}
          </div>
        )}
      </div>

      <PeriodSummary
        data={data} labels={labels} liveIndex={liveIndex}
        metric={metric} setMetric={setMetric}
        periodNames={{ cur: names.cur, prev: names.prev }}
        showBars={showBars} footnote={footnote} offPlot={offPlot} stack={stack}
        ariaLabels={ariaLabels} onRange={onRange} birdsEye={birdsEye} weekPick={weekPick}
        // W1 — the card renders a verdict reached HERE, beside the head that
        // shares its inputs; it never re-decides from data it half-sees.
        homeZeroMisleads={homeZeroMisleads}
        displayCurrency={displayCurrency}
        /**
         * The cards carry percentages too. Gating only the headline left «▼100%»
         * on a period whose EGP figure is a subset — smaller type, same lie.
         *
         * D27 widens it in ONE direction only: when the cards are drawn from
         * `homeAgg`/`prevHomeAgg`, both sides of the comparison are the same
         * server's totals in the SAME unit, which is precisely the condition
         * `mayCompare` was protecting. The verdict still belongs here, beside
         * the head that shares its inputs — PeriodSummary never re-decides it.
         */
        comparable={mayCompare(foreign, prevForeign) || homeComparable}
      />
    </>
  );
}

/**
 * THE MONTH SCREEN — the card, and under it the accountability list (D16d).
 *
 * Its own EXPORTED component, and that is a testing decision as much as a
 * structural one: the Month sits behind a tab press no server render can make,
 * so while this lived inline the only thing a suite could check about it was the
 * shape of its source text. Three of this project's bugs were correct components
 * mounted with the wrong props — the class a source regex cannot see. As a
 * component, `test-accountability.mjs` renders exactly what he sees.
 */
export function MonthScreen({ data, metric, setMetric, onGoToInbox, lensOpen, onToggleLens, displayCurrency, onPickMonth, birdsEye = null, live = false }) {
  // The book's own unit — MonthScreen's own read (audit r2: it used the parent's
  // variable and threw on every euro month, taking the whole app down).
  const bookHome = (data && data.month && data.month.homeAgg && data.month.homeAgg.currency) || null;
  // Honest incompleteness (06 §2.2): a month we cannot fully account for must
  // never render as a confident number. `undated` rows are in the total but not
  // the chart; `unpriced` rows are in neither, so the total is knowably short.
  const undated = data.month?.undated;
  const unpriced = data.month?.unpriced;

  /**
   * The month's ONE figure — the same arithmetic the card is handed. Derived
   * here rather than read from a field because the payload carries no month
   * total: `totals = sum(byDay) + undated` by construction.
   */
  const monthTrueTotal = data.month
    ? (data.month.cur.Visa || []).reduce((a, v) => a + (v || 0), 0)
      + (data.month.cur.Cash || []).reduce((a, v) => a + (v || 0), 0)
      + (undated?.Visa || 0) + (undated?.Cash || 0)
    : null;

  /**
   * WHETHER THE LIST CAN BACK A TOTAL — the V17/V18 gate, and the signal is the
   * FIELD'S PRESENCE, never its value. A clean V18 month sends
   * `uncategorized: {count: 0, total: 0}` and its list DOES add up, so it MUST
   * still show the line. A value test would hide the total on exactly the months
   * where the claim is most defensible. Do not "simplify" this into one.
   */
  const listAccountsForTheMonth = data.month?.uncategorized !== undefined;

  /**
   * ONE CAVEAT LINE, NOT TWO STACKED BLOCKS (finding M8).
   *
   * These rendered as two sand-coloured panels in sequence, between the chart
   * and the categories, on the screen he opens for reassurance — which reads as
   * an error state even though each sentence is true and required. Joined into
   * one line, and it sits directly under the figure it qualifies rather than
   * halfway down the screen away from it.
   */
  const caveats = [];
  if (unpriced && unpriced.count > 0) caveats.push(S.unpricedNote(unpriced.count));
  if (undated && undated.count > 0) caveats.push(S.undatedNote(undated.count));
  const footnote = caveats.length ? (
    <p style={{
      // A caveat is real information: prose floor, never caption. The sand
      // note is a small advisory panel — RADIUS.inset is its surface.
      fontSize: TYPE.label, color: C.ink, ...glass('advisory'), borderRadius: RADIUS.glassWell,
      borderRadius: RADIUS.inset, padding: '8px 12px', margin: '10px 0 0', lineHeight: 1.6, textAlign: 'center',
    }}>
      {caveats.join(' · ')}
    </p>
  ) : null;

  /**
   * E5/E6 — THE TWO-PANEL MONTH STACK, mounted (the charts leaf shipped it
   * mount-ready; this is the Planner's one integration). The line rides the
   * bars' own columns on ONE axis, and A12's every-5th-day thinning is live.
   *
   * · liveIndex: today's slot on the LIVE month; −1 on a browsed month — a
   *   closed month has no «today».
   * · band: typicalBand over the year's closed months (E6's pinned signature,
   *   the caller's one derivation duty). The browsed screen carries no year
   *   series in its payload, so the band honestly renders NOTHING there —
   *   absence, never an invented distribution.
   * · labelled mirrors PeriodSummary's own offPlot rule: undated money makes
   *   the curve's endpoint knowably short, so the markers stay silent.
   */
  const today = data.today_cairo || null;
  const dayLabels = Array.from(
    { length: (data.month.cur.Visa || []).length }, (_, i) => String(i + 1),
  );
  // Categories and priorities in his reading unit too (see catsInReadingUnit).
  const cv = catsInReadingUnit(data.monthCats, data.month?.uncategorized, displayCurrency,
    (data.month && data.month.homeAgg && data.month.homeAgg.currency) || null);
  // The month's own stack draws in his reading unit too (see inReadingUnit).
  const mv = inReadingUnit(data.month, displayCurrency, HOME_CURRENCY);
  const yv = data.year ? inReadingUnit(data.year, displayCurrency, HOME_CURRENCY).period : null;
  const monthStack = (
    <MonthStack
      cur={seriesFor(mv.period.cur, metric)}
      prev={seriesFor(mv.period.prev, metric)}
      labels={dayLabels}
      liveIndex={today ? today.d - 1 : -1}
      color={(METRICS.find((x) => x.key === metric) || METRICS[0]).color}
      prevName={monthName(data.month.names.prev)}
      curName={monthName(data.month.names.cur)}
      // In euros the off-plot money is the euro gap (homeOffPlot) — the end label is
      // withheld when the curve cannot reach the headline (audit r2).
      labelled={mv.inHome
        ? !((homeOffPlot(mv.period).Visa || 0) + (homeOffPlot(mv.period).Cash || 0))
        : !((undated?.Visa || 0) + (undated?.Cash || 0))}
      band={yv ? typicalBand(comb(yv.cur.Visa, yv.cur.Cash), today ? today.m : 13) : null}
    />
  );

  return (
    <>
      <PeriodBlock
        data={data.month} labels={[]} liveIndex={-1}
        metric={metric} setMetric={setMetric} birdsEye={birdsEye && birdsEye(cv)}
        stack={monthStack}
        displayCurrency={displayCurrency}
        names={{
          // Q2: a browsed month outside the current year says its year.
          cur: monthName(data.month.names.cur) + (data.month.names.curY ? ` ${data.month.names.curY}` : ''),
          prev: monthName(data.month.names.prev) + (data.month.names.prevY ? ` ${data.month.names.prevY}` : ''),
        }}
        showBars={false}
        footnote={footnote}
        onPickMonth={onPickMonth}
        monthWindow
        /**
         * The undated rows ARE the month; they are simply not on the curve.
         * Handing them here makes the card show the true month total, which is
         * what the accountability list reconciles against — one number, one
         * screen.
         */
        offPlot={{ Visa: undated?.Visa || 0, Cash: undated?.Cash || 0 }}
      />
      {/**
        * THE PRIORITIES LENS sits between the month's ONE figure and its
        * per-category detail, because that is the order the three of them
        * actually answer: how much · where it went · how each line moved.
        * Per-install and closed by default (`state/lens.js`), so on Dad's phone
        * this is one quiet line and nothing more.
        */}
      <PriorityLens
        cats={cv.cats}
        unit={unitFor(cv.inHome ? bookHome : 'EGP')}
        uncategorized={cv.uncategorized}
        open={lensOpen}
        onToggle={onToggleLens}
      />
      {/**
        * A7 — the category list sits under a NAME («مقابل يوليو» / «Against
        * July»), not under an inference from its legend chips. The name
        * carries the comparison subject because that is the question the list
        * answers: how each line moved against the month it is read against.
        */}
      {/* SPACE.section IS this gap's definition: the breath between one
          titled group and the next. */}
      <div style={{ marginTop: SPACE.section }}>
        <SectionLabel>{S.sectionAgainst(monthName(data.month.names.prev))}</SectionLabel>
      </div>
      <CategoryCompare
        cats={cv.cats}
        unit={unitFor(cv.inHome ? bookHome : 'EGP')}
        curName={monthName(data.month.names.cur)}
        prevName={monthName(data.month.names.prev)}
        uncategorized={cv.uncategorized}
        total={listAccountsForTheMonth ? (cv.inHome ? (data.month.homeAgg ? data.month.homeAgg.total : null) : monthTrueTotal) : null}
        onUncategorized={onGoToInbox}
        deltas={!live}
      />
    </>
  );
}

/**
 * THE ROWS — cards, not a grid, and every gap is a door.
 *
 * This is «الأخير»'s row, which won the merge: the date sits with the method and
 * the category on one quiet line under the description, so nothing wraps and
 * nothing is repeated six times.
 */
/**
 * A DAY IN THE LEDGER (Tarek, 2026-10-18: «build the day ledger»). Pinned to the
 * top of the screen while its rows scroll under it — «Today», «Yesterday», «Fri
 * 16 Oct» — with the day's total on the right, so a week or a month reads as days.
 */
export function DayHeader({ dk, rows, today, dayAmount, first }) {
  const d = dk ? { y: Math.floor(dk / 10000), m: Math.floor(dk / 100) % 100, d: dk % 100 } : null;
  const t = today ? dayKey(today) : null;
  const y = today ? dayKey(shiftDays(today, -1)) : null;
  // Older days read «Last Sunday» with the date small beside it (Tarek, 2026-10-20 debug note);
  // past a week back the weekday stands alone, since «last» would then mean the wrong one.
  const loc = DIR === 'rtl' ? 'ar-EG-u-nu-latn' : 'en-GB';
  const at = d ? new Date(Date.UTC(d.y, d.m - 1, d.d)) : null;
  const back = d && today ? Math.round((Date.UTC(today.y, today.m - 1, today.d) - at) / 86400000) : null;
  const wd = at ? new Intl.DateTimeFormat(loc, { weekday: 'long', timeZone: 'UTC' }).format(at) : '';
  const name = !d ? S.dayUndated : dk === t ? S.dayToday : dk === y ? S.dayYesterday
    : back != null && back > 1 && back < 7 ? S.dayLast(wd) : wd;
  const small = d && dk !== t && dk !== y
    ? new Intl.DateTimeFormat(loc, { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(at) : null;
  const amt = dayAmount ? dayAmount(rows) : null;
  return (
    <div data-day-header role="heading" aria-level={3}
      style={{ position: 'sticky', top: -16, zIndex: 2, background: C.card, padding: '10px 16px 8px',
        borderTop: first ? 'none' : GLASS_DIVIDER, display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10 }}>
      <span style={{ fontSize: TYPE.label, fontWeight: 700, color: C.ink }}>
        {name}{small && <span style={{ fontWeight: 400, color: C.muted, marginInlineStart: 8, ...ISOLATE, ...NUMERALS }}>{small}</span>}
      </span>
      {amt && (
        <span style={{ fontSize: TYPE.label, fontWeight: 700, color: C.muted, ...LATIN, ...NUMERALS }}>{moneyRound(amt.sum)} {amt.unit}</span>
      )}
    </div>
  );
}

/** The empty dashed square a row wears while it waits for a category — the gap, drawn. */
function GapSign() {
  // GEOMETRY EXEMPTION (ruling 4): a 34px sign, its corner bounded by its size (as CategorySign).
  return <span aria-hidden data-gap-sign style={{ width: 34, height: 34, borderRadius: 10, border: `1.5px dashed ${C.conflictInk}`, flex: '0 0 auto' }} />;
}

function RowList({
  rows, settled, onEdit, open, setOpen, tabName, showDate, emptyTitle, emptyBody, phone = [],
  canEdit = false, onOpenEdit = null, edited = null,
  // The day ledger: headers where the day changes, each with that day's total (2026-10-18).
  dayHeaders = false, today = null, dayAmount = null,
}) {
  if (!rows.length && !phone.length) {
    return (
      <div style={{ textAlign: 'center', paddingTop: 60 }}>
        {emptyTitle && (
          <>
            {/* A picture sized as geometry (GLYPH), not a headline (theme.js). */}
            <div data-geometry="empty-state-illustration" style={{ fontSize: GLYPH.illustration }}>🌙</div>
            <div style={{ fontFamily: FONT_DISPLAY, fontSize: TYPE.section, fontWeight: 650, color: C.harborInk, marginTop: 8 }}>
              {emptyTitle}
            </div>
          </>
        )}
        <div style={{ color: C.muted, fontSize: TYPE.body, marginTop: 8 }}>{emptyBody}</div>
      </div>
    );
  }

  return (
    // `clip`, not `hidden`: it rounds the corners without becoming a scroll box, so the day headers can pin.
    <div style={{ ...glass('card'), overflow: 'clip' }}>
      {phone.map((r, i) => (
        // v4 P5: a row still on the phone — sand wash, a clock, and what will
        // happen to it. Not a button: there is no sheet row to open yet.
        // motion 4: a just-logged row (held for undo) lands at the top of the list
        <div key={r.id} data-on-phone className={r.held ? 'row-land' : undefined} style={{ minHeight: 68, padding: '10px 16px', display: 'grid', gridTemplateColumns: 'auto 1fr auto',
          alignItems: 'center', gap: 4, columnGap: 12, background: PHONE_ROW_BG, borderTop: i === 0 ? 'none' : GLASS_DIVIDER }}>
          {/* Same leading sign as the sheet rows below, so the list keeps one left edge. */}
          {needsCategory(r) ? <GapSign /> : <CategorySign category={r.category} />}
          <span style={{ display: 'grid', gap: 2, minWidth: 0 }}>
            <span style={{ fontSize: TYPE.body, fontWeight: 600, ...ISOLATE }}>{r.description}</span>
            <span style={{ fontSize: TYPE.caption, color: C.muted, display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
              <span style={ISOLATE}>{categoryLabel(r.category)}</span>
              <span aria-hidden>·</span>
              <span>{r.held ? S.cardSaving : S.willSendOnline}</span>
            </span>
          </span>
          <span style={{ fontFamily: FONT_DISPLAY, fontSize: TYPE.row, fontWeight: 650, color: C.ink, ...LATIN, ...NUMERALS }}>
            {money2(r.amount)}
            <span style={{ fontSize: unitSize(TYPE.row), fontFamily: FONT_UI, fontWeight: 500, color: C.muted, ...ROW_UNIT }}>{unitFor(r.currency)}</span>
          </span>
        </div>
      ))}
      {rows.map((rawRow, i) => {
        /**
         * The settle key carries the row's CONTENT, because a row here has no
         * sheet position — two purchases from the same shop on the same day for
         * the same amount really are indistinguishable, here and in his book.
         * This value is a KEY only; the edit payload never carries a rowHint.
         */
        const rawItem = { tab: rawRow._tab || tabName, rowHint: `${rawRow.date}|${rawRow.amount}`, match: rawRow };
        const key = `${cardKey(rawItem)}:${i}`;
        /**
         * U1 — a row the edit sheet already fixed renders the SERVER's re-read
         * snapshot in place of the stale fetch. The overlay is keyed by the
         * row's OLD content, so the next fetch — which delivers the row
         * already edited — simply stops matching it: self-retiring, and the
         * screen never shows a method the sheet no longer holds.
         */
        const row = (edited && edited[key]) || rawRow;
        const item = row === rawRow ? rawItem
          : { tab: rawRow._tab || tabName, rowHint: `${row.date}|${row.amount}`, match: row };
        const outcome = settled[cardKey(item)] || null;
        const isOpen = open === key;
        const inert = !needsHim(outcome);
        // A row still waiting for a category is the gap the Inbox exists for.
        // Here it is a door rather than a red mark (finding M6). The predicate
        // is shared because `❓` is a real value, not an empty cell — see
        // state/book.js for the version of this that shipped wrong.
        const gap = needsCategory(row);

        // THE DAY LEDGER (2026-10-18): a pinned day header wherever the day changes.
        const dk = dayHeaders ? dayKey(parseSheetDate(row && row.date)) : null;
        const prevDk = dayHeaders && i > 0 ? dayKey(parseSheetDate(rows[i - 1] && rows[i - 1].date)) : null;
        const header = dayHeaders && (i === 0 || dk !== prevDk) ? (
          <DayHeader dk={dk} rows={rows.filter((x) => dayKey(parseSheetDate(x && x.date)) === dk)} today={today} dayAmount={dayAmount} first={i === 0 && !phone.length} />
        ) : null;
        return (
          <Fragment key={key}>
          {header}
          <div
            data-at={i} data-rowkey={encodeURIComponent(key)}
            style={{
              // v4 P3: rows share ONE glass card, parted by a white highlight line.
              borderTop: i === 0 && !phone.length ? 'none' : GLASS_DIVIDER,
              opacity: inert ? 0.62 : 1, transition: 'opacity .2s ease',
            }}
          >
            <button
              onClick={() => setOpen(isOpen ? null : key)}
              aria-expanded={isOpen}
              style={{
                width: '100%', minHeight: 68, padding: '10px 16px', textAlign: 'start',
                background: 'transparent', display: 'grid', gap: 4, columnGap: 12,
                gridTemplateColumns: 'auto 1fr auto', alignItems: 'center',
              }}
            >
              {/* A small sign per category (Tarek, 2026-11-01): the eye finds «the supermarket
                  ones» before it reads. A row still waiting for a category gets an empty dashed
                  square in its terracotta — the gap, drawn (GapSign, below). */}
              {gap
                ? <GapSign />
                : <CategorySign category={row.category} />}
              <span style={{ display: 'grid', gap: 2, minWidth: 0 }}>
                {/* A10 (glass audit Tier 2): LATIN -> ISOLATE. HANDOFF:61 reserves direction:ltr for amounts, dates, the status bar and URLs. This is row.description — his own words, often Arabic, which is none of those and reaches this element in Arabic. LATIN's direction:ltr also silently defeated the dir="auto" on the same element. Same defect the file documents at Primitives.jsx:17 as «قهوة60».
                    UX pass 2026-08-30: `dir="auto"` REMOVED. ISOLATE keeps the glyphs
                    ordered (unicode-bidi:isolate), but `dir="auto"` re-flipped the
                    span's BASE direction to LTR for a Latin merchant name («Coffee»,
                    «Nile Star Market» — a large share of card rows). Measured: the
                    description then aligned to the row's LEFT (start=ltr) while its
                    own meta line stayed at the RIGHT — one row split across a ~290px
                    gutter, the amount collided with the drifting name («60Coffee»),
                    the very «قهوة60» hazard in the bilingual direction. Dropping the
                    attribute lets the span inherit the paragraph direction, so the
                    name sits at the row's start above its own category, in both
                    locales. */}
                <span style={{ fontSize: TYPE.body, fontWeight: 600, ...ISOLATE, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {row.description}
                </span>
                {/* v4 P3: plain «category · method», muted (no chip); an uncategorised
                    row says so in terracotta — its prompt still at the prose floor. */}
                <span style={{ fontSize: TYPE.caption, color: gap ? C.conflictInk : C.muted, display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                  {showDate && <span style={LATIN}>{row.date}</span>}
                  {showDate && <span aria-hidden>·</span>}
                  {gap
                    // The door's PROMPT is an action he must read, not meta —
                    // it stays at the prose floor even inside the caption row.
                    ? <span style={{ fontWeight: 700, fontSize: TYPE.label }}>{S.rowNeedsCategory}</span>
                    : <span style={ISOLATE}>{categoryLabel(row.category)}</span>}
                  <span aria-hidden>·</span>
                  <span style={gap ? { fontWeight: 700 } : undefined}>{row.method === 'Visa' ? S.metricVisa : S.metricCash}</span>
                  {/**
                    * HE NEVER CHOSE THIS ONE (finding A2, re-scoped).
                    *
                    * The server flags a row whose category the merchant memory
                    * would have picked — which is to say, one no human judgement
                    * stands behind. Since Phase 1 those have been filed silently
                    * on capture, so a merchant taught the wrong category once
                    * files wrongly forever and only a hand reconciliation finds
                    * it.
                    *
                    * Deliberately QUIET: a small mark, not a warning. It is the
                    * overwhelmingly common case — most of his card spending is
                    * merchants Memory knows — and the row is already tappable to
                    * change. Anything louder would turn the app working well
                    * into a screen full of alerts.
                    */}
                  {row.auto && !gap && (
                    // «auto» is ruling 2's first named caption case.
                    <span style={{ color: C.muted, fontSize: TYPE.caption }} title={S.rowAutoTitle}>
                      {S.rowAuto}
                    </span>
                  )}
                </span>
              </span>
              {/* An unpriced row renders —, never 0: a figure he never wrote. */}
              <span style={{ fontFamily: FONT_DISPLAY, fontSize: TYPE.row, fontWeight: 650, color: C.ink, ...LATIN, ...NUMERALS }}>
                {row.amount == null ? '—' : money2(row.amount)}
                {/* The currency is a UNIT beside a value, not an annotation —
                    it is the only place saying EUR, so ruling 5's floor
                    (unitSize) governs it, and it is non-serif (A4). */}
                {/* EVERY amount with its unit (v4 hard requirement) — «ج.م» too, not only foreign. */}
                {row.amount != null
                  ? <span style={{ fontSize: unitSize(TYPE.row), fontFamily: FONT_UI, fontWeight: 500, color: C.muted, ...ROW_UNIT }}>{unitFor(row.currency || HOME_CURRENCY)}</span> : null}
              </span>
            </button>

            {isOpen && (
              <div style={{ padding: '0 14px 14px' }}>
                <OutcomeNote outcome={outcome} />
                <CategoryActions guess={null} outcome={outcome} onPick={(category) => onEdit(item, category)} />
                {/**
                  * U1 — the edit DOOR (the Owner's VR case: a booked row whose
                  * method is wrong, and until now no way in). It opens the B4
                  * edit sheet for the row's OTHER fields; category stays the
                  * picker's above — two doors to that one cell is the
                  * two-normalisers hazard. Gated fail-closed on the server
                  * advertising `edit_entry` (§3.7).
                  */}
                {canEdit && onOpenEdit && (
                  <button
                    onClick={() => onOpenEdit(item, key)}
                    style={{
                      ...glass('chip'), width: '100%', minHeight: TAP, marginTop: 10, borderRadius: RADIUS.row,
                      color: C.harborInk, fontSize: TYPE.label, fontWeight: 700,
                    }}
                  >
                    {S.editOpen}
                  </button>
                )}
              </div>
            )}
          </div>
          </Fragment>
        );
      })}
    </div>
  );
}
