import React, { useEffect, useMemo, useState } from "react";
import { Alert, Text } from "react-native";
import { useRoute } from "@react-navigation/native";
import { useStudio } from "../features/studio/StudioProvider.tsx";
import { StudioPage, Card, Heading, Muted, Field, Choices, Action, ItemPicker, Notice, useStudioAction } from "../features/studio/ui.tsx";
import { saveWearEntry } from "../features/studio/store.ts";
import { itemUsage, money, purchaseForItem } from "../features/studio/model.ts";
import { localDateKey } from "../utils/dateKey.ts";

export default function WearDiaryScreen() {
  const data = useStudio();
  const route = useRoute<any>();
  const [dateKey, setDateKey] = useState(localDateKey());
  const [slot, setSlot] = useState<"day" | "evening">("day");
  const [selected, setSelected] = useState<string[]>(route.params?.itemIds || []);
  const [note, setNote] = useState("");
  const { busy, error, run } = useStudioAction();
  const existing = data.wearDiary.find((entry) => entry.id === `${dateKey}_${slot}`);
  useEffect(() => {
    setSelected(dateKey === localDateKey() && slot === "day" && route.params?.itemIds ? route.params.itemIds : existing?.itemIds || []);
    setNote(existing?.note || "");
  }, [dateKey, slot, existing?.id, route.params?.itemIds]);
  const recent = useMemo(() => [...data.wearDiary].sort((a, b) => b.id.localeCompare(a.id)).slice(0, 8), [data.wearDiary]);
  return <StudioPage title="Wear diary" subtitle="Remember your outfits. Understand what you actually wear.">
    <Card><Heading>What did you wear?</Heading>
      <Field editable={!busy} label="Date (YYYY-MM-DD)" value={dateKey} onChangeText={setDateKey} maxLength={10} />
      <Choices disabled={busy} options={["day", "evening"] as const} value={slot} onChange={setSlot} />
      <Muted>An item counts once per day, even when it appears in both outfits. Future outfits belong in the planner.</Muted>
      <Field editable={!busy} label="Outfit notes" value={note} onChangeText={setNote} multiline placeholder="How did this outfit feel?" />
    </Card>
    <ItemPicker disabled={busy} items={data.items} selectedIds={selected} onChange={setSelected} max={12} />
    <Notice text={error} danger />
    <Action title={busy ? "Saving…" : existing ? "Update wear log" : "Log outfit"} disabled={busy || data.offline || !selected.length}
      onPress={() => void run(() => saveWearEntry({ dateKey, slot, itemIds: selected, note }), "Wear log saved.")} />
    {existing && <Action title="Remove this wear log" secondary disabled={busy || data.offline} onPress={() => Alert.alert("Remove wear log?", "Usage counts will be updated.", [
      { text: "Cancel", style: "cancel" }, { text: "Remove", style: "destructive", onPress: () => void run(() => saveWearEntry({ dateKey, slot, itemIds: [] }, true), "Wear log removed.") },
    ])} />}
    {!!selected.length && <Card><Heading>Your selected pieces</Heading>{selected.map((id) => {
      const item = data.items.find((candidate) => candidate.id === id);
      if (!item) return null;
      const usage = itemUsage(item, data.usageLogs);
      const purchase = purchaseForItem(id, data.purchases);
      return <Text key={id} style={{ color: "#212529", lineHeight: 23 }}>{item.color} {item.category} · {usage.wears} wears
        {purchase && usage.wears ? ` · ${money(Math.round(purchase.priceCents / usage.wears), purchase.currency)} / wear` : ""}</Text>;
    })}</Card>}
    <Heading>Recent outfits</Heading>
    {!recent.length && !data.loading && <Muted>Your logged outfits will appear here.</Muted>}
    {recent.map((entry) => <Card key={entry.id}><Heading>{entry.dateKey} · {entry.slot}</Heading><Muted>{entry.itemIds?.length || 0} pieces · {entry.note || "No notes"}</Muted>
      <Action title="View or edit" secondary onPress={() => { setDateKey(entry.dateKey); setSlot(entry.slot); }} />
    </Card>)}
  </StudioPage>;
}
