import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { LanguageProvider } from './lib/i18n';
import './index.css';
import { getCachedHomeContent } from './lib/homeContent';
import { routeApiToSite } from './lib/native';

routeApiToSite();

// Open the app straight away. The home page refreshes its own content in the
// background, so nothing here waits on the network.
const preload = (url: string) =>
  new Promise<void>((resolve) => {
    const img = new Image();
    img.onload = img.onerror = () => resolve();
    img.src = url;
  });

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <LanguageProvider>
      <App />
    </LanguageProvider>
  </React.StrictMode>
);

const hideSplash = () => {
  const splash = document.getElementById('vn-splash');
  if (!splash) return;
  splash.style.opacity = '0';
  setTimeout(() => splash.remove(), 300);
};

// Keep the splash up only briefly, so the first carousel picture can appear with the page
// (it is usually already cached). Never longer than 1.2 s.
const first = (() => {
  try {
    return getCachedHomeContent().slides[0]?.image;
  } catch {
    return undefined;
  }
})();
Promise.race([first ? preload(first) : Promise.resolve(), new Promise((r) => setTimeout(r, 1200))]).then(() =>
  requestAnimationFrame(hideSplash)
);

// Warm up the other home pictures once the app is showing
setTimeout(() => {
  try {
    const c = getCachedHomeContent();
    [...c.slides.slice(1).map((s) => s.image), ...c.services.map((s) => s.image)].filter(Boolean).forEach((u) => preload(u as string));
  } catch {
    /* ignore */
  }
}, 1500);
