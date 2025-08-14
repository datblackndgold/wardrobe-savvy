// src/components/PrimaryButton.tsx
import React from "react";
import { TouchableOpacity, Text, StyleSheet, ViewStyle, TextStyle } from "react-native";
import { useTheme } from "../context/ThemeContext.tsx";

interface Props {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  style?: ViewStyle;
  textStyle?: TextStyle;
}

export default function PrimaryButton({ title, onPress, disabled, style, textStyle }: Props) {
  const t = useTheme();

  return (
    <TouchableOpacity
      activeOpacity={0.9}
      onPress={onPress}
      disabled={disabled}
      style={[
        styles.base,
        {
          backgroundColor: disabled ? t.colors.muted : t.colors.accent,
          borderRadius: t.radius.lg,
          minHeight: 48, // Apple HIG min touch height
        },
        t.shadow.card,
        style,
      ]}
    >
      <Text
        style={[
          t.textStyles.button,
          { color: t.colors.white, textAlign: "center" },
          textStyle,
        ]}
      >
        {title}
      </Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  base: {
    paddingVertical: 14,
    paddingHorizontal: 18,
    alignItems: "center",
    justifyContent: "center",
  },
});
