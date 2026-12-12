#!/usr/bin/env node
/**
 * THE BROWSER-LAYOUT GUARD.  `npm run check:layout`
 *
 * ——— WHY IT LIVES OUTSIDE THE SSR BOARD.
 *
 * The ledger-row split — a Latin merchant name («Coffee», «Nile Star Market»)
 * drifting to the row's opposite edge from its own category/method, and
 * colliding with the amount — is a GEOMETRIC defect: two boxes resolving to
 * opposite edges under bidi + CSS grid. `renderToStaticMarkup` produces a
 * string with NO layout, so every other suite is structurally blind to it, and
 * it shipped AUDIT-CLEAN for as long as it shipped. Reasoning about a screenshot
 * missed it too; only a measured `getBoundingClientRect` in a real engine sees
 * it. So this guard boots the real app in headless chromium, at the RTL mobile
 * viewport where the split lives, and measures.
 *
 * ——— THE POSITIVE CONTROL IS ON THE ORACLE ITSELF.
 *
 * After proving the shipped rows are aligned, it re-injects `dir="auto"` onto a
 * description and asserts the split REAPPEARS. A check that cannot fail proves
 * nothing; this one demonstrates, every run, that it can see the very defect it
 * exists for.
 *
 * ——— IT NEEDS A BROWSER, AND SAYS SO.
 *
 * If the chromium binary is absent it FAILS LOUD with the one-line remedy — it
 * never skips. An environment that cannot run the check is a failed
 * verification, not a pass (the honest-render law, applied to the harness).
 */
import { createServer } from 'vite';

let pass = 0;
const failures = [];
const ok = (cond, msg) => { if (cond) pass += 1; else failures.push(msg); };

// The row set the split lives on: Latin-named merchants (the bank prints them
// in Latin), which `dir="auto"` used to resolve LTR and drift to the left.
const LATIN_ROWS = ['Coffee', 'Taqa', 'Uber', 'Café de Flore', 'Nile Star Market'];

// ————————————————————————————————————— boot the REAL app (mock is the default)
const server = await createServer({
  logLevel: 'error',
  // Ephemeral-ish: strictPort false so a running dev server (5173) never clashes.
  server: { port: 5311, strictPort: false },
});
await server.listen();
const origin = (server.resolvedUrls.local[0] || `http://localhost:${server.config.server.port}/`)
  .replace(/\/$/, '');
const url = origin.endsWith(server.config.base.replace(/\/$/, ''))
  ? origin + '/'
  : origin + server.config.base;

// ————————————————————————————————————— chromium, or a loud, honest failure
let chromium;
try {
  ({ chromium } = await import('playwright'));
} catch {
  console.error('❌ layout guard: the `playwright` package is not installed — run:  npm i -D playwright');
  await server.close();
  process.exit(1);
}

