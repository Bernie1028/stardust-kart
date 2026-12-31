import { Mesh, MeshStandardMaterial, Vector3, type IUniform } from 'three';
import { createGearGates } from '../../sim/race/gearGate';
import { createAmbientParticles, type Emitter } from '../fx/ambient/ambientParticles';
import { flames } from '../fx/ambient/fire';
import { embers } from '../fx/ambient/plumes';
import { cylinder, GeoBuilder, torus } from '../geometry';
import { FLOOR } from './clockHall';
import type { SceneryContext } from './scatter';

const IRON = '#4b4642';
const COPPER = '#b0623a';
const ROAD_BURNERS = 34;
const LAVA_FIRES = 84;
/** 路旁噴火管（左右成對）離路肩的距離；火焰不會碰到車輛。 */
const BURNER_OFFSET = 5;
/** 斷口四角的火柱：離齒輪平面與路肩的距離。 */
const COLUMN = { along: 9, side: 7 } as const;

/** 由爐床立起的噴火管，頂端為杯狀火口。 */
const addPipe = (builder: GeoBuilder, { x, y, z }: Vector3, radius: number): void => {
  const height = y - FLOOR;
  builder.add(cylinder(radius * 0.55, radius * 0.7, height, 14), IRON, { at: [x, y - height / 2 - radius * 0.6, z] })
    .add(cylinder(radius, radius * 0.6, radius * 1.1, 18), COPPER, { at: [x, y - radius * 0.35, z] })
    .add(torus(radius, radius * 0.13), IRON, { at: [x, y + radius * 0.2, z], rot: [Math.PI / 2, 0, 0] });
};

const roadBurners = ({ track, rng }: SceneryContext, builder: GeoBuilder): Emitter[] => {
  const { main } = track;
  const gates = createGearGates(track);
  const burners: Emitter[] = [];
  for (let n = 0; n < ROAD_BURNERS * 2; n++) {
    // 與路旁鍋爐錯開
    const s = ((Math.floor(n / 2) + 0.15) / ROAD_BURNERS) * main.length;
    const i = main.indexAt(s);
    const at = new Vector3();
    main.pointAt(s, (n % 2 ? -1 : 1) * (main.hw[i] + main.shoulder + BURNER_OFFSET), at);
    if (track.isInsideOther(main, at.x, at.y, at.z, 5) || gates.some((gate) => Math.hypot(gate.x - at.x, gate.z - at.z) < 36)) continue;
    at.y += 0.6;
    addPipe(builder, at, 0.9);
    burners.push({ at, power: rng.range(0.85, 1.25) });
  }
  return burners;
};

/** 斷口四角的大火柱，飛越齒輪時由兩側掠過。 */
const gapColumns = ({ track }: SceneryContext, builder: GeoBuilder): Emitter[] => {
  const { main } = track;
  return createGearGates(track).flatMap((gate) => [-1, 1].flatMap((along) => [-1, 1].map((side): Emitter => {
    const s = gate.s + along * COLUMN.along;
    const at = new Vector3();
    main.pointAt(s, side * (main.hw[main.indexAt(s)] + main.shoulder + COLUMN.side), at);
    at.y -= 4;
    addPipe(builder, at, 1.7);
    return { at, power: 1 };
  })));
};

/** 熔岩面上的大火，分布在賽道兩側，由路邊往下看得到。 */
const lavaFires = ({ track: { main }, rng }: SceneryContext): Emitter[] => Array.from({ length: LAVA_FIRES }, (_, i) => {
  const at = new Vector3();
  main.pointAt(((i + rng.next()) / LAVA_FIRES) * main.length, (i % 2 ? 1 : -1) * rng.range(20, 75), at);
  return { at: at.setY(FLOOR), power: rng.range(0.7, 1.4) };
});

/** 熔爐的火焰：熔岩面、路旁噴火管與斷口火柱。 */
export const addFurnaceFire = (ctx: SceneryContext, material: MeshStandardMaterial, noise: Readonly<Record<string, IUniform>>): void => {
  const { group, theme, quality: { density } } = ctx;
  const pipes = new GeoBuilder();
  const burners = roadBurners(ctx, pipes);
  const columns = gapColumns(ctx, pipes);
  const mesh = new Mesh(pipes.build(), material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(
    mesh,
    createAmbientParticles({ style: flames({ height: 8.5, surge: 0.8 }), theme, count: 32 * density, emitters: burners, uniforms: noise }),
    createAmbientParticles({ style: flames({ height: 22, surge: 0.3 }), theme, count: 80 * density, emitters: columns, uniforms: noise }),
    createAmbientParticles({ style: flames({ height: 46, surge: 0.5 }), theme, count: 30 * density, emitters: lavaFires(ctx), uniforms: noise }),
    createAmbientParticles({ style: embers(16), theme, count: 46 * density, emitters: [...burners, ...columns].map(({ at, power = 1 }) => ({ at, power: power * 0.35 })) }),
  );
};
