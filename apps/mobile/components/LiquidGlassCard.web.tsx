import { LiquidGlassPlain, type LiquidCardProps } from "@/components/LiquidGlassPlain";

/** Web: no CanvasKit and no Liquid Glass, so the plain card. */
export function LiquidGlassCard(props: LiquidCardProps) {
  return <LiquidGlassPlain {...props} />;
}
