// src/screens/WardrobeScreen.tsx
import React, { useState, useCallback, memo, useMemo } from 'react';
import {
  View,
  Text,
  Image,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Alert,
  Dimensions,
  StatusBar,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { collection, getDocs, deleteDoc, doc } from 'firebase/firestore';
import { auth, db } from '../firebase.ts';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList, WardrobeItem } from '../navigation/types.ts';
import Purchases from 'react-native-purchases';
import { Ionicons } from '@expo/vector-icons';
import { FREE_LIMITS } from '../utils/proLimits.ts';
import { useTheme } from '../context/ThemeContext.tsx';

// ---------- Responsive ----------
const screenWidth = Dimensions.get('window').width;
const isTablet = screenWidth >= 768;
const numColumns = isTablet ? 3 : 2;

// Utility to add alpha to a hex color (#RRGGBB)
function withAlpha(hex: string, alpha: number) {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  if (!m) return `rgba(0,0,0,${alpha})`;
  const r = parseInt(m[1], 16);
  const g = parseInt(m[2], 16);
  const b = parseInt(m[3], 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

// ---------- Buttons ----------
function PrimaryButton({
  label,
  onPress,
  disabled,
  style,
  textStyle,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  style?: any;
  textStyle?: any;
}) {
  const theme = useTheme();
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.85}
      disabled={disabled}
      style={[
        {
          height: 52, // >= 48pt tap target (HIG)
          borderRadius: theme.radius.lg,
          backgroundColor: theme.colors.primary,
          alignItems: 'center',
          justifyContent: 'center',
          paddingHorizontal: theme.spacing(2),
        },
        theme.shadow.md,
        disabled && { opacity: 0.6 },
        style,
      ]}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
    >
      <Text
        style={[
          theme.textStyles.button,
          { color: theme.colors.white },
          textStyle,
        ]}
      >
        {label}
      </Text>
    </TouchableOpacity>
  );
}

function DangerButton({
  label,
  onPress,
}: {
  label: string;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.85}
      style={[
        {
          height: 52,
          paddingHorizontal: theme.spacing(2),
          borderRadius: theme.radius.lg,
          backgroundColor: theme.colors.danger,
          alignItems: 'center',
          justifyContent: 'center',
        },
        theme.shadow.sm,
      ]}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
    >
      <Text style={[theme.textStyles.button, { color: theme.colors.white }]}>
        {label}
      </Text>
    </TouchableOpacity>
  );
}

// ---------- Header ----------
function Header({
  count,
  onBack,
}: {
  count: number;
  onBack: () => void;
}) {
  const theme = useTheme();
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: isTablet ? theme.spacing(4) : theme.spacing(2),
        paddingTop: theme.spacing(1),
        paddingBottom: theme.spacing(1.5),
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: theme.colors.muted,
        backgroundColor: theme.colors.white,
      }}
    >
      <TouchableOpacity
        onPress={onBack}
        style={{
          width: 44,
          height: 44,
          borderRadius: 22,
          alignItems: 'center',
          justifyContent: 'center',
          marginRight: theme.spacing(1),
          backgroundColor: withAlpha(theme.colors.textSecondary, 0.08),
        }}
        hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        accessibilityLabel="Go back"
        accessibilityRole="button"
      >
        <Ionicons name="arrow-back" size={22} color={theme.textPrimary ?? theme.colors.textPrimary} />
      </TouchableOpacity>
      <View style={{ flex: 1 }}>
        <Text
          style={[
            theme.textStyles.h2,
            { color: theme.colors.textPrimary, fontWeight: '700' },
          ]}
        >
          Wardrobe
        </Text>
        <Text
          style={[
            theme.textStyles.small,
            { color: theme.colors.textSecondary, marginTop: 2 },
          ]}
        >
          {count} item{count === 1 ? '' : 's'}
        </Text>
      </View>
      <View style={{ width: 24 }} />
    </View>
  );
}

