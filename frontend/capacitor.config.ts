import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.campuscrush.app',
  appName: 'Campus Crush',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
};

export default config;
