import {
  BoxGeometry, Color, DoubleSide, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, Quaternion, ShaderMaterial, TorusGeometry, UniformsLib, UniformsUtils, Vector3,
} from 'three';
import type { RoadQuery } from '../environment/RoadField';
import { glowing, NEON } from '../glow';
import { addBillboards } from './billboards';
import { addBridgePillars } from './common';
import type { SceneryBuilder } from './index';
import { addSigns, type Building } from './neonSigns';
import type { SceneryContext } from './scatter';
import { addHolograms, addSearchlights } from './skyLights';
import { addRollFrame } from './rollFrame';
import { addTrackside } from './trackside';

const GROUND = -12;
const BLOCK = 25;
const CITY_MARGIN = 210;
const TRAFFIC = 260;
/** 樓群是背景：窗戶不得比車輛與路面更搶眼。 */
const WINDOW_GLOW = 0.62;
const SIGN_GLOW = 1.05;
/** 樓面燈帶的間距（公尺）。 */
const SIGN_SPACING = 26;
const PALETTE = ['#33e6ff', '#ff3fb4', '#9b5bff', '#ffc23e', '#4dffb0'];

/** 以世界座標計算窗格的大樓材質；窗戶亮滅由雜湊決定，不需要貼圖。 */
const createBuildingMaterial = (): MeshStandardMaterial => {
  const material = new MeshStandardMaterial({ color: '#2a2450', roughness: 0.35, metalness: 0.55 });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = `varying vec3 vCity; varying vec3 vCityNormal; varying vec3 vTint; varying float vSeed;\n${shader.vertexShader}`.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      vCity = (instanceMatrix * vec4(position, 1.0)).xyz;
      vCityNormal = normal;
      vTint = instanceColor.rgb;
      vSeed = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9, 78.2))) * 437.5);`,
    ).replace('#include <color_vertex>', '');
    shader.fragmentShader = `varying vec3 vCity; varying vec3 vCityNormal; varying vec3 vTint; varying float vSeed;
      float cityHash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }\n${shader.fragmentShader}`
      .replace('#include <color_fragment>', '')
      .replace(
        '#include <emissivemap_fragment>',
        `float along = abs(vCityNormal.x) > 0.5 ? vCity.z : vCity.x;
        vec2 grid = vec2(along / 1.9, vCity.y / 2.6);
        vec2 cell = floor(grid);
        vec2 f = fract(grid);
        float side = step(abs(vCityNormal.y), 0.5);
        float lit = step(0.6, cityHash(cell + floor(vTint.xy * 40.0)));
        float detail = 1.0 / (1.0 + fwidth(grid.x) * 5.0);
        float pane = smoothstep(0.12, 0.2, f.x) * smoothstep(0.88, 0.8, f.x) * smoothstep(0.2, 0.28, f.y) * smoothstep(0.82, 0.74, f.y);
        // 窗內由上往下漸暗並有窗簾與家具的深淺；牆面有樓板線與板材色差
        float room = mix(0.55, 1.15, f.y) * (0.75 + 0.5 * cityHash(cell * 1.7 + floor(f.x * 3.0)));
        float seam = max(smoothstep(0.05, 0.0, f.y), smoothstep(0.03, 0.0, f.x)) * detail * side;
        diffuseColor.rgb *= (0.8 + 0.4 * cityHash(cell + 11.0) * detail) * (1.0 - seam * 0.5);
        vec3 glow = mix(vec3(1.0, 0.66, 0.36), vTint, step(0.3, cityHash(cell.yy + 7.0)));
        totalEmissiveRadiance += glow * mix(0.14, pane * lit * room, detail) * side * ${WINDOW_GLOW.toFixed(2)};
        // 樓緣霓虹燈管：細而亮的管芯，上下牆面被染上同色的光
        float tubeAt = abs(fract(vCity.y / ${SIGN_SPACING.toFixed(1)} + vSeed) - 0.5) * ${SIGN_SPACING.toFixed(1)};
        float soft = fwidth(vCity.y);
        float tube = smoothstep(0.45 + soft, 0.25, tubeAt);
        vec3 neon = vTint / dot(vTint, vec3(0.2126, 0.7152, 0.0722));
        float far = mix(1.0, 0.6, smoothstep(120.0, 320.0, length(vViewPosition)));
        totalEmissiveRadiance += (mix(neon, vec3(1.0), 0.15) * tube * ${SIGN_GLOW.toFixed(2)} * far + vTint * exp(-tubeAt * 0.5) * 0.3) * side;
        // 街道燈光由樓底往上漸淡
        vec3 street = mix(vec3(0.9, 0.12, 0.5), vec3(0.1, 0.45, 0.9), smoothstep(-0.4, 0.4, sin(vCity.x * 0.02 + vCity.z * 0.017)));
        totalEmissiveRadiance += street * exp(-(vCity.y - ${GROUND.toFixed(1)}) / 16.0) * 0.4;`,
      );
  };
  return material;
};

/** 回傳每棟樓的位置，供招牌、投影與探照燈使用。 */
export const addCity = (ctx: SceneryContext): Building[] => {
  const buildings: Building[] = [];
  const { field, rng } = ctx;
  const query: RoadQuery = { edge: 0, height: 0 };
  const matrices: Matrix4[] = [];
  const colors: Color[] = [];
  const add = (x: number, z: number, w: number, d: number, top: number, color: Color): void => {
    const h = top - GROUND;
    matrices.push(new Matrix4().compose(new Vector3(x, GROUND + h / 2, z), new Quaternion(), new Vector3(w, h, d)));
    colors.push(color);
    // 高樓由寬底座與窄頂層疊成，視為同一棟
    const base = buildings.at(-1);
    if (base && base.x === x && base.z === z) buildings[buildings.length - 1] = { ...base, top: Math.max(base.top, top) };
    else buildings.push({ x, z, w, d, top, wallTop: top });
  };
  for (let x = field.minX - CITY_MARGIN; x < field.maxX + CITY_MARGIN; x += BLOCK) {
    for (let z = field.minZ - CITY_MARGIN; z < field.maxZ + CITY_MARGIN; z += BLOCK) {
      const cx = x + rng.range(-4, 4);
      const cz = z + rng.range(-4, 4);
      const { edge, height } = field.query(cx, cz, true, query);
      const color = new Color(rng.pick(PALETTE));
      const w = rng.range(10, 18);
      const d = rng.range(10, 18);
      if (edge < 15) {
        // 路面正下方只放矮樓，看起來像從高空俯瞰
        if (edge > -30) add(cx, cz, w, d, height - rng.range(17, 34), color);
        continue;
      }
      if (rng.chance(0.12)) continue;
      const near = Math.min(1, (edge - 15) / 70);
      const top = 30 + rng.next() ** 2 * 95 * (0.35 + near * 0.65);
      add(cx, cz, w, d, top, color);
      if (rng.chance(0.4)) add(cx, cz, w * 0.6, d * 0.6, top + rng.range(6, 18), color);
    }
  }
  const mesh = new InstancedMesh(new BoxGeometry(1, 1, 1), createBuildingMaterial(), matrices.length);
  matrices.forEach((m, i) => {
    mesh.setMatrixAt(i, m);
    mesh.setColorAt(i, colors[i]);
  });
  mesh.computeBoundingSphere();
  ctx.group.add(mesh);
  return buildings;
};

/** 地面街道的發光格線。 */
const addStreets = (ctx: SceneryContext): ShaderMaterial => {
  const material = new ShaderMaterial({
    fog: true,
    uniforms: UniformsUtils.merge([UniformsLib.fog, { uTime: { value: 0 } }]),
    vertexShader: `varying vec2 vPos;
      #include <fog_pars_vertex>
      void main() { vec4 w = modelMatrix * vec4(position, 1.0); vPos = w.xz; vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
      }`,
    fragmentShader: `uniform float uTime; varying vec2 vPos;
      #include <fog_pars_fragment>
      void main() {
        vec2 g = abs(fract(vPos / 25.0) - 0.5);
        float street = smoothstep(0.44, 0.5, max(g.x, g.y)) + 0.22 * smoothstep(0.28, 0.5, max(g.x, g.y));
        float flow = 0.6 + 0.4 * sin((vPos.x + vPos.y) * 0.25 + uTime * 3.0);
        vec3 color = mix(vec3(0.03, 0.015, 0.07), mix(vec3(1.0, 0.25, 0.7), vec3(0.2, 0.8, 1.0), step(g.x, g.y)) * 1.4 * flow, street);
        gl_FragColor = vec4(color, 1.0);
        #include <fog_fragment>
      }`,
  });
  const plane = new Mesh(new PlaneGeometry(2600, 2600), material);
  plane.rotation.x = -Math.PI / 2;
  plane.position.y = GROUND;
  ctx.group.add(plane);
  return material;
};

/** 空中車流：沿固定航道循環移動的光點。 */
const addTraffic = (ctx: SceneryContext): ((time: number) => void) => {
  const { rng, field } = ctx;
  const count = Math.round(TRAFFIC * ctx.quality.density);
  const mesh = new InstancedMesh(new BoxGeometry(0.7, 0.35, 4), new MeshBasicMaterial(), count);
  const span = field.maxX - field.minX + CITY_MARGIN * 2;
  const cars = Array.from({ length: count }, (_, i) => {
    const alongX = rng.chance(0.5);
    const lane = rng.int(24) * BLOCK + BLOCK / 2;
    mesh.setColorAt(i, new Color(rng.pick(['#ffffff', '#ff5a4d', '#ffd27a', '#5cf2ff'])).multiplyScalar(2));
    return { alongX, lane: (alongX ? field.minZ : field.minX) - 90 + lane, y: rng.pick([6, 13, 78, 90]) + rng.range(-1, 1), speed: rng.range(14, 34) * (rng.chance(0.5) ? 1 : -1), offset: rng.range(0, span) };
  });
  mesh.frustumCulled = false;
  ctx.group.add(mesh);
  const m = new Matrix4();
  const turn = new Matrix4().makeRotationY(Math.PI / 2);
  return (time) => {
    cars.forEach((car, i) => {
      const travel = ((((car.offset + time * car.speed) % span) + span) % span) - CITY_MARGIN;
      if (car.alongX) m.copy(turn).setPosition(field.minX + travel, car.y, car.lane);
      else m.makeTranslation(car.lane, car.y, field.minZ + travel);
      mesh.setMatrixAt(i, m);
    });
    mesh.instanceMatrix.needsUpdate = true;
  };
};

/** 光環的位置與顏色：爬坡由青轉紫、無護欄路段結束為紫、終點前為粉紅，讓每一段有自己的識別。 */
const RINGS = [
  [2.1, '#33e6ff'], [2.35, '#5cb4ff'], [2.6, '#7c88ff'], [2.85, '#9b5bff'],
  [6.4, '#9b5bff'], [6.65, '#9b5bff'], [6.9, '#9b5bff'], [13.2, '#ff3fb4'], [13.5, '#ff3fb4'],
] as const;

/** 包覆賽道的光環，強化高速感。 */
const addRings = (ctx: SceneryContext): void => {
  const { main } = ctx.track;
  RINGS.forEach(([at, hue]) => {
    const s = main.distanceAt(at);
    const index = main.indexAt(s);
    const radius = main.hw[index] + main.shoulder + 2.5;
    const color = glowing(hue, NEON.ring);
    const ring = new Mesh(new TorusGeometry(radius, 0.16, 8, 48), new MeshBasicMaterial({ color, side: DoubleSide }));
    ring.position.set(main.px[index], main.py[index] + 1.5, main.pz[index]);
    ring.rotation.y = main.yawAt(s);
    ctx.group.add(ring);
  });
};

/** 高空霓虹都市：程式化大樓群、招牌、全息投影、探照燈、空中車流與光環。 */
export const buildNeon: SceneryBuilder = (ctx) => {
  const buildings = addCity(ctx);
  const streets = addStreets(ctx);
  addRings(ctx);
  addRollFrame(ctx, GROUND);
  addTrackside(ctx);
  const updateBillboards = addBillboards(ctx);
  addBridgePillars(ctx, '#2f2a55', GROUND, 16);
  const updateTraffic = addTraffic(ctx);
  const updateLights = [addSigns(ctx, buildings), addHolograms(ctx, buildings), addSearchlights(ctx, buildings)];
  return (time) => {
    streets.uniforms.uTime.value = time;
    updateTraffic(time);
    updateBillboards(time);
    updateLights.forEach((update) => update(time));
  };
};
