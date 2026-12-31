import { AdditiveBlending, Color, DoubleSide, InstancedBufferAttribute, InstancedMesh, LatheGeometry, Matrix4, Mesh, MeshStandardMaterial, PlaneGeometry, Quaternion, ShaderMaterial, Vector2, Vector3, type BufferGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ball, cone, GeoBuilder } from '../geometry';
import { createNoiseNormalTexture } from '../textures';
import { isInTunnel, tunnelOpenings } from './abyssTunnel';
import type { SceneryContext } from './scatter';
import { windTime } from './wind';

const JELLYFISH = 46;
const JELLY_TONES = ['#5ff5e0', '#8fb4ff', '#e58fff', '#ffb0d0'];
const SCHOOLS = 7;
const FISH_PER_SCHOOL = 42;
/** 水面高出路面最高點的距離。 */
const SURFACE_CLEARANCE = 46;
/** 不該出現的光束移到海床下方。 */
const HIDDEN_DEPTH = 500;

/** 傘體加上觸手。y 大於 0 為傘，小於 0 為觸手，著色器據此決定動作。 */
const jellyGeometry = (): BufferGeometry => {
  const bell = new LatheGeometry([[0.01, 1], [0.42, 0.93], [0.78, 0.68], [0.98, 0.3], [1, 0.05], [0.86, 0.12], [0.6, 0.42], [0.01, 0.62]].map(([x, y]) => new Vector2(x, y)), 22).toNonIndexed();
  const parts: BufferGeometry[] = [bell];
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * Math.PI * 2;
    const inner = i % 3 === 0;
    const strand = new PlaneGeometry(inner ? 0.32 : 0.07, inner ? 2.2 : 3.6, 1, 8);
    strand.translate(0, inner ? -1.1 : -1.8, 0);
    strand.rotateY(a);
    strand.translate(Math.cos(a) * (inner ? 0.3 : 0.88), 0, Math.sin(a) * (inner ? 0.3 : 0.88));
    parts.push(strand.toNonIndexed());
  }
  const merged = mergeGeometries(parts, false);
  if (!merged) throw new Error('水母幾何合併失敗');
  parts.forEach((p) => p.dispose());
  return merged;
};

/** 發光水母：傘體一縮一放推動身體，觸手延遲跟隨。 */
export const addJellyfish = (ctx: SceneryContext): void => {
  const { track, rng, terrain, field, quality } = ctx;
  const { main } = track;
  const matrices: Matrix4[] = [];
  const tones: number[] = [];
  const p = new Vector3();
  const count = Math.round(JELLYFISH * Math.max(0.5, quality.density));
  for (let i = 0; i < count; i++) {
    const s = ((i + rng.next()) / count) * main.length;
    main.pointAt(s, (i % 2 ? 1 : -1) * rng.range(15, 48), p);
    if (field.query(p.x, p.z, true, { edge: 0, height: 0 }).edge < 3 || isInTunnel(track, p.x, p.z)) continue;
    const y = Math.max(p.y, terrain?.heightAt(p.x, p.z) ?? 0) + rng.range(5, 17);
    matrices.push(new Matrix4().compose(new Vector3(p.x, y, p.z), new Quaternion(), new Vector3().setScalar(rng.range(0.8, 2.3))));
    const tone = new Color(rng.pick(JELLY_TONES));
    tones.push(tone.r, tone.g, tone.b, rng.next());
  }
  const geometry = jellyGeometry();
  geometry.setAttribute('aTone', new InstancedBufferAttribute(new Float32Array(tones), 4));
  const material = new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, uniforms: { uTime: windTime },
    vertexShader: /* glsl */ `
      attribute vec4 aTone; uniform float uTime;
      varying vec3 vNormalView, vToEye, vTone; varying float vBody, vDepth, vPulse;
      void main() {
        float t = uTime * 1.5 + aTone.w * 40.0;
        float pulse = pow(0.5 + 0.5 * sin(t), 2.0);
        vec3 q = position;
        float rimward = smoothstep(1.0, 0.0, q.y) * step(0.0, q.y);
        q.xz *= 1.0 - pulse * 0.26 * rimward;
        q.y += pulse * 0.16 * step(0.0, q.y);
        if (q.y < 0.0) {
          float down = -q.y;
          q.xz *= 1.0 - pulse * 0.2 * exp(-down);
          q.x += sin(t - down * 1.7 + position.z * 2.0) * down * 0.13;
          q.z += cos(t * 0.8 - down * 1.4 + position.x * 2.0) * down * 0.13;
        }
        vec4 world = instanceMatrix * vec4(q, 1.0);
        world.y += sin(t - 0.9) * 0.35 + sin(uTime * 0.23 + aTone.w * 30.0) * 1.4;
        world.x += sin(uTime * 0.17 + aTone.w * 50.0) * 1.8;
        vec4 mv = viewMatrix * world;
        vNormalView = normalize(mat3(viewMatrix) * mat3(instanceMatrix) * normal);
        vToEye = normalize(-mv.xyz);
        vTone = aTone.rgb; vBody = position.y; vPulse = pulse; vDepth = -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vNormalView, vToEye, vTone; varying float vBody, vDepth, vPulse;
      void main() {
        float edge = 1.0 - abs(dot(normalize(vNormalView), normalize(vToEye)));
        float bell = step(0.0, vBody);
        float glow = mix(0.5 * exp(vBody * 0.55), 0.1 + pow(edge, 2.2) * 0.95 + smoothstep(0.24, 0.05, vBody) * 0.55, bell);
        float fade = smoothstep(150.0, 40.0, vDepth) * smoothstep(1.5, 5.0, vDepth);
        gl_FragColor = vec4(vTone * glow * (0.75 + vPulse * 0.6) * fade, 1.0);
      }`,
  });
  const mesh = new InstancedMesh(geometry, material, matrices.length);
  matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
  mesh.frustumCulled = false;
  mesh.renderOrder = 16;
  ctx.group.add(mesh);
};

