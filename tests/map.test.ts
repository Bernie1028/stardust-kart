import { writeFileSync } from 'node:fs';
import { test } from 'vitest';
import { TRACKS } from '../src/data/tracks';
import { Track } from '../src/sim/track/Track';
/** 俯視圖：MAP=輸出.svg npx vitest run tests/map.test.ts（顏色越紅彎越急） */
test.runIf(process.env.MAP)('map', () => {
  let out = '<svg xmlns="http://www.w3.org/2000/svg" width="1400" height="1400"><rect width="1400" height="1400" fill="#123"/>';
  TRACKS.forEach((d, ti) => {
    const t = new Track(d); const m = t.main;
    const x0 = Math.min(...m.px) - 50; const z0 = Math.min(...m.pz) - 50;
    const k = 690 / Math.max(Math.max(...m.px) + 50 - x0, Math.max(...m.pz) + 50 - z0);
    out += `<g transform="translate(${(ti % 2) * 700 + 690},${Math.floor(ti / 2) * 700 + 690}) scale(${-k},${-k}) translate(${-x0},${-z0})">`;
    for (const r of t.ribbons) for (let i = 0; i < r.count; i++) { const c = Math.min(1, Math.abs(r.curvature[i]) * 25); const w = r.hw[i];
      out += `<path d="M${r.px[i] - r.tz[i] * w} ${r.pz[i] + r.tx[i] * w}L${r.px[i] + r.tz[i] * w} ${r.pz[i] - r.tx[i] * w}" stroke="rgb(${80 + 175 * c},${200 - 160 * c},120)" stroke-width="1.6"/><circle cx="${r.px[i] - r.tz[i] * r.racingLine[i]}" cy="${r.pz[i] + r.tx[i] * r.racingLine[i]}" r="1" fill="#fff"/>`; }
    d.points.forEach((p, i) => { out += `<g transform="translate(${p.x * d.scale},${p.z * d.scale}) scale(-1,-1)"><text font-size="16" fill="#ff0">${i}</text></g>`; });
    out += '</g>';
  });
  writeFileSync(process.env.MAP!, out + '</svg>');
});
