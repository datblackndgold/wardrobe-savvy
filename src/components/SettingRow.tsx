// src/components/SettingRow.tsx
import React from "react";
import { View, Text, Switch, TouchableOpacity, StyleSheet, ViewStyle } from "react-native";

export type SettingRowProps = {
  label: string;
  description?: string;
  value?: boolean;
  onValueChange?: (next: boolean) => void;
  disabled?: boolean;
  testID?: string;
  rightAccessory?: React.ReactNode;  // custom control instead of Switch
  containerStyle?: ViewStyle;
  onPress?: () => void;              // make the row pressable (for actions)
};

const SettingRow: React.FC<SettingRowProps> = ({
  label,
  description,
  value,
  onValueChange,
  disabled,
  testID,
  rightAccessory,
  containerStyle,
  onPress,
}) => {
  const content = (
    <View style={[styles.row, containerStyle]} accessibilityRole={onPress ? "button" : undefined}>
      <View style={styles.left}>
        <Text style={styles.label}>{label}</Text>
        {Boolean(description) && <Text style={styles.description}>{description}</Text>}
      </View>
      <View style={styles.right}>
        {rightAccessory ?? (
          <Switch
            value={Boolean(value)}
            onValueChange={onValueChange}
            disabled={disabled}
            testID={testID}
          />
        )}
      </View>
    </View>
  );

  if (onPress) {
    return (
      <TouchableOpacity onPress={onPress} activeOpacity={0.7}>
        {content}
      </TouchableOpacity>
    );
  }
  return content;
};

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#e7e7e7",
    gap: 12,
    backgroundColor: "#fff",
  },
  left: { flex: 1 },
  right: { marginLeft: 12 },
  label: { fontSize: 16, fontWeight: "600", color: "#111" },
  description: { marginTop: 4, fontSize: 13, color: "#666" },
});

export default SettingRow;
