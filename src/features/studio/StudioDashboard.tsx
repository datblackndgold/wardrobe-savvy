import React, { useMemo } from "react";
import { Linking, ScrollView, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import { useStudio } from "./StudioProvider.tsx";
import { Card, Heading, Muted, Action, Notice, ItemRow, s } from "./ui.tsx";
import { wardrobeMetrics } from "./model.ts";
import { localDateKey } from "../../utils/dateKey.ts";
import { useAuth } from "../../context/AuthContext.tsx";

export default function StudioDashboard({ openTryOn, onLogout, loggingOut }: { openTryOn: () => void; onLogout: () => void; loggingOut: boolean }) {
  const data = useStudio();
  const { user } = useAuth();
  const navigation = useNavigation<any>();
  const today = localDateKey();
  const metrics = useMemo(() => wardrobeMetrics(data.items, data.usageLogs, data.purchases, today), [data.items, data.usageLogs, data.purchases, today]);
  const todayPlan = data.outfitCalendar.filter((entry) => entry.dateKey === today);
  const actions: Array<{ title: string; detail: string; icon: keyof typeof Ionicons.glyphMap; action: () => void }> = [
    { title: "Your wardrobe", detail: "Find and organize every piece", icon: "shirt-outline", action: () => navigation.navigate("Wardrobe") },
    { title: "Capsules", detail: "Style a focused collection", icon: "albums-outline", action: () => navigation.navigate("Collections", { kind: "capsule" }) },
    { title: "Travel packing", detail: "Outfits and packing checklists", icon: "airplane-outline", action: () => navigation.navigate("Collections", { kind: "trip" }) },
    { title: "Clothing care", detail: "Laundry, repairs and fit notes", icon: "water-outline", action: () => navigation.navigate("WardrobeCare") },
    { title: "Wishlist", detail: "Compare before you buy", icon: "heart-outline", action: () => navigation.navigate("ShoppingList") },
    { title: "Outfit calendar", detail: "Plan your next occasion", icon: "calendar-outline", action: () => navigation.navigate("CalendarPlanner") },
    { title: "Virtual try-on", detail: "Adjust and save a preview", icon: "body-outline", action: openTryOn },
    { title: "Saved outfits", detail: "Keep your favorite combinations", icon: "bookmark-outline", action: () => navigation.navigate("SavedOutfits") },
    { title: "Insights", detail: "Understand your wardrobe habits", icon: "bar-chart-outline", action: () => navigation.navigate("WardrobeInsights") },
    { title: "Budget", detail: "Purchases and cost per wear", icon: "wallet-outline", action: () => navigation.navigate("BudgetTracker") },
    { title: "Try-on history", detail: "Revisit your saved previews", icon: "images-outline", action: () => navigation.navigate("TryOnHistory") },
    { title: "Your data", detail: "Export your wardrobe and history", icon: "download-outline", action: () => navigation.navigate("WardrobeExport") },
  ];
  return <SafeAreaView style={{ flex: 1, backgroundColor: "#f8f9fa" }} edges={["bottom", "left", "right"]}>
    <ScrollView contentContainerStyle={s.page}>
      <View style={{ gap: 6 }}><Muted>{today}</Muted><Text style={{ fontSize: 32, fontWeight: "700", color: "#212529" }}>Your style, every day.</Text>
        <Muted>Make more of the clothes you already own.</Muted></View>
      {user?.isAnonymous && <Notice text="You're using a guest account." />}
      {data.offline && <Notice text="You're offline. Your saved wardrobe is available to browse." />}
      {data.error && <><Notice text={data.error} danger /><Action title="Retry sync" secondary onPress={data.retry} /></>}
      <View style={s.wrap}>{[
        [metrics.available, "Ready to wear"], [metrics.loggedDays, "Wear days · last 30"], [`${metrics.rotation}%`, "Wardrobe rotation"], [metrics.laundry, "In the laundry"],
      ].map(([value, label]) => <View key={String(label)} style={{ width: "47%", backgroundColor: "#fff", borderRadius: 16, padding: 16, gap: 5, borderWidth: 1, borderColor: "#e7eaf0" }}>
        <Text style={{ fontSize: 28, fontWeight: "700", color: "#212529" }}>{data.loading ? "—" : value}</Text><Muted>{label}</Muted>
      </View>)}</View>
      <Card><Heading>What are you wearing today?</Heading><Muted>Log an outfit to build your history and make cost-per-wear figures useful.</Muted>
        <Action title={data.wearDiary.some((entry) => entry.dateKey === today) ? "View today's wear log" : "Log today's outfit"} onPress={() => navigation.navigate("WearDiary")} />
        <Action title="Help me choose an outfit" secondary onPress={() => navigation.navigate("OutfitSuggestions")} />
      </Card>
      {!!todayPlan.length && <Card><Heading>On your calendar today</Heading>{todayPlan.map((entry) => <Muted key={entry.id}>{entry.mood || "Planned outfit"} · {entry.items?.length || 0} pieces</Muted>)}
        <Action title="Open outfit planner" secondary onPress={() => navigation.navigate("CalendarPlanner")} /></Card>}
      <Heading>Build your wardrobe</Heading><View style={s.wrap}>
        <View style={{ flex: 1, minWidth: 135 }}><Action title="Add one piece" onPress={() => navigation.navigate("AddItem")} /></View>
        <View style={{ flex: 1, minWidth: 135 }}><Action title="Import photos" secondary onPress={() => navigation.navigate("BulkImport")} /></View>
      </View>
      <Heading>Your wardrobe toolkit</Heading>
      <View style={s.wrap}>{actions.map((action) => <TouchableOpacity key={action.title} accessibilityRole="button" onPress={action.action}
        style={{ width: "47%", padding: 16, gap: 10, minHeight: 138, borderRadius: 18, backgroundColor: "#fff", borderWidth: 1, borderColor: "#e7eaf0" }}>
        <Ionicons name={action.icon} size={26} color="#007bff" /><Text style={s.label}>{action.title}</Text><Muted>{action.detail}</Muted>
      </TouchableOpacity>)}</View>
      {!!metrics.rediscover.length && <><Heading>Rediscover your closet</Heading><Muted>A few pieces with room for more wear.</Muted>
        {metrics.rediscover.map(({ item, wears }) => <ItemRow key={item.id} item={item} detail={`${wears} logged wears`}
          onPress={() => navigation.navigate("OutfitSuggestions", { seedItemIds: [item.id], reason: "unused" })} />)}
      </>}
      <Action title="Style preferences" secondary onPress={() => navigation.navigate("ProfileSetup")} />
      <Action title="Profile & badges" secondary onPress={() => navigation.navigate("Profile")} />
      <Action title="Favorites" secondary onPress={() => navigation.navigate("Favorites")} />
      <Action title="Membership & plans" secondary onPress={() => navigation.navigate("Subscription")} />
      <Action title="Privacy policy" secondary onPress={() => void Linking.openURL("https://odd-minnow-ae2.notion.site/Privacy-Policy-2390e065a90c80429d34e87d5e0f64dd")} />
      <Action title="Terms of use" secondary onPress={() => void Linking.openURL("https://www.apple.com/legal/internet-services/itunes/dev/stdeula/")} />
      <Action title={loggingOut ? "Logging out…" : "Log out"} secondary disabled={loggingOut} onPress={onLogout} />
    </ScrollView>
  </SafeAreaView>;
}
