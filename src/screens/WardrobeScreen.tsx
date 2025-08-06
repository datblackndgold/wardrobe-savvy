import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  Image,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Alert,
  Button,
  Dimensions,
} from 'react-native';
import { collection, getDocs, deleteDoc, doc } from 'firebase/firestore';
import { auth, db } from '../firebase.ts';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList, WardrobeItem } from '../navigation/types.ts';
import Purchases from 'react-native-purchases';
import { Ionicons } from '@expo/vector-icons';
import { FREE_LIMITS } from '../utils/proLimits.ts';

// Responsive adjustments
const screenWidth = Dimensions.get('window').width;
const isTablet = screenWidth >= 768;
const itemGap = isTablet ? 32 : 16;
const numColumns = isTablet ? 3 : 2;
const itemWidth = (screenWidth - itemGap * (numColumns + 1)) / numColumns;

export default function WardrobeScreen() {
  const [wardrobe, setWardrobe] = useState<WardrobeItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [imgLoadingMap, setImgLoadingMap] = useState<{ [key: string]: boolean }>({});
  const [isPro, setIsPro] = useState(false);
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  // Always check Pro status on focus!
  useFocusEffect(
    useCallback(() => {
      const fetchProStatus = async () => {
        try {
          // @ts-ignore
          const customerInfo = await Purchases.getCustomerInfo();
          setIsPro(!!customerInfo.entitlements.active['Pro']); // <-- Capital P
        } catch (e) {
          setIsPro(false);
        }
      };
      fetchProStatus();
      fetchWardrobe();
    }, [])
  );

  const fetchWardrobe = async () => {
    try {
      setLoading(true);
      const uid = auth.currentUser?.uid;
      if (!uid) throw new Error('User not logged in');
      const snapshot = await getDocs(collection(db, 'users', uid, 'wardrobeItems'));
      const items: WardrobeItem[] = snapshot.docs.map((docSnap) => {
        const data = docSnap.data();
        return {
          id: docSnap.id,
          category: data.category,
          color: data.color,
          imageUrl: data.imageUrl,
        };
      });
      setWardrobe(items);
      setSelectedIds([]);
    } catch (e) {
      const msg = (e instanceof Error && e.message) ? e.message : String(e);
      Alert.alert('Error fetching wardrobe', msg);
    } finally {
      setLoading(false);
    }
  };

  const handleSelect = (id: string) => {
    setSelectedIds((ids) =>
      ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id]
    );
  };

  const handleDeleteSelected = async () => {
    Alert.alert(
      'Delete Items',
      `Are you sure you want to delete ${selectedIds.length} item(s)?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              const uid = auth.currentUser?.uid;
              if (!uid) throw new Error('User not logged in');
              await Promise.all(
                selectedIds.map((id) =>
                  deleteDoc(doc(db, 'users', uid, 'wardrobeItems', id))
                )
              );
              Alert.alert('Deleted', 'Selected items have been deleted.');
              fetchWardrobe();
            } catch (e) {
              const msg = (e instanceof Error && e.message) ? e.message : String(e);
              Alert.alert('Error', msg);
            }
          },
        },
      ]
    );
  };

  // 🚩 Gating logic: block add if at free limit!
  const atCap = !isPro && wardrobe.length >= FREE_LIMITS.wardrobeItems;

  const handleAddItem = () => {
    if (atCap) {
      Alert.alert(
        "Upgrade Required",
        `Free accounts can add up to ${FREE_LIMITS.wardrobeItems} wardrobe items. Upgrade to Pro for unlimited items.`,
        [
          { text: "Go Pro", onPress: () => navigation.navigate('Subscription') },
          { text: "Cancel", style: "cancel" }
        ]
      );
      return;
    }
    navigation.navigate('AddItem');
  };

  // Floating Back Button
  const BackButton = () => (
    <TouchableOpacity
      style={styles.backButton}
      onPress={() => navigation.goBack()}
      hitSlop={{ top: 16, bottom: 16, left: 16, right: 16 }}
    >
      <Ionicons name="arrow-back" size={28} color="#222" />
    </TouchableOpacity>
  );

  const renderItem = ({ item }: { item: WardrobeItem }) => {
    const selected = selectedIds.includes(item.id);
    return (
      <TouchableOpacity
        style={[
          styles.card,
          { width: itemWidth },
          selected && styles.selectedCard,
          isTablet && styles.cardTablet,
        ]}
        onPress={() => navigation.navigate('EditItem', { item })}
        onLongPress={() => handleSelect(item.id)}
        delayLongPress={200}
      >
        <View style={styles.imageWrapper}>
          <Image
            source={item.imageUrl ? { uri: item.imageUrl } : require('../../assets/placeholder.png')}
            style={[styles.image, isTablet && styles.imageTablet]}
            onLoadStart={() =>
              setImgLoadingMap((map) => ({ ...map, [item.id]: true }))}
            onLoadEnd={() =>
              setImgLoadingMap((map) => ({ ...map, [item.id]: false }))}
          />
          {imgLoadingMap[item.id] && (
            <ActivityIndicator style={styles.imageLoader} size="small" color="#555" />
          )}
        </View>
        <Text style={[styles.cardLabel, isTablet && styles.cardLabelTablet]} numberOfLines={1}>
          {selected ? '✅ ' : ''}
          {item.category.charAt(0).toUpperCase() + item.category.slice(1)}
        </Text>
        <Text style={[styles.cardSub, isTablet && styles.cardSubTablet]}>{item.color}</Text>
      </TouchableOpacity>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: '#fff' }}>
      <BackButton />
      {loading && <ActivityIndicator size="large" style={{ marginTop: 20 }} />}
      <FlatList
        contentContainerStyle={[styles.grid, isTablet && styles.gridTablet, { paddingTop: 36 }]}
        data={wardrobe}
        renderItem={renderItem}
        keyExtractor={(item) => item.id}
        numColumns={numColumns}
        columnWrapperStyle={[styles.row, isTablet && styles.rowTablet]}
        ListEmptyComponent={
          !loading ? <Text style={[styles.empty, isTablet && styles.emptyTablet]}>No wardrobe items found.</Text> : null
        }
        refreshing={loading}
        onRefresh={fetchWardrobe}
        extraData={selectedIds}
      />
      {/* 🚩 Add button with soft cap progress */}
      <View style={[styles.bottomBar, isTablet && styles.bottomBarTablet]}>
        <Button
          title={atCap ? "Unlock Unlimited Wardrobe Items" : "Add Item"}
          onPress={handleAddItem}
          color={atCap ? "#007aff" : "#3887fd"}
        />
        {!isPro && (
          <Text style={[styles.capNotice, isTablet && styles.capNoticeTablet]}>
            {wardrobe.length} / {FREE_LIMITS.wardrobeItems} items
          </Text>
        )}
        {atCap && (
          <TouchableOpacity
            style={[styles.upgradeBtn, isTablet && styles.upgradeBtnTablet]}
            onPress={() => navigation.navigate('Subscription')}
          >
            <Text style={[styles.upgradeText, isTablet && styles.upgradeTextTablet]}>
              Go Pro for Unlimited Items
            </Text>
          </TouchableOpacity>
        )}
      </View>
      {selectedIds.length > 0 && (
        <View style={[styles.deleteBar, isTablet && styles.deleteBarTablet]}>
          <Text style={[styles.deleteText, isTablet && styles.deleteTextTablet]}>{selectedIds.length} selected</Text>
          <Button title="Delete Selected" color="#D32F2F" onPress={handleDeleteSelected} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  backButton: {
    position: 'absolute',
    top: 12,
    left: 5,
    zIndex: 20,
    backgroundColor: 'rgba(255,255,255,0.9)',
    borderRadius: 24,
    padding: 4,
    elevation: 2,
  },
  grid: {
    padding: 16,
    paddingBottom: 90,
  },
  gridTablet: {
    padding: 32,
    paddingBottom: 140,
  },
  row: {
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  rowTablet: {
    marginBottom: 28,
  },
  card: {
    borderRadius: 10,
    backgroundColor: '#f9f9f9',
    padding: 8,
    elevation: 2,
    borderWidth: 1,
    borderColor: '#eee',
    marginBottom: 0,
  },
  cardTablet: {
    borderRadius: 18,
    padding: 18,
    elevation: 3,
  },
  selectedCard: {
    borderColor: '#3887fd',
    backgroundColor: '#e7f0ff',
  },
  imageWrapper: {
    position: 'relative',
    borderRadius: 8,
    overflow: 'hidden',
  },
  image: {
    width: '100%',
    height: 140,
    resizeMode: 'cover',
    backgroundColor: '#ccc',
  },
  imageTablet: {
    height: 200,
    borderRadius: 14,
  },
  imageLoader: {
    position: 'absolute',
    top: '40%',
    left: '40%',
    zIndex: 10,
  },
  cardLabel: {
    marginTop: 10,
    fontWeight: 'bold',
    fontSize: 15,
    color: '#333',
  },
  cardLabelTablet: {
    fontSize: 20,
    marginTop: 16,
  },
  cardSub: {
    fontSize: 13,
    color: '#666',
  },
  cardSubTablet: {
    fontSize: 16,
  },
  empty: {
    textAlign: 'center',
    marginTop: 50,
    fontSize: 17,
    color: '#999',
  },
  emptyTablet: {
    fontSize: 24,
    marginTop: 80,
  },
  bottomBar: {
    padding: 16,
    backgroundColor: '#fff',
    borderTopColor: '#eee',
    borderTopWidth: 1,
  },
  bottomBarTablet: {
    padding: 32,
    borderTopWidth: 2,
  },
  capNotice: {
    textAlign: 'center',
    color: '#555',
    fontSize: 13,
    marginTop: 7,
  },
  capNoticeTablet: {
    fontSize: 18,
    marginTop: 16,
  },
  upgradeBtn: {
    backgroundColor: '#3887fd',
    marginTop: 10,
    borderRadius: 8,
    alignSelf: 'center',
    paddingHorizontal: 22,
    paddingVertical: 10,
  },
  upgradeBtnTablet: {
    paddingHorizontal: 40,
    paddingVertical: 18,
    marginTop: 22,
    borderRadius: 14,
  },
  upgradeText: {
    color: '#fff',
    fontWeight: 'bold',
    fontSize: 15,
    textAlign: 'center',
    letterSpacing: 0.2,
  },
  upgradeTextTablet: {
    fontSize: 22,
    letterSpacing: 0.4,
  },
  deleteBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    padding: 16,
    backgroundColor: '#fff',
    borderTopColor: '#ddd',
    borderTopWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    elevation: 8,
  },
  deleteBarTablet: {
    padding: 36,
  },
  deleteText: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#D32F2F',
  },
  deleteTextTablet: {
    fontSize: 22,
  },
});
