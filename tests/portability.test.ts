import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { CHARACTERS } from '../src/data/characters';
import { DIFFICULTIES, GP_POINTS } from '../src/data/difficulty';
import { ITEMS } from '../src/data/items';
import { ALL_TRACKS as TRACKS, GRAND_PRIX } from '../src/data/tracks';

const filesIn = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? filesIn(path) : [path];
  });

const BROWSER_GLOBALS = /\b(window|document|localStorage|navigator|AudioContext|HTMLElement)\b/;
const NON_DETERMINISTIC = /Math\.random|Date\.now|performance\.now/;

describe('換引擎的三條規定', () => {
  test.each(['src/sim', 'src/data', 'src/core'])('%s 不引用外部套件與展示層', (dir) => {
    for (const file of filesIn(dir)) {
      const source = readFileSync(file, 'utf8');
      const imports = [...source.matchAll(/from '([^']+)'/g)].map((m) => m[1]);
      for (const target of imports) {
        expect(target.startsWith('.'), `${file} 引用了 ${target}`).toBe(true);
        expect(target, file).not.toMatch(/\/(render|audio|ui|app)\//);
      }
    }
  });

  test.each(['src/sim', 'src/data'])('%s 不使用瀏覽器功能與不可重現的來源', (dir) => {
    for (const file of filesIn(dir)) {
      const code = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, '');
      expect(BROWSER_GLOBALS.exec(code)?.[0], file).toBeUndefined();
      expect(NON_DETERMINISTIC.exec(code)?.[0], file).toBeUndefined();
    }
  });

  test('所有遊戲資料可無損轉成 JSON', () => {
    const data = { TRACKS, GRAND_PRIX, CHARACTERS, ITEMS, DIFFICULTIES, GP_POINTS };
    expect(JSON.parse(JSON.stringify(data))).toEqual(data);
  });
});
