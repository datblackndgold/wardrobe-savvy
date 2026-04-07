// =============================================
// File: src/components/SnackbarProvider.tsx
// Description: Lightweight, uniform Snackbar provider used across the app
// - Positions above Android/iOS system bars via safe-area bottom inset
// - Clears prior timers if show() is called repeatedly
// - ✅ Exposes show, showSnack, and showSnackbar (aliases) for compatibility
// =============================================
import React, {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  useEffect,
} from "react";
import { Animated, Easing, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

type SnackbarShowOptions = {
  durationMs?: number; // default 2500
};

type SnackbarContextValue = {
  show: (message: string, opts?: SnackbarShowOptions) => void;
  showSnack: (message: string, opts?: SnackbarShowOptions) => void;     // alias
  showSnackbar: (message: string, opts?: SnackbarShowOptions) => void;  // alias
};

const SnackbarContext = createContext<SnackbarContextValue | undefined>(
  undefined
);

export const SnackbarProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const insets = useSafeAreaInsets();

  const [message, setMessage] = useState<string>("");
  const [visible, setVisible] = useState(false);

  const translateY = useRef(new Animated.Value(80)).current;
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearHideTimer = useCallback(() => {
    if (hideTimerRef.current) {
      clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  }, []);

  const hide = useCallback(() => {
    clearHideTimer();
    Animated.timing(translateY, {
      toValue: 80,
      duration: 200,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start(() => {
      setVisible(false);
      setMessage("");
    });
  }, [clearHideTimer, translateY]);

  const _show = useCallback(
    (msg: string, opts?: SnackbarShowOptions) => {
      const durationMs = opts?.durationMs ?? 2500;

      setMessage(msg);
      setVisible(true);

      // Slide in
      Animated.timing(translateY, {
        toValue: 0,
        duration: 200,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }).start();

      // Reset any previous timer and start a new one
      clearHideTimer();
      hideTimerRef.current = setTimeout(() => hide(), durationMs);
    },
    [clearHideTimer, hide, translateY]
  );

  // Clean up on unmount to avoid leaks
  useEffect(() => clearHideTimer, [clearHideTimer]);

  const value = useMemo<SnackbarContextValue>(
    () => ({
      show: _show,
      showSnack: _show,     // alias for compatibility
      showSnackbar: _show,  // alias for compatibility
    }),
    [_show]
  );

  // Dynamic bottom offset so the snackbar stays above the gesture/nav bar
  const bottomOffset = Math.max(insets.bottom, 16);

  return (
    <SnackbarContext.Provider value={value}>
      {children}
      {visible && (
        <View pointerEvents="none" style={[styles.wrap, { bottom: bottomOffset }]}>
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
    alignItems: "center",
    zIndex: 1000, // ensure above content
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
