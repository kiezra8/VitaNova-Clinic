import { useCallback, useState } from 'react';

// Light / dark app theme, chosen in More → Dark mode and remembered on this device.
// The dark colours themselves live in index.css (html.dark …).

export type Theme = 'light' | 'dark';
const KEY = 'vitanova_theme';

export const getTheme = (): Theme => {
  try {
    return localStorage.getItem(KEY) === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
};

export const applyTheme = (theme: Theme) => {
  document.documentElement.classList.toggle('dark', theme === 'dark');
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#0f172a' : '#FFFFFF');
};

export const useTheme = () => {
  const [theme, setThemeState] = useState<Theme>(getTheme);
  const setTheme = useCallback((next: Theme) => {
    setThemeState(next);
    try {
      localStorage.setItem(KEY, next);
    } catch {
      /* ignore */
    }
    applyTheme(next);
  }, []);
  return { theme, setTheme };
};
