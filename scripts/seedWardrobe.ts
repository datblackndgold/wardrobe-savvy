// scripts/seedWardrobe.ts
import { initializeApp, cert, getApps } from 'firebase-admin/app';
import { getFirestore, WriteBatch } from 'firebase-admin/firestore';
import type { ServiceAccount } from 'firebase-admin';
import { readFile } from 'fs/promises';
import { fileURLToPath, URL } from 'url';

// 1️⃣ Load and parse the JSON key via fs rather than `import … assert { type: 'json' }`
async function loadServiceAccount(): Promise<ServiceAccount> {
  const jsonPath = fileURLToPath(new URL('./serviceAccountKey.json', import.meta.url));
  const contents = await readFile(jsonPath, 'utf8');
  return JSON.parse(contents) as ServiceAccount;
}

async function seedWardrobe() {
  // 2️⃣ Initialize the Admin SDK
  const serviceAccount = await loadServiceAccount();
  if (!getApps().length) {
    initializeApp({ credential: cert(serviceAccount) });
  }

  const db = getFirestore();

  // 3️⃣ Replace this with the UID of the user you want to seed
  const TEST_UID = 'GrOfNPrmUIbdRC767CSu76WvcZd2';

  // 4️⃣ Create your test items
  const items = [
    { category: 't-shirt', color: 'green', imageUrl: 'https://via.placeholder.com/200x300.png?text=Green+T+Shirt' },
    { category: 'jeans',    color: 'blue',  imageUrl: 'https://via.placeholder.com/200x300.png?text=Blue+Jeans' },
    { category: 'jacket',   color: 'black', imageUrl: 'https://via.placeholder.com/200x300.png?text=Black+Jacket' },
    { category: 'dress',    color: 'red',   imageUrl: 'https://via.placeholder.com/200x300.png?text=Red+Dress' },
    { category: 'shorts',   color: 'khaki', imageUrl: 'https://via.placeholder.com/200x300.png?text=Khaki+Shorts' },
    { category: 'sweater',  color: 'mustard', imageUrl: 'https://via.placeholder.com/200x300.png?text=Mustard+Sweater' },
  ];

  // 5️⃣ Batch‐write them under the top‐level "clothes" collection
  const batch: WriteBatch = db.batch();
  const colRef = db.collection('clothes');

  for (const item of items) {
    const docRef = colRef.doc(); // auto‐ID
    batch.set(docRef, {
      ...item,
      uid: TEST_UID,
      isFavorite: false,
      createdAt: new Date()
    });
  }

  await batch.commit();
  console.log('✅ Seed complete');
}

seedWardrobe().catch((err) => {
  console.error('Seeding error:', err);
  process.exit(1);
});
