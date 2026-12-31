import type { AmbientStyle } from './ambientParticles';

const glsl = (value: number): string => value.toFixed(3);

/** 雪花：大小不一的鬆散雪團，側風中左右搖擺落下；靠近鏡頭時失焦，車輛經過會被捲開。 */
export const snowflakes = (box: number): AmbientStyle => ({
  streak: 0.009,
  motion: /* glsl */ `
    float t = uTime + seed.w * 80.0;
    float fall = 1.7 + seed.x * 1.4;
    vec3 swing = vec3(sin(t * 1.3 + seed.y * 20.0), 0.0, cos(t * 1.1 + seed.z * 20.0)) * 0.45;
    p = aroundCamera(seed.xyz * ${glsl(box)} + vec3(t * 1.7, -t * fall, t * 0.6) + swing, ${glsl(box)});
    p += wakePush(p) * 1.2;
    velocity = vec3(1.7, -fall, 0.6);
    float away = length(p - cameraPosition);
    float blurred = smoothstep(6.0, 1.5, away);
    size = (0.028 + pow(seed.w, 3.0) * 0.07) * (1.0 + blurred * 1.4);
    spin = seed.y * 6.28 + t * (seed.z - 0.5) * 2.0;
    vAge = blurred;
    vAlpha = boxFade(p, ${glsl(box)}) * mix(1.0, 0.3, blurred) * smoothstep(0.8, 2.2, away) * (0.5 + seed.z * 0.5);`,
  surface: /* glsl */ `
    float angle = atan(at.y, at.x);
    float ragged = 1.0 + 0.2 * sin(angle * 5.0 + vSeed.x * 20.0) + 0.14 * sin(angle * 9.0 + vSeed.y * 40.0);
    float d = length(at) * mix(ragged, 1.0, vAge) * 1.2;
    color = vec4(mix(uSky, vec3(0.9, 0.95, 1.0), 0.82), smoothstep(1.0, mix(0.4, 0.0, vAge), d) * vAlpha * 0.9);`,
});

/** 隨風飄過的細沙塵：平時幾乎看不見，朝太陽方向看去才被照亮。 */
export const sunlitDust = (box: number): AmbientStyle => ({
  glow: true, streak: 0.01,
  motion: /* glsl */ `
    float t = uTime + seed.w * 60.0;
    vec3 gust = vec3(3.6, 0.0, 1.5) * (0.7 + seed.x * 0.6);
    p = aroundCamera(seed.xyz * ${glsl(box)} + gust * t + vec3(0.0, sin(t * 0.8 + seed.y * 20.0) * 0.5, 0.0), ${glsl(box)});
    p += wakePush(p);
    velocity = gust;
    size = 0.014 + seed.w * seed.w * 0.035;
    float toSun = max(dot(normalize(p - cameraPosition), uSunDirection), 0.0);
    vAlpha = boxFade(p, ${glsl(box)}) * (0.1 + pow(toSun, 4.0)) * smoothstep(0.8, 2.4, length(p - cameraPosition));`,
  surface: 'color = vec4(uSun * vec3(1.0, 0.82, 0.6), smoothstep(1.0, 0.0, length(at)) * vAlpha * 0.6);',
});

/** 貼地跳躍的沙粒或雪粒；direction 為風向。 */
export const skippingGrains = (tone: string): AmbientStyle => ({
  streak: 0.011,
  motion: /* glsl */ `
    float life = 0.7 + seed.w * 0.6;
    float age = fract(uTime / life + seed.x);
    vec3 side = vec3(direction.z, 0.0, -direction.x);
    p = origin + direction * (age - 0.5) * 7.0 + side * (seed.y - 0.5) * 7.0;
    p.y += 0.05 + abs(sin((age + seed.z) * 9.4)) * (0.06 + seed.z * seed.z * 0.4);
    p += wakePush(p) * 1.1;
    velocity = direction * 7.0 / life;
    float gust = smoothstep(-0.2, 0.7, sin(uTime * 0.55 - dot(origin, direction) * 0.05));
    size = 0.012 + seed.w * 0.018;
    vAlpha = gust * sin(age * 3.1416) * smoothstep(60.0, 25.0, length(p - cameraPosition)) * smoothstep(1.0, 3.0, length(p - cameraPosition));`,
  surface: `color = vec4(${tone}, smoothstep(1.0, 0.2, length(at)) * vAlpha * 0.8);`,
});

