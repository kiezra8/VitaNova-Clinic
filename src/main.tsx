import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { LanguageProvider } from './lib/i18n';
import './index.css';
import { fetchHomeContent, getCachedHomeContent, HomeContent } from './lib/homeContent';

// Download the pictures the home page shows first while the splash screen is up,
// so the app opens with every picture already in place.
const preload = (url: string) =>
  new Promise<void>((resolve) => {
    const img = new Image();
    img.onload = img.onerror = () => resolve();
    img.src = url;
  });

const withTimeout = <T,>(p: Promise<T>, ms: number, fallback: T) =>
  Promise.race([p, new Promise<T>((r) => setTimeout(() => r(fallback), ms))]);

const firstImages = (c: HomeContent) => [c.slides[0]?.image, ...c.services.map((s) => s.image)].filter(Boolean) as string[];

const start = async () => {
  try {
    const content = await withTimeout(fetchHomeContent(), 2500, getCachedHomeContent());
    // Wait for the first carousel picture and the service cards (never longer than 6 s)
    await withTimeout(Promise.all(firstImages(content).map(preload)), 6000, [] as void[]);
    // The other carousel pictures load in the background
    content.slides.slice(1).forEach((s) => preload(s.image));
  } catch {
    /* open the app anyway */
  }

  ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
    <React.StrictMode>
      <LanguageProvider>
        <App />
      </LanguageProvider>
    </React.StrictMode>
  );

  const splash = document.getElementById('vn-splash');
  if (splash) {
    requestAnimationFrame(() => {
      splash.style.opacity = '0';
      setTimeout(() => splash.remove(), 350);
    });
  }
};

start();
