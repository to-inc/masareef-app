/**
 * English UI strings — the SAME key set as `strings.ar.js`, for Tarek's install.
 *
 * THE DEFAULT since 2026-12-13 (state/lang.js): Tarek's father asked for English;
 * Arabic stays one tap away and is remembered. `strings.js` picks between them; `scripts/test-i18n.mjs` compares the
 * two key sets and their arities, because a key that exists in one file and not
 * the other renders `undefined` at whoever is reading.
 *
 * REGISTER. The rules that shaped the Arabic apply verbatim: one sentence, one
 * action; no jargon; no error codes; nothing scolds and nothing nags. Where the
 * Arabic is warm and colloquial the English is plain and direct — the same
 * person speaking a different language, not a translation of the words.
 *
 * The log card keeps its own voice: a first officer closing a month's book and
 * handing it up. It states what happened, admits what it could not account for,
 * and signs off. It is the one place this app speaks a full sentence.
 */
export const EN = {
  appName: 'Masareef',

  // ——— tabs
  /**
   * «To review», matching the AR rename (glass redesign, 2026-08-28). The
   * design file specifies the ARABIC label six times and NO English one
   * anywhere, so this is HANDOFF.md's own gloss — «الوارد» → «للمراجعة»
   * (to review) — applied rather than invented. One word to veto.
   */
  tabInbox: 'To review',
  // Not "Cash" any more — the screen behind it takes either method (R-receipts 1).
  tabEntry: 'New',

  // ——— inbox
  inboxEmptyTitle: 'All logged',
  inboxEmptyBody: 'Any card purchase shows up here as soon as the bank texts.',
  inboxOldTitle: (n) => (n ? `Older expenses (${n})` : 'Older expenses'),
  inboxOldBody: 'From previous months — still without a category.',
  inboxOldHide: 'Close',
  // «Needs you» — one card on top of the Book (state/needsYou.js).
  needsYouTitle: 'Needs you',
  needsYouHide: 'Hide',
  needsYouHidden: 'Hidden until something new comes in — tap to show it again',
  needsYouHideLabel: 'Hide this card until something new comes in',
  needsYouFile: (n) => (n === 1 ? '1 expense needs a category' : `${n} expenses need a category`),
  needsYouPhotos: (n) => (n === 1 ? '1 photo to check' : `${n} photos to check`),
  needsYouOlder: (n) => (n === 1 ? '1 older expense needs a category' : `${n} older expenses need a category`),
  // Silence is also a trip abroad or a week without the card — so it says «if», never «broken».
  needsYouBank: (n) => `No bank text has reached the app for ${n} days. If you used the card since, check the Banque Misr automation in Shortcuts.`,
  needsYouStuck: (n) => `The last ${n} bank texts were all the same. The Shortcut's text box may be frozen.`,
  more: 'More categories…',
  // Shelf headings of the full category list (components/CategoryShelves.jsx).
  shelf: (k) => ({ top: 'Most used', more: 'More', food: 'Food', home: 'Home & bills', around: 'Getting around', self: 'Health & self', free: 'Free time & clubs', giving: 'Giving', work: 'Work', pay: 'Payments & taxes', other: 'Other' })[k] || 'Other',
  // The button that settles every row we already know, in one tap (M4).
  travel: '✈ travel',

  // ——— what became of a tap. Every one is the SERVER's answer, never the tap.
  cardSaving: 'Logging…',
  cardDone: 'Logged ✓',
  cardAlready: 'Already logged ✓',
  cardConflict: 'The category changed in the sheet',
  cardConflictIs: 'now:',
  cardFailed: 'Not logged — tap a category again',
  cardQueued: 'Will log when the network is back',

  // ——— manual entry (cash OR card — see state/entryPayload.js)
  // The old title ("New expense — amount, then the category") is gone: the
  // pinned button now names the missing step itself, and the order on screen
  // changed (S1/S2).
  // Short on purpose: this line shares its row with three buttons (voice,
  // currency, receipt), and a longer heading wrapped and pushed the category
  // chips below the fold.
  lastUpdated: 'Last updated', // v4 P8 pill, loading over a saved copy
  fetchingSheet: 'Reading the sheet…',
  updateReady: 'A new version is ready',
  updateLater: 'It will update by itself next time',
  updateNow: 'Update',
  waitingNet: (n) => `${n} waiting for signal`, // v4 P5 sync pill
  notInSheetYet: (x) => `${x} hasn't reached the sheet yet`,
  willSendOnline: 'Will be logged when you are back online',
  savedUndo: 'Saved ✓',
  undo: 'Undo',
  recategorize: 'Change it if that was wrong', // a filed card can still be corrected
  reviewLikely: 'Probably:', // v4 P6
  reviewOrElse: 'Or…',
  reviewSkip: 'Leave it for later',
  reviewClear: 'Hide from this list', // a logged card leaves the list; also a sideways swipe
  reviewProgress: (i, n) => `${i} of ${n}`,
  reviewDone: 'All done ✓',
  likeYesterday: 'Like yesterday', // v4 P4 repeat chip (R17)
  entryLog: 'Log it',
  // The pinned button names the step he is missing rather than just greying (S1).
  entryNeedAmount: 'Enter the amount',
  entryNeedCategory: 'Choose a category',
  // The chooser's accessible name. The two labels below are what he READS; the
  // values behind them are 'Cash' and 'Visa' and never meet each other.
  entryMethod: 'How you paid',
  settingsDefaultMethod: 'New entries start as',
  methodCash: 'Cash',
  methodCard: 'Card',
  currency: 'EGP',
  /**
   * THE INLINE UNIT — «E£», beside a row-scale figure.
   *
   * `currency` above is the HERO form and stays: the design file uses the full
   * word beside 34–40px figures and the abbreviation beside 17–22px ones, and
   * it does so 21 times out of 21 with no exception. That size-class rule is
   * REAL but UNSTATED — HANDOFF gives only «AR ج.م · EN E£», which read
   * literally would put the abbreviation on the hero, something the design file
   * (the higher authority) never does. Both forms are needed; neither replaces
   * the other.
   *
   * ⚠️ The SIZE this renders at is still the app's, not the design's. The design
   * sets inline units at 13px; `unitSize()` floors at `TYPE.label` (15) under
   * ruling 5 — «a 12px unit in front of a 70-year-old is the ratio defeating
   * the scale». Hero and display units already match the design exactly (22 and
   * 19); only the floored sizes differ. Lowering a senior floor is an Owner
   * ruling, not an implementation detail, so it is NOT taken here.
   */
  currencyShort: 'E£',
  // ——— travel mode (A4): the currency is named in the log button.
  // Always a STRING, for the same reason as the Arabic: an unmapped code
  // renders as itself rather than as whatever type it arrived as.
  currencyName: (c) => String(({
    EGP: 'EGP', EUR: 'EUR', SEK: 'SEK', NOK: 'NOK', USD: 'USD', GBP: 'GBP',
  }[c]) || c || ''),
  entryCurrency: 'Currency',
  // The button names the currency it switches TO, never the one you are in —
  // the same rule as the language toggle.
  currencyIn: (c) => (c === 'EGP' ? 'In E£' : 'In €'),
  // The heading when there is no shortcut row — in travel mode (A4).
  // ——— dictation (A5): tap the keyboard's own mic and say it.
  dictateShort: 'Say it',
  dictateTitle: 'Say the expense',
  receiptTitle: 'Receipt', // G05 header (R9)
  batchTitle: 'Review the statement', // G06 header (R9)
  back: 'Back to the entry',
  dictateBody: 'Tap the microphone on your keyboard and say the amount and what it was — like "50 pounds coffee".',
  dictatePlaceholder: '50 coffee',
  dictateSend: 'Log it',
  dictateCancel: 'Cancel',
  dictateNeedText: 'Say or type the expense first',

  // ——— receipt
  receiptStart: 'Photograph the receipt',
  // The short form — it sits on the New screen's own label line, costing no
  // vertical space (M1).
  receiptShort: 'Receipt',
  receiptIntro: 'Photograph the receipt and we read the amount. Nothing is logged until you agree.',
  receiptReading: 'Reading the receipt…',
  photosTitle: 'Photos',
  photosEmpty: 'Nothing being processed',
  photosEmptyHow: 'Photos and PDFs you add from New (camera or paperclip) wait here while they are read.',
  photosBusyTitle: (n) => `${n} ${n === 1 ? 'photo' : 'photos'} being processed`,
  photosSummary: (n, ready) => (ready ? `${ready} ready to check · ${n} in all` : `${n} in all`),
  attachFile: 'Attach a file',
  receiptSlow: 'The network is slow. You can wait, or enter it yourself.',
  receiptEnterManually: 'Enter it myself',
  receiptRetake: 'Photograph again',
  receiptCancel: 'Cancel',

  receiptSeePhoto: 'See the photo',
  receiptPhoto: 'Photo',
  receiptCheck: 'Check and confirm',
  receiptPending: 'Still pending at the bank — log it if the payment went through.',
  readingBehind: (n) => (n === 1 ? 'Reading your receipt — it will be in To review' : `Reading ${n} receipts — they will be in To review`),
  photoReady: (n) => (n === 1 ? 'A receipt is ready — open Photos in To review' : `${n} receipts are ready — open Photos in To review`),
  receiptSaw: 'We read:',
  receiptAmount: 'Amount',
  receiptMerchant: 'Shop',
  receiptDate: 'Date',
  receiptDateNeeded: "We couldn't read the date — tap to pick the day on the receipt",
  receiptCategory: 'Category',
  receiptFromLibrary: 'From photos',
  jobQueued: 'In line',
  jobReading: 'Reading…',
  jobReady: 'Ready — check it',
  // A verdict, not a card to confirm. It used to say "Ready — check it" and
  // there was nothing to check (R-receipts 4).
  jobNotReceipt: 'Not a receipt',
  /**
   * The refusal row's way INTO the full explanation (N1).
   *
   * This button used to be labelled with the verdict itself — the row said
   * «Not a receipt» and then offered a button saying «Not a receipt», which restated the status as
   * though it were an action and spent the card's one affordance saying nothing
   * new. Now that the status line carries the REASON, the button carries what
   * the status cannot fit: the paragraph on the detail screen that says what to
   * do about it.
   */
  jobWhy: 'See why',
  /**
   * WHY A REFUSAL WAS A REFUSAL (06 §6 `not_expense_reason`). Returns null for
   * an absent or unrecognised reason so the caller falls back to the generic
   * body — a server that predates the field, or a reason the enum does not name,
   * must not produce an empty paragraph.
   */
  notExpenseReason: (r) => ({
    balance_screen: 'This looks like an account balance, not a purchase. Balances are not expenses — photograph the receipt or the payment confirmation instead.',
    pending_or_declined: 'This payment has not gone through yet, or it was declined. Nothing has left your account, so there is nothing to record.',
    incoming: 'This is money coming IN. This book records what you spent, so incoming transfers and refunds are left out on purpose.',
    menu_or_pricelist: 'This looks like a menu or a price list rather than a bill you paid.',
    other: null,
  }[r] || null),
  /**
   * THE SAME ENUM, AT ROW LENGTH (chunk N1).
   *
   * `notExpenseReason` above is the DETAIL screen's paragraph. This is the queue
   * ROW's version of the same fact: he scans the list, and «Not a receipt» is true of a
   * pending authorization, a balance screen, an incoming transfer and a menu
   * alike — so it distinguishes none of them and answers none of the questions
   * he actually has. For a pending payment the answer is that there is nothing
   * to record YET, which is a different instruction from every other member of
   * that set.
   *
   * Same null convention as its long twin: an unnamed reason returns null and
   * the caller keeps the generic label, because a refusal we cannot explain must
   * not be dressed in an explanation we invented.
   */
  jobNotExpense: (r) => ({
    balance_screen: 'A balance, not a purchase',
    pending_or_declined: 'Pending — not yet money',
    incoming: 'Money in, not an expense',
    menu_or_pricelist: 'A price list, not a bill',
    other: null,
  }[r] || null),
  jobDismissed: 'Closed',
  jobFailed: 'Did not work — try again',
  jobCapped: "That's today's limit — it continues tomorrow",
  jobsTitle: (n) => `${n} ${n === 1 ? 'photo' : 'photos'} in line`,
  predFromMemory: 'You taught this one',
  predFromHistory: 'From your book',
  predFromSimilar: 'Like similar places in your book',
  predFromReceipt: 'Read from the receipt',
  methodEvidence: (card, q) => (card ? `Card — the receipt shows «${q}»` : `Cash — the receipt says «${q}»`),
  methodFromHistory: 'How you usually pay here',
  alsoFiled: (n) => `Filed — and ${n} more from the same place`,
  appVersion: 'Version', // the commit renders beside it in LATIN (audit 2026-10-10)
  jobStalled: 'Stopped before it finished — try again',
  photoSaved: 'Saved',
  photoSaveFailed: 'Could not save',
  photoSaveShort: 'Save',
  photoReadAgain: 'Read again',
  photoAgainShort: 'Again',
  photoCheck: 'Check',
  photoByHand: 'By hand',
  photoRemoved: 'Photo removed',
  photoUndo: 'Undo',
  photoTryNow: 'Try now',
  photoRemove: 'Remove',
  batchReread: 'Read the photos again',
  debugLogSend: '⚑ Send debug log',
  debugLogSent: '⚑ Log sent ✓',
  debugLogPrivacy: 'The photo is already filed for fixing on your Drive; this adds the reading log to your sheet.', // 2026-10-18: auto-filed reads made «never the photo» untrue
  jobsCapped: (n) => `${n} waiting for tomorrow`,
  // Every job card names itself: the shop once we have read one, the time it
  // was taken until then. "No name… that's terrible UX." — his words.
  jobPhotoAt: (time) => `Photo at ${time}`,
  // When the capture time cannot be read. No time beats an invented one.
  jobPhoto: 'Photo',
  jobThumbAlt: 'The photo',
  jobRemoveTitle: 'Remove this photo',
  receiptConfirm: '✓ Log it',
  receiptUnsure: "We're not sure about the marked fields — check them.",
  receiptNotReceipt: 'That photo is not a receipt',
  receiptNotReceiptBody: 'Try again in better light, or enter it yourself.',
  // The way OUT of the verdict — "I can't even go back" was the finding.
  // Taking either exit settles the job, so it never asks again.
  receiptVerdictClose: 'Close',
  receiptFailed: 'We cannot read the receipt. Enter it yourself.',
  receiptTooLarge: 'The photo is too large. Take another.',
  receiptNoQuota: "Today's attempts are used up. Enter it yourself.",
  receiptNotConfigured: 'Receipt reading is not switched on.',

  receiptCashSteer: 'Card purchases log themselves from the bank text',
  receiptDupSms: 'This purchase may already be logged from the bank text.',
  receiptDupPhoto: 'It looks like you photographed this receipt before.',
  // D18a — the strongest of the three: not a guess about a cache, an actual row
  // in his book, shown to him so he judges it rather than trusting us.
  receiptDupBook: 'Your book already has this:',
  receiptDupBookMore: (n) => `and ${n - 1} more like it that day`,
  // The date cell of some row that month cannot be read, so we cannot tell
  // whether it is this one. Said plainly; it never blocks anything.
  receiptDupUndated: 'One expense that month has no readable date — it may be this one.',
  treatAsk: 'I paid for someone else too',
  treatWho: 'Who?',
  meetWith: 'Who was it with?',
  meetFor: 'What was it for?',
  meetForHint: 'e.g. OT Dent planning',
  receiptSaveAnyway: 'Log it anyway',

  receiptQueuedTitle: 'The photo is saved',
  receiptQueuedBody: 'No network right now. We read it as soon as it is back.',

  /**
   * ——— the captain's log. The first-officer register, in English: it reports,
   * it admits, it signs off. No advice, no comparison, nothing to act on.
   */
  logTitle: (month) => `${month}'s book — closed`,
  // E£, like every other English pound figure — audit-screens flags a raw «EGP» after a number (seen 2026-12-13, once the audit rendered this card on day 1).
  logCurrency: 'E£',
  logUnpriced: (n) => `${n} ${n === 1 ? 'expense' : 'expenses'} with no price`,
  logUndated: (n) => `${n} with no clear day`,
  logTo: (initials) => `For Captain ${initials}`,
  // A8 was removed; this took its place — a fact from his own book, once a
  // month, asking nothing.
  logMostOften: (name, times) => `Most visited: ${name} — ${times} times`,
  logSignoff: 'Every expense has its line. All well, Captain.',
  // The closed month in each currency, then summed in his reading unit (2026-11-01).
  logEach: 'In each currency',
  logInHome: (unit) => `All of it in ${unit}`,
  logNative: (unit) => `Paid in ${unit}`,
  logConverted: 'The rest, converted ≈',
  logTotal: 'Total',
  logDismiss: 'Very good',

  // ——— summary
  periodToday: 'Today',
  periodWeek: 'Week',
  periodMonth: 'Month',
  periodYear: 'Year',
  // ——— The Book (M1): Today and Recent became one thing at four zooms.
  tabBook: 'Book',
  todaySpent: 'Spent today', // v4 P3 hero caption
  uncatCount: (n) => `${n} with no category`,
  uncatAction: (n) => (n === 1 ? 'File it →' : 'File them →'),
  // Foreign money is counted on its own — never added into the EGP sum (D8).
  travelApart: 'on its own',
  /**
   * The LEADING form. `travelApart` above is a trailing modifier — it is
   * grammatical after its subject ("24.04 EUR — on its own") and ungrammatical
   * in front of one, where the foreign figure lives in the hero and never
   * enters the sentence. That reuse rendered "on its own · and with them 0 E£",
   * which is not a sentence in either language. One slot, one string.
   */
  travelApartLead: 'Counted on its own',

  // ═══ D20 — the statement review screen ═══
  batchCount: (n, total) => `${n} of ${total} will be logged`,
  batchAll: 'Select all',
  batchNone: 'Untick all',
  batchConfirm: (n) => `✓ Log ${n} ${n === 1 ? 'expense' : 'expenses'}`,
  batchNothing: 'Choose what to log',
  sortLabel: 'Sort',
  sortName: (k) => ({ date: 'Date', amount: 'Largest', name: 'Name' }[k] || String(k)),
  rowsLoading: 'Reading the month from your book…',
  rowsLoadFailed: 'Could not read this month right now — pull refresh to try again.',
  dupTitle: (n) => `${n} rows might be the same expense twice`,
  dupBody: 'Same amount and currency on the same day, or one day apart when one of them is a card payment. Two real purchases can look like this — two coffees are two coffees — so this only points, it never decides.',
  dupTier: (t) => ({
    same: 'Same description',
    similar: 'Nearly the same description',
    different: 'Different descriptions — most likely two real purchases',
  }[t] || null),
  dupUnpriced: (n) => `${n} ${n === 1 ? 'row has' : 'rows have'} no amount, so ${n === 1 ? 'it was' : 'they were'} not compared.`,
  dupOdd: '(different description)',
  // A bank text and his own entry for one purchase can land on two days.
  dupApart: (t) => ['One day apart', { same: 'same description', similar: 'nearly the same description', different: 'different descriptions' }[t]].filter(Boolean).join(' · '),
  rangeShowAll: (w) => `${w} · Show the whole year ✕`,
  rangeShowWeek: (d) => `${d} · Show the whole week ✕`,
  dupNoDescription: '(no description)',
  dupOpenSheet: 'Open the sheet to check them',
  // ═══ U4 — duplicate pairs in the Inbox (06 §3.9, Owner ruling 2026-08-27) ═══
  // «keep this» and «remove that» are the same decision from opposite ends;
  // the removed row goes to the Removed tab and the other one STAYS — said in
  // the words, never implied.
  dupPairTitle: 'Recorded twice?',
  dupPairBody: 'Two rows alike in the book. Choose which one to remove — the other stays as it is.',
  dupPairRemove: 'Remove this row',
  dupKeep: 'Keep this', // a real second purchase — it leaves the look-alike card
  dupPairRemoved: "Removed — moved to the sheet's Removed tab",
  removeConfirm: "Remove this row? It moves to the sheet's Removed tab, so it can be brought back.",
  removeYes: 'Yes, remove it',
  dupPairSurvives: 'and the other stays as it is ✓',
  dupPairFailed: 'It was not removed — try again',
  dupPairGone: 'That row is not in the sheet now — it may already be gone',
  // A door the server does not have yet — the voice button's own era: the
  // state is stated honestly, and no button posts into the void.
  dupNeedsEngine: "The book's engine needs its update first — until it does, review these in the sheet by hand",
  dupGroupBig: (n) => `${n} rows alike — more than a pair, so that review belongs in the sheet`,
  // ═══ U1 — the row edit sheet (06 §3.7; the VR case: booked Cash, was Card) ═══
  editOpen: 'Edit',
  editRowTitle: 'Edit the row',
  editDescription: 'Description',
  editSave: 'Save the change',
  editNothingChanged: 'Nothing changed yet',
  editDone: 'Changed in the sheet ✓',
  // The whole ROW moved — cardConflict is the category's sentence; this is the row's.
  editConflict: 'The row changed in the sheet',
  editConflictUse: "Show the sheet's row",
  editRefused: 'The sheet refused this change',
  editNotFound: 'Could not find the row in the sheet — refresh and look again',
  // No «will send when the network returns» here: nothing replays an edit yet,
  // so that promise would be a lie. The truth: it did not go — try again.
  editOffline: 'The network dropped — it never reached the sheet. Try again.',
  editBadAmount: 'The amount must be a number above zero',
  editBadDate: 'The date must be day/month/year',
  editNeedCurrency: 'Pick the currency with the amount',
  // The refusal names the month it protects — moving a row between months is
  // hand-work in the sheet (docs/09 §4).
  editDateLeavesMonth: (m) => `That date would move the row out of ${m} — moving a row between months happens in the sheet, by hand`,
  batchTooLarge: 'The server takes at most 40 rows per confirm — untick down to 40 and log the rest after.',
  batchOverCap: (n, max) => `${n} ticked — the most in one go is ${max}`,
  batchFailed: 'Could not reach the server — nothing was written. Your ticks are safe; try again.',
  batchSending: 'Logging…',
  batchDeclined: 'Declined — never left your account',
  batchIncoming: 'Money in — not an expense',
  batchPending: 'Still pending',
  batchRoundup: (n) => `Spare change${n ? ` · ${n} movements` : ''}`,
  batchUnclear: 'Could not read it',
  batchNeedCategory: '? category',
  batchDupBook: 'Already in your book',
  undoTooLate: 'Already sent to your book — fix it there if needed',
  outboxLateTitle: 'Too old to log by itself',
  outboxLateNote: (d) => `From ${d} — more than a week ago, so the book will not file it on its own. Add it in the sheet with its date, or drop it.`,
  outboxDupNote: 'This receipt matches an expense already in your book, so it was held back. Send it anyway, or drop it.',
  batchDupBookIntro: 'Your book already has this:',
  batchDupBatch: 'Same as the one above, in this photo',
  batchLeaveOut: "Don't log it",
  batchLeftOut: 'Left out',
  batchDupUnchecked: 'Could not check your book for a duplicate',
  batchDupNoDate: 'No date read, so it could not be checked against your book',
  batchSaveAnyway: 'Log it anyway',
  batchTruncated: (shown, total) => `Showing ${shown} of ${total} — the list is cut off. Photograph the rest.`,
  batchWritten: 'Logged',
  batchEditEntry: 'Edit amount, date or card',
  batchRemoved: 'Removed from your book',
  batchOpening: 'Opening…',
  batchOpenFailed: 'Could not open it — find it in the Book',
  batchSkippedDup: 'Was already logged',
  /**
   * A REFUSAL IS NOT A REPLAY, AND THEY MUST NOT READ THE SAME.
   *
   * `duplicate` means the per-row idempotency key was already seen — WE wrote
   * that row on an earlier attempt, and «was already logged» is exactly true.
   * `book_duplicate` means the server found a matching row in his book and
   * WROTE NOTHING, pending his judgement. One is finished, the other is waiting
   * for him, and collapsing them into one sentence hides an expense that may be
   * real behind a word that says it is handled.
   */
  batchRefusedDup: 'Your book already has one like it — not logged',
  batchRetryPending: 'Will be logged anyway',
  batchErrored: 'Not logged',
  batchPickDay: 'No date on it — pick the day',
  /**
   * NOT named `batchDone` — that key already exists lower in this SAME object
   * (the outbox flush toast), and in a literal the LAST definition silently
   * wins: the three-count header was being shadowed by the one-count toast and
   * rendered «undefined logged ✓» territory while every suite stayed green
   * (verification finding). The dedup check in test-i18n now makes a repeat
   * key a failure, so this class dies with this rename.
   */
  batchSettled: (w, s, e) => `${w} logged ✓${s ? ` · ${s} already there` : ''}${e ? ` · ${e} had trouble` : ''}`,
  batchBack: 'Done — back to the book',
  batchExpired: 'This photo has gone stale — take it again and we will restore your choices',
  batchResnap: 'Photograph it again',
  batchDiscardShort: 'Discard',
  batchDiscarded: 'Review discarded',
  batchUndo: 'Undo',
  batchDiscardedLong: (n) => (n ? `This review and its ${n === 1 ? 'photo are' : `${n} photos are`} discarded` : null),
  batchDiscard: 'Discard this review',
  /**
   * LEAVING AND DISCARDING ARE DIFFERENT ACTS, and one button used to do both.
   * After a settle the only control was «Done — back to the book», and it
   * DESTROYED the draft — including rows the server had refused and never
   * written. Leaving keeps them; discarding says out loud what it throws away.
   */
  batchLeave: 'Leave it for now',
  batchDiscardWaiting: (n) => `Discard — and with it ${n} ${n === 1 ? 'expense' : 'expenses'} that never reached the book`,
  batchWaiting: (n) => `${n} ${n === 1 ? 'expense' : 'expenses'} not logged yet`,
  // The batch advisory's own action. It used to be a sand block whose whole
  // sentence was the button — true, but it did not LOOK like anything to press.
  batchReview: 'Review',

  // ——— foreign money inside a period: the EGP figure is not the whole period.
  andAlso: 'and with them',
  /**
   * No comparison exists for a unit we have no history in (D23, chunk N1b).
   * The percentage is computed from the EGP series; under a euro headline it
   * would be a confident claim about the ASIDE, read as being about the figure
   * it sits beneath. Said rather than silently dropped — a suppressed
   * comparison that explains itself is the house rule.
   */
  chartUnit: (cur) => `in ${cur}`,
  readInUnit: (cur) => `Read in ${cur}`,
  noCompareInUnit: (cur) => `No ${cur} history to compare against yet`,
  foreignNoCompare: 'This period has foreign spending — an EGP-only comparison would not be true',
  foreignUnsized: (n) => `and ${n} foreign ${n === 1 ? 'expense' : 'expenses'} with no price`,
  // D27 — money the all-in figure above does NOT cover: real, in the period,
  // and carrying no rate on its row, so no honest total can include it.
  notConverted: 'not converted yet',
  /**
   * ——— A7: the foreign-money essay, compressed to ONE line. Every rule that
   * suppresses a comparison (foreign money in the period, a lead unit with no
   * history) used to state its own sentence; this line replaces the stack and
   * the full sentences render only behind its tap. It names neither rule on
   * purpose — it is true under each, and the detail is one tap away.
   */
  whyNoCompare: 'No comparison here — see why',
  /**
   * ——— A7: sections carry NAMES instead of stacked prose (north-star §5:
   * «This month», «By method», «Against July»). `sectionAgainst` takes the
   * LOCALIZED period name it compares against; `sectionByMethod` heads the
   * method cards. Consumers: BookView's Month screen (Against), Charts.jsx's
   * PeriodSummary (By method).
   */
  sectionAgainst: (prev) => `Against ${prev}`,
  sectionByMethod: 'By method',
  voiceTitle: 'Tell us what you think',
  voiceHint: 'Tap and talk: what you like and what bothers you. Tap again when you are done.',
  voiceStop: (s) => `Done — send (${s})`,
  voiceSending: 'Sending your voice…',
  voiceSent: 'Arrived ✓ Thank you. We will listen and fix it.',
  voiceFailed: 'It did not arrive. Check the internet and tap «Send again».',
  voiceRetry: 'Send again',
  voiceNoMic: 'The phone did not allow the microphone. Close the app, open it, tap again and choose «Allow». Or send Tarek a WhatsApp voice note.',
  debugShotsTitle: 'Something looks wrong?',
  debugShotsChoose: 'Choose screenshots',
  debugShotsChosen: (n) => (n === 1 ? '1 screenshot chosen — change' : `${n} screenshots chosen — change`),
  debugShotsThumb: (n) => `Screenshot ${n}`,
  debugShotsNote: 'What went wrong? What did you expect?',
  debugShotsSend: 'Send for debugging',
  debugShotsSending: (i, n) => `Sending ${i} of ${n}…`,
  debugShotsSent: (n) => (n === 1 ? 'Sent ✓' : `${n} sent ✓`),
  debugShotsFailed: (n) => `${n} didn't send — check the connection and try again`,
  rollingTitle: 'Weekly average',
  rollingSpan: (days) => `over the last ${days} days`,
  rollingSoon: 'Your weekly average appears after your first full week.',
  sectionWhereItWent: 'Where it went', // the euro book's bird's-eye view, in place of the method split
  topOther: 'Everything else',
  topEmpty: 'No spending in this period yet',
  // A row with no category is a door wherever it appears (M6).
  rowNeedsCategory: 'No category', // v4 P3
  // A2: filed from the merchant memory — he never chose it.
  rowAuto: '· by itself',
  rowAutoTitle: 'This category came from memory, not from you — tap to change it',
  todayNeedCategory: (n) => `${n} ${n === 1 ? 'expense' : 'expenses'} with no category — tap to file them`,
  // The one sentence the week and month lead with (M5).
  lessThan: (prev) => `Less than ${prev} by`,
  moreThan: (prev) => `More than ${prev} by`,
  sameAs: (prev) => `The same as ${prev}`,
  /**
   * ——— E7: the head's words — an observation, never a verdict. «Lighter than
   * July» states what happened and stops: no praise, no blame, no advice
   * (north-star §6.2: we may state «lighter than your usual week» as fact; we
   * may never praise, blame, or advise). The template takes the name of the
   * period the comparison was ACTUALLY computed against — and «than your
   * usual» is deliberately absent: that phrasing is not earned until E6's
   * typical band wires into the head, and BookView's builder refuses it
   * until it is.
   */
  headLighter: (prev) => `Lighter than ${prev}`,
  headHeavier: (prev) => `Heavier than ${prev}`,
  wasThen: 'was',
  /**
   * ——— A4: a method card's prev figure, IN WORDS. A naked «0» under the hero
   * reads as an answer about now; «was 0 — last week» reads as the fact it
   * is. Takes the amount ALREADY FORMATTED (money/moneyRound — this template
   * never invents digits) and the localized period name the header names.
   */
  todayEmptyTitle: 'Nothing logged today yet',
  todayEmptyBody: 'Confirm from the Inbox, or add a new expense.',

  checkTitle: 'Check the app',
  checkRunning: 'Checking…',
  checkAgain: 'Check again',
  checkServerOk: (build, s) => `The server answers · version ${build} · ${s} s`,
  checkServerDown: 'The server does not answer — no signal, or the server is down',
  checkClockOk: "The phone's date matches the book's",
  checkClockOff: (phone, book) => `The phone says ${phone}, the book says ${book} — new entries would get the wrong day`,
  checkPhotosOk: (n) => (n ? `${n} photo${n === 1 ? '' : 's'} on the phone, none stuck` : 'No photos waiting'),
  checkPhotosStuck: (n) => `${n} photo${n === 1 ? '' : 's'} stuck — open Photos and tap «Try now»`,
  checkOutboxEmpty: 'Every entry has reached the book',
  checkOutboxWaiting: (n, age = '', blocked = 0) => `${n} entr${n === 1 ? 'y' : 'ies'} waiting to send${age ? `, oldest ${age}` : ''}${blocked ? ` · ${blocked} need${blocked === 1 ? 's' : ''} you in To review` : ''}`,
  checkStatementNone: 'No statement rows waiting',
  checkStatementWaiting: (n) => `${n} statement row${n === 1 ? '' : 's'} not logged yet — open it from the Book`,
  checkOfflineOk: 'The offline copy is ready',
  checkOfflineMissing: 'No offline copy yet — open the app once with signal',
  checkStorage: (pct) => `Phone storage used by the app: ${pct}%`,
  checkFigures: (age) => `Figures last updated ${age} ago`,
  checkKeptOk: 'The phone has agreed to keep what is waiting here',
  checkKeptNo: 'The phone has not agreed to keep this app\'s data — waiting photos, unsent entries and the setup could be cleared if space runs short. Open it from the home-screen icon',
  setupCopy: 'Copy my setup',
  setupCopyHint: 'Keep it in your password manager. If the phone ever clears the app, paste it on the setup screen.',
  setupCopied: 'Copied. Paste it into your password manager now.',
  setupCopyFailed: 'Could not copy. Press and hold the code below, then Copy.',
  setupCodeHint: 'Saved your setup? Paste it in the first box.',
  checkUnreadable: 'Could not read this part of the phone',
  dayToday: 'Today',
  dayYesterday: 'Yesterday',
  dayLast: (wd) => `Last ${wd}`,
  weekDaysLabel: 'Show a day',
  newWeekTitle: 'A new week has started',
  newWeekBody: 'Last week you spent',
  seeLastWeek: 'See last week',
  pickCount: (n) => (n === 0 ? 'Nothing logged' : n === 1 ? '1 expense' : `${n} expenses`),
  filterLabel: 'Filter',
  dayUndated: 'No clear day',
  thisWeek: 'This week',
  lastWeek: 'Last week',

  // Short enough for a third of 375px — it used to render as "All expen…",
  // an ellipsis on the label of the app's most important figure (finding S6b).
  metricAll: 'All',
  metricVisa: 'Card',
  metricCash: 'Cash',

  vs: 'vs',
  avg: 'average',
  avgPerDay: 'average per day',
  avgPerMonth: 'average per month',
  // Keypad backspace — an aria-label, spoken not seen (A9 residual).
  keypadBackspace: 'Delete',
  // W1 — the chart never draws a zero it does not mean: the true sentence in its place (must contain chartUnit verbatim).
  chartHomeZero: (cur) => `Nothing in ${cur} this period — this chart counts in ${cur} only`,
  // Said ONCE, in place of three tiles each stating the same zero three ways.
  methodAllZero: (cur) => `No ${cur} spending this period to split by method`,
  noComparison: (prev) => `No data for ${prev} to compare against.`,
  // A period with one point has no shape to draw — the figure stands, the
  // chart waits (M7).
  periodJustStarted: (cur) => `${cur} has only just started — the chart appears after another day.`,

  // Rows whose date cell in his sheet is unreadable. Said plainly, not hidden.
  undatedNote: (n) => `${n} ${n === 1 ? 'expense' : 'expenses'} with no clear day — counted in the month total but not in the chart`,

  // Rows written down but never priced. The total is knowably short, so it must
  // not be presented as if it were complete.
  unpricedNote: (n) => `${n} ${n === 1 ? 'expense' : 'expenses'} with no amount — this total is lower than the truth`,

  // ——— connection / write states
  // ——— the Recent tab (D16). His own rows, and one tap to fix any of them.
  recentMonths: 'Months',
  recentEmpty: 'No expenses in this period',
  recentUndatedNote: (n) => `${n} ${n === 1 ? 'expense' : 'expenses'} with no clear day — they show under Month only`,

  // ——— month accountability (D16d). Every gap on the screen has a name.
  uncategorizedLine: 'No category', // the rows' own word (audit r4)
  uncategorizedHint: 'tap to categorise',
  monthTotalLine: 'Month total',

  /**
   * ——— THE PRIORITIES LENS: it states, and never advises.
   *
   * These names are presentation only — categories are the permanent layer, and
   * this map can be re-drawn at any time without touching a single stored value.
   */
  lensTitle: 'By priority',
  lensGroup: (key) => ({
    essentials: 'Essentials',
    health: 'Health',
    joy: 'Joy',
    projects: 'Projects',
  }[key] || String(key)),
  lensRemainder: 'Not in a group', // «Everything else» also named Where-it-went's fold (audit r4)

  /**
   * ——— N7: the priority chips over the Book list — the count is a sentence,
   * never a naked badge. Takes the group name exactly as `lensGroup` says it;
   * there is no second copy of those names.
   */
  priorityCount: (n, group) => `${n} ${n === 1 ? 'expense' : 'expenses'} in «${group}»`,
  /**
   * ——— N7: an emptied filter names its own zero («History: 0» style). The
   * generic empty line would claim the PERIOD is empty — it is not; only the
   * filter is. An empty list is a sentence, never a blank.
   */
  priorityEmpty: (group) => `«${group}»: 0 — no expenses of this kind in this period`,

  /**
   * ——— E3: the month's sentence names its window. The comparison is taken at
   * the SAME POINT (prevAt), so «less than July» on the 24th really means
   * «days 1–24 vs July 1–24» — the words now say what the arithmetic did.
   * The second form covers a shorter previous month (February): its whole
   * self is inside the window.
   */
  windowWords: (days, prev) => `days 1–${days} vs ${prev} 1–${days}`,
  windowWordsWholePrev: (days, prev) => `days 1–${days} vs all of ${prev}`,

  // ——— N6: the month picker sheet — the month heading became a door.
  monthPickerTitle: 'Choose the month',
  monthPickerClose: 'Close',

  // ——— the sheet itself, one tap away (A7). The whole promise is that his
  // book is untouched; this is what lets him check rather than take our word.
  openTheSheet: 'Open the sheet ↗',


  // ——— the sheet's address, on the setup screen (A7) — optional.
  setupSheet: 'Sheet link (optional)',
  settingsHelp: 'Help',
  langName: 'English',
  themeLabel: 'Theme',
  themeAuto: 'Auto',
  themeLight: 'Light',
  themeNight: 'Night',
  settingsLook: 'Look', // R10 display settings
  frostLabel: 'Glass',
  lookSheer: 'Sheer', lookDesigned: 'Standard', lookDeep: 'Frosted',
  atmosphereLabel: 'Tint',  // was «Light» — it sat under the Theme switch's own «Light» (audit 2026-10-20)
  lookMorning: 'Morning', lookGolden: 'Golden', lookDusk: 'Dusk',
  zoomLabel: 'Text size',
  zoomSmaller: 'Smaller',
  zoomBigger: 'Bigger',
  coachTitle: 'Put Masareef on your home screen', // v4 P2 install coach
  coachBody: 'So it opens like any other app',
  coachStep1: 'Tap the Share button below',
  coachStep2: 'Choose «Add to Home Screen»',
  coachStep3: 'Tap «Add» at the top right',
  coachGotIt: 'Got it',
  coachLater: 'Later',
  setupBadgeNote: 'We ask once, only so the review count can show on the app icon — we never send notifications.',
  setupSheetHint: 'Shows the "Open the sheet" button. Leave it empty and no button appears.',

  // ——— the manual refresh (D16c). A BUTTON, never a gesture.
  refresh: 'Refresh',
  synced: 'Updated', // the sync pill: «Updated 9:40» (v4 P3)
  refreshing: 'Refreshing…',
  refreshFailed: 'Could not refresh — try again',

  /**
   * ——— S1: the settings sheet behind the cog (Owner ruling 2026-08-27).
   * `settingsTitle` names the cog AND the sheet — one concept, one string
   * (A8's law). The quiet note under the currency control says plainly what
   * the control does, because this is the only place its meaning is stated.
   */
  settingsTitle: 'Settings',
  settingsClose: 'Close',
  settingsLangCurrency: 'Currency & language',
  settingsLanguage: 'Language',
  // The name this phone shows (state/appName.js). Empty = the default name.
  settingsAppName: 'App name',
  settingsAppNameSave: 'Save',
  settingsCurrency: 'Currency',
  settingsCurrencyNote: 'Which unit the Book reads in. Nothing is converted here: pound rows count at the euro value stamped when they were logged, and rows without one are listed apart.',

  offline: 'No network — this is the last saved data',
  saving: 'Saving…',
  saved: 'Logged ✓',
  // The batch's result (M4). Each card still states its own outcome; these
  // summarise the run.
  batchDone: (n) => `${n} logged ✓`,
  batchPartly: (ok, bad) => `${ok} logged · ${bad} need a look`,
  alreadyFixed: 'Already logged ✓',
  queued: 'Will log when the network is back',
  genericError: 'Something went wrong. Try again',
  crashTitle: 'Something stopped',
  crashBody: 'Nothing was lost — every expense is in the sheet as it was. Open it again.',
  crashRetry: 'Open again',

  // ——— outbox
  outboxStaleTitle: 'Still saved — log it?',
  outboxStaleNote: "This was saved here a while ago and we are not sure it arrived. If you cannot find it in the sheet, tap log.",
  outboxSend: 'Log it',
  outboxDrop: 'Discard it',

  // ——— setup
  setupTitle: 'Set up Masareef',
  setupBody: 'Paste the deployment URL (/exec) and the secret. They are stored on this device only, and never sent in any link.',
  setupUrl: '/exec URL',
  setupSecret: 'Secret',
  setupTest: 'Test the connection',
  setupTesting: 'Testing…',
  setupNeedBoth: 'Both the URL and the secret are needed',
  setupBadSecret: 'Wrong secret',
  setupUnreachable: 'Cannot reach it. Check the URL ends in /exec and the deployment is set to Anyone.',
};

