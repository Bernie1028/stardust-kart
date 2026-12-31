import type { AmbientStyle } from './ambientParticles';

const glsl = (value: number): string => value.toFixed(3);

/** 櫻花瓣：乘著陣風飄落，翻轉時忽明忽暗，車輛經過會被捲起。 */
export const petals = (box: number): AmbientStyle => ({
  tumbling: true,
  motion: /* glsl */ `
    float t = uTime + seed.w * 60.0;
    float fall = 0.55 + seed.x * 0.5;
    float sway = t * (0.9 + seed.y * 0.8) + seed.z * 6.28;
    vec3 drift = vec3(t * 1.5 + sin(t * 0.37) * 2.2, -t * fall, t * 0.5 + cos(t * 0.29) * 1.6);
    drift += vec3(sin(sway) * 0.55, abs(cos(sway)) * 0.22, cos(sway * 0.8) * 0.45);
    p = aroundCamera(seed.xyz * ${glsl(box)} + drift, ${glsl(box)});
    vec3 push = wakePush(p);
    p += push;
    size = 0.13 + seed.w * 0.1;
    spin = sway * 1.6 + length(push) * 3.0;
    vAlpha = boxFade(p, ${glsl(box)}) * smoothstep(0.8, 2.2, length(p - cameraPosition));`,
  surface: /* glsl */ `
    // 上寬下窄、頂端帶缺口的花瓣輪廓
    float width = 0.86 * sqrt(max(0.0, 1.0 - pow(at.y * 0.9 - 0.12, 2.0))) * smoothstep(-1.15, 0.35, at.y);
    float notch = 0.24 * exp(-at.x * at.x * 34.0);
    float edge = min(width - abs(at.x), (0.94 - notch) - at.y);
    float veins = 0.05 * sin((at.x / (0.25 + at.y * 0.12 + 0.4)) * 22.0);
    vec3 petal = mix(vec3(0.93, 0.42, 0.56), vec3(1.0, 0.86, 0.9), smoothstep(-0.9, 0.35, at.y) + veins);
    petal = mix(petal, vec3(1.0, 0.96, 0.95), step(0.72, vSeed.x) * 0.7);
    color = vec4(petal * mix(uSun, vec3(dot(uSun, vec3(0.333))), 0.7) * max(vLight, 0.62) * vec3(1.0, 0.9, 0.98), smoothstep(0.0, 0.09, edge) * vAlpha);`,
});

/** 逆光時才看得見的花粉與絨毛。 */
export const pollen = (box: number): AmbientStyle => ({
  glow: true, streak: 0.006,
  motion: /* glsl */ `
    float t = uTime * 0.5 + seed.w * 90.0;
    vec3 drift = vec3(t * 0.9 + sin(t * 0.7 + seed.x * 9.0) * 0.9, sin(t * 0.5 + seed.y * 20.0) * 0.8, cos(t * 0.6 + seed.z * 14.0) * 0.9);
    p = aroundCamera(seed.xyz * ${glsl(box)} + drift, ${glsl(box)});
    p += wakePush(p) * 0.8;
    velocity = vec3(0.45, 0.0, 0.0);
    size = 0.025 + seed.w * seed.w * 0.05;
    float toSun = max(dot(normalize(p - cameraPosition), uSunDirection), 0.0);
    vAlpha = boxFade(p, ${glsl(box)}) * (0.12 + pow(toSun, 5.0) * 1.1) * smoothstep(0.6, 2.0, length(p - cameraPosition));`,
  surface: 'color = vec4(uSun * vec3(1.0, 0.95, 0.8), smoothstep(1.0, 0.0, length(at)) * vAlpha * 0.6);',
});

