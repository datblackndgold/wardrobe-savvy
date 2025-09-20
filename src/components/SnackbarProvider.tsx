

// =============================================
// File: src/components/SnackbarProvider.tsx
// Description: Lightweight, uniform Snackbar provider used across the app
// =============================================
import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";
import { Animated, Easing, StyleSheet, Text, View } from "react-native";


type SnackbarContextValue = { show: (message: string, durationMs?: number) => void };
const SnackbarContext = createContext<SnackbarContextValue | undefined>(undefined);


export const SnackbarProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
const [message, setMessage] = useState<string>("");
const [visible, setVisible] = useState(false);
const translateY = useRef(new Animated.Value(80)).current;


const hide = useCallback(() => {
Animated.timing(translateY, { toValue: 80, duration: 200, easing: Easing.out(Easing.quad), useNativeDriver: true }).start(() => {
setVisible(false);
setMessage("");
});
}, [translateY]);


const show = useCallback((msg: string, durationMs = 2500) => {
setMessage(msg);
setVisible(true);
Animated.timing(translateY, { toValue: 0, duration: 200, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
const t = setTimeout(() => hide(), durationMs);
return () => clearTimeout(t);
}, [hide, translateY]);


const value = useMemo(() => ({ show }), [show]);


return (
<SnackbarContext.Provider value={value}>
{children}
{visible && (
<View pointerEvents="none" style={styles.wrap}>
<Animated.View style={[styles.snack, { transform: [{ translateY }] }]}>
<Text style={styles.text}>{message}</Text>
</Animated.View>
</View>
)}
</SnackbarContext.Provider>
);
};


export const useSnackbar = () => {
const ctx = useContext(SnackbarContext);
if (!ctx) throw new Error("useSnackbar must be used within a SnackbarProvider");
return ctx;
};


const styles = StyleSheet.create({
wrap: {
position: "absolute",
left: 0,
right: 0,
bottom: 24,
alignItems: "center",
},
snack: {
backgroundColor: "#111",
paddingHorizontal: 16,
paddingVertical: 12,
borderRadius: 12,
maxWidth: "92%",
shadowColor: "#000",
shadowOpacity: 0.25,
shadowRadius: 8,
shadowOffset: { width: 0, height: 2 },
elevation: 6,
},
text: { color: "#fff", fontSize: 14, fontWeight: "600" },
});