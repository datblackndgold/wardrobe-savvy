import React, { useEffect, useState } from 'react';
import { View, Text, FlatList, StyleSheet } from 'react-native';
import { db, auth } from '../firebase';
import { collection, getDocs } from 'firebase/firestore';

type WardrobeItem = {
  category: string;
  color: string;
};

export default function WardrobeInsightsScreen() {
  const [insights, setInsights] = useState<Record<string, number>>({});

  useEffect(() => {
    const fetchData = async () => {
      const uid = auth.currentUser?.uid;
      if (!uid) return;

      const snapshot = await getDocs(collection(db, 'clothes'));
      const counts: Record<string, number> = {};

      snapshot.forEach((doc) => {
        const data = doc.data();
        if (data.uid === uid) {
          const key = `${data.category} (${data.color})`;
          counts[key] = (counts[key] || 0) + 1;
        }
      });

      setInsights(counts);
    };

    fetchData();
  }, []);

  return (
    <View style={styles.container}>
      <Text style={styles.header}>Wardrobe Insights</Text>
      <FlatList
        data={Object.entries(insights)}
        keyExtractor={([key]) => key}
        renderItem={({ item: [key, count] }) => (
          <Text style={styles.item}>{key}: {count}</Text>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16 },
  header: { fontSize: 24, fontWeight: 'bold', marginBottom: 10 },
  item: { fontSize: 16, paddingVertical: 4 },
});
