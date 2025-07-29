// scripts/seedEmbeddings.ts
import { initializeApp, cert, getApps } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import type { ServiceAccount } from 'firebase-admin';
import { readFile } from 'fs/promises';
import { fileURLToPath, URL } from 'url';
import { embedText } from '../src/utils/openai.js'; // your embedText helper

/** load serviceAccountKey.json as JSON */
async function loadServiceAccount(): Promise<ServiceAccount> {
  const path = fileURLToPath(new URL('./serviceAccountKey.json', import.meta.url));
  const json = await readFile(path, 'utf8');
  return JSON.parse(json) as ServiceAccount;
}

async function seedEmbeddings() {
  // init admin
  const serviceAccount = await loadServiceAccount();
  if (!getApps().length) {
    initializeApp({ credential: cert(serviceAccount) });
  }
  const db = getFirestore();

  // get all clothes
  const clothesSnap = await db.collection('clothes').get();
  console.log(`Found ${clothesSnap.size} items to embed.`);

  for (const doc of clothesSnap.docs) {
    const data = doc.data();
    // choose a text field to embed—e.g. category + color
    const text = `${data.category} ${data.color}`;
    try {
      const vector = await embedText(text);
      await doc.ref.update({ embedding: vector });
      console.log(`✅ [${doc.id}] embedded "${text}"`);
    } catch (e) {
      console.error(`❌ [${doc.id}] failed:`, e);
    }
  }

  console.log('All done!');
}

seedEmbeddings().catch(err => {
  console.error(err);
  process.exit(1);
});
