// src/components/Chip.tsx
import React from "react";
import { TouchableOpacity, Text, StyleSheet, ViewStyle } from "react-native";
import { useTheme } from "../context/ThemeContext.tsx";

interface Props {
  label: string;
  active?: boolean;
  onPress?: () => void;
  style?: ViewStyle;
}

export default function Chip({ label, active, onPress, style }: Props) {
  const t = useTheme();
  const bg = active ? t.colors.accent : t.colors.background;
  const color = active ? t.colors.white : t.colors.primary;
  const borderColor = active ? t.colors.accent : t.colors.muted;

  return (
    <TouchableOpacity
      activeOpacity={0.85}
      onPress={onPress}
      style={[
        styles.base,
        {
          backgroundColor: bg,
          borderColor,
          borderWidth: 1,
          borderRadius: 999,
          paddingHorizontal: 16,
          paddingVertical: 10, // bigger touch target
          minHeight: 40,
        },
        style,
      ]}
    >
      <Text
        style={{
          color,
          fontFamily: "OpenSans_600SemiBold",
          fontSize: 14,
        }}
      >
        {label}
      </Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  base: {
    alignSelf: "flex-start",
    marginRight: 8, // for horizontal scroll lists
  },
});
