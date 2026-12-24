/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

declare const __ESMART_BUILD_INFO__: {
  appName: string;
  versionName: string;
  buildNumber: number;
  buildId: string;
  builtAt: string;
  githubRepo: string | null;
};
