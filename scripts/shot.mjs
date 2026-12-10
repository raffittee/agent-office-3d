#!/usr/bin/env node
// Screenshot smoke test (P2-11): starts the built server on a free port, opens the demo office in Chromium
// (playwright-core), waits for the scene, saves screenshots and fails on page errors or an empty scene.
//
//   npm run build && npm run shot [-- --out artifacts --sessions 8 --seed 7 --hour 22:30] [--themes] [--thumbs] [--golden]
//     [--query robots=1]  (extra URL parameters for the office page, e.g. the robot instead of the human characters)
//
// --viewport 1280x720 sets the size of the main page; --dialogs also shoots the Settings and Help dialogs (P10-33).
// --golden (P10-19, per theme since P10-10) shoots every theme pack at 08:00, 13:30, 18:30 and 22:30 with the panels
// hidden (golden-<theme>-<hhmm>.png) and checks the mean brightness of the building against that theme's floors
// (GOLDEN_BY_THEME): day is bright, and night, dusk and morning stay readable. `--theme <id>` shoots one pack only, and
// `--floors off` reports the means without failing (to measure a baseline). The golden shots force `season=none`, so
// the floors don't move with the Halloween and holiday overlays (the calendar must not decide whether CI passes).

// --themes also switches live to every theme pack and saves theme-<id>.png (P4-02: no page errors, state kept).
// --thumbs writes each theme's picker thumbnail to themes/<id>/thumb.webp, 400x250 (the picker shows it at about 130 px; run
// after changing a built-in theme; the season overlay is off, so the calendar never decides what a thumbnail looks like).
//
// Browser: $CHROME_PATH if set, else the installed Chrome ("chrome" channel), else Playwright's own Chromium.
// Software WebGL (SwiftShader) is fine: this checks that the office renders, not how fast.
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const args = process.argv.slice(2);
const arg = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : def;
};
const out = resolve(root, arg('out', 'artifacts'));
const sessions = Number(arg('sessions', '8'));
const seed = Number(arg('seed', '7'));
const hour = arg('hour', '');
const allThemes = args.includes('--themes') || args.includes('--thumbs');
const thumbs = args.includes('--thumbs');
const golden = args.includes('--golden');
const query = arg('query', '');
// --viewport 700x800 sets the size of the main page (office.png, selected.png); the golden and theme shots keep 1600x900
const vp = /^(\d+)x(\d+)$/.exec(arg('viewport', '1600x900'));
if (!vp) throw new Error('--viewport must look like 1280x720');
const viewport = { width: Number(vp[1]), height: Number(vp[2]) };
const extra = query ? `&${new URLSearchParams(query).toString()}` : '';
/** Hours of the golden shots, and the lowest mean brightness (0..255, of the building's own pixels) each must have. */
const HOURS = ['08:00', '13:30', '18:30', '22:30'];
/**
 * The lowest mean brightness per theme and hour. `modern` is the reference. The others sit about 12% below the mean
 * measured after the P10-10 refresh (never below 40): a dark pack is allowed to be darker, not unreadable.
 */
const GOLDEN_BY_THEME = {
  modern: { '08:00': 140, '13:30': 140, '18:30': 90, '22:30': 55 },
  // measured after the refresh (season=none): cabin 163/162/109/69, industrial 148/148/103/69,
  // startup 174/175/122/79, traditional 161/163/114/75
  cabin: { '08:00': 143, '13:30': 142, '18:30': 95, '22:30': 60 },
  industrial: { '08:00': 130, '13:30': 130, '18:30': 90, '22:30': 60 },
  startup: { '08:00': 153, '13:30': 154, '18:30': 107, '22:30': 69 },
  traditional: { '08:00': 141, '13:30': 143, '18:30': 100, '22:30': 66 },
};
const onlyTheme = arg('theme', '');
const goldenThemes = onlyTheme ? [onlyTheme] : Object.keys(GOLDEN_BY_THEME);
const enforceFloors = arg('floors', 'on') !== 'off';

/** Scales a PNG down and re-encodes it as WebP in the browser (Chrome encodes WebP; Playwright's screenshots are PNG or JPEG only). */
async function toWebp(page, png, width, height, quality = 0.82) {
  const b64 = await page.evaluate(
    async ({ data, width, height, quality }) => {
      const bmp = await createImageBitmap(new Blob([Uint8Array.from(atob(data), (ch) => ch.charCodeAt(0))], { type: 'image/png' }));
      const c = new OffscreenCanvas(width, height);
      const g = c.getContext('2d');
      g.imageSmoothingQuality = 'high';
      g.drawImage(bmp, 0, 0, width, height);
      const blob = await c.convertToBlob({ type: 'image/webp', quality });
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let bin = '';
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      return btoa(bin);
    },
    { data: png.toString('base64'), width, height, quality },
  );
  return Buffer.from(b64, 'base64');
}

const freePort = () =>
  new Promise((ok, fail) => {
    const s = createServer();
    s.once('error', fail);
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => ok(port));
    });
  });

