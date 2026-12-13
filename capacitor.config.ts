import type { CapacitorConfig } from '@capacitor/cli';

// Même app pour iPhone et Android : les fichiers web viennent de v4/ (copiés dans www/ par sync-www.sh).
const config: CapacitorConfig = {
  appId: 'com.zaidilab.app',
  appName: 'ZaidiLab',
  webDir: 'www',
  android: {
    // App des patients : pas de plugin de GPS en arrière-plan sur Android
    // (Google Play demande une justification et une vidéo pour la localisation en arrière-plan).
    includePlugins: []
  }
};

export default config;