/** 海雪：緩緩下沉的有機碎屑，大小與形狀不一；靠近鏡頭時失焦。 */
export const marineSnow = (box: number): AmbientStyle => ({
  streak: 0.008,
  motion: /* glsl */ `
    float t = uTime + seed.w * 80.0;
    vec3 swirl = vec3(sin(t * 0.31 + seed.y * 12.0), 0.35 * sin(t * 0.43 + seed.x * 17.0), cos(t * 0.27 + seed.z * 15.0));
    p = aroundCamera(seed.xyz * ${glsl(box)} + vec3(t * 0.22, -t * (0.1 + seed.x * 0.22), t * 0.08) + swirl * 0.7, ${glsl(box)});
    p += wakePush(p) * 1.1;
    velocity = vec3(0.22, -0.2, 0.08);
    float away = length(p - cameraPosition);
    float blurred = smoothstep(5.0, 1.0, away);
    float grain = 0.014 + pow(seed.w, 5.0) * 0.06;
    size = grain * (1.0 + blurred * 1.6);
    spin = seed.x * 6.28 + t * 0.2;
    vAge = blurred;
    vAlpha = boxFade(p, ${glsl(box)}) * mix(1.0, 0.22, blurred) * smoothstep(0.4, 1.0, away) * (0.35 + seed.y * 0.65);`,
  surface: /* glsl */ `
    float angle = atan(at.y, at.x);
    float ragged = 1.0 + 0.24 * sin(angle * 3.0 + vSeed.x * 20.0) + 0.16 * sin(angle * 7.0 + vSeed.y * 40.0);
    float d = length(at) * mix(ragged, 1.0, vAge) * 1.25;
    color = vec4(vec3(0.62, 0.86, 0.84) * (0.55 + 0.45 * vSeed.z), smoothstep(1.0, mix(0.35, 0.0, vAge), d) * vAlpha * 0.85);`,
});

/** 光束裡的懸浮微塵。 */
export const dustMotes = (box: number): AmbientStyle => ({
  glow: true, streak: 0.006,
  motion: /* glsl */ `
    float t = uTime * 0.35 + seed.w * 70.0;
    p = aroundCamera(seed.xyz * ${glsl(box)} + vec3(sin(t + seed.y * 9.0), t * 0.35 + sin(t * 0.7 + seed.x * 8.0) * 0.5, cos(t * 0.8 + seed.z * 7.0)), ${glsl(box)});
    p += wakePush(p);
    size = 0.012 + seed.w * seed.w * 0.035;
    // 只有落在光束中的灰塵才會發亮
    vec3 side = normalize(cross(uSunDirection, vec3(0.0, 1.0, 0.0)));
    float beam = smoothstep(0.1, 0.8, sin(dot(p, side) * 0.22) * sin(dot(p, cross(side, uSunDirection)) * 0.17 + 1.0));
    vAlpha = boxFade(p, ${glsl(box)}) * (0.12 + beam) * (0.6 + 0.4 * sin(uTime * 2.0 + seed.x * 50.0)) * smoothstep(0.5, 1.6, length(p - cameraPosition));`,
  surface: 'color = vec4(uSun, smoothstep(1.0, 0.1, length(at)) * vAlpha * 0.75);',
});

/** 太空中的冰晶與漆片：沒有空氣所以直線漂移，翻轉到鏡面角度時閃一下。 */
export const iceGlints = (box: number): AmbientStyle => ({
  glow: true, streak: 0.012,
  motion: /* glsl */ `
    vec3 drift = (seed.wzy - 0.5) * 0.7;
    p = aroundCamera(seed.xyz * ${glsl(box)} + drift * uTime, ${glsl(box)});
    p += wakePush(p) * 0.35;
    velocity = drift;
    size = 0.014 + pow(seed.w, 4.0) * 0.045;
    float flash = pow(max(0.0, sin(uTime * (0.8 + seed.x * 3.0) + seed.y * 60.0)), 24.0);
    vAlpha = boxFade(p, ${glsl(box)}) * (0.16 + flash * 1.6) * smoothstep(0.6, 2.0, length(p - cameraPosition));`,
  surface: 'color = vec4(uSun * 1.3, smoothstep(1.0, 0.15, length(at)) * vAlpha);',
});
