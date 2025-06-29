export type RootStackParamList = {
  Auth: undefined;
  Home: undefined;
  AddItem: undefined;
  Wardrobe: undefined;
  ProfileSetup: undefined;
  OutfitSuggestions: undefined;
  Favorites: undefined;
  EditItem: { item: any }; // or more precise type if available
  WardrobeInsights: undefined;
SavedOutfits: undefined; // 
};


export type WardrobeItem = {
  id: string;
  imageUrl: string;
  category: string;
  color: string;
  isFavorite?: boolean;
};
