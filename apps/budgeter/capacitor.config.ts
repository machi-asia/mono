import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "asia.machi.budgeter",
  appName: "Machi Budgeter",
  webDir: "out",
  server: {
    androidScheme: "https",
  },
  plugins: {
    OtaKit: {
      appId: "budgeter-machi-asia",
      appReadyTimeout: 10000,
    },
  },
};

export default config;
