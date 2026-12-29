import type { CapacitorConfig } from '@capacitor/cli';

// The Android app: the same app as wonahealth.com, packed inside the app itself (built into `dist`).
// It opens full screen like any other app: no browser and no address bar.
const config: CapacitorConfig = {
  // Same id as the app already on Google Play, so phones get it as an update
  appId: 'com.kiecare',
  appName: 'WonaHealth',
  webDir: 'dist',
  android: {
    // the app is not drawn under the status bar or the navigation buttons
    adjustMarginsForEdgeToEdge: 'auto',
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 1000,
      backgroundColor: '#ffffff',
      showSpinner: false,
    },
  },
};

export default config;
