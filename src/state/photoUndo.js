/**
 * UNDO RIGHT WHERE IT WAS (Tarek, 2026-11-01, Undo design B; ported 2026-12-13).
 * A removed photo folds into one line in the list it left, with its Undo, for
 * UNDO_MS; then it is gone. This holds the one photo that may still come back, so
 * every list that shows photos can draw it in its old place.
 *
 * The bottom «Photo removed · Undo» bar stays as the FALLBACK: a list that draws the
 * folded row says so (`hostRemoved`), and the shell shows the bar only when none
 * does — the Photos card folded or left, a tab with no photo list, a Receipt stage
 * other than idle. (Receipt's «Remove this photo» returns to idle, whose list hosts it.)
 * One photo at a time: a second remove inside the six seconds replaces the first's
 * Undo (the first stays removed), exactly as the bar always did.
 */
import { onJobRemoved, restoreJob } from './receiptRunner.js';
import { UNDO_MS } from '../lib/constants.js';

let state = { job: null, hosts: 0, until: 0 };
let timer = null;
const subs = new Set();
const set = (next) => { state = { ...state, ...next }; subs.forEach((fn) => fn()); };

onJobRemoved((job) => {
  clearTimeout(timer);
  set({ job, until: Date.now() + UNDO_MS });
  timer = setTimeout(() => set({ job: null }), UNDO_MS);
});

/** `{ job, hosts, until }` — a stable object between changes (useSyncExternalStore). */
export const photoUndoState = () => state;
export const onPhotoUndo = (fn) => { subs.add(fn); return () => subs.delete(fn); };

/** A list drawing the folded row registers while it does; returns the release. */
export function hostRemoved() {
  set({ hosts: state.hosts + 1 });
  return () => set({ hosts: Math.max(0, state.hosts - 1) });
}

export function undoRemove() {
  const { job } = state;
  clearTimeout(timer);
  set({ job: null });
  return job ? restoreJob(job) : Promise.resolve();
}

/**
 * The list as it is now, with the removed photo put back where it sat. Lists come
 * sorted by queuedAt (receiptQueue.all) and Undo restores the job as it was, so its
 * place is found by time — no memory of the last render is needed. Pure.
 */
export function withGhost(list, removed) {
  if (!removed || list.some((j) => j.id === removed.id)) return list;
  const t = Number(removed.queuedAt);
  const at = list.findIndex((j) => Number(j.queuedAt) > t);
  const out = list.slice();
  out.splice(at < 0 ? out.length : at, 0, removed);
  return out;
}
