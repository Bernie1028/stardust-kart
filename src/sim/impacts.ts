import type { SimEvent } from './events';
import type { RaceWorld } from './race/RaceWorld';

export type ImpactEvent = Extract<SimEvent, { type: 'bump' | 'wallHit' }>;

/** 分開超過這個秒數才算新的一次碰撞。 */
const SEPARATION = 0.2;
/** 摩擦途中力道增加超過這個值，視為另一次撞擊。 */
const SURGE = 0.25;
/** 低於此力道只算輕擦，手把不震動。 */
export const LIGHT_IMPACT = 0.2;

/** 貼在一起摩擦時模擬每一步都會發出事件，只放行每次接觸的開頭與突然變重的瞬間。 */
export class ImpactFilter {
  private readonly contacts = new Map<string, { readonly at: number; readonly intensity: number }>();

  accept(key: string, intensity: number, now: number): boolean {
    const last = this.contacts.get(key);
    const accepted = !last || now - last.at >= SEPARATION || intensity > last.intensity + SURGE
      || (last.intensity < LIGHT_IMPACT && intensity >= LIGHT_IMPACT);
    this.contacts.set(key, { at: now, intensity: accepted ? intensity : last.intensity });
    return accepted;
  }
}

/** 訂閱適合呈現給玩家的碰撞；畫面、聲音與震動共用同一規則才會同步。唯讀，不影響模擬。 */
export const onImpact = (world: RaceWorld, handler: (event: ImpactEvent) => void): (() => void) => {
  const filter = new ImpactFilter();
  const offs = [
    world.events.on('bump', (e) => { if (filter.accept(`${e.a}-${e.b}`, e.intensity, world.time)) handler(e); }),
    world.events.on('wallHit', (e) => { if (filter.accept(`wall-${e.kart}`, e.intensity, world.time)) handler(e); }),
  ];
  return () => offs.forEach((off) => off());
};
