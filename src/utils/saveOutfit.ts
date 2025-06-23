import { db, auth } from '../firebase';
import { collection, addDoc, serverTimestamp } from 'firebase/firestore';
import { WardrobeItem } from './matching';

export async function saveOutfitToFavorites(
  outfit: WardrobeItem[],
  explanation: string,
  aiConfidence: number
) {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error("User not authenticated");

  const outfitData = {
    outfit,
    explanation,
    aiConfidence,
    createdAt: serverTimestamp(),
  };

  await addDoc(collection(db, `users/${uid}/savedOutfits`), outfitData);
}
