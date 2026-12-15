import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { ThemePreference } from '@shared/types';

interface ThemeState {
  theme: ThemePreference;
  reduceMotion: boolean;
  /** True when the resolved theme is dark (also tracks the OS setting in "system" mode). */
  isDark: boolean;
  setTheme: (theme: ThemePreference) => void;
  toggle: () => void;
  setReduceMotion: (value: boolean) => void;
}

const media = window.matchMedia('(prefers-color-scheme: dark)');

function apply(theme: ThemePreference, reduceMotion: boolean): boolean {
  const isDark = theme === 'dark' || (theme === 'system' && media.matches);
  document.documentElement.classList.toggle('dark', isDark);
  document.documentElement.classList.toggle('reduce-motion', reduceMotion);
  const tags = document.querySelectorAll('meta[name="theme-color"]');
  tags.forEach((tag) => tag.setAttribute('content', isDark ? '#0a0a0a' : '#ffffff'));
  return isDark;
}

export const useTheme = create<ThemeState>()(
  persist(
    (set, get) => ({
      theme: 'system',
      reduceMotion: false,
      isDark: media.matches,
      setTheme: (theme) => set({ theme, isDark: apply(theme, get().reduceMotion) }),
      toggle: () => {
        const next = get().isDark ? 'light' : 'dark';
        set({ theme: next, isDark: apply(next, get().reduceMotion) });
      },
      setReduceMotion: (reduceMotion) => set({ reduceMotion, isDark: apply(get().theme, reduceMotion) }),
    }),
    {
      name: 'qnsolv.theme',
      partialize: (state) => ({ theme: state.theme, reduceMotion: state.reduceMotion }),
      onRehydrateStorage: () => (state) => {
        if (state) apply(state.theme, state.reduceMotion);
      },
    },
  ),
);

media.addEventListener('change', () => {
  const state = useTheme.getState();
  useTheme.setState({ isDark: apply(state.theme, state.reduceMotion) });
});
