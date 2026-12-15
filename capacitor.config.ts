import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.wahyu.finansial',
  appName: 'Wahyu Finansial',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
};

export default config;
