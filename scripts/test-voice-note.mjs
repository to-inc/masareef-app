#!/usr/bin/env node
/**
 * «قول رأيك» — THE VOICE NOTE (2026-11-27). One button: tap to talk, tap to send.
 *
 * V1 · the type this phone records: iOS's audio/mp4 first, webm where that is all there is
 * V2 · no MediaRecorder or no microphone API → the button is not offered
 * V3 · a recording resolves its blob, its type and its seconds, and RELEASES the microphone
 * V4 · a refused microphone throws (the button then says what to do), and holds nothing
 * V5 · it stops itself at the limit
 * V6 · the send carries base64 of the exact bytes, the type and the batch; a thrown network error is { ok:false }
 * V7 · the button shows only on a server that advertises voice_note (and a phone that can record)
 * V8 · the button renders big, labelled «قول رأيك», with its hint
 * V9 · the grid offers only the book's own categories when the server names them; an older server changes nothing
 */
import { createServer } from 'vite';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0;
const failures = [];
const ok = (c, id, label) => { if (c) { pass++; console.log(`PASS ${id}`); } else failures.push(`${id} ${label}`); };

class FakeMR {
  static types = ['audio/mp4'];
  static isTypeSupported(t) { return FakeMR.types.includes(t); }
  constructor(stream, opts) { this.stream = stream; this.mimeType = (opts && opts.mimeType) || ''; this.state = 'inactive'; }
  start() { this.state = 'recording'; this.ondataavailable({ data: new Blob([new Uint8Array([1, 2, 3])]) }); }
  stop() { this.state = 'inactive'; this.ondataavailable({ data: new Blob([new Uint8Array([4])]) }); this.onstop(); }
}
const fakeNav = (refuse = false) => {
  const tracks = [{ stopped: false, stop() { this.stopped = true; } }];
  return { tracks, nav: { mediaDevices: { getUserMedia: async () => { if (refuse) throw new Error('NotAllowedError'); return { getTracks: () => tracks }; } } } };
};

const vite = await createServer({ root, server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
try {
  const V = await vite.ssrLoadModule('/src/state/voiceNote.js');

  // V1
  FakeMR.types = ['audio/mp4', 'audio/webm'];
  const a = V.pickType(FakeMR);
  FakeMR.types = ['audio/webm'];
  const b = V.pickType(FakeMR);
  FakeMR.types = [];
  const c = V.pickType(FakeMR);
  FakeMR.types = ['audio/mp4'];
  ok(a === 'audio/mp4' && b === 'audio/webm' && c === null && V.pickType(undefined) === null, 'V1', `types ${a} / ${b} / ${c}`);

  // V2
  ok(V.canRecord(fakeNav().nav, FakeMR) === true && V.canRecord({}, FakeMR) === false && V.canRecord(fakeNav().nav, undefined) === false,
    'V2', 'canRecord does not follow the phone');

  // V3
  { const { nav, tracks } = fakeNav(); let t = 1000;
    const r = V.createRecorder({ nav, MR: FakeMR, now: () => t, setTimer: () => 1, clearTimer: () => {} });
    await r.start(); t += 12400;
    const take = await r.stop();
    const bytes = take && new Uint8Array(await take.blob.arrayBuffer());
    ok(take && take.type === 'audio/mp4' && take.seconds === 12 && bytes.join(',') === '1,2,3,4' && tracks[0].stopped,
      'V3', `take ${JSON.stringify(take && { type: take.type, seconds: take.seconds })} bytes ${bytes} released ${tracks[0].stopped}`);
  }

  // V4
  { const { nav } = fakeNav(true); let threw = false;
    const r = V.createRecorder({ nav, MR: FakeMR, setTimer: () => 1, clearTimer: () => {} });
    try { await r.start(); } catch { threw = true; }
    ok(threw && (await r.stop()) === null, 'V4', 'a refused microphone must throw and hold nothing');
  }

  // V5
  { const { nav } = fakeNav(); let limit = 0, armed = null;
    const r = V.createRecorder({ nav, MR: FakeMR, maxSeconds: 180, onLimit: () => limit++, setTimer: (fn, ms) => { armed = ms; fn(); return 1; }, clearTimer: () => {} });
    await r.start();
    ok(limit === 1 && armed === 180000, 'V5', `limit fired ${limit}× at ${armed} ms`);
    await r.stop();
  }

  // V6
  { let got = null;
    const blob = new Blob([new Uint8Array([65, 66, 67, 68])], { type: 'audio/mp4' });
    const r = await V.sendRecording({ blob, type: 'audio/mp4' }, { send: async (x) => { got = x; return { ok: true }; }, batch: 'Vx12ab34' });
    const down = await V.sendRecording({ blob, type: 'audio/mp4' }, { send: async () => { throw new Error('offline'); }, batch: 'b' });
    ok(r.ok && got.audio === 'QUJDRA==' && got.mediaType === 'audio/mp4' && got.batch === 'Vx12ab34' && down.ok === false,
      'V6', `sent ${JSON.stringify(got)} / offline ${JSON.stringify(down)}`);
  }

  // V7 + V8
  globalThis.MediaRecorder = FakeMR;
  const { nav } = fakeNav();
  Object.defineProperty(globalThis, 'navigator', { value: { ...nav, userAgent: 'node' }, configurable: true });
  const { default: SettingsSheet, VoiceNote } = await vite.ssrLoadModule('/src/views/SettingsSheet.jsx');
  const { S } = await vite.ssrLoadModule('/src/i18n/strings.js');
  const noop = () => {};
  const sheet = (actions) => renderToStaticMarkup(createElement(SettingsSheet, { displayCurrency: 'EGP', onFlipCurrency: noop, onClose: noop, build: { actions } }));
  ok(/data-voice-note/.test(sheet(['ping', 'voice_note'])) && !/data-voice-note/.test(sheet(['ping', 'debug_shot'])),
    'V7', 'the voice button must follow the server\'s voice_note');
  const btn = renderToStaticMarkup(createElement(VoiceNote, { send: async () => ({ ok: true }) }));
  ok(btn.includes(S.voiceTitle) && btn.includes(S.voiceHint) && /data-phase="idle"/.test(btn) && /<button/.test(btn),
    'V8', `the idle button reads «${S.voiceTitle}» with its hint`);

  // V9
  const { bookCategories, orderCategories } = await vite.ssrLoadModule('/src/state/catOrder.js');
  const { CATEGORIES } = await vite.ssrLoadModule('/src/lib/constants.js');
  const dad = ['Eating out', 'Groceries', 'Elect. Recharge ', 'Gifts'];
  const mine = bookCategories({ categoryNames: dad });
  ok(mine.join('|') === 'Eating out|Groceries|Gifts|Elect. Recharge'.split('|').filter((x) => CATEGORIES.includes(x)).sort((x, y) => CATEGORIES.indexOf(x) - CATEGORIES.indexOf(y)).join('|')
    && bookCategories({ actions: [] }) === CATEGORIES && bookCategories(null) === CATEGORIES
    && orderCategories(null, mine).length === 4 && !orderCategories({ Gifts: 3 }, mine).includes('Business meetings'),
    'V9', `book list ${mine.join(', ')}`);
} finally {
  await vite.close();
}

if (failures.length) {
  console.log(`❌ voice-note — ${failures.length} / ${pass + failures.length} failed:\n  - ${failures.join('\n  - ')}`);
  process.exit(1);
}
console.log(`✅ all ${pass} voice-note checks passed · one button records, releases the mic and sends; the grid shows only the book's categories`);
