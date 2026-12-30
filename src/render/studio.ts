import { PMREMGenerator, type WebGLRenderer, type WebGLRenderTarget } from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

/** 室內展示用的環境反射；使用者負責釋放。 */
export const createStudioEnvironment = (renderer: WebGLRenderer): WebGLRenderTarget => {
  const generator = new PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const target = generator.fromScene(room, 0.03);
  room.dispose();
  generator.dispose();
  return target;
};
