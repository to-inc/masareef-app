import { cairoParts } from '../lib/dates.js';
/**
 * The single seam between the app and the backend.
 *
 * Everything routes through here so that the transport — which leans on an Apps
 * Script redirect/CORS quirk outside our control — is one contained module if it
 * ever has to change.
 */
import {
  mockFetchSummary, mockReceiptExtract, mockEntries, mockVoice, mockBatchConfirm,
  mockEditEntry, mockRemoveEntry, MOCK_EXTRA_ACTIONS,
} from './mock.js';
import * as live from './endpoints.js';
import { call } from './client.js';

// Vite statically replaces this. Anything other than an explicit 'false' keeps
// the mock on, so a misconfigured build can never quietly reach his real sheet.
import { SERVER_ACTIONS } from '../state/capabilities.js';
import { CURRENCIES as SERVER_CURRENCIES } from '../state/travel.js';

/**
 * The mock answers the SERVER's real verb list — including what it does not
 * know. Modelling no list at all is how a dead control passed 2,412 assertions.
 *
 * PLUS the deployed-parity amendment (U1, 2026-08-27): the serving 1463
 * dispatches and advertises `edit_entry`, and `SERVER_ACTIONS` — another
 * leaf's file this wave — still reads «the nine plus voice». A mock that
 * withholds a verb the real server answers models the service as LESS capable
 * than it is (the V17 class, the travel-currencies hole). The amendment list
 * lives with the flags it depends on in mock.js; the filter makes the day
 * SERVER_ACTIONS itself learns the verb a no-op, not a double.
 */
export const MOCK_ACTIONS = SERVER_ACTIONS.concat(
  MOCK_EXTRA_ACTIONS.filter((a) => SERVER_ACTIONS.indexOf(a) === -1),
);

export const USING_MOCK = import.meta.env.VITE_USE_MOCK !== 'false';

export const fetchSummary = () => (USING_MOCK ? mockFetchSummary() : live.summary());

export const fetchEntries = (ref) => (USING_MOCK ? mockEntries(ref) : live.entries(ref));

// MOCK PARITY: the server resolves `tab` by its 3-letter name and refuses
// anything else; a mock that accepted any tab hid the «September» edit bug.
const MOCK_TABS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
// Mock parity: the real server checks the category it is told the row holds
// (optimistic concurrency). The mock remembers what it filed each row as, and
// refuses a second write that claims anything else — so a re-file that forgets
// the current category fails HERE, not first in his hand.
const MOCK_FILED = new Map();
export const fixCategory = (args) => {
  if (!USING_MOCK) return live.fixCategory(args);
  if (MOCK_TABS.indexOf(String((args && args.tab) || '').trim()) === -1) return Promise.resolve({ ok: false, v: 1, error: 'row_not_found' });
  const k = `${args.tab}|${args.rowHint}`;
  const was = MOCK_FILED.get(k);
  if (was !== undefined && (args.match && args.match.category) !== was) {
    return Promise.resolve({ ok: false, v: 1, error: 'row_changed', current: { ...(args.match || {}), category: was } });
  }
  MOCK_FILED.set(k, args.newCategory);
  return Promise.resolve({ ok: true, v: 1, learned: false, ...(args && args.applySimilar ? { alsoFixed: 0, alsoRows: [] } : null) });
};

// Mock parity: offline, the real POST's fetch throws — so the mock throws too
// (the outbox's «waiting for the network» path must be reachable in mock).
export const postManual = (args) =>
  USING_MOCK
    ? (typeof navigator !== 'undefined' && navigator.onLine === false
      ? Promise.reject(new TypeError('Failed to fetch')) : Promise.resolve({ ok: true, v: 1 }))
    : live.manual(args);

export const ping = () => (USING_MOCK
  ? Promise.resolve({
    ok: true,
    v: 1,
    // Parity (2026-10-25): handlePing_ answers today's civil date; «Check the app» compares it.
    today: cairoParts(),
    /**
     * BOTH advertisements, because the serving backend publishes both
     * (`buildIdentity_`: `actions: KNOWN_ACTIONS.slice()`,
     * `currencies: MANUAL_CURRENCIES.slice()`).
     *
     * `currencies` was missing and travel mode was therefore INVISIBLE under
     * mock while working against a publishing server — the mock modelling the
     * service as LESS capable than it is. Same law as the voice defect, opposite
     * direction, and the cost is that no test could exercise the travel UI at
     * all while the mock withheld the capability it needs.
     */
    build: {
      id: 'mock',
      assertions: 0,
      actions: MOCK_ACTIONS.slice(),
      currencies: SERVER_CURRENCIES.slice(),
      complete: true,
    },
  })
  : live.ping());

/**
 * DICTATION. The mock models the SERVICE — including its refusals (`no_text`,
 * `no_amount`, `skipped:'duplicate'`), and is never more permissive than the
 * server's own parse. A mock with no handler at all is how a dead control
 * passed 2,412 assertions; see `mockVoice` for the full note.
 */
export const postVoice = (args) => (USING_MOCK ? mockVoice(args) : live.voice(args));


export const receiptExtract = (args) =>
  USING_MOCK ? mockReceiptExtract(args) : live.receiptExtract(args);

export const receiptConfirm = (args) =>
  USING_MOCK ? Promise.resolve({ ok: true, v: 1 }) : live.receiptConfirm(args);

