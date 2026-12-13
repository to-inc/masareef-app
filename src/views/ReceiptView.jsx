import { useState, useRef, useEffect } from 'react';
import { C, METHOD, FONT_DISPLAY, NUMERALS, TAP, RADIUS, TYPE, GLYPH, glass, GRADIENT, STATE_BOX, SELECTED_TINT, SHEET } from '../theme.js';
import { S, categoryLabel, unitFor } from '../i18n/strings.js';
import { shortCategories } from '../state/catOrder.js';
import { money, money2, normalizeDigits } from '../lib/format.js';
import { newClientId, cairoClock, isoToDmy } from '../lib/dates.js';
import { prepareReceipt, prepareDocument, fileSnapDate, ReceiptImageError } from '../lib/receipt-image.js';
import { thumbUrl, revokeThumb } from '../lib/jobThumb.js';
import { receiptExtract, receiptConfirm } from '../api/index.js';
import * as queue from '../state/receiptQueue.js';
import { runner, onJobsChange, jobsChanged, retryNow, rereadNow, removeJob } from '../state/receiptRunner.js';
import { isActionable, cappedCount, effectiveStage, jobMerchant } from '../state/receiptStages.js';
import { isMethod, DEFAULT_METHOD } from '../state/entryPayload.js';
import { debugOn } from '../state/settings.js';
import { supportsAction, loadBuild } from '../state/capabilities.js';
import { startMethod, predOf } from '../state/predict.js';
import { dupState, bookFrom, undatedHint, isBlocked, confirmOutcome } from '../state/receiptDup.js';
import { ISOLATE, SectionLabel, LATIN, Sheet, DateField, ReadProgress, CameraIcon } from '../components/Primitives.jsx';
import PhotoPeek from '../components/PhotoPeek.jsx';
import CategorySign from '../components/CategorySign.jsx';
import CategoryShelves from '../components/CategoryShelves.jsx';
import { describe, MEAL, MEETING } from '../state/people.js';
import PhotoActions from '../components/PhotoActions.jsx';
import { RemovedRow, usePhotoUndo } from '../components/UndoInPlace.jsx';
import { withGhost } from '../state/photoUndo.js';
import ActionStrip from '../components/ActionStrip.jsx';
import { expectedReadMs } from '../state/readTimes.js';

/**
 * Two-phase receipt capture (contract §3.3–§3.4).
 *
 * The rule that shapes every state below: **nothing unconfirmed is ever
 * written.** Phase 1 reads the photo and writes nothing at all; phase 2 appends
 * exactly one row, and only from values Dad has looked at. The model never picks
 * the category — that comes from his own Memory tab or from his tap.
 *
 * States: idle → working (S1) → review (S2 confident / S3 uncertain)
 *                             → notReceipt (S4) → queued (S5, offline).
 */
