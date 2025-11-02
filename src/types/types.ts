// src/types/types.ts

// ---------- Core domain types ----------

/** Minimal Wardrobe item shape used throughout navigation & screens */
export type WardrobeItem = {
  id: string;
  imageUrl: string;
  category: string;
  color: string;
  isFavorite?: boolean;
  confidence?: number;
  aiRawCategory?: string;
  aiRawColor?: string;
  // Allow forward-compat fields without breaking TS
  [key: string]: any;
};

/** Feedback stored to improve suggestions; can be occasion-specific */
export type OutfitFeedback = {
  items: { id: string; category: string; color: string }[];
  liked: boolean;
  createdAt: Date | string;
  occasion?: string;
  weather?: string;
};

/** A single “learning” entry connected to an outfit */
export type OutfitHistoryEntry = {
  outfitIds: string[]; // stable ids for items in the outfit
  date: string;        // ISO string
  liked?: boolean;
  occasion?: string;
};

export type OutfitHistory = OutfitHistoryEntry[];

/** Persisted saved outfit (optionally tagged with occasion) */
export type SavedOutfit = {
  id: string;
  items: {
    id: string;
    category: string;
    color: string;
    imageUrl: string;
    confidence?: number;
    score?: number;
  }[];
  createdAt: Date | string;
  averageConfidence?: number;
  occasion?: string;
};
