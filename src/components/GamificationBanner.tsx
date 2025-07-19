// src/components/GamificationBanner.tsx

import React, { useContext } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { GamificationContext } from '../context/GamificationContext.tsx';

export default function GamificationBanner() {
  const { streakCount, badges } = useContext(GamificationContext);

  return (
    <View style={styles.container}>
      <Text style={styles.streak}>
        🔥 Current Streak: {streakCount} day{streakCount !== 1 ? 's' : ''}
      </Text>
      {badges.length > 0 && (
        <View style={styles.badgesRow}>
          {badges.map((b, i) => (
            <View key={i} style={styles.badge}>
              <Text style={styles.badgeText}>🏅 {b}</Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 12,
    backgroundColor: '#FFF8E1',
    borderRadius: 8,
    marginBottom: 12,
  },
  streak: {
    fontSize: 16,
    fontWeight: '600',
  },
  badgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginTop: 8,
  },
  badge: {
    backgroundColor: '#FFECB3',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
    marginRight: 6,
    marginBottom: 6,
  },
  badgeText: {
    fontSize: 14,
  },
});