/**
 * BATCH CONFIRM. The mock answers PER ROW, including the refusals — a flat
 * `{ok:true}` here would certify a settle screen that has never rendered a
 * `book_duplicate` or an `error` beside a row.
 *
 * This is the fourth time mock parity has been the thing that mattered (the CORS
 * mock accepting what Google refuses · prev-year data the server does not send ·
 * no `voice` handler at all, which let a dead button pass 2,412 assertions). The
 * rule that came out of those: a mock's DEFAULT must match the real service's
 * default, and it may never model the service as more capable — or more
 * uniformly successful — than it is.
 */
export const batchConfirm = (args) =>
  USING_MOCK ? mockBatchConfirm(args) : live.batchConfirm(args);

/**
 * EDIT A BOOKED ROW (06 §3.7) and RESOLVE A DUPLICATE PAIR (06 §3.9).
 *
 * These two live HERE rather than in endpoints.js only because this wave's
 * edit-and-duplicates leaf owns this file and not that one — the discipline is
 * endpoints.js's own, unchanged: named fields destructured and reassembled, so
 * nothing extra can ride onto the wire (the whitelist that once kept an
 * AbortSignal out of a body). Folding them into endpoints.js is a mechanical
 * follow-up for whoever owns it next.
 *
 * `edit_entry`: a Book row's identity is tab + match ONLY — §2.4 hands the
 * client no sheet position (and no sourceHash exists in §3.7 at all), so the
 * body carries no `rowHint` KEY unless a caller genuinely holds a
 * server-authored one (a pending[] row would). Absence, not undefined —
 * fixPayload's law at the second edit door.
 *
 * `remove_entry`: the pending row's OWN identity, echoed — tab and rowHint are
 * server-authored on `pending[]`, and `match` is the optimistic-concurrency
 * claim. NOT deployed: under the mock this answers `unknown_action` exactly as
 * the serving backend would, and the client renders that honestly.
 */
export const editEntry = (args) => {
  if (USING_MOCK) return mockEditEntry(args);
  const { tab, rowHint, match, edits } = args || {};
  const body = { action: 'edit_entry', tab, match, edits };
  if (rowHint !== undefined) body.rowHint = rowHint;
  return call(body, 'write');
};

/**
 * G9 «⚑ Send debug log». The photo never travels: the server files its OWN
 * trace for `clientHash`. Not in the mock's verb list, so under the mock the
 * button is gated off and this answers the deployed doPost's exact sentence.
 */
export const sendDebugLog = ({ jobId, clientHash, reason, clientId }) =>
  (USING_MOCK ? Promise.resolve({ ok: false, v: 1, error: 'unknown_action' })
    : call({ action: 'debuglog', jobId, clientHash, reason, clientId }, 'write'));

/**
 * «Keep this» saved to the sheet's Kept tab, and read back (2026-10-11). Not in
 * the mock's verb list — under the mock both answer the deployed doPost's
 * `unknown_action`, so the kept list stays on the phone there.
 */
export const keepLookalike = ({ signature }) =>
  (USING_MOCK ? Promise.resolve({ ok: false, v: 1, error: 'unknown_action' })
    : call({ action: 'keep_lookalike', signature }, 'write'));
export const keptList = () =>
  (USING_MOCK ? Promise.resolve({ ok: false, v: 1, error: 'unknown_action' })
    : call({ action: 'kept_list' }, 'read'));

/** A screenshot from Settings → «<archive>/Debug screenshots» on his Drive (2026-10-13). */
export const debugShot = ({ image, mediaType, clientId, batch, index }) =>
  (USING_MOCK ? Promise.resolve({ ok: false, v: 1, error: 'unknown_action' })
    : call({ action: 'debug_shot', image, mediaType, clientId, batch, index }, 'write'));
/** His words for one send — «<day> <batch> note.txt» beside its photos. */
export const debugNote = ({ note, batch }) =>
  (USING_MOCK ? Promise.resolve({ ok: false, v: 1, error: 'unknown_action' })
    : call({ action: 'debug_note', note, batch }, 'write'));

/** «قول رأيك» — one voice recording → «<archive>/Debug screenshots» for the daily fix task (2026-11-27). */
export const voiceNote = ({ audio, mediaType, batch }) =>
  (USING_MOCK ? Promise.resolve({ ok: false, v: 1, error: 'unknown_action' })
    : call({ action: 'voice_note', audio, mediaType, batch }, 'write'));

/** The app's usage diary for the day — «Usage logs» on his Drive (2026-10-18). */
export const usageLog = ({ events, device, batch }) =>
  (USING_MOCK ? Promise.resolve({ ok: false, v: 1, error: 'unknown_action' })
    : call({ action: 'usage_log', events, device, batch }, 'write'));

/**
 * Photos shared through the «Masareef» Shortcut and parked on the server
 * (2026-11-01). Not in the mock's verb list: under the mock they answer the
 * deployed doPost's `unknown_action`, and the pick-up is gated off by `held_list`.
 */
export const heldList = () =>
  (USING_MOCK ? Promise.resolve({ ok: false, v: 1, error: 'unknown_action' })
    : call({ action: 'held_list' }, 'read'));
export const heldGet = ({ name }) =>
  (USING_MOCK ? Promise.resolve({ ok: false, v: 1, error: 'unknown_action' })
    : call({ action: 'held_get', name }, 'read'));
export const heldDone = ({ name }) =>
  (USING_MOCK ? Promise.resolve({ ok: false, v: 1, error: 'unknown_action' })
    : call({ action: 'held_done', name }, 'write'));

export const removeEntry = ({ tab, rowHint, match }) =>
  (USING_MOCK ? mockRemoveEntry({ tab, rowHint, match })
    : call({ action: 'remove_entry', tab, rowHint, match }, 'write'));
