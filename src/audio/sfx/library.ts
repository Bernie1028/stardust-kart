import type { Sound, Tone } from './synth';

const arpeggio = (notes: readonly number[], spacing: number, tone: Omit<Tone, 'from' | 'delay'>): Tone[] =>
  notes.map((from, i) => ({ ...tone, from, delay: i * spacing }));

/** 音效定義。調整聲音只需修改數值；新增音效加一筆即可。 */
export const SFX = {
  countdown: { tones: [{ type: 'square', from: 440, duration: 0.28, gain: 0.16 }, { from: 440, duration: 0.35, gain: 0.3 }] },
  go: { tones: [{ type: 'square', from: 880, duration: 0.7, gain: 0.16 }, { from: 880, duration: 0.8, gain: 0.3 }, { type: 'triangle', from: 1320, duration: 0.7, gain: 0.14 }] },
  hop: { tones: [{ type: 'triangle', from: 260, to: 520, duration: 0.09, gain: 0.16 }] },
  land: { tones: [{ from: 130, to: 55, duration: 0.16, gain: 0.5 }], bursts: [{ filter: 'lowpass', from: 900, duration: 0.12, gain: 0.25 }] },
  trick: { tones: arpeggio([784, 1047, 1319, 1568], 0.045, { type: 'triangle', duration: 0.16, gain: 0.18 }) },
  tier1: { tones: [{ type: 'square', from: 620, to: 930, duration: 0.12, gain: 0.17 }] },
  tier2: { tones: [{ type: 'square', from: 780, to: 1240, duration: 0.14, gain: 0.19 }] },
  tier3: { tones: [{ type: 'square', from: 980, to: 1860, duration: 0.2, gain: 0.21 }, { type: 'triangle', from: 1960, duration: 0.25, gain: 0.15, delay: 0.06 }] },
  /** 甩尾加速三級：越高階越長、越亮，第三級另有低頻衝擊。 */
  drift1: { bursts: [{ filter: 'bandpass', from: 500, to: 2600, q: 0.7, duration: 0.5, gain: 0.8 }], tones: [{ type: 'sawtooth', from: 130, to: 390, duration: 0.4, gain: 0.15 }] },
  drift2: { bursts: [{ filter: 'bandpass', from: 450, to: 3400, q: 0.65, duration: 0.8, gain: 0.95 }], tones: [{ type: 'sawtooth', from: 130, to: 490, duration: 0.55, gain: 0.17 }, { type: 'triangle', from: 784, to: 1175, duration: 0.3, gain: 0.12 }] },
  drift3: { bursts: [{ filter: 'bandpass', from: 400, to: 4500, q: 0.6, duration: 1.3, gain: 1 }], tones: [{ from: 60, to: 40, duration: 0.45, gain: 0.45 }, { type: 'sawtooth', from: 130, to: 585, duration: 0.8, gain: 0.19 }, ...arpeggio([988, 1319, 1976], 0.06, { type: 'triangle', duration: 0.3, gain: 0.13 })] },
  boost: { bursts: [{ filter: 'bandpass', from: 500, to: 2600, q: 0.7, duration: 0.55, gain: 0.5 }], tones: [{ type: 'sawtooth', from: 130, to: 390, duration: 0.4, gain: 0.14 }] },
  bigBoost: { bursts: [{ filter: 'bandpass', from: 350, to: 3400, q: 0.6, duration: 0.9, gain: 0.7 }, { filter: 'lowpass', from: 400, duration: 0.5, gain: 0.5 }], tones: [{ type: 'sawtooth', from: 98, to: 420, duration: 0.65, gain: 0.18 }] },
  stall: { tones: [{ type: 'sawtooth', from: 160, to: 45, duration: 0.7, gain: 0.22 }], bursts: [{ filter: 'lowpass', from: 1200, to: 200, duration: 0.6, gain: 0.35 }] },
  wall: { bursts: [{ filter: 'bandpass', from: 1300, to: 400, duration: 0.18, gain: 0.55 }], tones: [{ from: 170, to: 65, duration: 0.16, gain: 0.45 }] },
  bump: { tones: [{ type: 'triangle', from: 230, to: 110, duration: 0.12, gain: 0.4 }], bursts: [{ filter: 'bandpass', from: 900, duration: 0.06, gain: 0.3 }] },
  hit: { tones: [{ type: 'square', from: 520, to: 90, duration: 0.55, gain: 0.17 }, { type: 'sawtooth', from: 260, to: 60, duration: 0.45, gain: 0.14 }], bursts: [{ filter: 'bandpass', from: 2200, to: 500, duration: 0.25, gain: 0.45 }] },
  /** 打中對手的確認音，不受距離影響。 */
  hitConfirm: { tones: arpeggio([1319, 1976], 0.06, { type: 'triangle', duration: 0.18, gain: 0.24 }) },
  denied: { tones: arpeggio([196, 165], 0.07, { type: 'square', duration: 0.08, gain: 0.12 }) },
  shieldBreak: { tones: arpeggio([1760, 1480, 1175, 880], 0.035, { type: 'triangle', duration: 0.2, gain: 0.16 }), bursts: [{ filter: 'highpass', from: 4200, duration: 0.3, gain: 0.22 }] },
  itemBox: { tones: arpeggio([660, 880, 1320], 0.05, { type: 'triangle', duration: 0.16, gain: 0.17 }), bursts: [{ filter: 'highpass', from: 5000, duration: 0.14, gain: 0.16 }] },
  roulette: { tones: [{ type: 'square', from: 1100, duration: 0.03, gain: 0.1 }] },
  itemReady: { tones: arpeggio([988, 1319], 0.07, { type: 'square', duration: 0.18, gain: 0.17 }) },
  throw: { bursts: [{ filter: 'bandpass', from: 700, to: 2200, duration: 0.18, gain: 0.4 }], tones: [{ type: 'triangle', from: 380, to: 760, duration: 0.14, gain: 0.18 }] },
  drop: { tones: [{ from: 420, to: 130, duration: 0.2, gain: 0.3 }] },
  shield: { tones: [{ from: 330, to: 990, duration: 0.4, gain: 0.2 }, { type: 'triangle', from: 660, to: 1980, duration: 0.4, gain: 0.08 }] },
  prism: { tones: arpeggio([523, 659, 784, 1047, 1319, 1568], 0.055, { type: 'square', duration: 0.2, gain: 0.15 }) },
  prismNote: { tones: [{ type: 'square', from: 523, duration: 0.12, gain: 0.07 }, { type: 'triangle', from: 1046, duration: 0.14, gain: 0.08 }] },
  expiring: { tones: [{ type: 'triangle', from: 1175, to: 988, duration: 0.07, gain: 0.2 }] },
  shieldEnd: { tones: [{ from: 880, to: 300, duration: 0.25, gain: 0.2 }] },
  wrongWay: { tones: arpeggio([587, 415], 0.16, { type: 'square', duration: 0.16, gain: 0.16 }) },
  comet: { bursts: [{ filter: 'bandpass', from: 250, to: 3800, q: 0.5, duration: 1.2, gain: 0.8 }], tones: [{ type: 'sawtooth', from: 80, to: 640, duration: 0.9, gain: 0.18 }] },
  emp: { bursts: [{ filter: 'highpass', from: 1800, duration: 0.35, gain: 0.7 }, { filter: 'lowpass', from: 500, to: 60, duration: 1.3, gain: 0.9 }], tones: [{ type: 'sawtooth', from: 1500, to: 70, duration: 0.4, gain: 0.18 }] },
  explosion: { bursts: [{ filter: 'lowpass', from: 2400, to: 90, duration: 0.95, gain: 1 }], tones: [{ from: 120, to: 32, duration: 0.7, gain: 0.7 }] },
  coin: { tones: [{ type: 'square', from: 1245, duration: 0.05, gain: 0.13 }, { type: 'square', from: 1661, duration: 0.2, gain: 0.13, delay: 0.05 }] },
  bounce: { tones: [{ type: 'triangle', from: 900, to: 500, duration: 0.08, gain: 0.25 }] },
  warning: { tones: [{ type: 'square', from: 1480, duration: 0.07, gain: 0.15 }] },
  fall: { tones: [{ type: 'triangle', from: 900, to: 120, duration: 0.8, gain: 0.22 }] },
  respawn: { tones: arpeggio([392, 523, 784], 0.08, { type: 'triangle', duration: 0.25, gain: 0.16 }) },
  lap: { tones: arpeggio([784, 988, 1175], 0.08, { type: 'square', duration: 0.22, gain: 0.17 }) },
  finalLap: { tones: arpeggio([784, 784, 988, 1175, 1568], 0.09, { type: 'square', duration: 0.28, gain: 0.21 }) },
  /** 以下短樂句以 C 大調撰寫，播放時依曲調移調。 */
  finishWin: { tones: [...arpeggio([523, 659, 784, 1047, 1319], 0.1, { type: 'square', duration: 0.34, gain: 0.2 }), { type: 'square', from: 1568, duration: 1.1, gain: 0.2, delay: 0.56 }, { type: 'triangle', from: 1047, duration: 1.1, gain: 0.2, delay: 0.56 }, { type: 'sawtooth', from: 262, duration: 1.1, gain: 0.12, delay: 0.56 }], bursts: [{ filter: 'highpass', from: 5200, duration: 0.9, gain: 0.2, delay: 0.56 }] },
  finishGood: { tones: arpeggio([523, 659, 784, 1047, 784, 1047, 1319], 0.12, { type: 'square', duration: 0.42, gain: 0.21 }) },
  finishPoor: { tones: arpeggio([523, 494, 440, 392], 0.17, { type: 'triangle', duration: 0.42, gain: 0.2 }) },
  newRecord: { tones: [...arpeggio([784, 784, 1047, 1319], 0.13, { type: 'square', duration: 0.24, gain: 0.18 }), { type: 'square', from: 1568, duration: 0.9, gain: 0.18, delay: 0.58 }, { type: 'triangle', from: 1047, duration: 0.9, gain: 0.18, delay: 0.58 }] },
  trophy: { tones: [...arpeggio([523, 523, 523, 698, 880], 0.16, { type: 'sawtooth', duration: 0.26, gain: 0.13 }), { type: 'sawtooth', from: 1047, duration: 1.2, gain: 0.14, delay: 0.86 }, { type: 'square', from: 784, duration: 1.2, gain: 0.12, delay: 0.86 }, { type: 'triangle', from: 659, duration: 1.2, gain: 0.2, delay: 0.86 }, { type: 'triangle', from: 262, duration: 1.2, gain: 0.25, delay: 0.86 }], bursts: [{ filter: 'highpass', from: 5200, duration: 1.1, gain: 0.22, delay: 0.86 }] },
  rankUp: { tones: [{ type: 'triangle', from: 880, to: 1175, duration: 0.12, gain: 0.23 }] },
  uiMove: { tones: [{ type: 'triangle', from: 660, duration: 0.06, gain: 0.14 }] },
  uiConfirm: { tones: arpeggio([660, 990], 0.06, { type: 'triangle', duration: 0.16, gain: 0.18 }) },
  uiBack: { tones: arpeggio([660, 440], 0.06, { type: 'triangle', duration: 0.14, gain: 0.16 }) },
} as const satisfies Readonly<Record<string, Sound>>;

export type SfxId = keyof typeof SFX;
