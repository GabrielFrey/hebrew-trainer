/**
 * SkSL for the Liquid Glass drop: a rounded card and a circular drop merged with a smooth minimum,
 * refracting the image behind it only inside a bevel band, so the centre stays optically flat
 * and Hebrew text with niqqud stays crisp.
 */
export const LIQUID_SKSL = `
uniform shader image;
uniform float2 size;      // canvas size, px
uniform float2 cardC;     // card centre
uniform float2 cardB;     // card half extents
uniform float cardR;      // card corner radius
uniform float2 dropC;     // drop centre
uniform float dropR;      // drop radius
uniform float k;          // smooth-min blend width, px
uniform float bevel;      // refraction band depth, px
uniform float aberr;      // chromatic aberration, 0..0.2 of the offset
uniform float press;      // 0..1
uniform float dark;       // 1 in dark theme

float sdCard(float2 p) {
  float2 q = abs(p - cardC) - cardB + cardR;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - cardR;
}
float sdDrop(float2 p) { return length(p - dropC) - dropR; }
// polynomial smooth minimum: C1 continuous, the neck is a surface-tension bridge
float smin(float a, float b, float kk) {
  float h = max(kk - abs(a - b), 0.0) / kk;
  return min(a, b) - h * h * kk * 0.25;
}
float field(float2 p) { return smin(sdCard(p), sdDrop(p), k); }

half4 main(float2 xy) {
  float d = field(xy);
  if (d > 0.5) return half4(0.0);
  float edge = clamp(0.5 - d, 0.0, 1.0);          // 1px antialiased silhouette
  float depth = max(-d, 0.0);
  float e = 1.0;
  float2 g = float2(field(xy + float2(e, 0.0)) - field(xy - float2(e, 0.0)),
                    field(xy + float2(0.0, e)) - field(xy - float2(0.0, e)));
  float2 n = g / max(length(g), 1e-4);            // outward normal of the SDF
  float t = 1.0 - smoothstep(0.0, bevel, depth);  // 1 at the rim, 0 from the bevel inwards
  float lens = t * t * (1.0 + 0.35 * press);
  float2 off = -n * lens * bevel * 0.55;          // pull the backdrop in from the edge
  half4 c = half4(0.0, 0.0, 0.0, 1.0);
  c.r = image.eval(xy + off * (1.0 + aberr)).r;
  c.g = image.eval(xy + off).g;
  c.b = image.eval(xy + off * (1.0 - aberr)).b;
  // glass body: soft tint so text on top keeps contrast in both themes
  half3 tint = dark > 0.5 ? half3(0.06, 0.09, 0.12) : half3(1.0, 1.0, 1.0);
  c.rgb = mix(c.rgb, tint, dark > 0.5 ? 0.46 : 0.58);
  // Fresnel rim: grows towards the silhouette, brighter where the normal faces the light (top-left)
  float fres = pow(t, 3.0);
  float lit = 0.55 + 0.45 * dot(n, normalize(float2(-0.6, -0.8)));
  c.rgb += half3(fres * lit * (0.55 + 0.35 * press));
  return c * half(edge);
}
`;

/** Bevel band as a share of the smaller card half-extent: 15%, inside the 12–18% brief. */
export const BEVEL_RATIO = 0.15;
/** Chromatic aberration on the refracted offset: 15%. */
export const ABERRATION = 0.15;

/**
 * Blend width for the neck between card and drop.
 * Resting drop sits on the edge with a short neck; press and recording widen it, never past the
 * drop radius, which keeps the silhouette C1 and avoids a pop when the neck detaches.
 */
export function neckWidth(dropR: number, press: number, pulse: number): number {
  "worklet";
  const base = 0.55 + 0.3 * Math.min(1, Math.max(0, press)) + 0.1 * Math.min(1, Math.max(0, pulse));
  return Math.min(dropR, dropR * base);
}

/**
 * Tab and segment drop: two circles (leading and trailing edge) joined by a smooth minimum.
 * At rest they overlap into a capsule; while the edges spring apart the neck thins like water.
 * Filled with `fill`, a thin `rim` line on the silhouette and a soft Fresnel highlight on top.
 */
export const PILL_SKSL = `
uniform float2 a;      // leading circle centre
uniform float2 b;      // trailing circle centre
uniform float r;       // radius
uniform float k;       // neck width
uniform half4 fill;
uniform half4 rim;

float smin(float x, float y, float kk) {
  float h = max(kk - abs(x - y), 0.0) / kk;
  return min(x, y) - h * h * kk * 0.25;
}
float seg(float2 p, float2 c) { return length(p - c) - r; }

half4 main(float2 xy) {
  float d = smin(seg(xy, a), seg(xy, b), k);
  if (d > 1.0) return half4(0.0);
  float cover = clamp(0.5 - d, 0.0, 1.0);
  float line = 1.0 - smoothstep(0.6, 1.6, abs(d + 0.8));
  float depth = clamp(-d / r, 0.0, 1.0);
  float shine = pow(1.0 - depth, 4.0) * 0.35 * clamp(((a.y + b.y) * 0.5 - xy.y) / r + 0.5, 0.0, 1.0);
  half4 c = mix(fill, rim, half(line));
  c.rgb += half3(shine);
  return c * half(cover);
}
`;

/**
 * Circle centres and neck width for a drop spanning [left, right] at height `h`.
 * The neck shrinks as the span stretches past rest, so the drop pinches before it lands.
 */
export function pillGeometry(left: number, right: number, h: number, rest: number, scale = 1) {
  "worklet";
  const r = (h / 2) * scale;
  const cy = h / 2;
  const span = Math.max(0, right - left);
  const stretch = rest > 0 ? Math.max(0, span - rest) / rest : 0;
  const k = r * Math.max(0.55, 1.4 - stretch * 0.9);
  return { a: [left + r, cy + 4], b: [Math.max(left + r, right - r), cy + 4], r, k };
}
