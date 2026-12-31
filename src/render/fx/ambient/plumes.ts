import type { AmbientStyle } from './ambientParticles';

const glsl = (value: number): string => value.toFixed(3);

/** 海底噴口的氣泡柱：越大升得越快，沿螺旋上升並因水壓變小而逐漸膨脹。 */
export const bubbles = (height: number): AmbientStyle => ({
  motion: /* glsl */ `
    float big = seed.w * seed.w;
    float rise = 1.1 + big * 1.7;
    float life = ${glsl(height)} / rise;
    // 一陣一陣冒出，而不是均勻的水龍頭
    float burst = floor(seed.x * 5.0) * 0.17;
    float age = fract(uTime / life + burst + seed.y * 0.13);
    float up = age * ${glsl(height)};
    float turn = uTime * (2.0 + seed.z * 2.0) + seed.x * 40.0;
    float spread = 0.18 + up * 0.07;
    p = origin + vec3(cos(turn) * 0.13 + (seed.y - 0.5) * spread * 2.0 + sin(up * 0.3 + uTime * 0.4) * up * 0.03, up, sin(turn) * 0.13 + (seed.z - 0.5) * spread * 2.0);
    p += wakePush(p) * 0.8;
    size = (0.05 + big * 0.24) * (0.75 + age * 0.5) * power;
    spin = sin(uTime * 5.0 + seed.x * 30.0) * 0.25;
    vAge = age;
    vAlpha = smoothstep(0.0, 0.04, age) * smoothstep(1.0, 0.93, age) * smoothstep(95.0, 45.0, length(p - cameraPosition));`,
  surface: /* glsl */ `
    // 大氣泡上升時會壓扁並晃動
    at.y *= 1.0 + 0.22 * vSeed.w + 0.1 * sin(uTime * 9.0 + vSeed.x * 40.0);
    float d2 = dot(at, at);
    if (d2 > 1.0) discard;
    vec3 n = vec3(at, sqrt(1.0 - d2));
    float rim = pow(1.0 - n.z, 2.4);
    float spec = pow(max(dot(n, normalize(vec3(-0.35, 0.72, 0.6))), 0.0), 70.0);
    // 光線在氣泡內壁反射，於下緣形成一道弧光
    float inner = pow(max(dot(n, normalize(vec3(0.25, -0.75, 0.45))), 0.0), 7.0) * 0.4;
    vec3 light = uSky * 1.6 * rim + uSun * (spec * 2.4 + inner * 0.55) + vec3(0.05, 0.12, 0.13);
    color = vec4(light, (rim * 0.75 + spec + inner * 0.5 + 0.05) * vAlpha * smoothstep(1.0, 0.94, d2));`,
});

/** 蒸汽：噴出後受空氣阻力減速、翻捲擴散，邊緣先被吹散；底部映著爐火的顏色。 */
export const steam = (reach: number, life: number): AmbientStyle => ({
  motion: /* glsl */ `
    float age = fract(uTime / ${glsl(life)} + seed.x);
    // 每個噴口輪流用力噴發
    float cycle = 0.55 + 0.45 * sin(uTime * 0.7 + origin.x * 0.3 + origin.z * 0.2);
    float travel = (1.0 - exp(-age * 3.2)) * ${glsl(reach)} * power;
    vec3 jitter = (seed.yzw - 0.5) * (0.3 + age * 3.2) * power;
    p = origin + direction * travel + jitter + vec3(sin(uTime * 0.5 + seed.y * 6.0) * age, age * age * ${glsl(reach * 0.45)}, cos(uTime * 0.4 + seed.z * 6.0) * age);
    p += wakePush(p) * 0.9;
    size = (0.7 + sqrt(age) * 6.0) * power * (0.7 + seed.w * 0.6);
    spin = seed.w * 6.28 + (seed.y - 0.5) * age * 2.4;
    vAge = age;
    // 貼近鏡頭時淡出，避免整個畫面變白
    vAlpha = smoothstep(0.0, 0.05, age) * pow(1.0 - age, 1.5) * cycle * smoothstep(2.0, 9.0, length(p - cameraPosition));`,
  surface: /* glsl */ `
    float d = length(at);
    vec2 flow = at * 0.24 + vSeed.xy * 7.0;
    vec4 large = texture2D(uNoise, flow - vec2(0.0, vAge * 0.22));
    vec4 fine = texture2D(uNoise, flow * 2.7 + large.xy * 0.18 + vec2(vAge * 0.15, 0.0));
    float body = large.a * 0.62 + fine.a * 0.38;
    float density = smoothstep(0.0, 0.42, (1.0 - d) * 0.95 + (body - 0.52) * 1.5 - vAge * 0.24);
    // 以雜訊擾動的球面法線估算受光，讓蒸汽有體積
    vec3 n = normalize(vec3(at * 0.8 + (large.xy - 0.5) * 1.1, sqrt(max(0.05, 1.0 - d * d))));
    float lit = 0.5 + 0.5 * dot(n, uSunView);
    vec3 tone = mix(vec3(0.42, 0.3, 0.24), uSun, lit) * (0.62 + body * 0.6);
    tone += vec3(0.7, 0.24, 0.05) * smoothstep(0.35, 0.0, vAge) * 0.5;
    color = vec4(tone, density * smoothstep(1.0, 0.72, d) * vAlpha * 0.34);`,
});

