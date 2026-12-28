import type { CharacterDef } from './types';

/** 每名角色的能力值總和都是 12，差異在取捨而非強弱。 */
export const CHARACTERS: readonly CharacterDef[] = [
  { id: 'momo',  name: '桃桃', title: '起跑快手的兔子',   stats: { speed: 3, accel: 5, handling: 3, weight: 1 }, fur: '#ffd3e0', furAlt: '#ffffff', paint: '#ff4f8b', paintAlt: '#fff1f6', ears: 'rabbit',  kart: 'classic' },
  { id: 'kiro',  name: '楓火', title: '全能型狐狸車手',   stats: { speed: 3, accel: 3, handling: 3, weight: 3 }, fur: '#ff8a3c', furAlt: '#fff2e0', paint: '#f2541b', paintAlt: '#ffd34d', ears: 'fox',     kart: 'wedge' },
  { id: 'taro',  name: '大福', title: '橫衝直撞的大熊',   stats: { speed: 5, accel: 1, handling: 1, weight: 5 }, fur: '#9b6a43', furAlt: '#e9c79d', paint: '#2f8f5b', paintAlt: '#f6e27a', ears: 'bear',    kart: 'buggy' },
  { id: 'nyx',   name: '夜影', title: '過彎如絲的黑貓',   stats: { speed: 3, accel: 3, handling: 5, weight: 1 }, fur: '#3b3654', furAlt: '#b9a8ff', paint: '#6c3bff', paintAlt: '#1c1733', ears: 'cat',     kart: 'wedge' },
  { id: 'gero',  name: '露露', title: '彈力十足的青蛙',   stats: { speed: 3, accel: 4, handling: 3, weight: 2 }, fur: '#74d04f', furAlt: '#f2ffd6', paint: '#18b7a0', paintAlt: '#ffe45c', ears: 'frog',    kart: 'classic' },
  { id: 'volt',  name: '伏特', title: '計算精準的機器人', stats: { speed: 4, accel: 2, handling: 4, weight: 2 }, fur: '#d7e2ee', furAlt: '#38d6ff', paint: '#1f7bff', paintAlt: '#e8f3ff', ears: 'antenna', kart: 'wedge' },
  { id: 'rocco', name: '岩角', title: '無人敢擋的犀牛',   stats: { speed: 4, accel: 2, handling: 1, weight: 5 }, fur: '#8d97a8', furAlt: '#d8dee8', paint: '#d8262f', paintAlt: '#2a2d36', ears: 'horn',    kart: 'buggy' },
  { id: 'pip',   name: '小啾', title: '不服輸的雛鳥',     stats: { speed: 4, accel: 4, handling: 2, weight: 2 }, fur: '#ffd93b', furAlt: '#fff7c9', paint: '#ffb200', paintAlt: '#ffffff', ears: 'crest',   kart: 'classic' },
];

export const characterById = (id: string): CharacterDef => {
  const found = CHARACTERS.find((c) => c.id === id);
  if (!found) throw new Error(`找不到角色：${id}`);
  return found;
};
