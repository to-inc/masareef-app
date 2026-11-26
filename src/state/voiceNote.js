/**
 * «قول رأيك» — ONE BUTTON, HIS VOICE (Tarek, 2026-11-27: «feedback must be very simple
 * for Dad, maybe just recording his voice»). Tap to talk, tap to send. The recording goes
 * to the server's `voice_note`, which saves it beside the debug screenshots, where the
 * daily fix task transcribes it on the Mac. No typing, no form, no choices.
 *
 * iOS: MediaRecorder ships in Safari 14.1 / iOS 14.5 and records audio/mp4 (AAC);
 * webkit.org/blog/11353. Recording needs a microphone grant, which iOS asks for on the
 * first tap. The logic is injected (media, recorder) so the suite can run it without a phone.
 */

export const MAX_SECONDS = 180;   // three minutes is a long voice note; the recorder stops itself there

/** The first audio type this phone can record: iOS answers audio/mp4, Chrome audio/webm. */
export function pickType(MR = globalThis.MediaRecorder) {
  if (!MR) return null;
  const can = typeof MR.isTypeSupported === 'function' ? (t) => MR.isTypeSupported(t) : () => false;
  for (const t of ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/aac', 'audio/ogg']) if (can(t)) return t;
  return typeof MR.isTypeSupported === 'function' ? null : 'audio/mp4';
}

/** Can this phone record at all? The button is not shown where it could only fail. */
export const canRecord = (nav = globalThis.navigator, MR = globalThis.MediaRecorder) =>
  !!(nav && nav.mediaDevices && typeof nav.mediaDevices.getUserMedia === 'function' && MR && pickType(MR));

export async function blobToBase64(blob) {
  const buf = new Uint8Array(await blob.arrayBuffer());
  let s = '';
  for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
  return btoa(s);
}

/**
 * start() asks for the microphone and records; stop() resolves { blob, type, seconds }.
 * It stops itself at MAX_SECONDS (onLimit fires, so the caller sends what it has).
 * The microphone is always released — iOS shows its orange dot until every track ends.
 */
export function createRecorder({ nav = globalThis.navigator, MR = globalThis.MediaRecorder, now = () => Date.now(),
  maxSeconds = MAX_SECONDS, onLimit = () => {}, setTimer = setTimeout, clearTimer = clearTimeout } = {}) {
  let rec = null, stream = null, chunks = [], t0 = 0, timer = null, done = null;
  const release = () => { if (stream) stream.getTracks().forEach((t) => t.stop()); stream = null; if (timer) clearTimer(timer); timer = null; };
  return {
    async start() {
      const type = pickType(MR);
      stream = await nav.mediaDevices.getUserMedia({ audio: true });
      try { rec = type ? new MR(stream, { mimeType: type }) : new MR(stream); }
      catch (err) { release(); throw err; }
      chunks = [];
      done = new Promise((resolve) => {
        rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
        rec.onstop = () => {
          const kind = (rec.mimeType || type || 'audio/mp4');
          release();
          resolve({ blob: new Blob(chunks, { type: kind }), type: kind, seconds: Math.max(1, Math.round((now() - t0) / 1000)) });
        };
      });
      t0 = now();
      rec.start(1000);
      timer = setTimer(() => { onLimit(); }, maxSeconds * 1000);
    },
    stop() {
      if (!rec) return Promise.resolve(null);
      if (rec.state !== 'inactive') rec.stop();
      return done;
    },
    cancel() { try { if (rec && rec.state !== 'inactive') { rec.onstop = null; rec.stop(); } } catch { /* already stopped */ } release(); rec = null; },
  };
}

/** Send one recording. Resolves the server's answer; a thrown network error becomes { ok:false }. */
export async function sendRecording({ blob, type }, { send, batch }) {
  try {
    const audio = await blobToBase64(blob);
    return await send({ audio, mediaType: type, batch });
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err) };
  }
}
