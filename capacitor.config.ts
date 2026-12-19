import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'app.misfinanzas.personal',
  appName: 'MisFinanzas',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
};

export default config;