/** 爐火餘燼：隨熱氣盤旋上升，由黃白冷卻為暗紅後熄滅。 */
export const embers = (height: number): AmbientStyle => ({
  glow: true, streak: 0.012,
  motion: /* glsl */ `
    float life = 5.0 + seed.w * 5.0;
    float age = fract(uTime / life + seed.x);
    float up = age * ${glsl(height)} * (0.6 + seed.y * 0.7);
    float a = uTime * (0.6 + seed.z) + seed.x * 30.0;
    float wide = (2.0 + up * 0.24) * power;
    p = origin + vec3((seed.y - 0.5) * wide * 2.0 + sin(a + up * 0.35) * 0.9, up, (seed.z - 0.5) * wide * 2.0 + cos(a * 0.8 + up * 0.3) * 0.9);
    p += wakePush(p);
    velocity = vec3(cos(a) * 0.8, ${glsl(height)} / life, sin(a) * 0.8);
    size = 0.03 + seed.w * 0.05;
    vAge = age;
    vAlpha = smoothstep(0.0, 0.05, age) * smoothstep(1.0, 0.7, age) * (0.65 + 0.35 * sin(uTime * (11.0 + seed.y * 9.0) + seed.x * 80.0)) * smoothstep(150.0, 70.0, length(p - cameraPosition));`,
  surface: /* glsl */ `
    vec3 hot = mix(vec3(4.6, 2.9, 1.1), vec3(3.2, 0.95, 0.14), smoothstep(0.0, 0.35, vAge));
    hot = mix(hot, vec3(0.85, 0.1, 0.02), smoothstep(0.35, 1.0, vAge));
    float d = length(at);
    color = vec4(hot, (smoothstep(0.5, 0.1, d) + smoothstep(1.0, 0.0, d) * 0.18) * vAlpha);`,
});

/** 齒輪咬合迸出的火星：拋物線落下，沿飛行方向拉成光絲。 */
export const gearSparks: AmbientStyle = {
  glow: true, streak: 0.028,
  motion: /* glsl */ `
    float period = 1.9 + fract(origin.x * 0.137) * 1.6;
    float cycle = uTime / period + fract(origin.z * 0.311);
    float turn = floor(cycle);
    float t = fract(cycle) * period - seed.x * 0.22;
    float r1 = hash1(turn + seed.y * 31.0), r2 = hash1(turn * 1.7 + seed.z * 47.0), r3 = hash1(turn * 2.3 + seed.w * 53.0);
    vec3 launch = direction * (5.0 + r1 * 8.0) + (vec3(r2, r3, r1) - 0.5) * 7.0;
    float slow = 1.0 - exp(-t * 0.9);
    p = origin + launch * slow / 0.9 - vec3(0.0, 4.9 * t * t, 0.0);
    velocity = launch * exp(-t * 0.9) - vec3(0.0, 9.8 * t, 0.0);
    size = 0.035 + seed.w * 0.03;
    float life = 0.5 + seed.y * 0.8;
    vAge = clamp(t / life, 0.0, 1.0);
    vAlpha = step(0.0, t) * (1.0 - vAge) * smoothstep(120.0, 60.0, length(p - cameraPosition));`,
  surface: /* glsl */ `
    vec3 hot = mix(vec3(6.0, 4.4, 2.2), vec3(3.4, 0.9, 0.1), vAge);
    color = vec4(hot, smoothstep(1.0, 0.0, abs(at.x)) * smoothstep(1.0, 0.55, abs(at.y)) * vAlpha);`,
};

/** 姿態噴嘴的氣體：真空中不減速也不翻捲，直直散成淡淡的錐形。 */
export const thruster = (reach: number): AmbientStyle => ({
  motion: /* glsl */ `
    float age = fract(uTime * 1.3 + seed.x);
    float firing = smoothstep(0.45, 0.6, sin(uTime * 0.9 + origin.x * 0.7 + origin.z * 0.3));
    vec3 spread = (seed.yzw - 0.5) * 0.5;
    p = origin + (direction + spread) * age * ${glsl(reach)} * power;
    size = (0.25 + age * 4.2) * power;
    spin = seed.y * 6.28;
    vAge = age;
    vAlpha = firing * pow(1.0 - age, 2.0) * smoothstep(0.0, 0.04, age);`,
  surface: /* glsl */ `
    float mist = texture2D(uNoise, at * 0.16 + vSeed.xy * 5.0).a;
    float d = length(at);
    color = vec4(vec3(0.82, 0.9, 1.0) * (0.75 + mist * 0.5), smoothstep(1.0, 0.0, d) * (0.5 + mist * 0.7) * vAlpha * 0.26);`,
});
