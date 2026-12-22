import React, { useEffect, useState } from "react";
import { useNavigation, useRoute } from "@react-navigation/native";
import { useStudio } from "../features/studio/StudioProvider.tsx";
import { StudioPage, Card, Heading, Muted, Field, Choices, Action, ItemPicker, Notice, useStudioAction } from "../features/studio/ui.tsx";
import { saveCollection } from "../features/studio/store.ts";
import { packingPlan, timestampMillis, type Climate, type CollectionKind } from "../features/studio/model.ts";
import { localDateKey } from "../utils/dateKey.ts";

export default function CollectionsScreen() {
  const data = useStudio();
  const route = useRoute<any>();
  const navigation = useNavigation<any>();
  const [kind, setKind] = useState<CollectionKind>(route.params?.kind || "capsule");
  const [creating, setCreating] = useState(!!route.params?.editId || !!route.params?.itemIds);
  const [name, setName] = useState("");
  const [notes, setNotes] = useState("");
  const [destination, setDestination] = useState("");
  const [startDate, setStartDate] = useState(localDateKey());
  const [days, setDays] = useState("7");
  const [climate, setClimate] = useState<Climate>("mild");
  const [laundry, setLaundry] = useState(false);
  const [dresses, setDresses] = useState(false);
  const [selected, setSelected] = useState<string[]>(route.params?.itemIds || []);
  const [gaps, setGaps] = useState<string[]>([]);
  const [loadedId, setLoadedId] = useState<string | null>(null);
  const { busy, error, run } = useStudioAction();
  const editing = data.styleCollections.find((entry) => entry.id === route.params?.editId);
  useEffect(() => {
    if (!editing || loadedId === editing.id) return;
    setLoadedId(editing.id); setKind(editing.kind); setName(editing.name); setNotes(editing.notes || "");
    setDestination(editing.destination || ""); setStartDate(editing.startDate || localDateKey()); setDays(String(editing.days || 7));
    setClimate(editing.climate || "mild"); setLaundry(!!editing.laundry); setDresses(!!editing.dresses); setSelected(editing.itemIds || []);
  }, [editing, loadedId]);
  const collections = [...data.styleCollections].filter((entry) => entry.kind === kind)
    .sort((a, b) => timestampMillis(b.updatedAt) - timestampMillis(a.updatedAt));
  return <StudioPage title="Capsules & packing" subtitle="Build focused wardrobes and pack with less guesswork.">
    <Choices disabled={busy} options={["capsule", "trip"] as const} value={kind} onChange={setKind} format={(value) => value === "capsule" ? "Capsule wardrobes" : "Trips & packing"} />
    <Action title={creating ? "Close form" : kind === "trip" ? "Plan a trip" : "Create a capsule"} secondary onPress={() => setCreating((value) => !value)} />
    {creating && <Card><Heading>{editing ? "Edit collection" : kind === "trip" ? "Your next trip" : "Your capsule"}</Heading>
      <Field editable={!busy} label="Collection name" value={name} onChangeText={setName} maxLength={80} placeholder={kind === "trip" ? "Summer getaway" : "Workweek favorites"} />
      {kind === "trip" && <>
        <Field editable={!busy} label="Destination" value={destination} onChangeText={setDestination} maxLength={120} />
        <Field editable={!busy} label="First day (YYYY-MM-DD)" value={startDate} onChangeText={setStartDate} maxLength={10} />
        <Field editable={!busy} label="Trip length (1–60 days)" value={days} onChangeText={setDays} keyboardType="number-pad" maxLength={2} />
        <Muted>Expected climate</Muted><Choices disabled={busy} options={["mild", "warm", "cold", "rainy"] as const} value={climate} onChange={setClimate} />
        <Choices disabled={busy} options={["no", "yes"] as const} value={laundry ? "yes" : "no"} onChange={(value) => setLaundry(value === "yes")} format={(value) => value === "yes" ? "Laundry available" : "No laundry"} />
        <Choices disabled={busy} options={["separates", "dresses"] as const} value={dresses ? "dresses" : "separates"} onChange={(value) => setDresses(value === "dresses")} />
        <Action title="Suggest a packing list" secondary onPress={() => void run(async () => {
          const plan = packingPlan(data.items, Number(days), climate, laundry, dresses); setSelected(plan.itemIds); setGaps(plan.gaps);
        })} />
        {!!gaps.length && <Notice text={`Your wardrobe may need: ${gaps.join(", ")}. You can adjust the list below.`} />}
      </>}
      <Field editable={!busy} label="Notes" value={notes} onChangeText={setNotes} multiline />
      <ItemPicker disabled={busy} items={data.items.filter((item) => !item.status || item.status === "active" || selected.includes(item.id))} selectedIds={selected} onChange={setSelected} />
      <Notice text={error} danger />
      <Action title={busy ? "Saving…" : "Save collection"} disabled={busy || data.offline} onPress={() => void run(async () => {
        const id = await saveCollection({ id: editing?.id, name, kind, notes, itemIds: selected, destination, startDate, days: Number(days), climate, laundry, dresses });
        navigation.navigate("CollectionDetail", { collectionId: id });
      }, "Collection saved.")} />
    </Card>}
    {!collections.length && !data.loading && <Card><Heading>{kind === "trip" ? "Pack your first trip" : "Make room for your favorites"}</Heading>
      <Muted>{kind === "trip" ? "Choose a climate and trip length to build a clothing checklist from your wardrobe." : "Group pieces for work, a season, a color palette or a personal style challenge."}</Muted></Card>}
    {collections.map((entry) => <Card key={entry.id}><Heading>{entry.name}</Heading>
      <Muted>{entry.itemIds?.length || 0} pieces{entry.destination ? ` · ${entry.destination}` : ""}{entry.days ? ` · ${entry.days} days` : ""}</Muted>
      {entry.notes ? <Muted>{entry.notes}</Muted> : null}
      <Action title={entry.kind === "trip" ? "Open packing list" : "Open capsule"} secondary onPress={() => navigation.navigate("CollectionDetail", { collectionId: entry.id })} />
    </Card>)}
  </StudioPage>;
}
