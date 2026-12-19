export type ThemeMode = "light" | "dark";

export interface ThemePalette {
  mode: ThemeMode;
  pageBg: string;
  surface: string;
  surfaceAlt: string;
  surfaceHover: string;
  border: string;
  text: string;
  textMuted: string;
  textSubtle: string;
  accent: string;
  accentSoft: string;
  pillBg: string;
  pillActiveBg: string;
  pillActiveText: string;
  overlayBg: string;
  shadow: string;
}

export const THEMES: Record<ThemeMode, ThemePalette> = {
  dark: {
    mode: "dark",
    pageBg: "#0F172A",
    surface: "#1E293B",
    surfaceAlt: "#0F172A",
    surfaceHover: "#273549",
    border: "#334155",
    text: "#F8FAFC",
    textMuted: "#94A3B8",
    textSubtle: "#64748B",
    accent: "#2563EB",
    accentSoft: "rgba(37, 99, 235, 0.2)",
    pillBg: "#1E293B",
    pillActiveBg: "#2563EB",
    pillActiveText: "#FFFFFF",
    overlayBg: "rgba(2, 6, 23, 0.78)",
    shadow: "0 12px 28px rgba(0, 0, 0, 0.32)",
  },
  light: {
    mode: "light",
    pageBg: "#F8FAFC",
    surface: "#FFFFFF",
    surfaceAlt: "#F1F5F9",
    surfaceHover: "#E2E8F0",
    border: "#E2E8F0",
    text: "#0F172A",
    textMuted: "#475569",
    textSubtle: "#94A3B8",
    accent: "#2563EB",
    accentSoft: "rgba(37, 99, 235, 0.12)",
    pillBg: "#FFFFFF",
    pillActiveBg: "#E2E8F0",
    pillActiveText: "#0F172A",
    overlayBg: "rgba(15, 23, 42, 0.55)",
    shadow: "0 10px 24px rgba(15, 23, 42, 0.10)",
  },
};