let browser;
try {
  try {
    browser = await chromium.launch();
  } catch (e) {
    console.error('❌ layout guard: chromium is not installed — run:  npx playwright install chromium');
    console.error('   (' + String(e && e.message ? e.message : e).split('\n')[0] + ')');
    await server.close();
    process.exit(1);
  }

  const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
  // Arabic, chosen explicitly: English is the default since 2026-12-13, and the split lives in RTL.
  await page.addInitScript(() => localStorage.setItem('masareef.lang', 'ar'));
  await page.goto(url, { waitUntil: 'networkidle' });

  // Arabic locale (chosen above) → RTL, the split's home. Go to the Book tab.
  await page.getByRole('button', { name: /الدفتر|Book/ }).first().click();
  await page.waitForFunction(
    () => [...document.querySelectorAll('button')].some((b) => b.textContent.includes('Coffee')),
    null, { timeout: 5000 },
  );

  // ——— FULL SCREEN (field report, Tarek 2026-10-10: «it's not full screen, there
  // is a white thing at the bottom»). The app frame must reach the screen's bottom
  // edge, and the bottom pixel must be the app, never the bare body behind it.
  // ⚠️ A SIZE CHECK ALONE IS BLIND HERE: desktop Chromium computes 100dvh correctly,
  // only iOS home-screen mode comes up short — so the old frame PASSED a pure
  // size check (measured). The guard therefore also pins the CAUSE: the frame is
  // anchored to the screen's edges (fixed, top 0, bottom 0), never sized by dvh.
  const fullscreen = () => page.evaluate(() => {
    const o = document.querySelector('.ground').parentElement, c = getComputedStyle(o);
    const frame = o.getBoundingClientRect();
    const hit = document.elementFromPoint(5, innerHeight - 2);
    return { top: frame.top, bottom: frame.bottom, vh: innerHeight, pos: c.position, insetTop: c.top, insetBottom: c.bottom,
      dvh: /dvh|vh/.test(o.style.height || ''), app: !!hit && hit !== document.body && hit !== document.documentElement };
  });
  const pinned = (f) => f.pos === 'fixed' && f.insetTop === '0px' && f.insetBottom === '0px' && !f.dvh
    && f.top === 0 && Math.abs(f.bottom - f.vh) <= 1 && f.app;
  const fs = await fullscreen();
  ok(pinned(fs), `FULLSCREEN the app frame is pinned to the screen edges and owns the bottom pixel — ${JSON.stringify(fs)}`);
  // positive control: yesterday's shape (relative + height:100dvh) must be caught
  await page.evaluate(() => { const o = document.querySelector('.ground').parentElement; o.dataset.css = o.style.cssText; o.style.position = 'relative'; o.style.inset = ''; o.style.height = '100dvh'; });
  ok(!pinned(await fullscreen()), 'FULLSCREEN positive control FAILED — the 100dvh frame passed; the guard is blind');
  await page.evaluate(() => { const o = document.querySelector('.ground').parentElement; o.style.cssText = o.dataset.css; });

  // A row's description and its OWN metadata are siblings in the inner block;
  // the split is precisely them resolving to opposite start edges.
  //
  // ⚠️ MEASURE THE TEXT, NOT THE BOX. The description box is stretched to the
  // full column width, so `text-align` moves the GLYPHS inside it while the box
  // edges never move — `getBoundingClientRect()` on the span is blind to the
  // split (the positive control caught exactly this). A Range around the text
  // node gives the tight box the reader actually sees.
  const measure = (names) => page.evaluate((rows) => {
    const dir = getComputedStyle(document.documentElement).direction;
    const startEdge = (r) => (dir === 'rtl' ? Math.round(r.right) : Math.round(r.left));
    const textStart = (el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return startEdge(range.getBoundingClientRect());
    };
    const btns = [...document.querySelectorAll('button')];
    const out = [];
    for (const name of rows) {
      const rb = btns.find((b) => b.textContent.includes(name));
      if (!rb) continue;
      const desc = [...rb.querySelectorAll('span')].find((s) => s.textContent.trim() === name);
      const meta = desc && desc.nextElementSibling; // the category/method line
      if (!desc || !meta) continue;
      out.push({ name, descStart: textStart(desc), metaStart: textStart(meta) });
    }
    return { dir, rows: out };
  }, names);

  const before = await measure(LATIN_ROWS);
  ok(before.dir === 'rtl', `the guard must run RTL to exercise the split (dir=${before.dir})`);
  ok(before.rows.length >= 3,
    `the fixture must render Latin-named rows to measure (got ${before.rows.length})`);
  for (const r of before.rows) {
    ok(Math.abs(r.descStart - r.metaStart) <= 2,
      `[${r.name}] the description and its own metadata must share the row's start edge — `
      + `desc@${r.descStart} vs meta@${r.metaStart}: the row is split`);
  }

  // ——— POSITIVE CONTROL: reintroduce the exact defect, prove the guard sees it.
  const split = await page.evaluate(() => {
    const dir = getComputedStyle(document.documentElement).direction;
    const startEdge = (r) => (dir === 'rtl' ? Math.round(r.right) : Math.round(r.left));
    const textStart = (el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return startEdge(range.getBoundingClientRect());
    };
    const rb = [...document.querySelectorAll('button')].find((b) => b.textContent.includes('Coffee'));
    const desc = [...rb.querySelectorAll('span')].find((s) => s.textContent.trim() === 'Coffee');
    desc.setAttribute('dir', 'auto'); // the removed attribute, put back
    const meta = desc.nextElementSibling;
    return { descStart: textStart(desc), metaStart: textStart(meta) };
  });
  ok(Math.abs(split.descStart - split.metaStart) > 20,
    'positive control FAILED: re-adding dir="auto" did not split the Coffee row '
    + `(desc@${split.descStart} vs meta@${split.metaStart}) — the guard cannot detect the defect it exists for`);

  // ═══ E-010 — THE EDIT SHEET'S BOTTOM SAT UNDER THE TAB BAR ═══
  // `.view-in` kept translateY(0) after its entrance (fill: both), which made
  // the view box the containing block of every position:fixed sheet in it.
  // Measured where he taps: the Save button's centre must hit Save itself.
  {
    await page.locator('button', { hasText: 'Coffee' }).first().click(); // unfold the row…
    await page.getByRole('button', { name: /^(عدّل|Edit)$/ }).first().click(); // …and open its edit sheet
    await page.waitForSelector('[role="dialog"]');
    await page.waitForTimeout(700); // entrance done — the bug lives AFTER it
    const hit = () => page.evaluate(() => {
      const dlg = document.querySelector('[role="dialog"]');
      const btns = [...dlg.querySelectorAll('button')];
      const save = btns[btns.length - 1];
      save.scrollIntoView({ block: 'nearest' });
      const r = save.getBoundingClientRect();
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      // The FRAME is what is pinned (position:fixed; bottom:0) — the dialog inside
      // deliberately hangs its rounded lip RADIUS.sheet below the screen edge.
      return { onSave: !!top && save.contains(top), bottom: Math.round(dlg.parentElement.getBoundingClientRect().bottom), vh: innerHeight };
    });
    const h = await hit();
    // The sheet is anchored to the VIEWPORT: its bottom IS the screen's bottom.
    // («≥» was too loose — under the bug a taller view box put it below the screen.)
    ok(h.onSave && Math.abs(h.bottom - h.vh) <= 2,
      `E010 the edit sheet reaches the screen bottom and its Save is tappable, not under the tab bar — onSave=${h.onSave} sheet@${h.bottom}/${h.vh}`);
    // POSITIVE CONTROL: put the old fill back and the guard must see it.
    await page.evaluate(() => { document.querySelector('.view-in').style.animationFillMode = 'both'; });
    await page.waitForTimeout(50);
    const c = await hit();
    ok(!(c.onSave && Math.abs(c.bottom - c.vh) <= 2),
      `E010 positive control FAILED — fill:both did not push the sheet under the bar (onSave=${c.onSave} sheet@${c.bottom}); the guard is blind`);
  }

  // ═══ R9 — THE CAPTURE SCREENS' ← HEADER, driven for real ═══
  // A name used and never imported (TAP) crashed the dictation screen and no
  // render suite could see it — none mounts the shell in these modes. So walk
  // them: open each from the sheet, see «← name», go back, and fail on ANY
  // page error along the way.
  {
    const ctx = await browser.newContext({ viewport: { width: 375, height: 812 } });
    await ctx.addInitScript(() => localStorage.setItem('masareef.lang', 'en'));
    const pg = await ctx.newPage();
    const errs = []; pg.on('pageerror', (e) => errs.push(e.message));
    await pg.goto(url, { waitUntil: 'networkidle' });
    for (const [mode, name, title] of [['dictate', /Say it/, 'Say the expense'], ['receipt', /Receipt/, 'Receipt']]) {
      await pg.getByRole('button', { name: /^New$/ }).first().click(); await pg.waitForTimeout(500);
      if (mode === 'receipt') {
        // R0 re-cut 2026-10-10: the camera button now opens the iPhone camera itself; a
        // picture handed to its input is what opens «← Receipt» (and starts the read).
        const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
        await pg.locator('[role=dialog] input[type=file][capture]').setInputFiles({ name: 'r.png', mimeType: 'image/png', buffer: png });
        await pg.waitForTimeout(800);
      } else {
        await pg.locator('[role=dialog]').getByRole('button', { name }).first().click(); await pg.waitForTimeout(600);
      }
      if (errs.length) { ok(false, `R9 [${mode}] opening it threw: ${JSON.stringify(errs)}`); break; }
      if (mode === 'receipt') {
        // R0 re-cut (2026-10-18, design audit UX 1): a chosen photo is read BEHIND him — the
        // sheet closes at once and a toast says so; «← Receipt» opens from the Photos list.
        const after = await pg.evaluate(() => ({ sheet: !!document.querySelector('[role=dialog]'), text: document.body.innerText }));
        ok(!after.sheet && /Reading your receipt/.test(after.text), `R9 [receipt] the photo reads behind him: the sheet closes and says so (sheet open: ${after.sheet})`);
        continue;
      }
      const head = await pg.evaluate(() => document.querySelector('header')?.innerText || '');
      ok(head.includes(title) && /[←→]/.test(head), `R9 [${mode}] the screen opens under «← ${title}» (got ${JSON.stringify(head.slice(0, 40))})`);
      await pg.getByRole('button', { name: /^Back to the entry$/ }).click(); await pg.waitForTimeout(500);
      ok(await pg.evaluate(() => !!document.querySelector('[role=dialog]')), `R9 [${mode}] ← returns to the entry sheet`);
      await pg.locator('[role=dialog]').getByRole('button', { name: /^Close$/ }).first().click(); await pg.waitForTimeout(300);
    }
    ok(errs.length === 0, `R9 no page error walking the capture screens — got ${JSON.stringify(errs)}`);
    await ctx.close();
  }

  // ═══ E-003 / E-004 — THE NEW SCREEN'S KEYPAD AND ITS SECOND QUESTION ═══
  // With a «like before» card (every visit after his first entry), «0» and «⌫»
  // sat 44px under the pinned Save bar; and the bar asked «choose a category»
  // with every category chip below the fold. Now: the keypad's last row ends
  // above the bar at scroll 0, the bar carries the categories while it asks,
  // and it does NOT grow when they appear — a bar that grew covered «0» after
  // the first digit, so «60» could not be typed.
  for (const lang of ['ar', 'en']) {
    const ctx = await browser.newContext({ viewport: { width: 375, height: 812 } });
    await ctx.addInitScript((l) => {
      localStorage.setItem('masareef.lang', l);
      localStorage.setItem('masareef.repeats.v1', JSON.stringify([{ description: 'قهوة', category: 'Eating out', method: 'Cash', amount: 60, currency: 'EGP' }]));
    }, lang);
    const pg = await ctx.newPage();
    await pg.goto(url, { waitUntil: 'networkidle' });
    await pg.getByRole('button', { name: /^(جديد|New)$/ }).first().click();
    await pg.waitForSelector('[aria-label="0"]');
    await pg.waitForTimeout(500); // the sheet rises 8px on entry (.view-in) — measure it at rest
    // v4 P4: «جديد» is a sheet; «سجّل» is pinned at its bottom, and the
    // categories sit ON the sheet above the keypad. Measure the button itself.
    const geo = () => pg.evaluate(() => {
      // Scoped to the sheet: the screen underneath (Inbox, on launch) has its own .bigbtn.
      const sheet = document.querySelector('[role=dialog]');
      const save = sheet.querySelector('button.bigbtn');
      const body = sheet.querySelector('[data-sheet-body]');
      const vis = [...sheet.querySelectorAll('[role=group] button.catchip')].filter((b) => {
        const r = b.getBoundingClientRect(); return r.bottom <= save.getBoundingClientRect().top && r.top >= 0 && r.right > 0 && r.left < innerWidth;
      });
      return {
        dockTop: Math.round(save.getBoundingClientRect().top),
        key0: Math.round(document.querySelector('[aria-label="0"]').getBoundingClientRect().bottom),
        chips: vis.length,
        scroll: body.scrollTop,
      };
    });
    const before = await geo();
    ok(before.scroll === 0 && before.key0 <= before.dockTop,
      `E003 [${lang}] with a «like before» card, «0» ends above the Save bar at scroll 0 — key@${before.key0} vs bar@${before.dockTop}`);
    await pg.locator('[aria-label="6"]').click();
    const after = await geo();
    ok(after.chips >= 3, `E004 [${lang}] the categories are on screen at rest, above «سجّل» (v4 P4: on the sheet, not in the bar) — got ${after.chips} visible`);
    ok(after.dockTop === before.dockTop && after.key0 <= after.dockTop,
      `E004 [${lang}] …and the bar does not grow: «0» stays tappable mid-amount — bar ${before.dockTop}→${after.dockTop}, key@${after.key0}`);
    if (lang === 'ar') {
      // POSITIVE CONTROL: a taller card must push «0» under the bar, and the check must see it.
      await pg.evaluate(() => { document.querySelector('.likecard').style.minHeight = '260px'; });
      const ctl = await geo();
      ok(ctl.key0 > ctl.dockTop, `E003 positive control FAILED — a 260px card did not push «0» under the bar (key@${ctl.key0} vs bar@${ctl.dockTop}); the guard is blind`);
    }
    await ctx.close();
  }
  // ═══ «MAKE THE KEYBOARD ALWAYS STICKY» (Tarek, 2026-10-13) ═══
  // His iPhone shows ~730pt to the app (status bar inset + iOS 26's band). There
  // the whole keypad must sit above «Log it» at scroll 0, with no scrolling, even
  // with the quick-descriptions row on the sheet.
  {
    const ctx = await browser.newContext({ viewport: { width: 375, height: 722 } });
    await ctx.addInitScript(() => {
      localStorage.setItem('masareef.lang', 'en');
      localStorage.setItem('masareef.repeats.v1', JSON.stringify([{ description: 'Coffee', category: 'Eating out', method: 'Cash', amount: 60, currency: 'EGP' }]));
    });
    const pg = await ctx.newPage();
    await pg.goto(url, { waitUntil: 'networkidle' });
    await pg.getByRole('button', { name: /^New$/ }).first().click();
    await pg.waitForSelector('[aria-label="0"]');
    await pg.waitForTimeout(500);
    const g = await pg.evaluate(() => {
      const sheet = document.querySelector('[role=dialog]');
      const save = sheet.querySelector('button.bigbtn').getBoundingClientRect();
      const keys = [...sheet.querySelectorAll('button.key')].map((k) => k.getBoundingClientRect());
      return { dock: Math.round(save.top), low: Math.round(Math.max(...keys.map((r) => r.bottom))), minKey: Math.round(Math.min(...keys.map((r) => r.height))),
        scroll: sheet.querySelector('[data-sheet-body]').scrollTop };
    });
    ok(g.scroll === 0 && g.low <= g.dock - 6 && g.minKey >= 48,
      `KEYPAD-FITS on a 722pt screen the whole keypad clears «Log it» with no scrolling, keys ≥ 48pt — lowest key@${g.low} vs Log it@${g.dock}, smallest key ${g.minKey}`);
    await ctx.close();
  }
} finally {
  if (browser) await browser.close();
  await server.close();
}

const report = failures.length
  ? `❌ layout guard — ${failures.length} / ${pass + failures.length} checks failed:\n  - ${failures.join('\n  - ')}`
  : `✅ layout guard — all ${pass} checks passed · ledger rows hold together, and the split is caught when reintroduced`;
console.log(report);
process.exit(failures.length ? 1 : 0);
