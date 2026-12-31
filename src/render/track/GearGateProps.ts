import { ExtrudeGeometry, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, Path, Shape, type BufferGeometry } from 'three';
import { GEAR_DEPTH, GEAR_HALF_THICKNESS, GEAR_OPENING, GEAR_WINDOWS, gearAngle, type GearGate } from '../../sim/race/gearGate';
import { ball, box, cylinder, GeoBuilder } from '../geometry';
import { GATE_TRAIN } from '../scenery/gearTrains';
import { gearGeometry, layoutTrain, meshedAngle, traceTeeth } from '../scenery/gears';
import { withGrain } from '../surface';

const PLATE = '#d9c3a0';
const BRASS = '#c98a3a';
const DARK_BRASS = '#8a5c26';
const IRON = '#4b4642';
const LIT = '#ffb04a';
/** 窗口的內外半徑；外緣在路面上方約 14 公尺，飛行中的車與鏡頭都能通過。 */
const WINDOW = { inner: 18, outer: 35 } as const;
const HUB = 6.5;
/** 軸承座在齒輪平面後方的距離，以及支柱往下延伸的長度。 */
const BEARING_OFFSET = 4.5;
const POST_LENGTH = 40;
const SECTOR = (Math.PI * 2) / GEAR_WINDOWS;
const FLAT: [number, number, number] = [Math.PI / 2, 0, 0];

/** 帶窗口的大齒輪本體。窗口邊緣沿半徑方向，與模擬的判定範圍一致。 */
const gateBody = (radius: number): BufferGeometry => {
  const shape = new Shape();
  traceTeeth(shape, radius);
  for (let i = 0; i < GEAR_WINDOWS; i++) {
    const middle = Math.PI / 2 + i * SECTOR;
    const [from, to] = [middle - GEAR_OPENING / 2, middle + GEAR_OPENING / 2];
    const window = new Path();
    window.moveTo(Math.cos(from) * WINDOW.inner, Math.sin(from) * WINDOW.inner);
    window.absarc(0, 0, WINDOW.inner, from, to, false);
    window.absarc(0, 0, WINDOW.outer, to, from, true);
    window.closePath();
    shape.holes.push(window);
    // 實心部分靠近軸心的減重圓孔
    const hole = new Path();
    hole.absarc(Math.cos(middle + SECTOR / 2) * 12.4, Math.sin(middle + SECTOR / 2) * 12.4, 2.6, 0, Math.PI * 2, true);
    shape.holes.push(hole);
  }
  const bevel = 0.15;
  const depth = (GEAR_HALF_THICKNESS - bevel) * 2;
  const body = new ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSize: bevel, bevelOffset: -bevel, bevelThickness: bevel, bevelSegments: 1, curveSegments: 28 });
  return body.translate(0, 0, -depth / 2);
};

/** 實心扇區上的加強肋與鉚釘，讓擋路的部分一眼就看得出是厚重的金屬。 */
const gateModel = (radius: number): BufferGeometry => {
  const builder = new GeoBuilder().add(gateBody(radius), PLATE);
  const face = GEAR_HALF_THICKNESS;
  for (let i = 0; i < GEAR_WINDOWS; i++) {
    const center = Math.PI / 2 + (i + 0.5) * SECTOR;
    const half = (SECTOR - GEAR_OPENING) / 2;
    for (const t of [-0.5, 0, 0.5]) {
      const a = center + t * half;
      const middle = (WINDOW.inner + WINDOW.outer) / 2;
      builder.add(box(WINDOW.outer - WINDOW.inner - 1, 0.7, face * 2 + 0.24, 0.1), DARK_BRASS, { at: [Math.cos(a) * middle, Math.sin(a) * middle, 0], rot: [0, 0, a] });
    }
    for (const r of [WINDOW.inner + 1, 26, WINDOW.outer - 1]) {
      for (let k = -4; k <= 4; k++) {
        const a = center + (k / 4.4) * half;
        for (const z of [-face, face]) builder.add(ball(0.24, 6), IRON, { at: [Math.cos(a) * r, Math.sin(a) * r, z] });
      }
    }
  }
  return builder.add(cylinder(HUB, HUB, face * 2 + 1.4, 32), IRON, { rot: FLAT }).add(cylinder(HUB * 0.6, HUB * 0.6, face * 2 + 2.2, 24), BRASS, { rot: FLAT }).build();
};

