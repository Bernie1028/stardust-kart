import { ExtrudeGeometry, Path, Shape, type BufferGeometry } from 'three';
import { cylinder, GeoBuilder } from '../geometry';

/** 齒的節距（公尺）；所有齒輪相同才能互相咬合。 */
export const PITCH = 3.4;
/** 齒尖與齒根離節圓的距離，以及節圓上齒寬占節距的比例；留有餘隙才不會互相卡住。 */
export const toothProfile = { tip: 0.72, root: 0.92, width: 0.44 } as const;
const TIP_WIDTH = 0.26;

export const teethOf = (radius: number): number => Math.max(8, Math.round((Math.PI * 2 * radius) / PITCH));

/** 齒數必為整數，因此半徑要微調，所有齒輪的節距才會真正相同。 */
export const fitRadius = (radius: number): number => (teethOf(radius) * PITCH) / (Math.PI * 2);

/** 齒的外輪廓。齒中心位於 0 度與每個節距的整數倍。 */
export const traceTeeth = (shape: Shape, radius: number): void => {
  const teeth = teethOf(radius);
  const step = (Math.PI * 2) / teeth;
  const { tip, root, width } = toothProfile;
  const flare = ((width - TIP_WIDTH) * root) / tip;
  const [base, crown] = [(width + flare) / 2, TIP_WIDTH / 2];
  const corners: [number, number][] = [[radius - root, -0.5], [radius - root, -base], [radius + tip, -crown], [radius + tip, crown], [radius - root, base]];
  for (let i = 0; i < teeth; i++) {
    corners.forEach(([r, t], k) => {
      const angle = (i + t) * step;
      shape[i === 0 && k === 0 ? 'moveTo' : 'lineTo'](Math.cos(angle) * r, Math.sin(angle) * r);
    });
  }
  shape.closePath();
};

export interface PlacedGear {
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  readonly bearing: number;
}

/** 依序咬合的齒輪中心；相鄰兩者的節圓剛好相切。 */
export const layoutTrain = (radii: readonly number[], bearings: readonly number[]): PlacedGear[] => {
  const gears: PlacedGear[] = [];
  radii.map(fitRadius).forEach((radius, i) => {
    const driver = gears[i - 1];
    const bearing = bearings[i - 1] ?? 0;
    const reach = driver ? driver.radius + radius : 0;
    gears.push({ x: (driver?.x ?? 0) + Math.cos(bearing) * reach, y: (driver?.y ?? 0) + Math.sin(bearing) * reach, radius, bearing });
  });
  return gears;
};

/** 帶輪輻的齒輪，軸向為 z、中心在原點。 */
export const gearGeometry = (radius: number, thickness: number, color: string, hubColor: string): BufferGeometry => {
  const shape = new Shape();
  traceTeeth(shape, radius);
  const spokes = radius > 16 ? 7 : 5;
  const [inner, outer] = [radius * 0.26, radius * 0.78];
  const half = Math.min(0.32, 1.1 / inner);
  for (let i = 0; i < spokes; i++) {
    const from = (i / spokes) * Math.PI * 2 + half;
    const to = ((i + 1) / spokes) * Math.PI * 2 - half;
    const narrow = half * (1 - inner / outer);
    const hole = new Path();
    hole.moveTo(Math.cos(from) * inner, Math.sin(from) * inner);
    hole.absarc(0, 0, inner, from, to, false);
    hole.absarc(0, 0, outer, to + narrow, from - narrow, true);
    hole.closePath();
    shape.holes.push(hole);
  }
  const body = new ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: true, bevelSize: 0.16, bevelThickness: 0.16, bevelSegments: 1, curveSegments: 6 });
  body.translate(0, 0, -thickness / 2);
  const builder = new GeoBuilder().add(body, color);
  const flat: [number, number, number] = [Math.PI / 2, 0, 0];
  builder.add(cylinder(inner * 0.72, inner * 0.72, thickness * 1.9, 24), hubColor, { rot: flat }).add(cylinder(inner * 0.34, inner * 0.34, thickness * 2.6, 16), color, { rot: flat });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    builder.add(cylinder(inner * 0.09, inner * 0.09, thickness * 2.1, 8), color, { at: [Math.cos(a) * inner * 0.54, Math.sin(a) * inner * 0.54, 0], rot: flat });
  }
  return builder.build();
};

/** 被 driver 帶動、位於 bearing 方向的齒輪在 driver 轉角為 angle 時的轉角；齒與齒槽互相對齊。 */
export const meshedAngle = (driverRadius: number, drivenRadius: number, bearing: number, angle: number): number => {
  const [a, b] = [teethOf(driverRadius), teethOf(drivenRadius)];
  return -((angle - bearing) * a) / b + bearing + Math.PI + Math.PI / b;
};
