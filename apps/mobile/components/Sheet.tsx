import type { ReactNode } from "react";
import { Modal, Platform, Pressable, Text, View } from "react-native";
import { SymbolView, type SFSymbol } from "expo-symbols";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { usePalette } from "@/lib/theme";
import { useSideInsets } from "@/lib/from-left";

/** A bottom sheet over the screen: tap outside or the close button to dismiss. */
export function Sheet({ visible, onClose, closeLabel, children, testID }: { visible: boolean; onClose: () => void; closeLabel: string; children: ReactNode; testID?: string }) {
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const side = useSideInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, justifyContent: "flex-end" }}>
        <Pressable accessibilityLabel={closeLabel} onPress={onClose} style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(8,14,24,0.45)" }} />
        <View testID={testID} style={{ backgroundColor: palette.paper, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingLeft: 20 + side.left, paddingRight: 20 + side.right, paddingTop: 10, paddingBottom: Math.max(insets.bottom, 16) + 8, gap: 14 }}>
          <View style={{ alignSelf: "center", width: 40, height: 5, borderRadius: 3, backgroundColor: palette.sandDeep }} />
          {children}
          <Pressable testID={testID ? `${testID}-close` : undefined} accessibilityRole="button" onPress={onClose} style={{ minHeight: 48, alignItems: "center", justifyContent: "center" }}>
            <Text style={{ color: palette.indigo, fontSize: 16, fontWeight: "600" }}>{closeLabel}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

/** SF Symbol on iOS, a plain glyph elsewhere. */
export function Sym({ name, fallback, color, size = 20 }: { name: SFSymbol; fallback: string; color: string; size?: number }) {
  if (Platform.OS === "ios") {
    return <SymbolView name={name} size={size} tintColor={color} weight="semibold" fallback={<Text style={{ color, fontSize: size }}>{fallback}</Text>} />;
  }
  return <Text style={{ color, fontSize: size, lineHeight: size * 1.2 }}>{fallback}</Text>;
}
