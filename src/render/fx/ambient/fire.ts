import type { AmbientStyle } from './ambientParticles';

/** 一般燃燒每隔幾秒爆燃一次；火柱則持續全開。 */
export interface FlameOptions {
  /** power 為 1 時的火焰高度（公尺）。 */
  readonly height: number;
  /** 0 為平穩燃燒，1 為間歇爆燃。 */
  readonly surge: number;
}

/**
 * 火焰：熱氣加速上升並向中心收攏，外形由往上捲動的雜訊侵蝕成火舌；
 * 顏色依溫度由黃白、橘轉為暗紅，頂端先冷卻。需要 uNoise。
 */
export const flames = ({ height, surge }: FlameOptions): AmbientStyle => ({
  glow: true,
  motion: /* glsl */ `
    float phase = origin.x * 0.37 + origin.z * 0.21;
    // 各火口輪流爆燃，平時維持小火
    float flare = smoothstep(0.35, 0.9, sin(uTime * 1.3 + phase) * 0.6 + sin(uTime * 0.77 + phase * 2.3) * 0.5);
    float burn = mix(1.0, 0.5 + 0.75 * flare, ${surge.toFixed(3)}) * (0.94 + 0.06 * sin(uTime * 13.0 + phase * 7.0));
    float tall = ${height.toFixed(3)} * power * burn;
    // 較大的火燒得較慢
    float life = (0.55 + seed.w * 0.45) * sqrt(tall / 4.0);
    float age = fract(uTime / life + seed.x);
    float turn = seed.y * 6.283;
    float gather = (1.0 - age * 0.75) * sqrt(seed.z);
    vec2 sway = vec2(sin(uTime * 2.1 + age * 5.0 + phase), cos(uTime * 1.7 + age * 4.3 + phase * 1.6)) * age * age * 0.09;
    p = origin + direction * (pow(age, 0.85) * tall * (0.55 + seed.w * 0.4));
    p.xz += (vec2(cos(turn), sin(turn)) * gather * 0.13 + sway) * tall;
    p += wakePush(p) * 0.7;
    size = tall * 0.3 * (0.55 + 0.45 * sin(min(age * 2.4 + 0.5, 3.1416))) * (0.75 + seed.z * 0.5);
    // 火舌以直立為主，只略微傾斜
    spin = (seed.x - 0.5) * 0.7 + sway.x * 2.0;
    vAge = age;
    vAlpha = smoothstep(0.0, 0.1, age) * pow(1.0 - age, 0.8) * smoothstep(1.5, 5.0, length(p - cameraPosition));`,
  surface: /* glsl */ `
    vec2 flow = vec2(at.x * 0.2, at.y * 0.11) + vSeed.xy * 6.0;
    vec4 large = texture2D(uNoise, flow - vec2(0.0, uTime * 0.21));
    float fine = texture2D(uNoise, flow * 2.3 + large.xy * 0.22 - vec2(0.0, uTime * 0.38)).a;
    float body = large.a * 0.6 + fine * 0.4;
    // 下寬上尖，左右隨雜訊擺動
    float x = at.x + (large.x - 0.5) * 0.7 * (at.y + 1.0) * 0.5;
    float width = 0.72 * pow(clamp((1.0 - at.y) * 0.5, 0.0, 1.0), 0.65) * smoothstep(-1.0, -0.55, at.y);
    float shape = smoothstep(0.0, 0.45, width - abs(x) + (body - 0.55) * 1.1);
    float heat = clamp(shape * 1.15 - vAge * 0.75 - (at.y + 1.0) * 0.12 + body * 0.25, 0.0, 1.0);
    vec3 fire = mix(vec3(0.75, 0.07, 0.01), vec3(2.3, 0.62, 0.07), smoothstep(0.05, 0.45, heat));
    fire = mix(fire, vec3(3.3, 2.0, 0.66), smoothstep(0.5, 0.95, heat));
    color = vec4(fire, shape * (0.25 + heat * 0.75) * vAlpha * 0.62 * smoothstep(1.0, 0.8, length(at)));`,
});
