/**
 * SkSL for the tab lens. `tab-drop.ts` is the tested twin of this math.
 * Child shaders, in order: `contents` (sharp tab-row snapshot), `blurred` (pre-blurred level).
 * Fragment coordinates are density-independent points. `u_px` keeps the normal epsilon
 * near one physical pixel so @2x and @3x menisci match.
 * Uniform indices are constants: SkSL rejects a dynamic index into a uniform array.
 */
export const TAB_DROP_SKSL = `
uniform shader contents;
uniform shader blurred;
uniform float u_px;
uniform float u_k;
uniform float u_ior;
uniform float u_press;
uniform float2 u_vel;
uniform float u_elems[24];

float sdRoundedBox(float2 p, float2 b, float r) {
  float rr = min(r, min(b.x, b.y));
  float2 q = abs(p) - b + float2(rr, rr);
  return min(max(q.x, q.y), 0.0) + length(max(q, float2(0.0))) - rr;
}

float smin(float a, float b, float k) {
  float kk = max(k, 0.001);
  float h = max(kk - abs(a - b), 0.0) / kk;
  return min(a, b) - h * h * h * kk * (1.0 / 6.0);
}

float sceneAt(float2 p) {
  float dBar = u_elems[5] < 0.5 ? 100000.0 : sdRoundedBox(p - float2(u_elems[0], u_elems[1]), float2(u_elems[2], u_elems[3]), u_elems[4]);
  float dDrop = u_elems[11] < 0.5 ? 100000.0 : sdRoundedBox(p - float2(u_elems[6], u_elems[7]), float2(u_elems[8], u_elems[9]), u_elems[10]);
  float dTrail = u_elems[17] < 0.5 ? 100000.0 : sdRoundedBox(p - float2(u_elems[12], u_elems[13]), float2(u_elems[14], u_elems[15]), u_elems[16]);
  float dExtra = u_elems[23] < 0.5 ? 100000.0 : sdRoundedBox(p - float2(u_elems[18], u_elems[19]), float2(u_elems[20], u_elems[21]), u_elems[22]);
  float d = smin(dBar, dDrop, u_k);
  d = smin(d, dTrail, u_k);
  d = smin(d, dExtra, u_k);
  return d;
}

float movingAt(float2 p) {
  float dDrop = u_elems[11] < 0.5 ? 100000.0 : sdRoundedBox(p - float2(u_elems[6], u_elems[7]), float2(u_elems[8], u_elems[9]), u_elems[10]);
  float dTrail = u_elems[17] < 0.5 ? 100000.0 : sdRoundedBox(p - float2(u_elems[12], u_elems[13]), float2(u_elems[14], u_elems[15]), u_elems[16]);
  float dExtra = u_elems[23] < 0.5 ? 100000.0 : sdRoundedBox(p - float2(u_elems[18], u_elems[19]), float2(u_elems[20], u_elems[21]), u_elems[22]);
  return min(dDrop, min(dTrail, dExtra));
}

float3 refractVec(float3 I, float3 N, float eta) {
  float d = dot(N, I);
  float k = 1.0 - eta * eta * (1.0 - d * d);
  if (k < 0.0) return float3(0.0, 0.0, 0.0);
  return eta * I - (eta * d + sqrt(k)) * N;
}

half4 main(float2 frag) {
  float e = max(0.35, 0.75 / max(u_px, 1.0));
  float d = sceneAt(frag);
  float dDrop = movingAt(frag);
  if (d > 0.0 || dDrop > u_k + 6.0) return half4(0.0, 0.0, 0.0, 0.0);

  float dx = sceneAt(frag + float2(e, 0.0)) - sceneAt(frag - float2(e, 0.0));
  float dy = sceneAt(frag + float2(0.0, e)) - sceneAt(frag - float2(0.0, e));
  float rimMix = smoothstep(-6.0, 0.0, d);
  float nz = mix(2.2, 0.35, rimMix);
  float3 n = normalize(float3(dx, dy, nz));
  float3 rd = float3(0.0, 0.0, -1.0);
  float iR = 0.64 + (u_ior - 0.66);
  float iG = 0.66 + (u_ior - 0.66);
  float iB = 0.68 + (u_ior - 0.66);
  float3 rR = refractVec(rd, n, iR);
  float3 rG = refractVec(rd, n, iG);
  float3 rB = refractVec(rd, n, iB);
  // Magnify the tab row about the drop centre (DROP_MAGNIFY = 1.25), then bend it a little at the rim.
  float2 c = float2(u_elems[6], u_elems[7]);
  float2 m = c + (frag - c) / 1.25;
  float bend = 6.0 * (1.0 + u_press * 0.35) + min(3.0, length(u_vel) / 800.0);
  half3 chroma = half3(contents.eval(m + rR.xy * bend).r, contents.eval(m + rG.xy * bend).g, contents.eval(m + rB.xy * bend).b);
  half3 soft = blurred.eval(m).rgb;
  half3 glass = mix(chroma, soft, half(rimMix * 0.45));
  glass = mix(glass, half3(1.0, 1.0, 1.0), 0.1 + u_press * 0.05);
  float fres = pow(1.0 - clamp(n.z, 0.0, 1.0), 4.0);
  glass += half3(fres, fres, fres);
  float alpha = smoothstep(0.0, -1.2, d);
  return half4(glass, alpha);
}
`;
