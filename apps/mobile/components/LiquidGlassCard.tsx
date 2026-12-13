import { Canvas, Fill, ImageShader, LinearGradient, Shader, Skia, useImage, vec } from "@shopify/react-native-skia";
import { GlassContainer, GlassView } from "expo-glass-effect";
import { useState } from "react";
import { StyleSheet, View, type LayoutChangeEvent } from "react-native";
import Animated, { useAnimatedStyle, useDerivedValue } from "react-native-reanimated";
import { CARD_RADIUS, LiquidGlassPlain, type LiquidCardProps } from "@/components/LiquidGlassPlain";
import { useA11y } from "@/lib/a11y";
import { glassBackend } from "@/lib/glass";
import { ABERRATION, BEVEL_RATIO, LIQUID_SKSL, neckWidth } from "@/lib/liquid-shader";
import { usePalette, useScheme } from "@/lib/theme";

let effect: ReturnType<typeof Skia.RuntimeEffect.Make> | null | undefined;
function liquidEffect() {
  if (effect === undefined) {
    try {
      effect = Skia.RuntimeEffect.Make(LIQUID_SKSL);
    } catch {
      effect = null;
    }
  }
  return effect;
}

/**
 * Glass card with a drop merged into its bottom edge.
 * iOS 26: two native glass views in a GlassContainer, so the system merges them (Apple's own metaball).
 * Older iOS and Android: an SkSL smooth-min of card and drop with rim refraction and a Fresnel edge.
 * Reduce Transparency / Increase Contrast: the opaque card. Text is never drawn by the shader.
 */
export function LiquidGlassCard(props: LiquidCardProps) {
  const { reduceTransparency, increaseContrast } = useA11y();
  if (reduceTransparency || increaseContrast) return <LiquidGlassPlain {...props} />;
  if (glassBackend() === "liquid") return <NativeLiquidCard {...props} />;
  // Only the system Liquid Glass is used as a material; everywhere else the plain card.
  return <LiquidGlassPlain {...props} />;
}

function useDropStyle({ press, pulse, dragY }: LiquidCardProps) {
  return useAnimatedStyle(() => ({
    transform: [{ translateY: dragY.value }, { scale: 1 + 0.06 * press.value + 0.1 * pulse.value }],
  }));
}

function NativeLiquidCard(props: LiquidCardProps) {
  const { children, dropSlot, dropRadius = 34, height = 150, testID } = props;
  const scheme = useScheme();
  const dropStyle = useDropStyle(props);
  const dropTop = height + dropRadius * 0.15 - dropRadius;
  return (
    // spacing: glass shapes closer than this merge; the drop overlaps the edge, so it always has a neck.
    <GlassContainer testID={testID} spacing={dropRadius * 0.6} style={{ height: height + dropRadius + 10 }}>
      <GlassView glassEffectStyle="regular" colorScheme={scheme} style={{ height, borderRadius: CARD_RADIUS, padding: 18, justifyContent: "center" }}>
        {children}
      </GlassView>
      {dropSlot ? (
        <Animated.View style={[{ position: "absolute", top: dropTop, alignSelf: "center", width: dropRadius * 2, height: dropRadius * 2 }, dropStyle]}>
          <GlassView glassEffectStyle="regular" isInteractive colorScheme={scheme} style={{ flex: 1, borderRadius: dropRadius, alignItems: "center", justifyContent: "center" }}>
            {dropSlot}
          </GlassView>
        </Animated.View>
      ) : null}
    </GlassContainer>
  );
}

function SkiaLiquidCard(props: LiquidCardProps) {
  const { children, dropSlot, backdropSource, press, pulse, dragY, dropRadius = 34, height = 150, testID } = props;
  const palette = usePalette();
  const scheme = useScheme();
  const backdrop = useImage(backdropSource ?? null);
  const dropStyle = useDropStyle(props);
  const [width, setWidth] = useState(0);
  const canvasH = height + dropRadius + 10;
  const onLayout = (e: LayoutChangeEvent) => setWidth(Math.round(e.nativeEvent.layout.width));
  const bevel = Math.min(width, height) * BEVEL_RATIO; // 15% of the shorter side; the centre stays flat
  const dark = scheme === "dark" ? 1 : 0;

  const uniforms = useDerivedValue(() => {
    const r = dropRadius * (1 + 0.06 * press.value + 0.1 * pulse.value);
    return {
      size: [width, canvasH],
      cardC: [width / 2, height / 2],
      cardB: [width / 2 - 1, height / 2 - 1],
      cardR: CARD_RADIUS,
      dropC: [width / 2, height + dropRadius * 0.15 + dragY.value],
      dropR: r,
      k: neckWidth(r, press.value, pulse.value),
      bevel,
      aberr: ABERRATION,
      press: press.value,
      dark,
    };
  });

  const source = liquidEffect();
  return (
    <View testID={testID} onLayout={onLayout} style={{ height: canvasH }}>
      {source && width > 0 ? (
        <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">
          <Fill>
            <Shader source={source} uniforms={uniforms}>
              {backdrop ? (
                <ImageShader image={backdrop} fit="cover" rect={{ x: 0, y: 0, width, height: canvasH }} />
              ) : (
                <LinearGradient start={vec(0, 0)} end={vec(width, canvasH)} colors={[palette.sand, palette.sandDeep]} />
              )}
            </Shader>
          </Fill>
        </Canvas>
      ) : null}
      <View style={{ height, padding: 18, justifyContent: "center" }}>{children}</View>
      {dropSlot ? (
        <Animated.View style={[{ position: "absolute", top: height + dropRadius * 0.15 - dropRadius, alignSelf: "center", width: dropRadius * 2, height: dropRadius * 2, alignItems: "center", justifyContent: "center" }, dropStyle]}>
          {dropSlot}
        </Animated.View>
      ) : null}
    </View>
  );
}
