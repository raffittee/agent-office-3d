// P8-02: an accelerated soak. Runs the demo simulator, the Office reducer and the client's simulation (pure core, no
// WebGL) on a simulated clock for many hours, as fast as the CPU allows. Every simulated hour it forces a GC and
// records the heap, the agents, rooms and the reducer's bookkeeping; every frame it times the sim's update. The
// report says whether memory stays flat and whether the sim's share of the frame budget holds.
//
// The Boss (P10-18) is on by default, as in the browser: every frame also runs `sim.tickBoss` (its director, its
// walks, an owner who steps away for ten minutes in every hour and an approved action now and then for each agent that
// waits), and every hour the report checks that the Boss never got into the per-agent state (`sim.chars`, the snapshot's
// agents, the boss spot's owner). `--no-boss` turns it off to compare.
//
//   node --expose-gc --import tsx scripts/soak.ts [--hours 8] [--sessions 15] [--seed 7] [--no-boss] [--json out.json]
//
// The browser's own frame time (rendering included) needs a real GPU: use ?stats=1 there (docs/perf.md).
import { writeFileSync } from 'node:fs';
import { createMockOffice } from '../shared/demo/mock';
import { BOSS_ID } from '../client/src/core/boss/ids';
import { DEFAULT_WORLD_OPTIONS } from '../client/src/core/options';
import { Sim } from '../client/src/core/sim/sim';

export interface SoakSample {
  hour: number;
  heapMb: number;
  agents: number;
  rooms: number;
  chars: number;
  feed: number;
  /** The sim's update time per frame this hour, in ms: median and 99th percentile. */
  p50: number;
  p99: number;
  /** Times the Boss was found in the per-agent state this hour (must be 0). */
  bossLeaks: number;
  /** The sim's update plus the Boss's tick per frame, in ms, 99th percentile (equal to p99 without the Boss). */
  p99WithBoss: number;
}

export interface SoakReport {
  hours: number;
  sessions: number;
  frames: number;
  samples: SoakSample[];
  /** Heap growth from the second hour (after warm-up) to the end, in MB. */
  heapGrowthMb: number;
  peakAgents: number;
  /** Worst hourly p99 of the sim's update plus the Boss's tick (the sim's alone without the Boss), in ms. */
  worstP99: number;
  /** The Boss was on. */
  boss: boolean;
  /** Total of the samples' bossLeaks (must be 0). */
  bossLeaks: number;
  wallSeconds: number;
}

const FRAME_MS = 1_000 / 30;
const OFFICE_EVERY = 8; // ~250 ms of simulated time

function percentile(sorted: number[], p: number): number {
  if (!sorted.length) return 0;
  return sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))]!;
}

