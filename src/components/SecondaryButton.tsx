// src/components/SecondaryButton.tsx
import React from "react";
import { TouchableOpacity, Text, StyleSheet, ViewStyle, TextStyle } from "react-native";
import { useTheme } from "../context/ThemeContext.tsx";

interface Props {
  title: string;
  onPress: () => void;
  style?: ViewStyle;
  textStyle?: TextStyle;
}

export default function SecondaryButton({ title, onPress, style, textStyle }: Props) {
  const t = useTheme();

  return (
    <TouchableOpacity
      activeOpacity={0.9}
      onPress={onPress}
      style={[
        styles.base,
        {
          backgroundColor: t.colors.background,
          borderColor: t.colors.muted,
          borderWidth: 1,
          borderRadius: t.radius.lg,
          minHeight: 48, // Apple HIG min touch height
        },
        style,
      ]}
    >
      <Text
        style={[
          t.textStyles.button,
          { color: t.colors.primary, textAlign: "center" },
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
    paddingVertical: 12,
    paddingHorizontal: 16,
    alignItems: "center",
    justifyContent: "center",
  },
});
