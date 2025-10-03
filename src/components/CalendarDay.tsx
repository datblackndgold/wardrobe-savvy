import React from "react";
import { View, Text, Image, TouchableOpacity, StyleSheet } from "react-native";

type CalendarDayProps = {
  date: Date;
  isCurrentMonth: boolean;
  isToday: boolean;
  thumbnailUrl?: string | null;
  onPress: (date: Date) => void;
};

export default function CalendarDay({
  date,
  isCurrentMonth,
  isToday,
  thumbnailUrl,
  onPress,
}: CalendarDayProps) {
  const dayNum = date.getDate();

  return (
    <TouchableOpacity
      style={[
        styles.container,
        !isCurrentMonth && styles.outsideMonth,
        isToday && styles.today,
      ]}
      activeOpacity={0.8}
      onPress={() => onPress(date)}
    >
      <View style={styles.headerRow}>
        <Text
          style={[
            styles.dayNumber,
            !isCurrentMonth && styles.dayNumberOutside,
            isToday && styles.dayNumberToday,
          ]}
        >
          {dayNum}
        </Text>
      </View>

      {thumbnailUrl ? (
        <Image source={{ uri: thumbnailUrl }} style={styles.thumb} />
      ) : (
        <View style={styles.thumbPlaceholder} />
      )}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#E3E3E3",
    padding: 6,
    height: 84,
    borderRadius: 8,
    overflow: "hidden",
    backgroundColor: "#FFFFFF",
  },
  outsideMonth: {
    backgroundColor: "#FAFAFA",
    opacity: 0.7,
  },
  today: {
    borderColor: "#222",
    borderWidth: 1,
  },
  headerRow: {
    flexDirection: "row",
    justifyContent: "flex-start",
    marginBottom: 4,
  },
  dayNumber: {
    fontSize: 12,
    fontWeight: "600",
    color: "#333",
  },
  dayNumberOutside: {
    color: "#9AA0A6",
  },
  dayNumberToday: {
    color: "#111",
  },
  thumb: {
    width: "100%",
    height: 52,
    borderRadius: 6,
    resizeMode: "cover",
  },
  thumbPlaceholder: {
    width: "100%",
    height: 52,
    borderRadius: 6,
    backgroundColor: "#F0F0F0",
  },
});
