// src/context/ThemeContext.tsx
import React, { createContext, useContext } from "react";
import { theme, type AppTheme } from "../theme.ts"; // .ts extension for Node16+

// Create the theme context with the default theme value
const ThemeContext = createContext<AppTheme>(theme);

/**
 * Hook to access the theme inside components/screens.
 * Example:
 *   const { colors, spacing } = useTheme();
 */
export const useTheme = () => useContext(ThemeContext);

/**
 * ThemeProvider wraps the entire app and provides the theme object
 * to any component that calls useTheme().
 */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  return (
    <ThemeContext.Provider value={theme}>
      {children}
    </ThemeContext.Provider>
  );
}
