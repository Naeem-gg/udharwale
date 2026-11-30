'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

type Theme = 'dark' | 'light';

/** Instagram-inspired light / dark surfaces + IG blue primary. */
const THEME_TOKENS: Record<Theme, Record<string, string>> = {
  light: {
    '--background': '#ffffff',
    '--foreground': '#262626',
    '--card': '#ffffff',
    '--card-foreground': '#262626',
    '--primary': '#0095f6',
    '--primary-foreground': '#ffffff',
    '--secondary': '#fafafa',
    '--secondary-foreground': '#262626',
    '--muted': '#fafafa',
    '--muted-foreground': '#8e8e8e',
    '--accent': 'rgba(0, 149, 246, 0.1)',
    '--accent-foreground': '#0095f6',
    '--destructive': '#ed4956',
    '--destructive-foreground': '#ffffff',
    '--border': 'rgba(0, 0, 0, 0.12)',
    '--input': 'rgba(0, 0, 0, 0.14)',
    '--ring': 'rgba(0, 149, 246, 0.45)',
    '--bg-base': '#fafafa',
    '--bg-surface': '#ffffff',
    '--bg-raised': '#efefef',
    '--bg-overlay': '#dbdbdb',
    '--bg-glass': 'rgba(255, 255, 255, 0.92)',
    '--border-soft': 'rgba(0, 0, 0, 0.08)',
    '--border-muted': 'rgba(0, 0, 0, 0.05)',
    '--border-bright': 'rgba(0, 149, 246, 0.32)',
    '--violet': '#0095f6',
    '--violet-light': '#1da1f2',
    '--violet-bright': '#4db5f9',
    '--violet-glow': 'rgba(0, 149, 246, 0.12)',
    '--violet-glow-soft': 'rgba(0, 149, 246, 0.06)',
    '--cyan': '#0095f6',
    '--cyan-light': '#55c4ff',
    '--cyan-glow': 'rgba(0, 149, 246, 0.12)',
    '--emerald': '#00a878',
    '--emerald-light': '#1ec28f',
    '--emerald-glow': 'rgba(0, 168, 120, 0.12)',
    '--rose': '#ed4956',
    '--rose-light': '#f56073',
    '--rose-glow': 'rgba(237, 73, 86, 0.12)',
    '--amber': '#f58529',
    '--text-primary': '#262626',
    '--text-secondary': '#525252',
    '--text-muted': '#8e8e8e',
    '--text-faint': '#c7c7c7',
    '--shadow-violet': '0 1px 2px rgba(0, 0, 0, 0.06)',
    '--shadow-card': '0 1px 2px rgba(0, 0, 0, 0.04)',
    '--shadow-glow': 'none',
    '--shadow-elevated': '0 8px 24px rgba(0, 0, 0, 0.08)',
  },
  dark: {
    '--background': '#000000',
    '--foreground': '#f5f5f5',
    '--card': '#121212',
    '--card-foreground': '#f5f5f5',
    '--primary': '#0095f6',
    '--primary-foreground': '#ffffff',
    '--secondary': '#1a1a1a',
    '--secondary-foreground': '#f5f5f5',
    '--muted': '#1a1a1a',
    '--muted-foreground': '#a8a8a8',
    '--accent': 'rgba(0, 149, 246, 0.14)',
    '--accent-foreground': '#4db5f9',
    '--destructive': '#ed4956',
    '--destructive-foreground': '#ffffff',
    '--border': 'rgba(255, 255, 255, 0.12)',
    '--input': 'rgba(255, 255, 255, 0.14)',
    '--ring': 'rgba(0, 149, 246, 0.5)',
    '--bg-base': '#000000',
    '--bg-surface': '#121212',
    '--bg-raised': '#1a1a1a',
    '--bg-overlay': '#262626',
    '--bg-glass': 'rgba(18, 18, 18, 0.94)',
    '--border-soft': 'rgba(255, 255, 255, 0.1)',
    '--border-muted': 'rgba(255, 255, 255, 0.06)',
    '--border-bright': 'rgba(0, 149, 246, 0.36)',
    '--violet': '#0095f6',
    '--violet-light': '#4db5f9',
    '--violet-bright': '#7ec9fb',
    '--violet-glow': 'rgba(0, 149, 246, 0.16)',
    '--violet-glow-soft': 'rgba(0, 149, 246, 0.08)',
    '--cyan': '#0095f6',
    '--cyan-light': '#55c4ff',
    '--cyan-glow': 'rgba(0, 149, 246, 0.14)',
    '--emerald': '#1ec28f',
    '--emerald-light': '#3dd4a5',
    '--emerald-glow': 'rgba(30, 194, 143, 0.14)',
    '--rose': '#ed4956',
    '--rose-light': '#f56073',
    '--rose-glow': 'rgba(237, 73, 86, 0.14)',
    '--amber': '#f58529',
    '--text-primary': '#f5f5f5',
    '--text-secondary': '#dbdbdb',
    '--text-muted': '#a8a8a8',
    '--text-faint': '#737373',
    '--shadow-violet': '0 1px 2px rgba(0, 0, 0, 0.5)',
    '--shadow-card': '0 1px 2px rgba(0, 0, 0, 0.45)',
    '--shadow-glow': 'none',
    '--shadow-elevated': '0 10px 28px rgba(0, 0, 0, 0.55)',
  },
};

interface ThemeContextValue {
  theme: Theme;
  setTheme: (theme: Theme) => void;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

const getInitialTheme = (): Theme => {
  if (typeof window === 'undefined') return 'light';
  const saved = window.localStorage.getItem('udharwale-theme');
  if (saved === 'dark' || saved === 'light') return saved;
  return 'light';
};

const applyTheme = (theme: Theme) => {
  if (typeof document === 'undefined') return;

  const root = document.documentElement;
  root.classList.remove(theme === 'dark' ? 'light' : 'dark');
  root.classList.add(theme);
  root.dataset.theme = theme;
  root.style.colorScheme = theme;
  Object.entries(THEME_TOKENS[theme]).forEach(([property, value]) => {
    root.style.setProperty(property, value);
  });
};

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<Theme>(getInitialTheme);

  const setTheme = useCallback((nextTheme: Theme) => {
    applyTheme(nextTheme);
    window.localStorage.setItem('udharwale-theme', nextTheme);
    setThemeState(nextTheme);
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState((current) => {
      const nextTheme = current === 'dark' ? 'light' : 'dark';
      applyTheme(nextTheme);
      window.localStorage.setItem('udharwale-theme', nextTheme);
      return nextTheme;
    });
  }, []);

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  const value = useMemo(
    () => ({
      theme,
      setTheme,
      toggleTheme,
    }),
    [theme, setTheme, toggleTheme]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme must be used within ThemeProvider');
  }
  return ctx;
}
