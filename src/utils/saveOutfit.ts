// src/utils/saveOutfit.ts
import { db, auth } from '../firebase.ts';
import { addDoc, collection, getDocs } from 'firebase/firestore';
import Purchases from 'react-native-purchases';
import { FREE_LIMITS } from './proLimits.ts';

export type WardrobeItem = {
  id: string;
  imageUrl: string;
  category: string;
  color: string;
  confidence?: number;
};

export async function saveOutfitToFavorites(outfit: WardrobeItem[]) {
  const user = auth.currentUser;
  if (!user) throw new Error('User not authenticated.');

  const uid = user.uid;

  // Check Pro status
  // @ts-ignore
  const customerInfo = await Purchases.getCustomerInfo();
  const isPro = !!customerInfo.entitlements.active['pro'];

  // Soft cap: free users limited to X saved outfits
  if (!isPro) {
    const snap = await getDocs(collection(db, 'users', uid, 'savedOutfits'));
    if (snap.size >= (FREE_LIMITS.savedOutfits ?? 1)) {
      throw new Error(`Free users can only save ${FREE_LIMITS.savedOutfits} outfits. Upgrade to Pro for unlimited saves.`);
    }
  }

  // Calculate average confidence if available
  const averageConfidence =
    outfit.length > 0
      ? outfit.reduce((sum, item) => sum + (item.confidence ?? 0), 0) / outfit.length
      : 0;

  const outfitData = {
    items: outfit,
    savedAt: new Date().toISOString(),
    averageConfidence: averageConfidence,
  };

  await addDoc(collection(db, 'users', uid, 'savedOutfits'), outfitData);
}
