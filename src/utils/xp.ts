// src/utils/xp.ts
import { doc, setDoc, serverTimestamp, increment } from "firebase/firestore";
import { auth, db } from "../firebase";

/**
 * Simple XP helper.
 * - Writes to /users/{uid}
 * - Will log permission errors so you see rule problems immediately.
 */
export async function awardXp(amount: number, reason?: string) {
  try {
    const uid = auth.currentUser?.uid;
    if (!uid) throw new Error("No current user for XP update");

    const userRef = doc(db, "users", uid);

    await setDoc(
      userRef,
      {
        xp: increment(amount),          // creates or increments xp
        lastXpReason: reason || null,  // optional debug info
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (e: any) {
    console.log("[XP] code:", e?.code);
    console.log("[XP] message:", e?.message);
  }
}
