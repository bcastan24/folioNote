import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.folionote.app",
  appName: "FolioNote",
  webDir: "out",
  server: {
    iosScheme: "https",
  },
  ios: {
    contentInset: "always",
  },
};

export default config;
