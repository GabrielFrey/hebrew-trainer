import { useEffect, useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useDerivedValue } from "react-native-reanimated";
import { Canvas, Fill, ImageShader, Shader, Skia, TileMode, makeImageFromView, type SkImage } from "@shopify/react-native-skia";
import { dropElements, packElements, pressGlass } from "@/lib/tab-drop";
import { TAB_DROP_SKSL } from "@/lib/tab-drop-shader";
import type { TabDropGlassProps } from "@/components/TabDropGlass";

/**
 * Native lens. The tab row is snapshotted when its pixels change (layout, theme,
 * language, icon color). Each frame only pushes spring uniforms to the Skia shader.
 */
export function TabDropGlass({
  variant,
  rowRef,
  pos,
  vel,
  press,
  stretch,
  alongRest,
  crossSize,
  vertical,
  barWidth,
  barHeight,
  pixelRatio,
  stamp,
  onReady,
}: TabDropGlassProps) {
  const [sharp, setSharp] = useState<SkImage | null>(null);
  const [blurred, setBlurred] = useState<SkImage | null>(null);
  const effect = useMemo(() => {
    try {
      const made = Skia.RuntimeEffect.Make(TAB_DROP_SKSL);
      if (!made && typeof __DEV__ !== "undefined" && __DEV__) console.warn("tab drop shader failed to compile");
      return made;
    } catch (error) {
      if (typeof __DEV__ !== "undefined" && __DEV__) console.warn("tab drop shader failed to compile", error);
      return null;
    }
  }, []);

  useEffect(() => {
    if (variant !== "overlay" || barWidth < 2 || barHeight < 2) return;
    let cancel = false;
    const frame = requestAnimationFrame(() => {
      void makeImageFromView(rowRef as never)
        .then((image) => {
          if (cancel) return;
          if (!image) {
            if (typeof __DEV__ !== "undefined" && __DEV__) console.warn("tab drop snapshot was empty");
            return;
          }
          setSharp(image);
          try {
            setBlurred(blurLevel(image));
          } catch {
            setBlurred(image);
          }
        })
        .catch(() => undefined);
    });
    return () => {
      cancel = true;
      cancelAnimationFrame(frame);
    };
  }, [barHeight, barWidth, rowRef, stamp, variant]);

  useEffect(() => {
    onReady?.(Boolean(effect && sharp && blurred));
  }, [blurred, effect, onReady, sharp]);

  const uniforms = useDerivedValue(() => {
    const glass = pressGlass(press.value);
    return {
      u_px: pixelRatio > 0 ? pixelRatio : 1,
      u_k: glass.k,
      u_ior: glass.ior,
      u_press: press.value,
      u_vel: [vel.value, 0],
      u_elems: packElements(
        dropElements({
          barW: barWidth,
          barH: barHeight,
          pos: pos.value,
          vertical,
          rest: alongRest.value,
          cross: crossSize.value,
          vel: vel.value,
          press: press.value,
          stretch: stretch.value,
        }),
      ),
    };
  });

  if (variant !== "overlay" || !effect || !sharp || !blurred || barWidth < 2 || barHeight < 2) return null;
  const rect = { x: 0, y: 0, width: barWidth, height: barHeight };
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Canvas pointerEvents="none" opaque={false} style={StyleSheet.absoluteFill}>
        <Fill>
          <Shader source={effect} uniforms={uniforms}>
            <ImageShader image={sharp} fit="fill" rect={rect} />
            <ImageShader image={blurred} fit="fill" rect={rect} />
          </Shader>
        </Fill>
      </Canvas>
    </View>
  );
}

/** One pre-blurred level stands in for the mip chain the WebGL spec sampled with textureLod. */
function blurLevel(image: SkImage): SkImage {
  const filter = Skia.ImageFilter.MakeBlur(10, 10, TileMode.Clamp, null);
  const surface = Skia.Surface.MakeOffscreen(image.width(), image.height());
  if (!surface) return image;
  const paint = Skia.Paint();
  paint.setImageFilter(filter);
  surface.getCanvas().drawImage(image, 0, 0, paint);
  const snap = surface.makeImageSnapshot();
  surface.dispose();
  return snap;
}
