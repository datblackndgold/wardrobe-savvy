import React from "react";
import { Alert } from "react-native";
import { useNavigation, useRoute } from "@react-navigation/native";
import { useStudio } from "../features/studio/StudioProvider.tsx";
import { StudioPage, Card, Heading, Muted, Action, ItemRow, Notice, useStudioAction } from "../features/studio/ui.tsx";
import { removeStudioRecord, togglePacked } from "../features/studio/store.ts";
import { availableForStyling, packingPlan } from "../features/studio/model.ts";
import { shiftDateKey } from "../utils/dateKey.ts";

export default function CollectionDetailScreen() {
  const data = useStudio();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const entry = data.styleCollections.find((candidate) => candidate.id === route.params?.collectionId);
  const { busy, error, run } = useStudioAction();
  if (!entry) return <StudioPage title="Your collection"><Muted>Syncing this collection… If it was removed, return to your collections.</Muted>
    <Action title="Back to collections" secondary onPress={() => navigation.navigate("Collections")} /></StudioPage>;
  const items = entry.itemIds.map((id: string) => data.items.find((item) => item.id === id)).filter(Boolean);
  const available = items.filter(availableForStyling);
  const missing = entry.itemIds.length - items.length;
  const packed: string[] = entry.packedItemIds || [];
  const extras: string[] = entry.packedExtras || [];
  const trip = entry.kind === "trip";
  const essentials = trip ? packingPlan(data.items, entry.days, entry.climate, entry.laundry, entry.dresses).essentials : [];
  const total = items.length + essentials.length;
  const done = items.filter((item: any) => packed.includes(item.id)).length + essentials.filter((essential) => extras.includes(essential.label)).length;
  return <StudioPage title={entry.name} subtitle={trip ? "Your clothing and essentials checklist" : "A focused wardrobe, ready to style"}>
    <Card>
      <Heading>{items.length} pieces · {available.length} ready to style</Heading>
      {trip && <Muted>{entry.destination || "Your trip"} · {entry.startDate} to {shiftDateKey(entry.startDate, entry.days - 1)} · {entry.climate}</Muted>}
      {!!entry.notes && <Muted>{entry.notes}</Muted>}
      {trip && <Heading>{done} / {total} packed</Heading>}
      {!!missing && <Notice text={`${missing} item(s) were removed from your wardrobe. Edit the collection to update the list.`} />}
      {available.length < items.length && <Notice text="Some pieces need laundry, repair or are archived. Those pieces won't appear in new styling suggestions." />}
      <Action title="Style outfits from these pieces" disabled={!available.length} onPress={() => navigation.navigate("OutfitSuggestions", { allowedItemIds: entry.itemIds, collectionName: entry.name })} />
      <Action title="Edit collection" secondary onPress={() => navigation.navigate("Collections", { editId: entry.id, kind: entry.kind })} />
    </Card>
    <Notice text={error} danger />
    <Heading>{trip ? "Clothing to pack" : "Capsule pieces"}</Heading>
    {items.map((item: any) => <ItemRow key={item.id} item={item} selected={trip ? packed.includes(item.id) : undefined}
      detail={item.careStatus && item.careStatus !== "clean" ? item.careStatus : undefined}
      onPress={trip ? () => { if (!busy && !data.offline) void run(() => togglePacked(entry.id, item.id, !packed.includes(item.id))); }
        : () => navigation.navigate("WardrobeCare", { itemId: item.id })} />)}
    {!items.length && <Muted>Add pieces to this collection to start creating outfits.</Muted>}
    {trip && <><Heading>Travel essentials</Heading><Muted>Adjust quantities for your plans. Tap to check off each group as you pack.</Muted>
      {essentials.map((essential) => <Action key={essential.label} title={`${extras.includes(essential.label) ? "✓ " : "○ "}${essential.label} · ${essential.quantity}`}
        secondary disabled={busy || data.offline} onPress={() => void run(() => togglePacked(entry.id, essential.label, !extras.includes(essential.label), true))} />)}
    </>}
    <Action title="Delete collection" secondary disabled={busy || data.offline} onPress={() => Alert.alert("Delete collection?", "Your wardrobe pieces will stay in your closet.", [
      { text: "Cancel", style: "cancel" }, { text: "Delete", style: "destructive", onPress: () => void run(async () => { await removeStudioRecord("styleCollections", entry.id); navigation.goBack(); }) },
    ])} />
  </StudioPage>;
}
