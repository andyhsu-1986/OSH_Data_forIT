"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";

/**
 * 深色／淺色主題。
 *
 * 主題是使用者偏好，記在瀏覽器 localStorage 中；未選擇時預設為淺色工作台，
 * 適合廠區同仁長時間填報與查表。使用者隨時可由右上角切換為深色模式。
 */

export type ThemeMode = "dark" | "light";

const STORAGE_KEY = "osh-theme";
const DARK_CLASS = "theme-command";
const DEFAULT_THEME: ThemeMode = "light";

/**
 * 在首屏繪製之前同步套用使用者上次選擇的主題，避免畫面先閃預設色再切換。
 */
export const THEME_INIT_SCRIPT = `
(function () {
  try {
    var t = localStorage.getItem('${STORAGE_KEY}');
    if (t === 'dark') document.documentElement.classList.add('${DARK_CLASS}');
  } catch (e) {}
})();
`;

interface ThemeContextValue {
  theme: ThemeMode;
  setTheme: (mode: ThemeMode) => void;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: DEFAULT_THEME,
  setTheme: () => {},
  toggleTheme: () => {},
});

function applyTheme(mode: ThemeMode) {
  if (typeof document === "undefined") return;
  document.documentElement.classList.toggle(DARK_CLASS, mode === "dark");
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<ThemeMode>(DEFAULT_THEME);

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(STORAGE_KEY);
      const resolved: ThemeMode = stored === "dark" ? "dark" : "light";
      setThemeState(resolved);
      applyTheme(resolved);
    } catch {
      applyTheme(DEFAULT_THEME);
    }
  }, []);

  const setTheme = useCallback((mode: ThemeMode) => {
    setThemeState(mode);
    applyTheme(mode);
    try {
      window.localStorage.setItem(STORAGE_KEY, mode);
    } catch {
      // 瀏覽器停用儲存空間時僅套用於本次瀏覽
    }
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme(theme === "dark" ? "light" : "dark");
  }, [theme, setTheme]);

  return (
    <ThemeContext.Provider value={{ theme, setTheme, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