/** 以翻捲雜訊畫出一團有體積、受陽光照射的煙塵；需要 uNoise。 */
const puff = (shade: string, tone: string, strength: number): string => /* glsl */ `
    float d = length(at);
    vec2 flow = at * 0.24 + vSeed.xy * 7.0;
    vec4 large = texture2D(uNoise, flow - vec2(0.0, vAge * 0.3));
    vec4 fine = texture2D(uNoise, flow * 2.7 + large.xy * 0.18);
    float body = large.a * 0.62 + fine.a * 0.38;
    float density = smoothstep(0.0, 0.42, (1.0 - d) * 0.95 + (body - 0.52) * 1.5 - vAge * 0.2);
    vec3 n = normalize(vec3(at * 0.8 + (large.xy - 0.5) * 1.1, sqrt(max(0.05, 1.0 - d * d))));
    float lit = 0.5 + 0.5 * dot(n, uSunView);
    color = vec4(mix(${shade}, ${tone}, lit) * (0.7 + body * 0.5), density * smoothstep(1.0, 0.72, d) * vAlpha * ${glsl(strength)});`;

/** 小屋炊煙：緩緩上升，被側風帶斜後散開。 */
export const chimneySmoke: AmbientStyle = {
  motion: /* glsl */ `
    float age = fract(uTime / 7.0 + seed.x);
    float up = (1.0 - exp(-age * 1.8)) * 9.0;
    p = origin + vec3(age * age * 6.0 + sin(uTime * 0.6 + age * 5.0) * age * 0.7, up, age * age * 2.0) + (seed.yzw - 0.5) * age * 1.6;
    size = 0.35 + age * 2.6;
    spin = seed.y * 6.28 + age;
    vAge = age;
    vAlpha = smoothstep(0.0, 0.08, age) * pow(1.0 - age, 1.3) * smoothstep(160.0, 90.0, length(p - cameraPosition));`,
  surface: puff('vec3(0.16, 0.19, 0.3)', 'vec3(0.62, 0.68, 0.82)', 0.42),
};

/** 遠處的沙捲風：下窄上寬的旋轉沙柱，緩慢遊走。 */
export const dustDevil = (height: number): AmbientStyle => ({
  motion: /* glsl */ `
    float age = fract(uTime / 5.5 + seed.x);
    float up = pow(age, 0.8) * ${glsl(height)};
    float wide = 0.7 + pow(up / ${glsl(height)}, 1.5) * 4.6;
    float turn = seed.y * 6.283 + uTime * (3.4 - 1.8 * age);
    float ring = wide * (0.55 + seed.z * 0.45);
    vec2 roam = vec2(sin(uTime * 0.11), cos(uTime * 0.083)) * 5.0;
    vec2 bend = vec2(sin(uTime * 0.5 + up * 0.16), cos(uTime * 0.43 + up * 0.13)) * up * 0.09;
    p = origin + vec3(cos(turn) * ring + roam.x + bend.x, up - 0.6, sin(turn) * ring + roam.y + bend.y);
    size = (1.1 + age * 3.0) * (0.7 + seed.w * 0.6);
    spin = turn;
    vAge = age;
    vAlpha = smoothstep(0.0, 0.06, age) * smoothstep(1.0, 0.5, age) * (0.75 + 0.25 * sin(uTime * 0.23));`,
  surface: puff('vec3(0.42, 0.2, 0.13)', 'vec3(0.95, 0.64, 0.4)', 0.36),
});

