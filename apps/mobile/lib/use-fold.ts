import Constants from "expo-constants";
import { Platform, useWindowDimensions } from "react-native";
import { foldPosture, isFoldPosture, type FoldPosture, type FoldSignals } from "./fold-posture";

type FoldGlobal = { __BITI_FOLD__?: Partial<FoldSignals> };

/** Window size, the device name, and an optional preview (`?fold=` on web or `__BITI_FOLD__`). */
export function foldSignals(width: number, height: number): FoldSignals {
  const extra = (globalThis as FoldGlobal).__BITI_FOLD__ || {};
  let preview = extra.preview ?? null;
  if (Platform.OS === "web") {
    try {
      const fold = new URLSearchParams(globalThis.location?.search || "").get("fold");
      if (isFoldPosture(fold)) preview = fold;
    } catch {
      /* no location */
    }
  }
  const model = extra.model ?? (Constants.deviceName || null);
  return {
    width,
    height,
    state: extra.state ?? null,
    hinge: extra.hinge ?? null,
    model,
    preview,
  };
}

export function useFoldPosture(): FoldPosture {
  const { width, height } = useWindowDimensions();
  return foldPosture(foldSignals(width, height));
}
