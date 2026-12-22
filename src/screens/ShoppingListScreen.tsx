import React, { useMemo, useState } from "react";
import { Alert, Linking } from "react-native";
import { useStudio } from "../features/studio/StudioProvider.tsx";
import { StudioPage, Card, Heading, Muted, Field, Choices, Action, Notice, ItemRow, useStudioAction } from "../features/studio/ui.tsx";
import { removeStudioRecord, saveWish } from "../features/studio/store.ts";
import { money, parsePrice, wishlistFit, type StudioDoc } from "../features/studio/model.ts";

export default function ShoppingListScreen() {
  const data = useStudio();
  const [editing, setEditing] = useState<string | undefined>();
  const [formOpen, setFormOpen] = useState(false);
  const [name, setName] = useState("");
  const [category, setCategory] = useState("shirt");
  const [color, setColor] = useState("");
  const [price, setPrice] = useState("");
  const [currency, setCurrency] = useState("USD");
  const [expectedWears, setExpectedWears] = useState("30");
  const [url, setUrl] = useState("");
  const [notes, setNotes] = useState("");
  const [limit, setLimit] = useState(20);
  const fits = useMemo(() => new Map(data.wishlist.map((wish) => [wish.id, wishlistFit({ id: wish.id, category: wish.category, color: wish.color }, data.items)])), [data.wishlist, data.items]);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const { busy, error, run } = useStudioAction();
  function edit(entry?: StudioDoc) {
    setEditing(entry?.id); setName(entry?.name || ""); setCategory(entry?.category || "shirt"); setColor(entry?.color || "");
    setPrice(entry ? (entry.priceCents / 100).toFixed(2) : ""); setCurrency(entry?.currency || "USD"); setExpectedWears(String(entry?.expectedWears || 30));
    setUrl(entry?.url || ""); setNotes(entry?.notes || ""); setFormOpen(true);
  }
  return <StudioPage title="Thoughtful wishlist" subtitle="See what a new piece could add before you buy it.">
    <Action title="Add a wishlist item" onPress={() => edit()} />
    <Notice text={error} danger />
    {formOpen && <Card><Heading>{editing ? "Edit wishlist item" : "What caught your eye?"}</Heading>
      <Field editable={!busy} label="Item name" value={name} onChangeText={setName} maxLength={80} />
      <Muted>Category</Muted><Choices disabled={busy} options={["shirt", "pants", "shoes", "jacket", "dress", "bag"]} value={category} onChange={setCategory} />
      <Field editable={!busy} label="Color" value={color} onChangeText={setColor} maxLength={80} />
      <Field editable={!busy} label="Price" value={price} onChangeText={setPrice} keyboardType="decimal-pad" />
      <Choices disabled={busy} options={["USD", "EUR", "GBP", "CAD"]} value={currency} onChange={setCurrency} />
      <Field editable={!busy} label="How many wears do you expect?" value={expectedWears} onChangeText={setExpectedWears} keyboardType="number-pad" maxLength={4} />
      <Field editable={!busy} label="Website link (optional)" value={url} onChangeText={setUrl} keyboardType="url" maxLength={2048} />
      <Field editable={!busy} label="Notes" value={notes} onChangeText={setNotes} multiline />
      <Action title={busy ? "Saving…" : "Save wishlist item"} disabled={busy || data.offline} onPress={() => void run(async () => {
        await saveWish({ id: editing, name, category, color, priceCents: parsePrice(price), currency, expectedWears: Number(expectedWears), url, notes }); setFormOpen(false);
      }, "Wishlist updated.")} />
      <Action title="Cancel" secondary onPress={() => setFormOpen(false)} />
    </Card>}
    {!data.wishlist.length && !data.loading && <Card><Heading>Buy with a plan</Heading><Muted>Save something you're considering. Compare similar pieces you already own, explore category-based combinations, and estimate its cost per wear.</Muted></Card>}
    {data.wishlist.slice(0, limit).map((wish) => {
      const fit = fits.get(wish.id)!;
      return <Card key={wish.id}><Heading>{wish.name}</Heading><Muted>{wish.color} {wish.category} · {money(wish.priceCents, wish.currency)}</Muted>
        <Heading>{money(Math.round(wish.priceCents / wish.expectedWears), wish.currency)} per planned wear</Heading>
        <Muted>Projection based on your estimate of {wish.expectedWears} wears.</Muted>
        <Notice text={fit.duplicates.length ? `You already own ${fit.duplicates.length} piece(s) in this category and color.` : "No exact category-and-color duplicate found in your wardrobe."} />
        <Muted>{fit.capped ? "128+" : fit.combinations.length} potential outfit combinations. These compare garment categories; review color and fit too.</Muted>
        <Action title={previewId === wish.id ? "Hide wardrobe matches" : "Show wardrobe matches"} secondary onPress={() => setPreviewId(previewId === wish.id ? null : wish.id)} />
        {previewId === wish.id && [...new Map(fit.combinations.slice(0, 3).flat().filter((item) => !item.id.startsWith("wishlist-")).map((item) => [item.id, item])).values()].slice(0, 6).map((item) => <ItemRow key={item.id} item={item} />)}
        {!!wish.url && <Action title="Open saved website" secondary onPress={() => void run(async () => {
          const link = new URL(wish.url); if (!["http:", "https:"].includes(link.protocol)) throw new Error("This link isn't supported.");
          await Linking.openURL(link.href);
        })} />}
        <Action title="Edit item" secondary onPress={() => edit(wish)} />
        <Action title="Remove from wishlist" secondary disabled={busy || data.offline} onPress={() => Alert.alert("Remove wishlist item?", wish.name, [
          { text: "Cancel", style: "cancel" }, { text: "Remove", style: "destructive", onPress: () => void run(() => removeStudioRecord("wishlist", wish.id)) },
        ])} />
      </Card>;
    })}
    {data.wishlist.length > limit && <Action title="Show more wishlist items" secondary onPress={() => setLimit((value) => value + 20)} />}
  </StudioPage>;
}
