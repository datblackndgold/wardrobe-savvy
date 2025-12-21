// src/theme.ts

export const theme = {
  colors: {
    primary: '#007bff',
    accent: '#ff4081',
    background: '#f8f9fa',
    muted: '#6c757d',
    white: '#ffffff',
    black: '#000000',
    success: '#28a745',
    danger: '#dc3545',
    warning: '#ffc107',
    info: '#17a2b8',
    accentGold: '#FFD700',
    textPrimary: '#212529',
    textSecondary: '#495057',
    cardBackground: '#ffffff',
    infoBackground: '#e9f7fd',
    // New tokens
    inputBackground: '#ffffff',
    inputBorder: '#e1e1e1', // Neutral border
    placeholder: '#aaaaaa', // Consistent placeholder gray
    border: '#e7e7e7', // General dividers
  },

  // Direct access for backwards compatibility
  primary: '#007bff',
  accent: '#ff4081',
  background: '#f8f9fa',
  muted: '#6c757d',
  white: '#ffffff',
  black: '#000000',
  success: '#28a745',
  danger: '#dc3545',
  warning: '#ffc107',
  info: '#17a2b8',
  accentGold: '#FFD700',
  textPrimary: '#212529',
  textSecondary: '#495057',
  cardBackground: '#ffffff',
  infoBackground: '#e9f7fd',
  // New tokens back-compat
  inputBackground: '#ffffff',
  inputBorder: '#e1e1e1',
  placeholder: '#aaaaaa',
  border: '#e7e7e7',

  textStyles: {
    h1: { fontFamily: 'System', fontSize: 28, fontWeight: 'bold' as const, color: '#000000' },
    h2: { fontFamily: 'System', fontSize: 24, fontWeight: '600' as const, color: '#000000' },
    h3: { fontFamily: 'System', fontSize: 20, fontWeight: '500' as const, color: '#000000' },
    body: { fontFamily: 'System', fontSize: 16, fontWeight: '400' as const, color: '#000000' },
    small: { fontFamily: 'System', fontSize: 14, fontWeight: '400' as const, color: '#6c757d' },
    button: { fontFamily: 'System', fontSize: 16, fontWeight: '600' as const, color: '#ffffff' },
    muted: { fontFamily: 'System', fontSize: 16, fontWeight: '400' as const, color: '#6c757d' },
  },

  spacing: (n: number) => n * 8,

  radius: { sm: 4, md: 8, lg: 16, full: 9999 },

  shadow: {
    sm: { shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.18, shadowRadius: 1.0, elevation: 1 },
    md: { shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.2, shadowRadius: 1.41, elevation: 2 },
    lg: { shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 4.65, elevation: 8 },
    card: { shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.15, shadowRadius: 3.84, elevation: 5 },
  },
};

export type AppTheme = typeof theme;