export function soak(opts: { hours: number; sessions: number; seed: number; boss?: boolean; gc?: () => void; onHour?: (s: SoakSample) => void }): SoakReport {
  const t0 = performance.now();
  const start = Date.UTC(2026, 9, 26, 9, 0, 0);
  let now = start;
  const mock = createMockOffice({ seed: opts.seed, sessions: opts.sessions }, now);
  const sim = new Sim({ options: () => ({ ...DEFAULT_WORLD_OPTIONS, liveliness: 'lively' }) });
  sim.applySnapshot(mock.office.commit().snapshot, now);
  const boss = opts.boss ?? true;
  if (boss) sim.setBoss(true);
  const bossSpot = sim.spots.ofKind('boss')[0];
  /** When each waiting agent last got an approved action, so the director has visits to make. Pruned every hour. */
  const lastAction = new Map<string, number>();
  let leaks = 0;
  const samples: SoakSample[] = [];
  let times: number[] = [];
  let bossTimes: number[] = [];
  let frames = 0;
  let peakAgents = 0;
  const end = start + opts.hours * 3_600_000;
  let nextHour = start + 3_600_000;
  while (now < end) {
    now += FRAME_MS;
    frames++;
    if (frames % OFFICE_EVERY === 0) {
      const r = mock.step(now);
      if (r.changed) sim.applySnapshot(r.snapshot, now);
      peakAgents = Math.max(peakAgents, r.snapshot.agents.length);
    }
    const a = performance.now();
    sim.update(FRAME_MS / 1_000, now);
    const b = performance.now();
    times.push(b - a);
    if (boss) {
      // the owner is away for the last ten minutes of every hour: the Boss fades out and comes back
      const present = (now - start) % 3_600_000 < 3_000_000;
      if (frames % 90 === 0) {
        for (const c of sim.chars.values()) {
          if (c.info.status === 'waiting' && now - (lastAction.get(c.id) ?? 0) >= 120_000) {
            lastAction.set(c.id, now);
            sim.bossActions.push({ kind: 'approved', agentId: c.id, at: now });
          }
        }
      }
      sim.tickBoss({ present }, now);
      if (sim.chars.has(BOSS_ID) || (bossSpot && sim.spots.ownerOf(bossSpot.id) !== undefined)) leaks++;
    }
    bossTimes.push(performance.now() - a);
    sim.effects.length = 0;
    if (now >= nextHour) {
      nextHour += 3_600_000;
      // the hour's timings first, then dropped, so that they don't count as heap; then the heap right after a GC,
      // before anything else allocates
      times.sort((x, y) => x - y);
      bossTimes.sort((x, y) => x - y);
      const p50 = percentile(times, 50);
      const p99 = percentile(times, 99);
      const p99WithBoss = percentile(bossTimes, 99);
      times = [];
      bossTimes = [];
      opts.gc?.();
      const heapMb = +(process.memoryUsage().heapUsed / 1_048_576).toFixed(1);
      const snap = mock.office.commit().snapshot;
      if (snap.agents.some((x) => x.id === BOSS_ID)) leaks++;
      for (const id of [...lastAction.keys()]) if (!sim.chars.has(id)) lastAction.delete(id);
      const s: SoakSample = {
        hour: samples.length + 1,
        heapMb,
        agents: snap.agents.length,
        rooms: snap.rooms.length,
        chars: sim.chars.size,
        feed: mock.office.recentFeed(1_000).length,
        p50: +p50.toFixed(3),
        p99: +p99.toFixed(3),
        bossLeaks: leaks,
        p99WithBoss: +p99WithBoss.toFixed(3),
      };
      leaks = 0;
      samples.push(s);
      opts.onHour?.(s);
    }
  }
  const base = samples[1] ?? samples[0];
  const last = samples.at(-1);
  return {
    hours: opts.hours,
    sessions: opts.sessions,
    frames,
    samples,
    heapGrowthMb: base && last ? +(last.heapMb - base.heapMb).toFixed(1) : 0,
    peakAgents,
    worstP99: Math.max(0, ...samples.map((s) => s.p99WithBoss)),
    boss,
    bossLeaks: samples.reduce((n, s) => n + s.bossLeaks, 0),
    wallSeconds: +((performance.now() - t0) / 1_000).toFixed(1),
  };
}

function arg(name: string, fallback: number): number {
  const i = process.argv.indexOf(`--${name}`);
  const v = i >= 0 ? Number(process.argv[i + 1]) : Number.NaN;
  return Number.isFinite(v) && v > 0 ? v : fallback;
}

if (process.argv[1] && /soak\.ts$/.test(process.argv[1])) {
  const gc = (globalThis as { gc?: () => void }).gc;
  if (!gc) console.warn('Run with node --expose-gc for meaningful heap numbers.');
  const report = soak({
    hours: arg('hours', 8),
    sessions: arg('sessions', 15),
    seed: arg('seed', 7),
    boss: !process.argv.includes('--no-boss'),
    gc,
    onHour: (s) => console.log(`hour ${s.hour}: heap ${s.heapMb} MB · ${s.agents} agents in ${s.rooms} rooms · sim update p50 ${s.p50} ms, p99 ${s.p99} ms (with the Boss's tick: p99 ${s.p99WithBoss} ms) · Boss in per-agent state: ${s.bossLeaks}`),
  });
  console.log(`\n${report.frames} frames (${report.hours} simulated hours) in ${report.wallSeconds} s · peak ${report.peakAgents} agents · heap growth after warm-up ${report.heapGrowthMb} MB · worst p99 ${report.worstP99} ms · Boss ${report.boss ? `on, ${report.bossLeaks} leaks` : 'off'}`);
  if (report.bossLeaks > 0) process.exitCode = 1;
  const i = process.argv.indexOf('--json');
  if (i >= 0 && process.argv[i + 1]) writeFileSync(process.argv[i + 1]!, `${JSON.stringify(report, null, 2)}\n`);
}
