import { test } from 'vitest';
import { SIM_DT } from '../src/core/FixedLoop';
import { CHARACTERS } from '../src/data/characters';
import { TRACKS } from '../src/data/tracks';
import type { DifficultyId } from '../src/data/types';
import { AiDriver } from '../src/sim/ai/AiDriver';
import { neutralInput } from '../src/sim/kart/Kart';
import { difficulty, makeWorld } from './helpers';

/** 不同程度玩家在各難度的平均名次：SKILL=coral-bay npx vitest run tests/skill.test.ts */
test.runIf(process.env.SKILL)('玩家程度與名次', () => {
  const track = TRACKS.find((t) => t.id === process.env.SKILL)!;
  const rows: string[] = [];
  for (const id of ['easy', 'normal', 'hard'] as DifficultyId[]) {
    for (const level of ['新手', '一般', '熟練'] as const) {
      const ranks = Array.from({ length: 12 }, (_, i) => i + 1).map((seed) => {
        const grid = [...CHARACTERS.filter((c) => c.id !== 'kiro'), CHARACTERS[1]];
        const world = makeWorld({ difficulty: difficulty(id), grid, playerIndex: 7, seed }, track);
        const skill = { ...difficulty(id), aiSkill: level === '熟練' ? 1 : 0.4, aiDrift: level === '新手' ? 0 : 1 };
        const driver = new AiDriver(world.player!, world, skill);
        const input = neutralInput();
        for (let t = 0; t < 400 && !world.player!.finished; t += SIM_DT) {
          driver.think(input, SIM_DT);
          if (level === '新手') input.useItem = false;
          world.step(SIM_DT, input);
        }
        return world.player!.rank;
      });
      rows.push(`${id}/${level} 平均 ${(ranks.reduce((a, b) => a + b, 0) / ranks.length).toFixed(1)}（勝 ${ranks.filter((r) => r === 1).length}）`);
    }
  }
  console.log(`${track.name} ${rows.join('  ')}`);
});