/** 窗口兩側的發光邊條，標出可以通過的範圍。 */
const windowEdges = (): BufferGeometry => {
  const builder = new GeoBuilder();
  const middle = (WINDOW.inner + WINDOW.outer) / 2;
  for (let i = 0; i < GEAR_WINDOWS; i++) {
    for (const side of [-1, 1]) {
      const a = Math.PI / 2 + i * SECTOR + (side * GEAR_OPENING) / 2 + (side * 0.35) / middle;
      builder.add(box(WINDOW.outer - WINDOW.inner - 1.5, 0.3, GEAR_HALF_THICKNESS * 2 + 0.16, 0.05), LIT, { at: [Math.cos(a) * middle, Math.sin(a) * middle, 0], rot: [0, 0, a] });
    }
  }
  return builder.build();
};

/** 立在斷口中央的巨大齒輪，由側下方的小齒輪帶動；兩者都架在往下延伸的支柱上。 */
export class GearGateProps {
  readonly group = new Group();
  private readonly wheel = new Group();
  private readonly pinion: Mesh;
  private readonly radii: readonly [number, number];
  private readonly bearing: number;

  constructor(private readonly gate: GearGate) {
    const [wheel, pinion] = layoutTrain(GATE_TRAIN.radii, GATE_TRAIN.bearings);
    this.radii = [wheel.radius, pinion.radius];
    this.bearing = pinion.bearing;
    const metal = withGrain(new MeshStandardMaterial({ vertexColors: true, roughness: 0.48, metalness: 0.35 }), 'concrete');
    const solid = (geometry: BufferGeometry, material = metal): Mesh => {
      const mesh = new Mesh(geometry, material);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      return mesh;
    };
    this.wheel.add(solid(gateModel(wheel.radius)), new Mesh(windowEdges(), new MeshBasicMaterial({ vertexColors: true })));
    this.pinion = solid(gearGeometry(pinion.radius, GEAR_HALF_THICKNESS * 2, BRASS, IRON));
    this.pinion.position.set(pinion.x, pinion.y, 0);

    const frame = new GeoBuilder();
    for (const { x, y, radius } of [wheel, pinion]) {
      const axle = radius * 0.07;
      frame.add(cylinder(axle, axle, BEARING_OFFSET * 2 + 2, 16), IRON, { at: [x, y, 0], rot: FLAT });
      for (const z of [-BEARING_OFFSET, BEARING_OFFSET]) {
        frame.add(cylinder(axle * 1.7, axle * 1.7, 1.6, 20), DARK_BRASS, { at: [x, y, z], rot: FLAT }).add(box(axle * 2, POST_LENGTH, 1.5, 0.2), IRON, { at: [x, y - POST_LENGTH / 2, z] });
      }
    }
    const machine = new Group();
    machine.add(this.wheel, this.pinion, solid(frame.build()));
    machine.position.set(gate.x, gate.y - GEAR_DEPTH, gate.z);
    machine.rotation.y = Math.atan2(gate.fx, gate.fz);
    this.group.add(machine);
  }

  /** raceTime 須與模擬相同，畫面上的窗口才會與判定一致。 */
  update(raceTime: number): void {
    const angle = gearAngle(this.gate, raceTime);
    this.wheel.rotation.z = angle;
    this.pinion.rotation.z = meshedAngle(this.radii[0], this.radii[1], this.bearing, angle);
  }
}
