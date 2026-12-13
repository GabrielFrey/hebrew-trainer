import { Canvas, Fill, Shader, Skia } from "@shopify/react-native-skia";
import { StyleSheet } from "react-native";
import { useDerivedValue, type SharedValue } from "react-native-reanimated";
import { PILL_SKSL, pillGeometry } from "@/lib/liquid-shader";

let effect: ReturnType<typeof Skia.RuntimeEffect.Make> | null | undefined;
function pillEffect() {
  if (effect === undefined) {
    try {
      effect = Skia.RuntimeEffect.Make(PILL_SKSL);
    } catch {
      effect = null;
    }
  }
  return effect;
}

/** True where the Skia drop can draw (native only; web keeps the plain pill). */
export const METABALL_SUPPORTED = true;

function rgba(hex: string, alpha = 1): number[] {
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.split("").map((c) => c + c).join("") : h.slice(0, 6), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, alpha];
}

/**
 * Selection drop drawn as a metaball on a canvas that covers the whole bar, so springs only move uniforms.
 * `left`/`right` are the drop edges in bar coordinates, `scale` the press lens.
 */
export function MetaballDrop({
  left,
  right,
  drag,
  scale,
  rest,
  height = 48,
  fill,
  rim,
}: {
  left: SharedValue<number>;
  right: SharedValue<number>;
  drag: SharedValue<number>;
  scale: SharedValue<number>;
  rest: SharedValue<number>;
  height?: number;
  fill: string;
  rim: string;
}) {
  const source = pillEffect();
  const fillV = rgba(fill, 1);
  const rimV = rgba(rim, 1);
  const uniforms = useDerivedValue(() => {
    const g = pillGeometry(left.value + drag.value, right.value + drag.value, height, rest.value, scale.value);
    return { a: g.a, b: g.b, r: g.r, k: g.k, fill: fillV, rim: rimV };
  });
  if (!source) return null;
  return (
    <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">
      <Fill>
        <Shader source={source} uniforms={uniforms} />
      </Fill>
    </Canvas>
  );
}
