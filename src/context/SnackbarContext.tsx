// src/components/SnackbarProvider.tsx
import React, {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
} from "react";
import { Portal, Snackbar } from "react-native-paper";

type SnackOpts = {
  duration?: number;      // default 2500 ms
  actionLabel?: string;   // e.g., "Undo"
  onAction?: () => void;  // optional action handler
};

export type SnackbarContextValue = {
  showSnack: (message: string, opts?: SnackOpts) => void;
};

const SnackbarContext = createContext<SnackbarContextValue | undefined>(
  undefined
);

export function useSnackbar() {
  const ctx = useContext(SnackbarContext);
  if (!ctx) throw new Error("useSnackbar must be used within <SnackbarProvider>");
  return ctx;
}

export function SnackbarProvider({ children }: { children: React.ReactNode }) {
  const [visible, setVisible] = useState(false);
  const [message, setMessage] = useState<string>("");
  const [opts, setOpts] = useState<SnackOpts | undefined>(undefined);

  const showSnack = useCallback((msg: string, o?: SnackOpts) => {
    setMessage(msg);
    setOpts(o);
    setVisible(true);
  }, []);

  const onDismiss = useCallback(() => setVisible(false), []);

  const value = useMemo(() => ({ showSnack }), [showSnack]);

  return (
    <SnackbarContext.Provider value={value}>
      {children}
      <Portal>
        <Snackbar
          visible={visible}
          onDismiss={onDismiss}
          duration={opts?.duration ?? 2500}
          action={
            opts?.actionLabel
              ? { label: opts.actionLabel, onPress: () => opts?.onAction?.() }
              : undefined
          }
        >
          {message}
        </Snackbar>
      </Portal>
    </SnackbarContext.Provider>
  );
}