// A date he can save: d/M/yyyy, real calendar day, digits normalised.
const DMY_OK = (v) => {
  const m = /^\s*(\d{1,2})\s*\/\s*(\d{1,2})\s*\/\s*(\d{4})\s*$/.exec(normalizeDigits(String(v || '')));
  if (!m) return false;
  const d = +m[1], mo = +m[2], y = +m[3];
  const t = new Date(Date.UTC(y, mo - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d;
};
const ISO_TO_DMY = isoToDmy; // shared with the batch review (lib/dates.js)


const ERROR_TEXT = {
  'image_too_large': S.receiptTooLarge,
  'daily-limit': S.receiptNoQuota,
  'ocr_not_configured': S.receiptNotConfigured,
  'vision_failed': S.receiptFailed,
};

export default function ReceiptView({
  onSaved, onManual, onBatch, onDebugLog,
  /** SSR seam (house pattern): open straight onto a review card — no camera under SSR. */
  initialReview = null,
  bookCurrency = 'EGP',   // an unread currency is the BOOK's unit, and he can flip it (audit 2026-10-10)
  /**
   * ONE TAP FROM THE ENTRY SHEET (Tarek, 2026-10-10: «as soon as I send the photo
   * of the receipt, it starts reading it right away»). A photo or file chosen on
   * the New sheet arrives here: it is read at once, and the check card opens by
   * itself when the read is done — no «take photo» screen, no «Ready — check it»
   * tap. Photos taken from THIS screen keep the queue-and-shoot-the-next flow.
   */
  initialFile = null,
  /** A finished job opened from To review's photos bar: its card opens by itself. */
  openJobId = null,
}) {
  const [stage, setStage] = useState(initialReview ? 'review' : 'idle');
  const [slow, setSlow] = useState(false);
  // When the «Reading…» screen began — the bar's start until the worker stamps `readingAt`.
  const workingSince = useRef(Date.now());
  const [errorMsg, setErrorMsg] = useState('');
  const [pendingCount, setPendingCount] = useState(0);
  const [jobs, setJobs] = useState([]);
  const [reviewingId, setReviewingId] = useState(initialReview ? (initialReview.jobId ?? null) : null);

  const [shot, setShot] = useState(null);          // { base64, clientHash, snapDate }
  const [extraction, setExtraction] = useState(initialReview ? initialReview.extraction : null);
  const [dup, setDup] = useState(initialReview && initialReview.res ? dupState(initialReview.res) : { sms: false, photo: false, book: null });
  const [dupUndated, setDupUndated] = useState(false);
  const [overrideDup, setOverrideDup] = useState(false);

  const [amount, setAmount] = useState(initialReview ? String(initialReview.extraction.amount ?? '') : '');
  const [merchant, setMerchant] = useState('');
  const [dateStr, setDateStr] = useState(initialReview ? (initialReview.dateStr || '') : '');
  // E-015: the SSR seam may carry the server's answer (`initialReview.res`).
  const [pred, setPred] = useState(initialReview ? predOf(initialReview.res) : null);
  const [curPick, setCurPick] = useState(null);
  const [method, setMethod] = useState(initialReview && initialReview.res ? startMethod(initialReview.res) : 'Cash');
  const [category, setCategory] = useState(initialReview ? (initialReview.category || null) : null);
  const [showAllCats, setShowAllCats] = useState(false);
  const [saving, setSaving] = useState(false);
  // Who a meal or meeting was with (state/people.js): written into the description.
  const [treat, setTreat] = useState(false);
  const [people, setPeople] = useState({ treated: '', meetWith: '', meetFor: '' });

  const fileRef = useRef(null);
  const slowTimer = useRef(null);
  const libraryRef = useRef(null);

  const refreshQueueCount = () => queue.count().then(setPendingCount);
  const refreshJobs = () => queue.all().then((list) => { setJobs(list); setPendingCount(list.length); });

  /**
   * ONE worker for the whole APP now (state/receiptRunner.js, 2026-10-10): a
   * second worker would be a second thing in flight, and «one extraction at a
   * time» is a promise about the vision budget and a truthful list. It used to
   * be this view's own, so leaving the screen stopped the reading.
   */
  const workerRef = useRef(runner());
  useEffect(() => onJobsChange(() => { refreshJobs(); }), []);

  useEffect(() => { refreshJobs().then(() => workerRef.current.pump()); }, []);
  useEffect(() => () => clearTimeout(slowTimer.current), []);

  const reset = () => {
    setStage('idle'); setSlow(false); setErrorMsg(''); setAutoOpenId(null);
    setShot(null); setExtraction(null); setDup({ sms: false, photo: false, book: null });
    setDupUndated(false);
    setOverrideDup(false); setAmount(''); setMerchant(''); setDateStr('');
    setMethod(DEFAULT_METHOD); setPred(null); setCategory(null); setShowAllCats(false); setCurPick(null);
    setTreat(false); setPeople({ treated: '', meetWith: '', meetFor: '' });
    if (fileRef.current) fileRef.current.value = '';
  };

  const applyExtraction = (res, snapDate, clientHash) => {
    const e = res.extraction;
    setExtraction(e); setCurPick(null);   // each receipt starts at the book's unit
    setDup(dupState(res));
    setDupUndated(undatedHint(res));
    setAmount(e.amount == null ? '' : String(e.amount));
    setMerchant(e.merchant_display || e.merchant_latin || '');
    /**
     * E-012 — THE PRINTED DATE, OR NOTHING. This used to fall back to
     * `snapDate`, which is the moment he pressed the camera button, not the
     * day of the purchase. Photographing a stack of older receipts in one
     * sitting therefore dated every one of them TODAY (30/9/2026: 11 rows, 7
     * of them doubles of rows already in his book). An unread date now stays
     * EMPTY, the field opens for him, and the card will not save until the
     * receipt's own date is in it.
     */
    setDateStr(ISO_TO_DMY(e.date) || '');
    /**
     * THE METHOD DEFAULT COMES FROM THE SERVER (D19).
     *
     * A till receipt still defaults to Cash — the SMS automation already logs
     * every card purchase, so defaulting to Visa would double-count. A PAYMENT
     * SLIP is bank-account money and defaults to Visa. Which column a document
     * belongs in is a statement about HIS ledger, so `CONFIG.SLIP_METHOD`
     * decides it server-side and the client is told, exactly as it is told a tab
     * name rather than constructing one.
     *
     * Validated through the same vocabulary the manual entry uses: an
     * unrecognised value — a LABEL, a stale server, a missing field — degrades
     * to Cash rather than being held, so the app can never post a method the
     * sheet would read as something else.
     */
    // E-015: the PREDICTED method first (card evidence on the receipt, then his
    // habit at this merchant) — D19's default only when nothing better is known.
    setMethod(startMethod(res));
    setPred(predOf(res));
    setCategory(res.category || null);
    setShowAllCats(!res.category);
    /**
     * ⚠️ `doc_type` IS ASKED FIRST, AND `is_receipt` IS NOT THE QUESTION.
     *
     * 06 §3.5: a transaction LIST answers `is_receipt: false` DELIBERATELY, so
     * that a client which predates D20 lands on its not-a-receipt branch rather
     * than misbehaving — the degradation target was "no regression", not "no
     * capability". The contract's instruction to clients that DO know about
     * lists is explicit: *test `doc_type === 'transaction_list'` FIRST.*
     *
     * This line used to read `e.is_receipt ? 'review' : 'notReceipt'` and never
     * looked at `doc_type` at all. The cost was not theoretical: three real bank
     * screenshots were refused on the phone as «Not a receipt» with their rows
     * already extracted and the vision call already paid for, and the only
     * control on that screen re-opened the same verdict. The rows existed; the
     * screen had no door.
     */
    if (e.doc_type === 'transaction_list' && Array.isArray(e.entries) && e.entries.length) {
      setStage('batch');
      if (onBatch) {
        onBatch({
          sourceHash: clientHash,
          // INSIDE the extraction — Code.gs nests the rows; only the count is
          // top-level. res.entries was the mock's invention, not the server's.
          entries: e.entries,
          entriesTotal: res.entriesTotal != null ? res.entriesTotal : e.entries.length,
          /**
           * The server's per-list method ruling (D19 via CONFIG.SLIP_METHOD —
           * "sent so a client never has to know that a card list is card
           * money"). Carried on the job because the wire builder needs it: a
           * confirm row with no `method` is normalised to CASH server-side,
           * which would file his card statement into the wrong column.
           */
          defaultMethod: isMethod(res.defaultMethod) ? res.defaultMethod : DEFAULT_METHOD,
        });
      }
      return;
    }
    setStage(e.is_receipt ? 'review' : 'notReceipt');
  };

  const [autoOpenId, setAutoOpenId] = useState(openJobId);
  const onFile = (ev) => takeFile(ev.target.files?.[0], false);
  const takeFile = async (file, autoOpen) => {
    if (!file) return;

    setStage('working');
    workingSince.current = Date.now();
    setSlow(false);
    clearTimeout(slowTimer.current);
    // Escape hatch at 20 s, well inside the 45 s transport timeout — he should
    // never feel trapped watching a spinner.
    slowTimer.current = setTimeout(() => setSlow(true), 20000);

    let prepared;
    try {
      prepared = file.type === 'application/pdf' ? await prepareDocument(file) : await prepareReceipt(file);
    } catch (err) {
      clearTimeout(slowTimer.current);
      setErrorMsg(err instanceof ReceiptImageError && err.code === 'too-large'
        ? S.receiptTooLarge : S.receiptFailed);
      setStage('error');
      return;
    }

    const snapDate = fileSnapDate(file);
    clearTimeout(slowTimer.current);

    /**
     * ENQUEUE, ALWAYS (WS4-Q). Previously this awaited the extraction inline and
     * he sat watching a spinner before he could photograph the next receipt.
     * Now the photo is handed to the queue and he is returned to the camera
     * immediately; the worker reads them one at a time behind him.
     *
     * Queueing was already here — as the OFFLINE fallback in a catch block. All
     * that changed is that it became the normal path, which is why there is no
     * second queue: the machinery was already correct, it was just only reachable
     * by failing.
     */
    const ok = await queue.enqueue({
      id: prepared.clientHash, base64: prepared.base64,
      clientHash: prepared.clientHash, snapDate, ...(prepared.mediaType ? { mediaType: prepared.mediaType } : {}),
    });
    if (!ok) {
      // Storage refused it. Say so — a photo he believes is saved and is not is
      // the one unrecoverable outcome, since the receipt is already in the bin.
      setErrorMsg(S.receiptFailed);
      setStage('error');
      return;
    }
    if (autoOpen) {
      // Stay on «Reading the receipt…» (with its 20 s way out) until this job is read.
      setAutoOpenId(prepared.clientHash);
      slowTimer.current = setTimeout(() => setSlow(true), 20000);
    }
    await refreshJobs(); jobsChanged();
    if (!autoOpen) setStage('idle');
    workerRef.current.pump();
  };

  useEffect(() => {
    if (!initialFile) return;
    if (!Array.isArray(initialFile)) { takeFile(initialFile, true); return; }
    // Several photos: each joins the queue; the list (and To review's bar) shows them.
    (async () => { for (const f of initialFile) await takeFile(f, false); })();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!autoOpenId) return;
    const job = jobs.find((j) => j.id === autoOpenId);
    const st = job ? effectiveStage(job) : null;
    if (!job || st === 'queued' || st === 'reading') return;
    clearTimeout(slowTimer.current); setSlow(false);
    setAutoOpenId(null);
    if (st === 'ready') review(job);
    else setStage('idle');   // not a receipt / failed: the job card below says so
  }, [jobs, autoOpenId]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Open a finished job's confirm card. Nothing is written until he taps أكّد. */
  const review = (job) => {
    if (!job?.extraction) return;
    setShot({ base64: job.base64, clientHash: job.clientHash, snapDate: job.snapDate, mediaType: job.mediaType });
    setReviewingId(job.id);
    applyExtraction(job.extraction, job.snapDate, job.clientHash);
  };

  const retry = async (job) => {
    await retryNow(job, { w: workerRef.current });
    await refreshJobs();
  };
  const reread = async (job) => {
    await rereadNow(job, { w: workerRef.current });
    await refreshJobs();
  };

  /**
   * CANCEL — on every stage, as a BUTTON (R-receipts 3).
   *
   * A button and not a swipe: a swipe is an accelerator for people who already
   * know it is there, and the senior-first rule (CLAUDE.md #5) is that the
   * action must be visible. Nothing here is a swipe target.
   *
   * Order matters. Abort FIRST, delete SECOND: the worker marks the job
   * cancelled inside `cancel()` before the abort can settle its await, so the
   * outcome is dropped rather than written back onto a row we are about to
   * remove. Deleting first would leave a window where the extraction lands, the
   * update finds nothing, and the job silently reappears or does not — a race
   * whose two outcomes look identical from the outside.
   *
   * CANCEL IS NOT UNDO. If a row was already written it stays written; nothing
   * here touches his sheet, because extraction never does (§3.3). What cancel
   * removes is a photo waiting to be read.
   */
  const cancelJob = async (job) => {
    // removeJob aborts first, then deletes, and tells the shell (which offers «Undo»).
    await removeJob(job, { w: workerRef.current });
    // If he cancelled the card he currently has open, close it too — leaving a
    // confirm card on screen for a job that no longer exists is the same class
    // of lie as the zombie it replaces.
    if (reviewingId === job.id) { setReviewingId(null); reset(); }
    await refreshJobs(); jobsChanged();
    workerRef.current.pump();
  };

  /**
   * SETTLE A VERDICT (R-receipts 4 + 5).
   *
   * He has now READ "this is not a receipt", so it has stopped being something
   * that needs him — and every exit from that screen settles it, including
   * "photograph again". An exit that left the job actionable would put the row
   * straight back in the list saying it wants attention, which is precisely the
   * immortal card this replaces.
   *
   * The photo is KEPT, at stage `dismissed`, rather than deleted: a not-a-receipt
   * can never become a sheet row, so nothing about keeping it risks a double
   * write, and the picture is still his to look at or remove deliberately.
   */
  const settleVerdict = async () => {
    const id = reviewingId;
    if (id) {
      await queue.update(id, { stage: 'dismissed', error: null, retryable: false });
      setReviewingId(null);
      await refreshJobs(); jobsChanged();
    }
  };

  const unread = !extraction?.currency || extraction.currency === 'UNKNOWN';
  const currencyOf = () => (unread ? (curPick || bookCurrency) : extraction.currency);

  const save = async () => {
    const amt = Number(normalizeDigits(amount));
    if (!isFinite(amt) || amt <= 0 || !category || saving) return;

    setSaving(true);
    const payload = {
      clientHash: shot?.clientHash,
      clientId: newClientId(),
      amount: amt,
      currency: currencyOf(),
      method,
      category,
      description: describe(merchant, category, treat ? people : { ...people, treated: '' }),
      merchantLatin: extraction?.merchant_latin || '',
      dateStr,
    };
    // Only ever sent when he has actually acknowledged a flag. Sending it by
    // default would turn the server's gate into decoration.
    if (overrideDup) payload.dupAck = true;
    try {
      const res = await receiptConfirm(payload);
      const outcome = confirmOutcome(res);
      /**
       * BLOCKED IS NOT SAVED, and `res.ok` cannot tell them apart.
       *
       * The authoritative book check runs at CONFIRM, so the server can refuse a
       * write the extract-time hint thought was clean — an SMS landing in
       * between is exactly the race D18a describes. That answer is
       * `{ok:true, skipped:"book_duplicate"}`: truthy, successful, and NO ROW
       * WRITTEN. Treated as success it would close the card, delete the job from
       * the queue, and lose the expense in silence.
       *
       * So the card STAYS, now carrying the row his book already holds, and the
       * override becomes his one deliberate tap.
       */
      if (outcome === 'blocked') {
        setDup((d) => ({ ...d, book: bookFrom(res) }));
        setDupUndated(undatedHint(res));
        setOverrideDup(false);
        setSaving(false);
        return;
      }
      if (outcome === 'written') {
        const doneId = reviewingId || shot?.clientHash;
        if (doneId) queue.remove(doneId).then(jobsChanged);
        setReviewingId(null);
        onSaved?.(S.saved);
        reset();
      } else if (res && res.error === 'bad_date') {
        // E-012: the server refused the date (not this book's year, or no tab
        // for that month) instead of writing today. The card STAYS, the date
        // empties, and the field asks for the receipt's own day.
        setDateStr('');
      } else {
        setErrorMsg(S.genericError);
        setStage('error');
      }
    } catch {
      // The row still needs writing — hand it to the outbox, which is age-gated
      // and clientId-idempotent exactly like a cash entry.
      onSaved?.(S.queued, payload);
      // Audit 2026-10-10: the job leaves the list exactly as on success — left
      // as «Ready — review» it invited a second confirm, a double write.
      const doneId = reviewingId || shot?.clientHash;
      if (doneId) queue.remove(doneId).then(jobsChanged);
      setReviewingId(null);
      reset();
    } finally {
      setSaving(false);
    }
  };

  // ——————————————————————————————— render
  if (stage === 'working') {
    return (
      <Centered>
        <div style={{ fontSize: GLYPH.illustration }}>🧾</div>
        <div style={{ fontFamily: FONT_DISPLAY, fontSize: 21, fontWeight: 650, color: C.harborInk, marginTop: 10 }}>
          {S.receiptReading}
        </div>
        {/* «We need a progress bar» (debug send 2026-10-14): from the moment he chose the
            photo (preparing and waiting count — that is the wait he feels), toward the
            usual time. Never measured from a later start, so it never runs backwards. */}
        <div style={{ width: 240, maxWidth: '80%', marginTop: 16 }}>
          <ReadProgress startedAt={workingSince.current} expectedMs={expectedReadMs()} label={S.receiptReading} />
        </div>
        {slow && (
          <>
            <p style={{ color: C.muted, fontSize: 15, marginTop: 10, lineHeight: 1.6, maxWidth: 290 }}>
              {S.receiptSlow}
            </p>
            <button className="bigbtn" onClick={() => { reset(); onManual?.(); }} style={ghostBtn}>
              {S.receiptEnterManually}
            </button>
          </>
        )}
      </Centered>
    );
  }

  if (stage === 'notReceipt') {
    /**
     * THE VERDICT SCREEN — and it now has a way out (R-receipts 4).
     *
     * "I can't even go back." It offered exactly one button, «صوّر تاني», which
     * dropped him back at the camera with the job still sitting in the list
     * claiming to be «جاهز — راجعه» forever.
     *
     * BOTH exits settle it, and that is the whole fix rather than a nicety: a
     * verdict he has read is not a verdict that is still waiting for him. The
     * one thing neither exit does is delete his photo — that stays his to
     * remove, from the list, deliberately.
     */
    return (
      <Centered>
        <div style={{ fontSize: GLYPH.illustration }}>🤔</div>
        <div style={{ fontFamily: FONT_DISPLAY, fontSize: 21, fontWeight: 650, color: C.harborInk, marginTop: 10 }}>
          {S.receiptNotReceipt}
        </div>
        <p style={{ color: C.muted, fontSize: TYPE.body, marginTop: 8, lineHeight: 1.6, maxWidth: 290 }}>
          {/**
            * THE REASON, WHEN THE SERVER GAVE ONE (06 §6, `not_expense_reason`).
            *
            * The field was added in August precisely because a refusal without a
            * reason is useless to the person holding the phone: two perfectly
            * legible screenshots were refused CORRECTLY and the app could only
            * say "try again in better light, or enter it yourself" — advice that
            * fitted neither. It has been on the wire since and this screen has
            * never read it.
            *
            * Falls back to the generic body when absent, which is every older
            * server and every reason the enum does not name.
            */}
          {S.notExpenseReason(extraction && extraction.not_expense_reason)
            || S.receiptNotReceiptBody}
        </p>
        <button
          className="bigbtn"
          onClick={() => { settleVerdict().then(reset); }}
          style={primaryBtn}
        >
          {S.receiptVerdictClose}
        </button>
        <button
          className="catchip"
          onClick={() => { settleVerdict().then(reset); }}
          style={ghostBtn}
        >
          {S.receiptRetake}
        </button>
      </Centered>
    );
  }

  if (stage === 'queued') {
    return (
      <Centered>
        <div style={{ fontSize: GLYPH.illustration }}>📥</div>
        <div style={{ fontFamily: FONT_DISPLAY, fontSize: 21, fontWeight: 650, color: C.harborInk, marginTop: 10 }}>
          {S.receiptQueuedTitle}
        </div>
        <p style={{ color: C.muted, fontSize: TYPE.body, marginTop: 8, lineHeight: 1.6, maxWidth: 290 }}>
          {S.receiptQueuedBody}
        </p>
        <button className="bigbtn" onClick={reset} style={primaryBtn}>{S.receiptRetake}</button>
      </Centered>
    );
  }

  if (stage === 'error') {
    return (
      <Centered>
        <div style={{ fontSize: GLYPH.illustration }}>🌿</div>
        <p style={{ color: C.ink, fontSize: 16.5, marginTop: 12, lineHeight: 1.6, maxWidth: 300 }}>
          {errorMsg || S.receiptFailed}
        </p>
        <button className="bigbtn" onClick={reset} style={primaryBtn}>{S.receiptRetake}</button>
        <button className="catchip" onClick={() => { reset(); onManual?.(); }} style={ghostBtn}>
          {S.receiptEnterManually}
        </button>
      </Centered>
    );
  }

  if (stage === 'review' && extraction) {
    const lowAmount = extraction.amount_confidence === 'low' || extraction.amount == null;
    const lowMerchant = extraction.merchant_confidence === 'low';
    const noDate = !DMY_OK(dateStr);
    const lowDate = extraction.date_confidence === 'low' || noDate;
    const anyLow = lowAmount || lowMerchant || lowDate;
    const ready = Number(normalizeDigits(amount)) > 0 && !!category && !noDate && !saving
      && (category !== MEETING || !!people.meetWith.trim());   // a meeting names who it was with
    const blockedByDup = isBlocked(dup, overrideDup);

    return (
      <div>
        {/* THE PHOTO, ONE TAP AWAY (Tarek, 2026-10-20: «it would be very interesting if I can
            view the images again … maybe a little eye icon»): check a field against the picture. */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <SectionLabel>{S.receiptCheck}</SectionLabel>
          {shot && shot.base64 && shot.mediaType !== 'application/pdf' && <PhotoPeek base64={shot.base64} />}
        </div>

        {/* FIELD-TEST ONLY — enable with localStorage['masareef.debug']='1'.
            Tarek-facing; Dad never sets this flag and never sees this line.
            Exists because iOS Safari's console needs a tethered Mac, which is
            useless mid-field-test, and because a failed EXIF rotation is
            otherwise invisible until extraction quality is statistically bad. */}
        {debugOn() && shot && (
          <div style={{
            fontSize: TYPE.caption, fontFamily: 'ui-monospace, monospace', direction: 'ltr',
            padding: '6px 10px', borderRadius: RADIUS.inset, marginBottom: 10,
            background: shot.landscape ? C.conflictBg : C.shell,
            color: shot.landscape ? C.conflictInk : C.muted,
            border: `1px solid ${shot.landscape ? C.conflictInk : C.line}`,
          }}>
            {shot.width}×{shot.height} · {Math.round(shot.bytes / 1024)}KB · q{shot.quality}
            {shot.landscape ? ' · ⚠ LANDSCAPE — EXIF rotation not applied?' : ' · portrait ✓'}
          </div>
        )}

        {anyLow && (
          <Banner tone="warn">{S.receiptUnsure}</Banner>
        )}
        {dup.sms && <Banner tone="warn">{S.receiptDupSms}</Banner>}
        {dup.photo && <Banner tone="warn">{S.receiptDupPhoto}</Banner>}

        {/*
          THE BOOK SAYS HE ALREADY HAS THIS (D18a).
          The other two hints are statements about our caches; this one is a ROW
          in his sheet, so it is shown rather than described. He judges it — the
          merchant on a slip and the description on the row rarely match, which
          is exactly why the duplicate key does not compare them.
        */}
        {dup.book && (
          <Banner tone="warn">
            <div>{S.receiptDupBook}</div>
            {/* No forced ltr: the row reads in his language; ISOLATE + dir="auto" as BatchReviewView's evidence box (audit 2026-10-10). */}
            <div style={{ marginTop: 6, fontWeight: 700, ...ISOLATE }} dir="auto">
              <span style={LATIN}>{dup.book.match.date}</span>
              {' · '}
              <span dir="auto">{dup.book.match.description || '—'}</span>
              {' · '}
              <span style={{ ...LATIN, ...NUMERALS }}>{money(dup.book.match.amount)} {unitFor(dup.book.match.currency || 'EGP')}</span>
              {' · '}
              {dup.book.match.method === 'Visa' ? S.metricVisa : S.metricCash}
            </div>
            {dup.book.count > 1 && (
              <div style={{ marginTop: 4, fontWeight: 500 }}>{S.receiptDupBookMore(dup.book.count)}</div>
            )}
          </Banner>
        )}

        {/* Advisory only, and never a blocker: a row that month has no readable
            date, so we cannot say whether it is this one. Saying nothing would
            be the tidier lie. */}
        {dupUndated && !dup.book && (
          <div style={{ fontSize: TYPE.label, color: C.muted, marginBottom: 10, lineHeight: 1.6 }}>
            {S.receiptDupUndated}
          </div>
        )}

        <div style={{ ...glass('card'), padding: 16 }}>
          <Field label={S.receiptAmount} editable={lowAmount}>
            {lowAmount ? (
              <input
                inputMode="decimal" dir="ltr" value={amount}
                onChange={(e) => setAmount(e.target.value)}
                style={inputStyle} autoFocus
              />
            ) : (
              <div style={{ fontFamily: FONT_DISPLAY, fontSize: TYPE.display, fontWeight: 650, ...LATIN, ...NUMERALS }}>
                {money2(amount)} <span style={{ fontSize: 16, color: C.muted }}>{unitFor(currencyOf())}</span>
              </div>
            )}
            {/* Nobody read the receipt's currency: say which unit it will be
                written in, and let him flip it (his book's unit by default). */}
            {unread && bookCurrency !== 'EGP' && (
              <div role="group" style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                {[bookCurrency, 'EGP'].map((c) => (
                  <button key={c} onClick={() => setCurPick(c)} aria-pressed={currencyOf() === c}
                    style={{ minHeight: TAP, minWidth: TAP, padding: '0 14px', borderRadius: RADIUS.capsule,
                      ...(currencyOf() === c ? { background: SELECTED_TINT } : glass('chip')), fontSize: TYPE.label, fontWeight: 700, color: C.ink }}>
                    {unitFor(c)}
                  </button>
                ))}
              </div>
            )}
          </Field>

          {/* A PENDING card payment is read, not refused (2026-10-16, his Revolut «Smartum
              · Pending»): the money is held and almost always settles. Said once, plainly,
              so logging it is his informed choice. */}
          {extraction.is_pending && (
            <div data-pending-note style={{ fontSize: TYPE.label, color: C.ink, marginTop: 8, padding: '8px 12px', borderRadius: RADIUS.inset, ...glass('advisory') }}>
              {S.receiptPending}
            </div>
          )}

          {/* The verbatim line the number came from — he can check our reading
              against the paper in his hand without trusting us. */}
          {extraction.raw_total_line && (
            /* caption (ruling 2): this line DUPLICATES the amount above it —
               it is the verbatim source the number was read from */
            <div style={{ fontSize: TYPE.caption, color: C.muted, marginTop: 2, lineHeight: 1.7 }}>
              {S.receiptSaw}{' '}
              <span style={{ background: C.shell, borderRadius: RADIUS.inset, padding: '2px 6px' }} dir="auto">
                {extraction.raw_total_line}
              </span>
            </div>
          )}

          <Field label={S.receiptMerchant} editable={lowMerchant}>
            {lowMerchant ? (
              <input value={merchant} onChange={(e) => setMerchant(e.target.value)} style={inputStyle} dir="auto" />
            ) : (
              <div style={{ fontSize: TYPE.row, fontWeight: 600 }} dir="auto">{merchant}</div>
            )}
          </Field>

          <Field label={S.receiptDate} editable={lowDate}>
            {lowDate ? (
              <>
                <DateField value={dateStr} onChange={setDateStr} style={{ ...inputStyle, width: 'auto', minWidth: 190, fontSize: 18 }} invalid={noDate} />
                {noDate && (
                  <div style={{ fontSize: TYPE.label, color: C.conflictInk, marginTop: 6 }}>{S.receiptDateNeeded}</div>
                )}
              </>
            ) : (
              <div style={{ fontSize: 16, ...LATIN }}>{dateStr}</div>
            )}
          </Field>

          {/*
            CATEGORY IS A FIELD, not just a chip state (field-found 2026-08-01).
            This card is "راجع وأكّد" — review and confirm — and review means
            seeing everything that will be written. Category was the one value
            heading for his sheet with nowhere on the card that showed it, so a
            chosen category was invisible and an unchosen one looked the same.
            It sits beside amount/merchant/date because it is the same kind of
            thing: a value about to be committed.
            Absent renders as `—`, never as a blank that could pass for a choice.
          */}
          <Field label={S.receiptCategory}>
            {/*
              EXPLICIT start alignment (P4b). The card's other values sit at
              the leading edge by inheritance — but a Latin category name with
              `dir="auto"` is resolved LTR and drifts to the left, breaking the
              column. `start` pins it to the card's leading edge in either
              language (audit 2026-10-10: was 'right', wrong in English).
            */}
            <div
              style={{
                fontSize: TYPE.row, fontWeight: 600,
                color: category ? C.ink : C.muted,
                textAlign: 'start',
              }}
            >
              {category ? <span dir="auto">{categoryLabel(category)}</span> : '—'}
            </div>
            {/* E-015: where the guess came from — shown only while it is still the guess. */}
            {pred && pred.categorySource && category === pred.category && (
              <div data-pred="category" style={{ fontSize: TYPE.label, color: C.muted, textAlign: 'start', marginTop: 2 }}>
                {PRED_FROM()[pred.categorySource] || ''}
              </div>
            )}
          </Field>

          {/* Cash / Visa. Cash is the default and the steer explains why, so the
              same purchase is not counted twice. */}
          <div style={{ display: 'flex', gap: 4, marginTop: 14, ...glass('well'), borderRadius: RADIUS.capsule, padding: 4 }}>
            {['Cash', 'Visa'].map((m) => (
              <button
                key={m}
                className="catchip"
                onClick={() => setMethod(m)}
                aria-pressed={method === m}
                style={{
                  // G05 (v4 tokens): cash | card is P4's pressed well with a raised choice.
                  flex: 1, minHeight: TAP, fontSize: TYPE.body,
                  ...(method === m ? glass('raised') : { background: 'transparent', borderRadius: RADIUS.capsule }),
                  color: method === m ? C.ink : C.muted, fontWeight: method === m ? 700 : 600,
                }}
              >
                {m === 'Visa' ? S.metricVisa : S.metricCash}
              </button>
            ))}
          </div>
          <div data-pred={pred && pred.methodSource && method === pred.method ? 'method' : undefined}
            style={{ fontSize: TYPE.label, color: C.muted, marginTop: 6, textAlign: 'center' }}>
            {/* E-015: a predicted method says why; otherwise the D19 steer explains Cash. */}
            {pred && pred.methodSource === 'receipt' && method === pred.method
              ? <span dir="auto">{S.methodEvidence(method === 'Visa', pred.evidence || '')}</span>
              : pred && pred.methodSource === 'history' && method === pred.method
                ? S.methodFromHistory
                : S.receiptCashSteer}
          </div>
        </div>

        {/*
          Category chips: a SELECTION, not a commit.
          
          WHY THIS DIVERGED FROM THE INBOX, which is where the bug came from.
          The Inbox's chips are commit buttons — `onConfirm(item, c)` writes the
          row and the card disappears — so filtering the guess out of the list is
          right there: it already has its own green button, and any tap ends the
          card. That idiom was copied here, where the chips only set state and
          the write happens later at أكّد. Two faults compounded:
          `.filter(c => c !== category)` REMOVED the chip he tapped, and the
          green ✓ summary was hidden by `showAllCats` — which tapping a chip
          sets. So a tap made the chip vanish and displayed nothing in its place.
          
          Now: every chip stays, the selected one is filled, tapping another
          moves the selection, and tapping the selected one clears it. The list
          he can choose from does not change shape when he chooses.
        */}
        {/* The full-width «✓ Eating out» summary is gone (Tarek, 2026-10-10: «fix this»):
            the Category line above and the ticked chip below already say it, and in
            the save button's blue it read as the save. «More» opens the full list. */}
        {showAllCats ? (
          <div style={{ marginTop: 2 }}>
            <CategoryShelves selected={category} wrap={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {(cats) => <CategoryChips list={cats} float={false} selected={category} onPick={(c) => setCategory(c)} />}
            </CategoryShelves>
          </div>
        ) : (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
          <CategoryChips
            list={shortCategories()}
            selected={category}
            onPick={(c) => { setCategory(c); setShowAllCats(true); }}
          />
          {!showAllCats && (
            <button className="catchip" onClick={() => setShowAllCats(true)}
              style={{ ...chipStyle, background: 'transparent', border: `1px dashed ${C.harbor}`, color: C.harborInk, fontWeight: 600 }}>
              {S.more}
            </button>
          )}
        </div>
        )}

        {/* WHO WAS IT WITH (Tarek, 2026-11-01, Categories board). Eating out gets a switch,
            off by default, on his book only; Business meetings always asks, «who» required. */}
        {category === MEAL && bookCurrency !== 'EGP' && (
          <div data-treat style={{ ...glass('card'), padding: '6px 14px 10px', marginTop: 12 }}>
            <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: TAP, fontWeight: 600, fontSize: TYPE.body }}>
              <span>{S.treatAsk}</span>
              <input id="treat-on" type="checkbox" switch="" checked={treat} onChange={(e) => setTreat(e.target.checked)}
                style={{ width: 22, height: 22, accentColor: C.harbor }} />
            </label>
            {treat && (
              <input id="treat-who" dir="auto" value={people.treated} placeholder={S.treatWho} aria-label={S.treatWho}
                onChange={(e) => setPeople({ ...people, treated: e.target.value })} style={{ ...inputStyle, fontSize: 17 }} />
            )}
          </div>
        )}
        {category === MEETING && (
          <div data-meeting style={{ ...glass('card'), padding: '10px 14px 12px', marginTop: 12 }}>
            <label htmlFor="meet-with" style={{ fontSize: TYPE.label, fontWeight: 700 }}>{S.meetWith}</label>
            <input id="meet-with" dir="auto" value={people.meetWith}
              onChange={(e) => setPeople({ ...people, meetWith: e.target.value })} style={{ ...inputStyle, fontSize: 17 }} />
            <label htmlFor="meet-for" style={{ fontSize: TYPE.label, fontWeight: 700, display: 'block', marginTop: 10 }}>{S.meetFor}</label>
            <input id="meet-for" dir="auto" value={people.meetFor} placeholder={S.meetForHint}
              onChange={(e) => setPeople({ ...people, meetFor: e.target.value })} style={{ ...inputStyle, fontSize: 17 }} />
          </div>
        )}

        {/* ALREADY IN THE BOOK → THE PHOTO CAN GO (Tarek, 2026-11-01: «it might as well make me a
            little button saying Delete photo»). A twin is the likely case, so removing the photo is
            the strong button and «Log it anyway» steps back to a quiet one. Remove offers Undo
            (removeJob). Only for a photo job: there is nothing to remove otherwise. */}
        {blockedByDup && reviewingId ? (
          <>
            <button data-receipt-remove className="bigbtn"
              onClick={() => cancelJob(jobs.find((j) => j.id === reviewingId) || { id: reviewingId })}
              style={{ ...primaryBtn, marginTop: 16, width: '100%' }}>
              {S.jobRemoveTitle}
            </button>
            <button data-receipt-anyway className="catchip" onClick={() => setOverrideDup(true)}
              style={{ width: '100%', marginTop: 4, minHeight: TAP, background: 'transparent', color: C.harborInk, fontSize: TYPE.body, fontWeight: 600 }}>
              {S.receiptSaveAnyway}
            </button>
          </>
        ) : blockedByDup ? (
          <button className="bigbtn" onClick={() => setOverrideDup(true)}
            style={{ ...primaryBtn, marginTop: 16, width: '100%' }}>
            {S.receiptSaveAnyway}
          </button>
        ) : (
          <button
            className="bigbtn" disabled={!ready} onClick={save}
            style={{
              marginTop: 16, width: '100%', minHeight: 58, padding: '16px 0', borderRadius: RADIUS.row,
              background: ready ? GRADIENT.harbor : C.line, color: ready ? C.onDark : C.ink,
              fontSize: TYPE.action, fontWeight: 700,
            }}
          >
            {saving ? S.saving : S.receiptConfirm}
          </button>
        )}

        {/* ONE strong button per screen (Refactoring UI pass, 2026-10-16): «Log it» is the
            action; «Cancel» is the way out, so it is a quiet text button — the same 48pt
            target, without a second slab of glass competing with the blue. */}
        <button data-receipt-cancel className="catchip" onClick={reset}
          style={{ width: '100%', marginTop: 4, minHeight: TAP, background: 'transparent', color: C.harborInk, fontSize: TYPE.body, fontWeight: 600 }}>
          {S.receiptCancel}
        </button>
      </div>
    );
  }

  // ——— idle
  return (
    <Centered>
      {/* G05: the receipt glyph sits in a glass disc — geometry, not a heading. */}
      <div data-geometry="empty-state-illustration" style={{ ...glass('chip'), width: 128, height: 128, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 52 }}>🧾</div>
      <p style={{ color: C.muted, fontSize: TYPE.body, marginTop: 10, lineHeight: 1.7, maxWidth: 300 }}>
        {S.receiptIntro}
      </p>
      <JobsList jobs={jobs} onReview={review} onRetry={retry} onReread={reread} onCancel={cancelJob}
        onDebugLog={supportsAction(loadBuild(), 'debug_note') ? null : onDebugLog}
        onManual={onManual ? () => { reset(); onManual(); } : null} />
      <label className="bigbtn" style={{ ...primaryBtn, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 10, cursor: 'pointer' }}>
        <CameraIcon />{S.receiptStart}
        {/* `capture="environment"` opens the native camera directly. Deliberately
            NOT getUserMedia, which has a long-standing standalone-mode bug on
            iOS. VERIFIED working from the installed standalone PWA 2026-08-01. */}
        <input
          ref={fileRef} type="file" accept="image/*" capture="environment"
          onChange={onFile} style={{ display: 'none' }}
        />
      </label>

      {/*
        FROM THE LIBRARY — the same pipeline, a different door (P3, 2026-08-01).

        The ONLY difference is the missing `capture` attribute: with it, iOS
        opens the camera; without it, the photo picker. Same `onFile`, same
        prepareReceipt → extract → confirm. A second code path here would be a
        second place for EXIF handling to drift, which is the one thing this
        flow cannot afford — see below.

        Secondary styling on purpose: the camera stays the big primary button
        because Dad's flow is snap-then-confirm, and CLAUDE.md's senior-friendly
        rule is one obvious action per screen. This is the deliberate second
        choice, not a peer.

        ⚠️ EXIF ORIENTATION MATTERS MORE THROUGH THIS DOOR. A camera capture is
        taken seconds earlier by the device itself; a library image can be an old
        photo, a screenshot, or a WhatsApp re-compression that stripped or
        rewrote its orientation tag. `prepareReceipt`'s landscape-output check
        (app/README) is the signal that catches a missed rotation, and it applies
        identically here — which is exactly why both doors share one function.
      */}
      <label
        className="catchip"
        style={{
          ...ghostBtn, display: 'inline-block', cursor: 'pointer',
          marginTop: 10, fontSize: 16,
        }}
      >
        {S.receiptFromLibrary}
        <input
          ref={libraryRef} type="file" accept="image/*"
          onChange={onFile} style={{ display: 'none' }}
        />
      </label>
    </Centered>
  );
}

/**
 * The jobs list (WS4-Q).
 *
 * STATUS IS A WORD, NOT A BAR. Extraction is a single opaque call — we cannot
 * know it is "half done", and a progress bar reads as knowledge. The
 * honest-render law is about what a person READS, and it applies to progress
 * exactly as it applies to money: never show a number you did not measure.
 *
 * The cap gets its own line and its own count. Five identical rows saying
 * "waiting" would imply five failures; one line saying how many are held until
 * tomorrow is the truth, and it is a system working rather than breaking.
 */
export function JobsList({ jobs: live, onReview, onRetry, onReread = onRetry, onCancel, onDebugLog, onManual = null }) {
  // A photo just removed stays in its place, folded, with its Undo (design B, 2026-12-13).
  const { job: removed } = usePhotoUndo();
  const jobs = withGhost(live, removed);
  if (!jobs.length) return null;
  const held = cappedCount(live);
  return (
    <div style={{ width: '100%', maxWidth: 340, marginTop: 14, textAlign: 'start' }}>
      {/* TYPE.label, not caption (design audit 2026-11-01): ruling 2 — «N waiting for tomorrow» is said only here. */}
      <div data-jobs-title style={{ fontSize: TYPE.label, fontWeight: 700, color: C.muted, marginBottom: 6 }}>
        {live.length > 0 && S.jobsTitle(live.length)}
        {held > 0 && <span style={{ color: C.ink }}>{' · '}{S.jobsCapped(held)}</span>}
      </div>
      {jobs.map((j) => (j === removed
        ? <RemovedRow key={j.id} job={j} />
        : <JobRow key={j.id} job={j} onReview={onReview} onRetry={onRetry} onReread={onReread} onCancel={onCancel} onDebugLog={onDebugLog} onManual={onManual} />))}
    </div>
  );
}

const JOB_LABEL = () => ({
  queued: S.jobQueued, reading: S.jobReading, ready: S.jobReady,
  notReceipt: S.jobNotReceipt, dismissed: S.jobDismissed,
  failed: S.jobFailed, capped: S.jobCapped,
});

/**
 * WHAT THE ROW SAYS, AND WHY A REFUSAL IS THE ONE STAGE THAT ARGUES (N1).
 *
 * Every other stage has one honest word. `notReceipt` does not: the same label
 * covers a pending authorization, an account balance, an incoming transfer and
 * a menu, and only one of those means «there is nothing to record YET». The
 * Owner asked for the difference on the CARD, where he scans, not two taps in.
 *
 * The specific label is preferred WHEN THE SERVER NAMED A REASON and the
 * generic one is kept when it did not — an older deployment, or `other`, which
 * means "no more specific reason". Dressing an unexplained refusal in an
 * explanation would be the app inventing a diagnosis, which is the same defect
 * as «we could not check» rendering as «we checked and it is clean».
 */
export function jobLabel(job, stage) {
  // A read that never came back says so, rather than the generic «did not work».
  if (stage === 'failed' && job && job.error === 'stalled') return S.jobStalled;
  if (stage === 'notReceipt') {
    const why = S.jobNotExpense(job && job.notExpenseReason);
    if (why) return why;
  }
  return JOB_LABEL()[stage];
}

/**
 * One job, and it now says WHICH job it is (R-receipts 2).
 *
 * It used to render a stage label and nothing else, so a queue of five photos
 * was five identical rows reading «في الدور» — "no name… that's terrible UX".
 * Two facts name it, and both are already on the device: the picture itself,
 * and the shop once an extraction has found one. Until then it is named by the
 * time it was taken, which is true, rather than by "Receipt 3", which is a
 * number we made up.
 *
 * The STAGE comes from `effectiveStage`, never `job.stage` — that is what stops
 * a not-a-receipt from announcing itself as «جاهز — راجعه».
 */
function JobRow({ job, onReview, onRetry, onReread = onRetry, onCancel, onDebugLog, onManual = null }) {
  const stage = effectiveStage(job);
  const [thumb, setThumb] = useState(null);
  const [logged, setLogged] = useState(false);

  /**
   * The object URL is created in an effect and REVOKED when the row goes away.
   * An unrevoked URL pins its ~500 KB Blob for the life of the document, and he
   * photographs receipts in batches on a phone that is already holding them all
   * in IndexedDB. It is also why this runs in an effect rather than during
   * render: a render can be thrown away or repeated, and every discarded one
   * would leak a Blob nobody has a handle to.
   */
  useEffect(() => {
    if (job.mediaType === 'application/pdf') return undefined;   // a PDF has no picture to show
    const url = thumbUrl(job.base64);
    setThumb(url);
    return () => revokeThumb(url);
  }, [job.base64]);

  /**
   * THE NAME, and the guard on it is not defensive decoration.
   *
   * `cairoClock(undefined)` reaches `Intl.DateTimeFormat.format(Invalid Date)`,
   * which THROWS — so one job with a missing or corrupt `queuedAt` did not lose
   * its timestamp, it took the entire receipt screen down with it, mid-render,
   * with his whole queue on it. Found by the chips suite crashing rather than
   * failing, which is the specimen this project has recorded before: a check
   * that dies is not a check.
   *
   * A time we cannot read is therefore no time at all — the card says «صورة»
   * and stops there. Naming it after a clock we do not have would be the same
   * lie as a fabricated total, spelled in a different unit.
   */
  const merchant = jobMerchant(job);
  const at = Number.isFinite(job.queuedAt) ? cairoClock(job.queuedAt) : null;
  const name = merchant || (at ? S.jobPhotoAt(at) : S.jobPhoto);
  const label = jobLabel(job, stage);

  /**
   * TWO LINES, NOT ONE — restructured on a field screenshot (Tarek, 2026-08-24).
   *
   * The single-line layout was written when a row carried at most ONE action
   * chip. «Read it again» made it two, and on a 375-pt phone the arithmetic
   * stopped working: thumbnail + name + two padded chips + the ✕ exceeded the
   * row, so flexbox shrank the one child allowed to shrink — the NAME — down to
   * a strip of clipped letters showing THROUGH the chips. Nobody chose that
   * rendering; it was the layout resolving an overflow nobody had re-checked
   * after the second chip landed.
   *
   * Now the row is a COLUMN: identity (thumb · name · status · ✕) on the first
   * line, actions on their own line below, wrapping if a locale runs long. The
   * name can never collide with an action again no matter how many actions a
   * stage grows, which is the property the one-line layout silently lacked.
   */
  /**
   * VERSION A — ONE STRIP (Tarek, 2026-10-31). The row's next step leads (Check · By hand ·
   * See why), then see · save · again · | remove, on one line. It replaces the wrapping
   * chips and the ✕: «Remove» is in the strip, with «Undo» after it.
   *
   * ONE WAY FORWARD on a read that did not work (design audit 2026-10-18, UX 5): «By hand»
   * leads; «again» stays the second choice. Again on an answered photo is a FRESH read.
   */
  const primary = stage === 'ready' ? { key: 'review', icon: 'check', label: S.photoCheck, onTap: () => onReview(job) }
    : (stage === 'notReceipt' || stage === 'failed') && onManual ? { key: 'manual', icon: 'pen', label: S.photoByHand, onTap: () => onManual() }
      : stage === 'notReceipt' ? { key: 'verdict', icon: 'why', label: S.jobWhy, onTap: () => onReview(job) } : null;
  const canAgain = stage === 'failed' ? isActionable(job) : stage !== 'dismissed' && !!job.base64;
  // G9: every unread photo can be gathered — absent handler, absent control (N4).
  const canLog = !!onDebugLog && (stage === 'failed' || stage === 'notReceipt');

  return (
    <div
      style={{
        // G05 (v4 tokens): a queued photo is glass; ready wears the settled tint,
        // a failure the conflict tint — its state is visible before it is read.
        ...(stage === 'ready' ? { background: STATE_BOX.ok.bg, border: `1px solid ${STATE_BOX.ok.border}` }
          : stage === 'failed' ? { background: STATE_BOX.error.bg, border: `1px solid ${STATE_BOX.error.border}` }
            : glass('card')),
        borderRadius: RADIUS.row, padding: '10px 12px', marginBottom: 6,
      }}
    >
      {/* The picture, name and status take the row's next step too (usage audit
          2026-11-02: on 1 Nov he tapped this line, then «Check» a second later, five
          times). The strip below stays the labelled control. */}
      <div data-photo-row-hit onClick={primary ? primary.onTap : undefined}
        style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: primary ? 'pointer' : undefined }}>
        {/* No thumbnail is a missing picture, never a broken one — `thumbUrl`
            answers null where it cannot make one, and this simply renders the
            placeholder tile instead. */}
        {thumb ? (
          // geometry exemption (ruling 4): a 40×40 thumbnail is GEOMETRY —
          // theme.js names it; a surface token would clamp its media edge.
          <img
            src={thumb} alt={S.jobThumbAlt}
            style={{ width: 40, height: 40, objectFit: 'cover', borderRadius: 8, flexShrink: 0,
              border: `1px solid ${C.line}`, opacity: stage === 'dismissed' ? 0.5 : 1 }}
          />
        ) : (
          // geometry exemption (ruling 4): the placeholder tile keeps the
          // thumbnail's exact geometry so absence has the same shape as presence.
          <div style={{ width: 40, height: 40, borderRadius: 8, flexShrink: 0,
            ...glass('well'), display: 'flex',
            alignItems: 'center', justifyContent: 'center', fontSize: TYPE.action }} data-geometry="row-thumb-glyph">🧾</div>
        )}

        <div style={{ flex: 1, minWidth: 0 }}>
          <div
            style={{ fontSize: TYPE.label, fontWeight: 600, color: C.ink,
              overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
            dir="auto"
          >
            {name}
          </div>
          <div style={{ fontSize: TYPE.label, fontWeight: stage === 'ready' ? 700 : 500,
            color: stage === 'failed' ? C.conflictInk : C.muted }}>
            {/* An UNKNOWN stage is never silently rendered as "waiting" — an
                unnamed state is a state we do not understand, and saying so is
                the only honest option. */}
            {label || `؟ ${job.stage}`}
          </div>
        </div>

        {/* CANCEL, ON EVERY STAGE (R-receipts 3) — now «Remove» at the end of the strip below. */}
      </div>

      {/* A settled (dismissed) photo keeps see · save · remove. A PDF or a picture-less job still gets its remove. */}
      {job.base64 ? <PhotoActions job={job} stage={stage} primary={primary} retry={canAgain} onRemove={onCancel} />
        : <ActionStrip items={[primary, { key: 'remove', icon: 'trash', label: S.photoRemove, tone: 'muted', sep: !!primary, aria: S.jobRemoveTitle, attrs: { 'data-photo-remove': '' }, onTap: () => onCancel(job) }]} style={{ marginTop: 8 }} />}

      {canLog && (
        <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
          <button
            className="catchip"
            disabled={logged}
            onClick={() => { onDebugLog(job); setLogged(true); }}
            style={{
              minHeight: TAP, padding: '0 14px', borderRadius: RADIUS.capsule, background: 'transparent',
              border: `1px dashed ${C.conflictInk}`, color: C.conflictInk, fontSize: TYPE.label, fontWeight: 700,
            }}
          >
            {logged ? S.debugLogSent : S.debugLogSend}
          </button>
          <div style={{ fontSize: TYPE.label, color: C.muted }}>{S.debugLogPrivacy}</div>
        </div>
      )}
    </div>
  );
}

/** E-015: the predictor's rungs, in his words. A function so `S` is read at render, after the language is set. */
const PRED_FROM = () => ({
  memory: S.predFromMemory, history: S.predFromHistory, similar: S.predFromSimilar, receipt: S.predFromReceipt,
});

// ——————————————————————————————— small pieces
function Centered({ children }) {
  return (
    <div style={{ textAlign: 'center', paddingTop: 70, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
      {children}
    </div>
  );
}

/**
 * The receipt card's category chips — a SELECTION, exported so its behaviour can
 * be tested without driving the whole OCR flow.
 *
 * ⚠️ THE INBOX DELIBERATELY DOES NOT USE THIS, and that is the whole lesson of
 * the bug it was written to fix. The Inbox's chips are COMMIT buttons: one tap
 * calls `onConfirm(item, c)`, the row is written and the card disappears. There
 * is no selected state there because there is no selection — and filtering the
 * guess out of that list is right, since the guess has its own green button and
 * any tap ends the card.
 *
 * That idiom was copied into this card, where the chips only set state and the
 * write happens later at أكّد. The copied `.filter(c => c !== category)` then
 * deleted the chip he had just tapped, while the ✓ summary above was hidden by
 * `showAllCats` — which tapping a chip sets. A tap made the chip vanish and put
 * nothing in its place, so a chosen category and an unchosen one looked
 * identical on a card whose entire job is showing what will be written.
 *
 * Sharing one component between the two surfaces would repeat that mistake in a
 * more durable form. They look alike and mean different things.
 */
export function CategoryChips({ list, selected, onPick, chipStyle: styleOverride, float = true }) {
  const base = styleOverride || {
    padding: '6px 15px 6px 7px', minHeight: TAP, borderRadius: RADIUS.capsule, fontSize: 15,
    display: 'inline-flex', alignItems: 'center', gap: 8,
  };
  /**
   * SELECTED FIRST (P4a). His chosen category sits at position 1 so the card can
   * be read top-down without hunting: النوع says what it is, and the chip that
   * says the same thing is the first one under it.
   *
   * Two things this must NOT do, both of which a careless one-liner would:
   *   - ADD a chip. If `selected` is not in `list` (a category from another
   *     install profile, say), prepending it blindly would offer him a button
   *     this deployment will refuse. Guarded by the `indexOf` check.
   *   - REORDER the rest. The remainder keeps its original order, which is
   *     most-used-first — the ordering CLAUDE.md calls the cheapest way to cut
   *     taps. Floating one chip must not reshuffle the other twenty-three.
   * And it still never REMOVES one; that was the P1 bug.
   */
  // On a shelf the chip stays in its group (float=false): the shelf is where he looks for it.
  const ordered = (float && selected && list.indexOf(selected) !== -1)
    ? [selected, ...list.filter((c) => c !== selected)]
    : list;

  return ordered.map((c) => {
    const isSelected = c === selected;
    return (
      <button
        key={c}
        className="catchip"
        aria-pressed={isSelected}
        // Toggle semantics: tapping another moves the selection, tapping the
        // selected one clears it. Nothing is ever removed from the list.
        onClick={() => onPick(isSelected ? null : c)}
        style={{
          ...base,
          ...glass('chip'), ...(isSelected ? { background: SELECTED_TINT, border: SHEET.pickedRim } : null),
          color: C.ink,
          fontWeight: isSelected ? 700 : 500,
          /* A10 (glass audit Tier 2): LATIN -> ISOLATE. HANDOFF:61 reserves direction:ltr for amounts, dates, the status bar and URLs. This is categoryLabel(c) — the category chip, which is none of those and reaches this element in Arabic. LATIN's direction:ltr also silently defeated the dir="auto" on the same element. Same defect the file documents at Primitives.jsx:17 as «قهوة60». */
          ...ISOLATE,
        }}
        dir="auto"
      >
        {!styleOverride && <CategorySign category={c} size={30} />}
        <span>{isSelected ? '✓ ' : ''}{categoryLabel(c)}</span>
      </button>
    );
  });
}

function Field({ label, editable, children }) {
  return (
    <div style={{ marginTop: 12 }}>
      <div style={{ fontSize: TYPE.label, fontWeight: 700, color: editable ? C.harborInk : C.ink, letterSpacing: '.02em' }}>
        {label}{editable ? ' •' : ''}
      </div>
      {children}
    </div>
  );
}

/**
 * B4b VERDICT: ARRIVES — so it rides the ONE Sheet (B4).
 *
 * The ruled test: does the surface appear over/into an already-painted flow
 * on a state change, or does it render WITH its content? This one ARRIVES:
 * the dup.book instance mounts MID-FLOW when the server refuses the confirm
 * (D18a's designed race — an SMS lands between extract and confirm), over a
 * review card he is already reading. The extract-time instances paint with
 * the card, but splitting one surface into an arriving twin and a static
 * twin is exactly the two-hand-rolled-entrances drift B4 exists to kill —
 * one component, one dress. Lip and entrance are the primitive's; the sand
 * fill and the meaning border (A2's doctrine: advisory surfaces stay
 * bordered BY NAME) are this site's.
 *
 * Exported for test-chunk-b4b's render half — the CategoryChips precedent:
 * a surface a suite cannot render alone is one nobody re-verifies.
 */
export function Banner({ children }) {
  return (
    <Sheet style={{
      ...glass('advisory'), color: C.ink, // the Sheet primitive owns its lip radius
      padding: '10px 14px', fontSize: TYPE.label, fontWeight: 600,
      marginBottom: 10, lineHeight: 1.6,
    }}>
      {children}
    </Sheet>
  );
}

// G05 (v4 tokens): the primary action is the harbor gradient; the second
// choice is a glass chip — never a hand-drawn grey outline.
const primaryBtn = {
  marginTop: 14, minHeight: 58, padding: '16px 30px', borderRadius: RADIUS.row,
  background: GRADIENT.harbor, color: C.onDark, fontSize: TYPE.action, fontWeight: 700,
};
const ghostBtn = {
  ...glass('chip'), marginTop: 10, minHeight: TAP, padding: '12px 20px', borderRadius: RADIUS.row,
  color: C.ink, fontSize: TYPE.body, fontWeight: 600,
};
const chipStyle = {
  padding: '11px 15px', minHeight: TAP, borderRadius: RADIUS.capsule,
  fontSize: 15, fontWeight: 500, color: C.ink, ...LATIN,
};
const inputStyle = {
  width: '100%', padding: '12px 14px', borderRadius: RADIUS.row, marginTop: 4,
  border: `1.5px solid ${C.harbor}`, background: C.shell, color: C.ink,
  fontSize: 20, fontWeight: 600, outline: 'none',
};

