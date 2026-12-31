import { ITEMS } from '../data/items';
import type { HitCause } from '../sim/events';

/** 被擊中時的說明；by 為對手名稱，自己造成或沒有對象時為 null。 */
export const hitText = (cause: HitCause, by: string | null): string => {
  if (cause === 'hazard') return '撞上障礙物！';
  if (cause === 'cow') return '撞上乳牛！';
  if (cause === 'groundhog') return '撞上土撥鼠！';
  if (cause === 'rush') return `被${by ?? '對手'}撞飛！`;
  return `被${by ?? '自己'}的${ITEMS[cause].name}打中！`;
};
