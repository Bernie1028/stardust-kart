import { AmbientLight, Box3, Color, DirectionalLight, Group, PerspectiveCamera, Scene, SRGBColorSpace, Vector3, WebGLRenderer, type Object3D } from 'three';
import { CHARACTERS } from '../data/characters';
import { CUPS } from '../data/difficulty';
import { ITEM_IDS } from '../data/items';
import type { CupId, ItemId } from '../data/types';
import { disposeTree } from './geometry';
import { createItemModel } from './items/models';
import { KartModel } from './kart/KartModel';
import { createTrophy } from './trophy';

const SIZE = 192;

export interface IconSet {
  readonly items: Readonly<Record<ItemId, string>>;
  readonly portraits: Readonly<Record<string, string>>;
  readonly cups: Readonly<Record<CupId, string>>;
}

const frame = (camera: PerspectiveCamera, object: Object3D, direction: Vector3, padding: number): void => {
  const bounds = new Box3().setFromObject(object);
  const center = bounds.getCenter(new Vector3());
  const radius = bounds.getSize(new Vector3()).length() / 2;
  camera.position.copy(center).addScaledVector(direction.normalize(), (radius * padding) / Math.tan((camera.fov * Math.PI) / 360));
  camera.lookAt(center);
};

/** 啟動時用遊戲內的 3D 模型拍攝道具圖示與角色頭像，省去另外維護 2D 素材。 */
export const createIcons = (): IconSet => {
  const renderer = new WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setSize(SIZE, SIZE, false);
  renderer.outputColorSpace = SRGBColorSpace;
  const camera = new PerspectiveCamera(28, 1, 0.1, 60);
  const shoot = (object: Object3D, direction: Vector3, padding: number): string => {
    const scene = new Scene();
    const key = new DirectionalLight(new Color('#fff4e0'), 3.2);
    key.position.set(-3, 5, 6);
    const rim = new DirectionalLight(new Color('#8fc7ff'), 2.4);
    rim.position.set(4, 2, -4);
    scene.add(new AmbientLight('#cdd8ff', 1.7), key, rim, object);
    frame(camera, object, direction, padding);
    renderer.render(scene, camera);
    const url = renderer.domElement.toDataURL('image/png');
    disposeTree(object);
    return url;
  };

  const items = Object.fromEntries(ITEM_IDS.map((id) => {
    const direction = id === 'disc' || id === 'slime' ? new Vector3(0.25, 0.75, 1) : id === 'seeker' ? new Vector3(0.75, 0.4, 1) : new Vector3(0.22, 0.12, 1);
    return [id, shoot(createItemModel(id), direction, 0.86)];
  })) as Record<ItemId, string>;

  const portraits = Object.fromEntries(CHARACTERS.map((character) => {
    const model = new KartModel(character);
    const bust = new Group();
    bust.add(model.head);
    return [character.id, shoot(bust, new Vector3(0.42, 0.12, 1), 0.82)];
  }));
  const cups = Object.fromEntries(CUPS.map((cup) => [cup, shoot(createTrophy(cup), new Vector3(0.12, 0.16, 1), 0.86)])) as Record<CupId, string>;
  renderer.dispose();
  renderer.forceContextLoss();
  return { items, portraits, cups };
};