// ---------- Card ----------
const WardrobeCard = memo(function WardrobeCard({
  item,
  selected,
  onPress,
  onLongPress,
  loading,
  cardWidth,
}: {
  item: WardrobeItem;
  selected: boolean;
  onPress: () => void;
  onLongPress: () => void;
  loading: boolean;
  cardWidth: number;
}) {
  const theme = useTheme();
  const CARD_IMAGE_HEIGHT = isTablet ? 200 : 160;
  return (
    <TouchableOpacity
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={200}
      activeOpacity={0.9}
      style={[
        {
          width: cardWidth,
          backgroundColor: theme.colors.cardBackground,
          borderColor: withAlpha(theme.colors.muted, 0.25),
          borderWidth: 1,
          borderRadius: theme.radius.lg,
          padding: theme.spacing(1.5),
        },
        selected && {
          borderColor: theme.colors.primary,
          backgroundColor: withAlpha(theme.colors.primary, 0.08),
        },
        theme.shadow.card,
      ]}
      accessibilityLabel={`${item.category} ${item.color}`}
      accessibilityHint="Tap to edit. Long-press to select."
    >
      <View
        style={{
          position: 'relative',
          width: '100%',
          height: CARD_IMAGE_HEIGHT,
          borderRadius: theme.radius.md,
          overflow: 'hidden',
          backgroundColor: withAlpha(theme.colors.muted, 0.2),
        }}
      >
        <Image
          source={
            item.imageUrl
              ? { uri: item.imageUrl }
              : require('../../assets/placeholder.png')
          }
          style={{ width: '100%', height: '100%', resizeMode: 'cover' }}
        />
        {loading && (
          <ActivityIndicator
            style={{
              position: 'absolute',
              top: '45%',
              left: '45%',
            }}
            size="small"
            color={theme.colors.textSecondary}
          />
        )}
      </View>

      <Text
        numberOfLines={1}
        style={[
            theme.textStyles.body,
            {
              color: theme.colors.textPrimary,
              fontWeight: '700',
              marginTop: theme.spacing(1.25),
            },
        ]}
      >
        {selected ? '✅ ' : ''}
        {item.category.charAt(0).toUpperCase() + item.category.slice(1)}
      </Text>

      <Text
        numberOfLines={1}
        style={[
          theme.textStyles.small,
          { color: theme.colors.textSecondary, marginTop: 2 },
        ]}
      >
        {item.color}
      </Text>
    </TouchableOpacity>
  );
});