const fishGeometry = (): BufferGeometry =>
  new GeoBuilder().add(ball(0.3, 10), '#d3e6e2', { scale: [0.36, 0.72, 1.6] }).add(cone(0.24, 0.42, 4), '#8fb9bb', { at: [0, 0, -0.6], rot: [Math.PI / 2, Math.PI / 4, 0], scale: [0.2, 1, 1.2] })
    .add(ball(0.29, 8), '#4a7f8e', { at: [0, 0.07, 0], scale: [0.35, 0.62, 1.5] }).build();

/** 成群的魚：整群沿橢圓巡游，個體擺尾並保持各自間距。 */
export const addFishSchools = (ctx: SceneryContext): void => {
  const { track: { main }, rng, terrain, quality } = ctx;
  const count = Math.round(FISH_PER_SCHOOL * Math.max(0.5, quality.density)) * SCHOOLS;
  const centers = new Float32Array(count * 4);
  const seeds = Float32Array.from({ length: count * 4 }, () => rng.next());
  const p = new Vector3();
  const schools = Array.from({ length: SCHOOLS }, (_, i) => {
    main.pointAt(((i + 0.4) / SCHOOLS) * main.length, (i % 2 ? 1 : -1) * rng.range(24, 40), p);
    return [p.x, Math.max(p.y, terrain?.heightAt(p.x, p.z) ?? 0) + rng.range(8, 14), p.z, rng.range(8, 14)];
  });
  for (let i = 0; i < count; i++) centers.set(schools[i % SCHOOLS], i * 4);
  const geometry = fishGeometry();
  geometry.setAttribute('aCenter', new InstancedBufferAttribute(centers, 4));
  geometry.setAttribute('aSeed', new InstancedBufferAttribute(seeds, 4));
  const material = new MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.55 });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = windTime;
    shader.vertexShader = `attribute vec4 aCenter, aSeed; uniform float uTime;\n${shader.vertexShader}`
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        float swim = uTime * (0.2 + fract(aCenter.x) * 0.1) + aSeed.x * 0.9 + fract(aCenter.z * 0.7) * 6.28;
        float cs = cos(swim), sn = sin(swim);
        mat3 heading = mat3(cs, 0.0, sn, 0.0, 1.0, 0.0, -sn, 0.0, cs);
        objectNormal = heading * objectNormal;`)
      .replace('#include <begin_vertex>', `
        vec3 body = position * (0.8 + aSeed.w * 0.6);
        body.x += sin(uTime * 9.0 + aSeed.y * 40.0 - position.z * 3.2) * (0.05 + 0.11 * smoothstep(0.3, -0.7, position.z));
        float reach = aCenter.w + (aSeed.y - 0.5) * 5.0;
        vec3 transformed = heading * body + aCenter.xyz + vec3(cs * reach, (aSeed.z - 0.5) * 4.0 + sin(uTime * 0.6 + aSeed.w * 9.0) * 0.5, sn * reach);`);
  };
  material.customProgramCacheKey = () => 'fish-school';
  const mesh = new InstancedMesh(geometry, material, count);
  const identity = new Matrix4();
  for (let i = 0; i < count; i++) mesh.setMatrixAt(i, identity);
  mesh.frustumCulled = false;
  ctx.group.add(mesh);
};

/** 由下往上看的水面：陽光穿過波紋形成晃動的亮斑，越遠越暗。 */
export const addWaterCeiling = (ctx: SceneryContext): void => {
  const { field, theme, track: { main } } = ctx;
  const surface = main.py.reduce((top, y) => Math.max(top, y), -Infinity) + SURFACE_CLEARANCE;
  const geometry = new PlaneGeometry(1400, 1400);
  geometry.rotateX(Math.PI / 2);
  const mesh = new Mesh(geometry, new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide,
    uniforms: { uTime: windTime, uNoise: { value: createNoiseNormalTexture(3, [6, 12, 24, 48], 9) }, uLight: { value: new Color(theme.sunColor) } },
    vertexShader: 'varying vec3 vAt; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vAt = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform sampler2D uNoise; uniform vec3 uLight; varying vec3 vAt;
      void main() {
        vec2 p = vAt.xz;
        float a = texture2D(uNoise, p * 0.011 + uTime * vec2(0.009, 0.005)).a;
        float b = texture2D(uNoise, p * 0.019 - uTime * vec2(0.006, 0.011) + a * 0.12).a;
        float ripple = pow(1.0 - abs(a + b - 1.0) * 2.2, 5.0);
        float away = length(p - cameraPosition.xz);
        // 只有頭頂的一圈能透光，其餘發生全反射而變暗
        float window = exp(-away * away / 9500.0);
        gl_FragColor = vec4(uLight * (max(ripple, 0.0) * 0.85 + 0.22) * window, 1.0);
      }`,
  }));
  mesh.position.set((field.minX + field.maxX) / 2, surface, (field.minZ + field.maxZ) / 2);
  mesh.renderOrder = 14;
  ctx.group.add(mesh);
};

