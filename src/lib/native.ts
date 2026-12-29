import { Capacitor } from '@capacitor/core';

/** True inside the WonaHealth Android app (the screens are packed in the app, not loaded from the website). */
export const isNativeApp = Capacitor.isNativePlatform();

/** The website, which still serves the app's online helpers (/api/turn for calls, the privacy page). */
export const SITE_ORIGIN = 'https://wonahealth.com';

/** Address to send people back to from emails (password reset and the like). */
export const appOrigin = () => (isNativeApp ? SITE_ORIGIN : window.location.origin);

/**
 * Inside the app, pages come from the phone itself, so "/api/..." would point at the phone.
 * Send those requests to wonahealth.com instead. Nothing changes on the website.
 */
export function routeApiToSite() {
  if (!isNativeApp) return;
  const original = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    if (typeof input === 'string' && input.startsWith('/api/')) input = SITE_ORIGIN + input;
    else if (input instanceof URL && input.origin === window.location.origin && input.pathname.startsWith('/api/'))
      input = SITE_ORIGIN + input.pathname + input.search;
    return original(input as RequestInfo, init);
  };
}
