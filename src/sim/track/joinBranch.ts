import { lerp, smoothstep } from '../../core/math';
import type { Projection, Ribbon } from './Ribbon';

/** 離開主線後，用這段距離由主線的高度緩緩過渡回岔路自己的高度。 */
const FADE_LENGTH = 60;

interface Match {
  /** 主線路面與岔路中心的高度差。 */
  readonly rise: number;
  readonly bank: number;
}

/** 岔路在取樣 i 處仍與主線重疊時，回傳貼合主線所需的高度差與傾斜。 */
const matchMain = (branch: Ribbon, main: Ribbon, i: number, out: Projection): Match | null => {
  main.project(branch.px[i], branch.pz[i], 0, Infinity, out);
  const reach = main.hw[out.index] + main.shoulder + branch.hw[i] + branch.shoulder;
  if (Math.abs(out.lateral) > reach) return null;
  const bank = main.value(main.bank, out.index, out.u);
  return { rise: main.value(main.py, out.index, out.u) + bank * out.lateral - branch.py[i], bank };
};

/** 從 start 沿 direction 走，重疊時貼合主線，離開後漸漸放開。 */
const joinEnd = (branch: Ribbon, main: Ribbon, start: number, direction: 1 | -1): void => {
  const projection: Projection = { index: 0, u: 0, s: 0, lateral: 0, distSq: 0 };
  let last: Match = { rise: 0, bank: 0 };
  let apart = 0;
  for (let n = 0; n < branch.count; n++) {
    const i = start + n * direction;
    const match = apart === 0 ? matchMain(branch, main, i, projection) : null;
    if (match) last = match;
    else apart += branch.step;
    const weight = 1 - smoothstep(0, FADE_LENGTH, apart);
    if (weight <= 0) return;
    branch.py[i] += last.rise * weight;
    branch.bank[i] = lerp(branch.bank[i], last.bank, weight);
  }
};

/**
 * 讓岔路兩端貼合主線的高度與傾斜。
 * 兩條路在接合處重疊，若高度不同，車子換路時會突然跳階，路口也會被主線路肩蓋住。
 */
export const joinBranch = (branch: Ribbon, main: Ribbon): void => {
  joinEnd(branch, main, 0, 1);
  joinEnd(branch, main, branch.count - 1, -1);
};