// ---------- Screen ----------
export default function WardrobeScreen() {
  const theme = useTheme();

  const [wardrobe, setWardrobe] = useState<WardrobeItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [imgLoadingMap, setImgLoadingMap] = useState<Record<string, boolean>>(
    {}
  );
  const [isPro, setIsPro] = useState(false);

  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  const horizontalPadding = isTablet ? theme.spacing(4) : theme.spacing(2);
  const gap = isTablet ? theme.spacing(3) : theme.spacing(2);
  const cardWidth = useMemo(() => {
    return (screenWidth - horizontalPadding * 2 - gap * (numColumns - 1)) / numColumns;
  }, [gap, horizontalPadding]);

  useFocusEffect(
    useCallback(() => {
      const fetchProStatus = async () => {
        try {
          // @ts-ignore
          const customerInfo = await Purchases.getCustomerInfo();
          setIsPro(!!customerInfo.entitlements.active['Pro']);
        } catch {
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
      Alert.alert('Error fetching wardrobe', e instanceof Error ? e.message : String(e));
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
              Alert.alert('Error', e instanceof Error ? e.message : String(e));
            }
          },
        },
      ]
    );
  };

  const atCap = !isPro && wardrobe.length >= FREE_LIMITS.wardrobeItems;

  const handleAddItem = () => {
    if (atCap) {
      Alert.alert(
        'Upgrade Required',
        `Free accounts can add up to ${FREE_LIMITS.wardrobeItems} wardrobe items. Upgrade to Pro for unlimited items.`,
        [
          { text: 'Go Pro', onPress: () => navigation.navigate('Subscription') },
          { text: 'Cancel', style: 'cancel' },
        ]
      );
      return;
    }
    navigation.navigate('AddItem');
  };

  const renderItem = ({ item }: { item: WardrobeItem }) => {
    const selected = selectedIds.includes(item.id);
    const imgLoading = !!imgLoadingMap[item.id];
    return (
      <WardrobeCard
        item={item}
        selected={selected}
        loading={imgLoading}
        cardWidth={cardWidth}
        onPress={() => navigation.navigate('EditItem', { item })}
        onLongPress={() => handleSelect(item.id)}
      />
    );
  };

  return (
    <SafeAreaView
      style={{ flex: 1, backgroundColor: theme.colors.background }}
      edges={['top', 'left', 'right']}
    >
      <StatusBar barStyle="dark-content" />
      <View style={{ flex: 1, backgroundColor: theme.colors.background }}>
        <Header count={wardrobe.length} onBack={() => navigation.goBack()} />

        {loading && (
          <ActivityIndicator
            size="large"
            style={{ marginTop: theme.spacing(1.5) }}
            color={theme.colors.textSecondary}
          />
        )}

        <FlatList
          data={wardrobe}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          numColumns={numColumns}
          contentContainerStyle={{
            paddingHorizontal: horizontalPadding,
            paddingTop: theme.spacing(1.5),
            paddingBottom: theme.spacing(12), // space for bottom bar
            rowGap: gap,
          }}
          columnWrapperStyle={
            numColumns > 1 ? { justifyContent: 'space-between', columnGap: gap } : undefined
          }
          refreshing={loading}
          onRefresh={fetchWardrobe}
          ListEmptyComponent={
            !loading ? (
              <View
                style={{
                  alignItems: 'center',
                  paddingVertical: theme.spacing(6),
                  paddingHorizontal: theme.spacing(3),
                  gap: theme.spacing(1),
                }}
              >
                <Ionicons
                  name="shirt-outline"
                  size={48}
                  color={theme.colors.textSecondary}
                  style={{ marginBottom: theme.spacing(1) }}
                />
                <Text
                  style={[
                    theme.textStyles.h2,
                    { color: theme.colors.textPrimary, fontWeight: '700' },
                  ]}
                >
                  No wardrobe items yet
                </Text>
                <Text
                  style={[
                    theme.textStyles.small,
                    { color: theme.colors.textSecondary, textAlign: 'center', marginBottom: theme.spacing(1) },
                  ]}
                >
                  Add your first item to start building outfits.
                </Text>
                <PrimaryButton label="Add Item" onPress={handleAddItem} />
              </View>
            ) : null
          }
          // Maintain your image loader map if you want to auto-clear on visibility changes
          onViewableItemsChanged={({ changed }) => {
            if (!changed) return;
            setImgLoadingMap((prev) => {
              const map = { ...prev };
              changed.forEach(({ item }) => {
                if (item?.id && map[item.id]) {
                  map[item.id] = false;
                }
              });
              return map;
            });
          }}
        />

        {/* Bottom actions */}
        <View
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 0,
            paddingHorizontal: horizontalPadding,
            paddingTop: theme.spacing(1.5),
            paddingBottom: theme.spacing(2),
            backgroundColor: theme.colors.white,
            borderTopWidth: StyleSheet.hairlineWidth,
            borderTopColor: withAlpha(theme.colors.muted, 0.4),
          }}
        >
          <PrimaryButton
            label={atCap ? 'Unlock Unlimited Wardrobe Items' : 'Add Item'}
            onPress={handleAddItem}
          />
          {!isPro && (
            <Text
              style={[
                theme.textStyles.small,
                { color: theme.colors.textSecondary, textAlign: 'center', marginTop: theme.spacing(1) },
              ]}
            >
              {wardrobe.length} / {FREE_LIMITS.wardrobeItems} items
            </Text>
          )}
          {atCap && (
            <TouchableOpacity
              onPress={() => navigation.navigate('Subscription')}
              activeOpacity={0.85}
              style={{
                marginTop: theme.spacing(1),
                alignSelf: 'center',
                flexDirection: 'row',
                alignItems: 'center',
                gap: 4,
              }}
            >
              <Text
                style={[
                  theme.textStyles.small,
                  { color: theme.colors.primary, fontWeight: '600' },
                ]}
              >
                Go Pro for Unlimited Items
              </Text>
              <Ionicons name="chevron-forward" size={18} color={theme.colors.primary} />
            </TouchableOpacity>
          )}
        </View>

        {selectedIds.length > 0 && (
          <View
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              bottom: 0,
              paddingHorizontal: horizontalPadding,
              paddingVertical: theme.spacing(1.5),
              backgroundColor: theme.colors.white,
              borderTopWidth: StyleSheet.hairlineWidth,
              borderTopColor: withAlpha(theme.colors.muted, 0.4),
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <Text
              style={[
                theme.textStyles.body,
                { color: theme.colors.danger, fontWeight: '700' },
              ]}
            >
              {selectedIds.length} selected
            </Text>
            <DangerButton label="Delete Selected" onPress={handleDeleteSelected} />
          </View>
        )}
      </View>
    </SafeAreaView>
  );
}

// Keeping StyleSheet minimal; most styles are inline using your theme tokens for clarity.
// If you prefer, we can move the inline objects into a makeStyles(theme) factory.
const styles = StyleSheet.create({});
