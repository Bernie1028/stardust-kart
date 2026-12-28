import { bombEntity, bombItem, discEntity, discItem, seekerEntity, seekerItem, slimeEntity, slimeItem } from './behaviors/projectiles';
import { comet, emp, prism, shield, turbo } from './behaviors/selfItems';
import type { EntityRegistry, ItemRegistry } from './types';

/** Record 型別保證：data/ 新增道具卻忘了實作行為時，編譯會失敗。 */
export const ITEM_BEHAVIORS: ItemRegistry = {
  turbo, turbo3: turbo, shield, prism, emp, comet,
  disc: discItem, seeker: seekerItem, slime: slimeItem, bomb: bombItem,
};

export const ENTITY_BEHAVIORS: EntityRegistry = {
  disc: discEntity, seeker: seekerEntity, slime: slimeEntity, bomb: bombEntity,
};