async function launch() {
  const flags = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
  if (process.env.CHROME_PATH) return chromium.launch({ executablePath: process.env.CHROME_PATH, args: flags });
  try {
    return await chromium.launch({ channel: 'chrome', args: flags });
  } catch {
    return chromium.launch({ args: flags });
  }
}

async function main() {
  mkdirSync(out, { recursive: true });
  const port = await freePort();
  const data = mkdtempSync(join(tmpdir(), 'agent-office-shot-'));
  const server = spawn(process.execPath, [join(root, 'dist/server/index.js')], {
    env: { ...process.env, AGENT_OFFICE_PORT: String(port), AGENT_OFFICE_DATA_DIR: data, AGENT_OFFICE_CLAUDE_DIRS: join(data, 'none') },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let serverLog = '';
  server.stdout.on('data', (d) => (serverLog += d));
  server.stderr.on('data', (d) => (serverLog += d));
  const browser = await launch();
  const errors = [];
  // On the high tier the post-processing chain is loaded on demand (P10-04): wait for it, so the shot shows it.
  const settled = async (p) => {
    if (new URLSearchParams(query).get('quality') !== 'high') return;
    await p.waitForFunction(() => window.agentOffice.world.stats().postfx.composer, null, { timeout: 120_000 }).catch(() => errors.push('postfx: the post-processing chain did not start on high'));
  };
  try {
    // wait for the server
    for (let i = 0; i < 50; i++) {
      try {
        const r = await fetch(`http://127.0.0.1:${port}/api/health`);
        if (r.ok) break;
      } catch {
        // not up yet
      }
      await new Promise((r) => setTimeout(r, 200));
    }
    const page = await browser.newPage({ viewport });
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => m.type() === 'error' && errors.push(`console: ${m.text()}`));
    await page.goto(`http://127.0.0.1:${port}/?mock=1&seed=${seed}&sessions=${sessions}${hour ? `&hour=${encodeURIComponent(hour)}` : ''}${thumbs ? '&season=none' : ''}${extra}`);
    await page.waitForFunction(() => window.agentOffice?.world?.stats().agents > 0, null, { timeout: 30_000 });
    await settled(page);
    await page.waitForTimeout(6000);
    const overview = await page.evaluate(() => window.agentOffice.world.stats());
    await page.screenshot({ path: join(out, 'office.png') });
    // a selected agent, with its drawer
    if (await page.isVisible('.ui-agent')) await page.click('.ui-agent');
    else {
      // the list starts collapsed in a narrow window (P10-32): select through the world, as a click in the office would
      const id = await page.evaluate(() => window.agentOffice.store.snapshot.agents.find((a) => a.status !== 'offline' && !a.parentId)?.id);
      await page.evaluate((agentId) => window.agentOffice.world.select({ type: 'agent', id: agentId }, { focus: true }), id);
    }
    await page.waitForTimeout(2500);
    await page.screenshot({ path: join(out, 'selected.png') });
    const drawer = await page.isVisible('.ui-drawer');
    // --dialogs: the Settings and Help dialogs too (settings.png, help.png), to look at them in a narrow window
    if (args.includes('--dialogs')) {
      for (const [key, name] of [[',', 'settings'], ['?', 'help']]) {
        await page.keyboard.press(key);
        await page.waitForTimeout(700);
        await page.screenshot({ path: join(out, `${name}.png`) });
        await page.keyboard.press('Escape');
        await page.waitForTimeout(300);
      }
    }
    const themes = {};
    if (allThemes) {
      await page.keyboard.press('Escape');
      await page.evaluate(() => window.agentOffice.world.overview());
      const ids = await page.evaluate(() => window.agentOffice.themes().map((t) => t.look.id));
      for (const id of ids) {
        const agents = await page.evaluate(() => window.agentOffice.world.stats().agents);
        await page.evaluate((theme) => window.agentOffice.world.setOptions({ theme }), id);
        await page.waitForTimeout(3500);
        const stats = await page.evaluate(() => window.agentOffice.world.stats());
        themes[id] = { calls: stats.calls, triangles: stats.triangles, agents: stats.agents, keptAgents: stats.agents >= agents };
        await page.screenshot({ path: join(out, `theme-${id}.png`) });
        if (thumbs) {
          await page.evaluate(() => document.getElementById('ui').style.setProperty('visibility', 'hidden'));
          await page.evaluate(() => document.getElementById('labels').style.setProperty('visibility', 'hidden'));
          const shot = await page.screenshot({ clip: { x: 400, y: 170, width: 800, height: 500 }, scale: 'css' });
          writeFileSync(join(root, 'themes', id, 'thumb.webp'), await toWebp(page, shot, 400, 250));
          await page.evaluate(() => document.getElementById('ui').style.removeProperty('visibility'));
          await page.evaluate(() => document.getElementById('labels').style.removeProperty('visibility'));
        }
      }
    }
    // the theme preview page (P4-10): every kind of the example pack, its models included
    let preview = null;
    if (allThemes) {
      const pv = await browser.newPage({ viewport: { width: 1600, height: 900 } });
      pv.on('pageerror', (e) => errors.push(`preview pageerror: ${e.message}`));
      pv.on('console', (m) => m.type() === 'error' && errors.push(`preview console: ${m.text()}`));
      await pv.goto(`http://127.0.0.1:${port}/preview.html?theme=cabin`);
      await pv.waitForFunction(() => document.querySelectorAll('.pv-label.is-model').length > 0, null, { timeout: 30_000 }).catch(() => errors.push('preview: the example models did not load'));
      await pv.waitForTimeout(1000);
      preview = await pv.evaluate(() => ({ labels: document.querySelectorAll('.pv-label').length, models: document.querySelectorAll('.pv-label.is-model').length }));
      await pv.screenshot({ path: join(out, 'preview.png') });
      await pv.close();
    }
    // golden shots (P10-19): each hour on a fresh page, panels hidden, mean brightness of the building measured
    const goldenStats = {};
    if (golden) {
      await page.close(); // the software renderer is slow: don't let this page compete for it
      for (const id of goldenThemes) {
        goldenStats[id] = {};
        for (const h of HOURS) {
          const gp = await browser.newPage({ viewport: { width: 1600, height: 900 } });
          gp.on('pageerror', (e) => errors.push(`golden ${id} ${h} pageerror: ${e.message}`));
          await gp.goto(`http://127.0.0.1:${port}/?mock=1&seed=${seed}&sessions=${sessions}&hour=${encodeURIComponent(h)}&theme=${encodeURIComponent(id)}&season=none${extra}`);
          await gp.waitForFunction(() => window.agentOffice?.world?.stats().agents > 0, null, { timeout: 30_000 });
          await settled(gp);
          await gp.evaluate(() => {
            document.getElementById('ui').style.visibility = 'hidden';
            document.getElementById('labels').style.visibility = 'hidden';
          });
          await gp.waitForTimeout(6000);
          const png = await gp.screenshot({ path: join(out, `golden-${id}-${h.replace(':', '')}.png`), timeout: 180_000 }); // a frame of the post-processing chain takes seconds in software
          goldenStats[id][h] = await gp.evaluate(async (b64) => {
            const bytes = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0));
            const bmp = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
            const c = new OffscreenCanvas(bmp.width, bmp.height).getContext('2d');
            c.drawImage(bmp, 0, 0);
            const d = c.getImageData(0, 0, bmp.width, bmp.height).data;
            // the sky is the background: it's the most common color along the top edge, so skip pixels close to it
            const key = (i) => `${d[i] >> 4},${d[i + 1] >> 4},${d[i + 2] >> 4}`;
            const sky = new Set();
            for (let x = 0; x < bmp.width; x += 7) for (const y of [2, 40, 80]) sky.add(key((y * bmp.width + x) * 4));
            let sum = 0;
            let n = 0;
            for (let i = 0; i < d.length; i += 16) {
              if (sky.has(key(i))) continue;
              sum += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
              n++;
            }
            return { mean: n ? Math.round(sum / n) : 0, share: Math.round((n * 400) / (d.length / 4)) / 100 };
          }, png.toString('base64'));
          await gp.close();
        }
      }
    }
    const result = { overview, drawer, themes, preview, golden: goldenStats, errors };
    writeFileSync(join(out, 'shot.json'), `${JSON.stringify(result, null, 2)}\n`);
    console.log(JSON.stringify(result));
    const problems = [];
    if (errors.length) problems.push('page errors');
    if (!overview.agents || !overview.rooms) problems.push('empty scene');
    if (overview.calls > 300) problems.push(`${overview.calls} draw calls (budget 300)`);
    if (!drawer) problems.push('the details drawer did not open');
    if (golden) {
      for (const id of goldenThemes) {
        const floors = GOLDEN_BY_THEME[id];
        if (!floors) {
          problems.push(`golden ${id}: no floors in GOLDEN_BY_THEME`);
          continue;
        }
        for (const h of HOURS) {
          const g = goldenStats[id][h];
          if (!g || g.share < 0.15) problems.push(`golden ${id} ${h}: the building is not visible`);
          else if (enforceFloors && g.mean < floors[h]) problems.push(`golden ${id} ${h}: mean brightness ${g.mean} is below ${floors[h]}`);
        }
      }
    }
    for (const [id, t] of Object.entries(themes)) {
      if (t.calls > 300) problems.push(`${id}: ${t.calls} draw calls (budget 300)`);
      if (!t.keptAgents) problems.push(`${id}: agents lost on the theme switch`);
    }
    if (problems.length) throw new Error(problems.join(', '));
    console.log(`screenshots in ${out}`);
  } finally {
    await browser.close();
    server.kill();
    try {
      rmSync(data, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      /* Chrome can still be flushing into the temp profile; a leftover temp folder is not a failed shot */
    }
    if (process.exitCode) console.error(serverLog.slice(-2000));
  }
}

main().catch((err) => {
  console.error(`shot: ${err.message}`);
  process.exitCode = 1;
});