/**
 * HIS CATEGORIES, IN ENGLISH — which is to say, unchanged.
 *
 * The Arabic locale maps each frozen value to an Arabic label (finding M2). In
 * English the label IS the value: these are the strings on his own rows, and
 * this install belongs to Tarek, who reads them as written.
 *
 * It exists so the two locales have the same SHAPE. A `categoryLabel` that
 * existed in one file and not the other would render `undefined` on every chip
 * in this app — which is precisely what test-i18n compares key sets to prevent.
 */
const categoryLabel = (c) => (typeof c === 'string' ? c : '');

// The server returns English month names (they mirror his tab names), so in
// English they pass straight through — the lookup exists so that an UNMAPPED
// name still renders as itself rather than blanking.
const monthName = (name) => name || '';

const WEEK_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const MONTH_LABELS = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];

/**
 * `prevLog.name` is his TAB name — opaque, echoed, never parsed. In English the
 * three-letter tab is already readable, so it passes through; the map exists so
 * the two locales have the same shape and the same fall-through behaviour.
 */
const MONTH_BY_TAB = {
  Jan: 'January', Feb: 'February', Mar: 'March', Apr: 'April',
  May: 'May', Jun: 'June', Jul: 'July', Aug: 'August',
  Sep: 'September', Oct: 'October', Nov: 'November', Dec: 'December',
};

const CAPTAIN_INITIALS = 'A.O.';

export const EN_LOCALE = {
  dir: 'ltr',
  lang: 'en',
  S: EN,
  monthName,
  monthByTab: (t) => (typeof t === 'string' ? (MONTH_BY_TAB[t.trim()] || t) : ''),
  categoryLabel,
  WEEK_DAYS,
  MONTH_LABELS,
  CAPTAIN_INITIALS,
  // The toggle's own label, always shown in the language it switches TO.
  switchTo: 'عربي',
};
