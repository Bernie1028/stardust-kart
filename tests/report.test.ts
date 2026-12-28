import { test } from 'vitest';
import { TRACKS } from '../src/data/tracks';
import type { DifficultyId } from '../src/data/types';
import { difficulty, makeWorld, record, runToEnd } from './helpers';

/** 平衡報表，每條賽道一個行程：REPORT=coral-bay npx vitest run tests/report.test.ts */
test.runIf(process.env.REPORT)('平衡報表', () => {
  const wins: Record<string, number> = {};
  const ranks: Record<string, number> = {};
  let races = 0;
  for (const track of TRACKS.filter((t) => t.id === process.env.REPORT)) {
    for (const id of ['easy', 'normal', 'hard'] as DifficultyId[]) {
      for (const seed of [1, 2, 3, 4]) {
        const base = makeWorld().setup.grid;
        const grid = [...base.slice(seed * 2 % 8), ...base.slice(0, seed * 2 % 8)];
        const world = makeWorld({ difficulty: difficulty(id), seed, grid }, track);
        const falls = record(world, 'fall'); const walls = record(world, 'wallHit'); const hits = record(world, 'hit');
        const tiers = record(world, 'driftTier'); const uses = record(world, 'itemUse'); const tricks = record(world, 'trick');
        const overtakes = { n: 0 }; let last = '';
        world.events.on('lap', () => { const o = world.standings.map((k) => k.id).join(); if (o !== last) overtakes.n++; last = o; });
        const t0 = performance.now();
        const t = runToEnd(world);
        const ms = performance.now() - t0;
        races++;
        const r = world.results();
        wins[r[0].character.name] = (wins[r[0].character.name] ?? 0) + 1;
        r.forEach((x) => { ranks[x.character.name] = (ranks[x.character.name] ?? 0) + x.rank; });
        if (seed === 1) console.log(`${track.name} ${id} L=${world.track.length.toFixed(0)}m 首位=${r[0].time.toFixed(1)} 末位=${r[7].time.toFixed(1)} bestLap=${Math.min(...r.map((x) => x.bestLap)).toFixed(1)} falls=${falls.length} walls=${walls.length} hits=${hits.length} tiers=${[1, 2, 3].map((n) => tiers.filter((e) => e.tier === n).length)} uses=${uses.length} tricks=${tricks.length} us/step=${((ms * 1000) / (t * 60)).toFixed(0)}`);
      }
    }
  }
  console.log(`勝場 ${JSON.stringify(wins)}`);
  console.log(`平均名次 ${JSON.stringify(Object.fromEntries(Object.entries(ranks).map(([k, v]) => [k, +(v / races).toFixed(2)])))}`);
});
