import { CATEGORIES } from '../lib/constants.js';
import { loadBuild } from './capabilities.js';

/**
 * THE LABELS THIS BOOK TAKES (audit 2026-11-27, Fable's second opinion, verified):
 * CATEGORIES is every install's list — Tarek's eleven extras included — so Dad's grid
 * offered labels his sheet does not have, and a tap on one wrote ❓ or was refused.
 * The server now names its own (`build.categoryNames`); an older server says nothing,
 * and then the grid stays exactly as it was.
 */
export function bookCategories(build = loadBuild()) {
  const names = build && Array.isArray(build.categoryNames) ? build.categoryNames.map((c) => String(c).trim()) : null;
  return names && names.length ? CATEGORIES.filter((c) => names.includes(c)) : CATEGORIES;
}

/**
 * THE ORDER OF EVERY CATEGORY GRID (Tarek, 2026-10-10: «reorganise the categories
 * with two sorts — how often it has been used + categorical proximity»).
 *
 *   1. His most-USED six lead (rows per category this year + last, the server's
 *      `year.catUse`). Those six are also the collapsed short list.
 *   2. Everything else follows by KIN, so related labels sit side by side.
 *
 * Dad's book is not touched: CONSTANTS' «append, never insert» law protects the
 * one-tap row he has learned, so the shell only hands `use` in on a book kept in
 * another unit. With no `use` the grids keep CATEGORIES exactly as before.
 */
// The shelves of the full list (Tarek, 2026-11-01, «A · Shelves» on the Categories
// board): kin groups, each under a small heading. KIN is their concatenation.
const SHELVES = [
  ['food', ['Eating out', 'Groceries']],
  ['home', ['Villa', 'Rent', 'omara2 al behar', 'Utilities', 'Elect. Recharge', 'Water. Recharge', 'Gas', 'Internet', 'Telephone']],
  ['around', ['Car', 'Transportation']],
  ['self', ['Medical', 'Personal expenses', 'Sports']],
  ['free', ['Leisure', 'Hobbies', 'Vacations', 'Madinety club', 'Shams club', 'Officers club']],
  ['giving', ['Gifts', 'Donations', 'fara7']],
  ['work', ['Business meetings', 'Science Pitchers', 'HYS', 'Team']],
  ['pay', ['InstaPay - Services', 'InstaPay - Purchases', 'Taxes and fines']],
];
const KIN = SHELVES.flatMap(([, cs]) => cs);
const LEAD = 6;

export function orderCategories(use, all = bookCategories()) {
  if (!use) return all;
  // The sheet stores some labels with a stray space ('Elect. Recharge '); the
  // grids use trimmed forms, so the counts are keyed the same way (audit).
  const raw = use;
  use = {};
  for (const [k, v] of Object.entries(raw)) use[k.trim()] = (use[k.trim()] || 0) + v;
  const kin = KIN.filter((c) => all.includes(c))
    .concat(all.filter((c) => !KIN.includes(c)));            // a label added later still shows
  const lead = kin.filter((c) => use[c] > 0)
    .sort((a, b) => use[b] - use[a] || kin.indexOf(a) - kin.indexOf(b))
    .slice(0, LEAD);
  return lead.concat(kin.filter((c) => !lead.includes(c)));
}

/**
 * The full list as shelves: his TOP four first, then each kin group minus those
 * four, empty groups dropped. With no `use` (Dad's book) one unheaded shelf in
 * CATEGORIES order, so his grid does not change.
 */
const TOP = 4;
export function shelvesOf(use) {
  const all = orderCategories(use);
  if (!use) return [{ key: null, cats: all }];
  const top = all.slice(0, TOP);
  const rest = SHELVES.map(([key, cs]) => ({ key, cats: cs.filter((c) => all.includes(c) && !top.includes(c)) }));
  const loose = all.filter((c) => !top.includes(c) && !KIN.includes(c));   // a label added later still shows
  return [{ key: 'top', cats: top }, ...rest, ...(loose.length ? [{ key: 'other', cats: loose }] : [])]
    .filter((g) => g.cats.length);
}

let current = orderCategories(null);
let shelves = shelvesOf(null);
/** Called by the shell whenever a summary arrives. */
export function setCategoryUse(use) { current = orderCategories(use); shelves = shelvesOf(use); }
export const allShelves = () => shelves;
export const allCategories = () => current;
export const shortCategories = () => current.slice(0, LEAD);

/**
 * A sheet label → the category it IS, the way the server reads it (its
 * categoryKey_: case-insensitive, spaces collapsed). Null for ❓ and for a label
 * that is no category. «Where it went» tallies and filters through this, so a
 * row saved as «groceries» or «Elect.  Recharge» counts AND shows (audit r2).
 */
const keyOf = (s) => String(s || '').trim().replace(/\s+/g, ' ').toLowerCase();
const BY_KEY = new Map(CATEGORIES.map((c) => [keyOf(c), c]));
export const canonCategory = (label) => BY_KEY.get(keyOf(label)) || null;
export const sameCategory = (label, cat) => canonCategory(label) === cat;