/** 浪頭拍上堤岸：水珠一陣陣拋起落下，細霧隨後被風帶開。direction 指向海面。 */
export const surf: AmbientStyle = {
  streak: 0.006,
  motion: /* glsl */ `
    float beat = hash1(origin.x * 0.013 + origin.z * 0.007);
    float period = 3.9 + beat * 2.2;
    float cycle = uTime / period + beat * 7.0;
    float strength = (0.72 + 0.28 * hash1(floor(cycle) + beat * 13.0)) * power;
    float t = fract(cycle) * period - seed.x * 0.4;
    vec3 along = vec3(direction.z, 0.0, -direction.x);
    float mist = step(0.7, seed.w);
    float lift = (8.5 + seed.y * 6.0) * strength;
    float across = seed.z - 0.5;
    // 浪從一端捲向另一端
    t -= (across + 0.5) * 0.35;
    vec3 launch = along * (across * 2.0 + seed.x - 0.5) + direction * (0.8 + seed.x * 1.8);
    vec3 drop = launch * t + vec3(0.0, lift * t - 4.9 * t * t, 0.0);
    float rise = 1.0 - exp(-t * 2.6);
    vec3 haze = launch * rise * 0.8 + vec3(t * 0.9, lift * 0.5 * rise - t * t * 0.25, t * 0.4);
    p = origin + along * across * 4.6 + mix(drop, haze, mist);
    p += wakePush(p) * mist;
    velocity = mix(launch + vec3(0.0, lift - 9.8 * t, 0.0), vec3(0.0), mist);
    size = mix(0.05 + seed.w * 0.16, 0.8 + rise * 2.0, mist);
    spin = seed.x * 6.28;
    vAge = clamp(t / 2.3, 0.0, 1.0);
    float seen = step(0.0, t) * smoothstep(150.0, 90.0, length(p - cameraPosition)) * smoothstep(1.5, 4.0, length(p - cameraPosition));
    vAlpha = seen * mix(step(0.0, drop.y + 0.3), smoothstep(0.0, 0.12, t) * pow(1.0 - vAge, 1.4) * 0.95, mist);`,
  surface: /* glsl */ `
    float shade = 0.5 + 0.5 * dot(normalize(vec3(at, 0.8)), uSunView);
    vec3 water = mix(uSky * 0.9 + 0.12, vec3(1.0, 0.99, 0.96), 0.45 + shade * 0.55);
    float d = length(at);
    float soft = step(0.7, vSeed.w);
    color = vec4(water, mix(smoothstep(1.0, 0.35, d), smoothstep(1.0, 0.0, d) * smoothstep(1.0, 0.0, d), soft) * vAlpha);`,
};

/** 海面閃爍的陽光；只出現在水面高度，陸地會自然遮住。 */
export const seaGlints = (box: number, level: number): AmbientStyle => ({
  glow: true,
  motion: /* glsl */ `
    p = aroundCamera(seed.xyz * ${glsl(box)}, ${glsl(box)});
    p.y = ${glsl(level)} + 0.06;
    vec2 away = p.xz - cameraPosition.xz;
    float far = length(away);
    float toSun = max(dot(away / max(far, 0.1), normalize(uSunDirection.xz)), 0.0);
    float beat = uTime * (1.1 + seed.w * 1.7) + seed.y * 60.0;
    float flash = pow(max(0.0, sin(beat)), 18.0);
    size = (0.05 + far * 0.0024) * (0.6 + seed.w * 0.7);
    vAlpha = flash * (0.25 + toSun * 0.9) * smoothstep(${glsl(box * 0.5)}, ${glsl(box * 0.3)}, far) * smoothstep(6.0, 16.0, far);`,
  surface: /* glsl */ `
    float core = smoothstep(0.45, 0.0, length(at));
    float rays = smoothstep(0.1, 0.0, abs(at.y)) * smoothstep(1.0, 0.0, abs(at.x));
    color = vec4(uSun * 1.6, (core + rays * 0.6) * vAlpha);`,
});
