import type { SharedValue } from "react-native-reanimated";

/** Web has no CanvasKit loaded; TabDrop keeps its plain pill there. */
export const METABALL_SUPPORTED = false;

export function MetaballDrop(_props: {
  left: SharedValue<number>;
  right: SharedValue<number>;
  drag: SharedValue<number>;
  scale: SharedValue<number>;
  rest: SharedValue<number>;
  height?: number;
  fill: string;
  rim: string;
}) {
  return null;
}
