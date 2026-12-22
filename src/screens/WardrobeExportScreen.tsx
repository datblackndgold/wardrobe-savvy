import React from "react";
import { Share } from "react-native";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import { useStudio } from "../features/studio/StudioProvider.tsx";
import { StudioPage, Card, Heading, Muted, Action, Notice, useStudioAction } from "../features/studio/ui.tsx";
import { STUDIO_COLLECTIONS, wardrobeCsv } from "../features/studio/model.ts";

export default function WardrobeExportScreen() {
  const data = useStudio();
  const { busy, error, run } = useStudioAction();
  async function exportFile(format: "json" | "csv") {
    const base = FileSystem.cacheDirectory;
    if (!base) throw new Error("File export isn't supported on this device.");
    const path = `${base}wardrobe-savvy-${Date.now()}.${format}`;
    const content = format === "csv" ? wardrobeCsv(data.items, data.usageLogs, data.purchases)
      : JSON.stringify({ schemaVersion: 1, exportedAt: new Date().toISOString(),
        data: Object.fromEntries(STUDIO_COLLECTIONS.map((name) => [name, data[name]])) }, null, 2);
    await FileSystem.writeAsStringAsync(path, content);
    if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(path, { mimeType: format === "json" ? "application/json" : "text/csv", dialogTitle: "Export your wardrobe" });
    else await Share.share({ title: "Wardrobe Savvy export", message: "Your wardrobe export", url: path });
  }
  return <StudioPage title="Your wardrobe data" subtitle="Keep a portable copy of what you've built.">
    <Card><Heading>{data.items.length} pieces, yours to keep</Heading><Muted>JSON includes clothing, wear logs, purchases, capsules, packing lists, wishlists and calendar entries. CSV includes clothing details and cost per wear.</Muted>
      <Notice text="Exports include your clothing details, notes, spending and photo links. Share only with people you choose." />
      {data.offline && <Notice text="This export will use the last data saved on this device." />}
      <Action title={busy ? "Preparing export…" : "Export wardrobe data as JSON"} disabled={busy || data.loading} onPress={() => void run(() => exportFile("json"))} />
      <Action title="Export wardrobe as CSV" secondary disabled={busy || data.loading} onPress={() => void run(() => exportFile("csv"))} />
      <Notice text={error} danger />
    </Card>
  </StudioPage>;
}
