// src/utils/saveOutfit.ts
import { db, auth } from '../firebase.ts';
import { addDoc, collection } from 'firebase/firestore';

export type WardrobeItem = {
  id: string;
  imageUrl: string;
  category: string;
  color: string;
  confidence?: number; // Optional to allow fallback if missing
};

export async function saveOutfitToFavorites(outfit: WardrobeItem[]) {
  const user = auth.currentUser;
  if (!user) throw new Error('User not authenticated.');

  const uid = user.uid;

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
