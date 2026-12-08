import { create } from "zustand";
import { User } from "@/types/api";

type ThemeMode = "dark" | "light";

interface AppState {
  token: string | null;
  user: User | null;
  theme: ThemeMode;
  pendingRepoUrl: string;
  setAuth: (token: string, user: User) => void;
  setUser: (user: User) => void;
  clearAuth: () => void;
  toggleTheme: () => void;
  setTheme: (theme: ThemeMode) => void;
  setPendingRepoUrl: (url: string) => void;
}

const TOKEN_KEY = "repopilot_token";
const USER_KEY = "repopilot_user";
const THEME_KEY = "repopilot_theme";

function loadInitialTheme(): ThemeMode {
  if (typeof window === "undefined") return "dark";
  const stored = localStorage.getItem(THEME_KEY);
  const mode: ThemeMode = stored === "light" ? "light" : "dark";
  document.documentElement.classList.toggle("dark", mode === "dark");
  document.documentElement.classList.toggle("light", mode === "light");
  return mode;
}

function loadInitialUser(): User | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? (JSON.parse(raw) as User) : null;
  } catch {
    return null;
  }
}

export const useAppStore = create<AppState>((set) => ({
  token: typeof window !== "undefined" ? localStorage.getItem(TOKEN_KEY) : null,
  user: loadInitialUser(),
  theme: loadInitialTheme(),
  pendingRepoUrl: "",
  setAuth: (token, user) => {
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, JSON.stringify(user));
    set({ token, user });
  },
  setUser: (user) => {
    localStorage.setItem(USER_KEY, JSON.stringify(user));
    set({ user });
  },
  clearAuth: () => {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    set({ token: null, user: null });
  },
  toggleTheme: () =>
    set((state) => {
      const next: ThemeMode = state.theme === "dark" ? "light" : "dark";
      localStorage.setItem(THEME_KEY, next);
      document.documentElement.classList.toggle("dark", next === "dark");
      document.documentElement.classList.toggle("light", next === "light");
      return { theme: next };
    }),
  setTheme: (theme) => {
    localStorage.setItem(THEME_KEY, theme);
    document.documentElement.classList.toggle("dark", theme === "dark");
    document.documentElement.classList.toggle("light", theme === "light");
    set({ theme });
  },
  setPendingRepoUrl: (pendingRepoUrl) => set({ pendingRepoUrl }),
}));
