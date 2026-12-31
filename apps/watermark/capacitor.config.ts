import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "asia.machi.watermark",
  appName: "Machi Watermark",
  webDir: "out",
  server: {
    androidScheme: "https",
  },
  plugins: {
    OtaKit: {
      appId: "watermark-machi-asia",
      appReadyTimeout: 10000,
    },
  },
};

export default config;
