import React, { useEffect, useState } from "react";
import { useRoute } from "@react-navigation/native";
import { useStudio } from "../features/studio/StudioProvider.tsx";
import { StudioPage, Card, Heading, Muted, Field, Choices, Action, ItemRow, Notice, useStudioAction } from "../features/studio/ui.tsx";
import { updateItemDetails } from "../features/studio/store.ts";
import { itemUsage, money, purchaseForItem, type CareStatus, type ItemStatus } from "../features/studio/model.ts";

export default function WardrobeCareScreen() {
  const data = useStudio();
  const route = useRoute<any>();
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [limit, setLimit] = useState(30);
  const [selectedId, setSelectedId] = useState<string | null>(route.params?.itemId || null);
  const [brand, setBrand] = useState("");
  const [size, setSize] = useState("");
  const [material, setMaterial] = useState("");
  const [notes, setNotes] = useState("");
  const [care, setCare] = useState<CareStatus>("clean");
  const [status, setStatus] = useState<ItemStatus>("active");
  const { busy, error, run } = useStudioAction();
  const selected = data.items.find((item) => item.id === selectedId);
  useEffect(() => {
    if (!selected) return;
    setBrand(selected.brand || ""); setSize(selected.size || ""); setMaterial(selected.material || ""); setNotes(selected.notes || "");
    setCare(selected.careStatus || "clean"); setStatus(selected.status || "active");
  }, [selectedId, selected?.updatedAt]);
  const visible = data.items.filter((item) => (filter === "all" || filter === "archived" ? filter === "all" || item.status && item.status !== "active" : item.careStatus === filter)
    && `${item.category} ${item.color} ${item.brand || ""}`.toLowerCase().includes(search.trim().toLowerCase()));
  return <StudioPage title="Clothing care" subtitle="Keep your wardrobe ready to wear.">
    <Choices disabled={busy} options={["all", "laundry", "repair", "archived"]} value={filter} onChange={(value) => { setFilter(value); setLimit(30); }} />
    <Notice text="Laundry, repair and archived items stay out of new outfit suggestions. You can still keep their wear history." />
    <Field editable={!busy} label="Search clothing" value={search} onChangeText={setSearch} />
    <Notice text={error} danger />
    {selected && <Card><Heading>{selected.color} {selected.category}</Heading>
      <Field editable={!busy} label="Brand" value={brand} onChangeText={setBrand} maxLength={80} />
      <Field editable={!busy} label="Size" value={size} onChangeText={setSize} maxLength={80} />
      <Field editable={!busy} label="Material" value={material} onChangeText={setMaterial} maxLength={80} />
      <Field editable={!busy} label="Care and fit notes" value={notes} onChangeText={setNotes} multiline />
      <Muted>Care status</Muted><Choices disabled={busy} options={["clean", "laundry", "repair"] as const} value={care} onChange={setCare} />
      <Muted>Wardrobe status</Muted><Choices disabled={busy} options={["active", "archived", "donated", "sold"] as const} value={status} onChange={setStatus} />
      <Action title={busy ? "Saving…" : "Save item details"} disabled={busy || data.offline} onPress={() => void run(() => updateItemDetails(selected.id, { brand, size, material, notes, careStatus: care, status }), "Item updated.")} />
      <Action title={selected.isFavorite ? "Remove from favorites" : "Favorite this piece"} secondary disabled={busy || data.offline}
        onPress={() => void run(() => updateItemDetails(selected.id, { isFavorite: !selected.isFavorite }), "Favorite updated.")} />
      <Action title="Close details" secondary onPress={() => setSelectedId(null)} />
    </Card>}
    {visible.slice(0, limit).map((item) => {
      const usage = itemUsage(item, data.usageLogs);
      const purchase = purchaseForItem(item.id, data.purchases);
      return <ItemRow key={item.id} item={item} onPress={() => setSelectedId(item.id)} detail={`${item.careStatus || "clean"} · ${usage.wears} wears${purchase && usage.wears ? ` · ${money(Math.round(purchase.priceCents / usage.wears), purchase.currency)}/wear` : ""}`} />;
    })}
    {!visible.length && !data.loading && <Muted>No items in this view.</Muted>}
    {visible.length > limit && <Action title="Show more" secondary onPress={() => setLimit((value) => value + 30)} />}
  </StudioPage>;
}
