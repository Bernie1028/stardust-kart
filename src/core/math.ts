/** 遊戲通用數學工具。全部為純函式，不配置記憶體，可安全用於每幀熱路徑。 */

export const TAU = Math.PI * 2;

export const clamp = (v: number, min: number, max: number): number => (v < min ? min : v > max ? max : v);

export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

export const inverseLerp = (a: number, b: number, v: number): number => (a === b ? 0 : clamp((v - a) / (b - a), 0, 1));

export const smoothstep = (edge0: number, edge1: number, v: number): number => {
  const t = inverseLerp(edge0, edge1, v);
  return t * t * (3 - 2 * t);
};

/** 與影格率無關的指數趨近；rate 越大越快。 */
export const damp = (current: number, target: number, rate: number, dt: number): number =>
  lerp(target, current, Math.exp(-rate * dt));

/** 永遠回傳 [0, n) 的取餘數。 */
export const mod = (v: number, n: number): number => ((v % n) + n) % n;

/** 將角度正規化到 (-PI, PI]。 */
export const wrapAngle = (a: number): number => {
  const w = mod(a + Math.PI, TAU) - Math.PI;
  return w === -Math.PI ? Math.PI : w;
};

export const lerpAngle = (a: number, b: number, t: number): number => a + wrapAngle(b - a) * t;

export const dampAngle = (current: number, target: number, rate: number, dt: number): number =>
  current + wrapAngle(target - current) * (1 - Math.exp(-rate * dt));

/** 封閉環上的有號最短距離（b - a）。 */
export const loopDelta = (a: number, b: number, length: number): number => {
  const d = mod(b - a, length);
  return d > length / 2 ? d - length : d;
};

export const distSq2 = (ax: number, az: number, bx: number, bz: number): number => {
  const dx = ax - bx;
  const dz = az - bz;
  return dx * dx + dz * dz;
};
