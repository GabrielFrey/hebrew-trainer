/**
 * Device tilt for the living glass. One gravity sensor feeds two shared values (-1..1) that the
 * glass layers read on the UI thread, so a tilt moves highlights with no JS work per frame.
 * The baseline follows how the phone is held, so only changes in angle move the light.
 * Web and Reduce Motion keep the light still.
 */
import { createContext, useContext, useMemo, type ReactNode } from "react";
import { Platform } from "react-native";
import { makeMutable, SensorType, useAnimatedSensor, useFrameCallback, useSharedValue, type SharedValue } from "react-native-reanimated";
import { useA11y } from "@/lib/a11y";

export type Tilt = { x: SharedValue<number>; y: SharedValue<number> };

const STILL: Tilt = { x: makeMutable(0), y: makeMutable(0) };
const TiltContext = createContext<Tilt>(STILL);

export function useGlassTilt(): Tilt {
  return useContext(TiltContext);
}

function TiltDriver({ x, y }: Tilt) {
  const sensor = useAnimatedSensor(SensorType.GRAVITY, { interval: "auto" });
  const baseX = useSharedValue(0);
  const baseY = useSharedValue(0);
  const ready = useSharedValue(0);
  useFrameCallback(() => {
    const g = sensor.sensor.value;
    const mag = Math.sqrt(g.x * g.x + g.y * g.y + g.z * g.z) || 1;
    const gx = g.x / mag;
    const gy = g.y / mag;
    if (!ready.value) {
      baseX.value = gx;
      baseY.value = gy;
      ready.value = 1;
    }
    baseX.value += (gx - baseX.value) * 0.008;
    baseY.value += (gy - baseY.value) * 0.008;
    const tx = Math.max(-1, Math.min(1, (gx - baseX.value) * 2.4));
    const ty = Math.max(-1, Math.min(1, (gy - baseY.value) * 2.4));
    x.value += (tx - x.value) * 0.22;
    y.value += (ty - y.value) * 0.22;
  });
  return null;
}

export function GlassMotionProvider({ children }: { children: ReactNode }) {
  const { reduceMotion } = useA11y();
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const value = useMemo(() => ({ x, y }), [x, y]);
  const live = Platform.OS !== "web" && !reduceMotion;
  return (
    <TiltContext.Provider value={live ? value : STILL}>
      {live ? <TiltDriver x={x} y={y} /> : null}
      {children}
    </TiltContext.Provider>
  );
}