const SHAFTS = 60;
/** 每個隧道破口的光束數。 */
const OPENING_SHAFTS = 3;

/** 從水面斜射而下的光束，寬窄不一並緩慢明滅。 */
export const addSunShafts = (ctx: SceneryContext, direction: Vector3): void => {
  const { track, rng, theme, quality } = ctx;
  const { main } = track;
  const open = Math.round(SHAFTS * Math.max(0.4, quality.density));
  const openings = tunnelOpenings(track);
  const count = open + openings.length * OPENING_SHAFTS;
  const geometry = new PlaneGeometry(1, 1, 1, 6);
  geometry.translate(0, 0.5, 0);
  const seeds = new Float32Array(count * 4);
  const p = new Vector3();
  const mesh = new InstancedMesh(geometry, new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide,
    uniforms: { uTime: windTime, uLight: { value: new Color(theme.sunColor) }, uTilt: { value: direction } },
    vertexShader: /* glsl */ `
      attribute vec4 aSeed; uniform float uTime; uniform vec3 uTilt; varying vec2 vAt; varying float vPower;
      void main() {
        vec3 base = instanceMatrix[3].xyz;
        float height = 62.0;
        vec3 at = base + uTilt / uTilt.y * position.y * height;
        // 光束永遠以寬面朝向鏡頭
        vec3 toEye = normalize(cameraPosition - at);
        vec3 side = normalize(cross(uTilt, toEye));
        at += side * position.x * (2.0 + aSeed.x * 6.0) * (1.0 - position.y * 0.35);
        vAt = vec2(position.x * 2.0, position.y);
        float away = length(cameraPosition - base);
        vPower = (0.35 + 0.65 * sin(uTime * (0.2 + aSeed.y * 0.35) + aSeed.z * 30.0)) * smoothstep(8.0, 30.0, away) * smoothstep(190.0, 80.0, away);
        gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uLight; varying vec2 vAt; varying float vPower;
      void main() {
        float soft = pow(max(0.0, 1.0 - abs(vAt.x)), 1.8);
        float along = smoothstep(0.0, 0.35, vAt.y) * smoothstep(1.0, 0.7, vAt.y);
        gl_FragColor = vec4(uLight * vec3(0.45, 0.95, 0.9) * soft * along * max(vPower, 0.0) * 0.13, 1.0);
      }`,
  }), count);
  for (let i = 0; i < count; i++) {
    if (i < open) {
      main.pointAt(((i + rng.next()) / open) * main.length, rng.range(-46, 46), p);
      p.y -= isInTunnel(track, p.x, p.z) ? HIDDEN_DEPTH : 4;
    } else {
      // 由破口沿著陽光方向往下延伸到路面以下
      p.copy(openings[(i - open) % openings.length]).addScaledVector(direction, -18 / direction.y);
      p.x += rng.range(-3, 3);
      p.z += rng.range(-3, 3);
    }
    mesh.setMatrixAt(i, new Matrix4().makeTranslation(p.x, p.y, p.z));
    seeds.set([rng.next(), rng.next(), rng.next(), rng.next()], i * 4);
  }
  geometry.setAttribute('aSeed', new InstancedBufferAttribute(seeds, 4));
  mesh.frustumCulled = false;
  mesh.renderOrder = 15;
  ctx.group.add(mesh);
};
