import type { Metadata } from "next";
import { WatermarkWorkspace } from "@/components/WatermarkWorkspace";

export const metadata: Metadata = {
  title: "Add Watermark to Photos",
  description:
    "Pick your watermark from the Media Library, drop one or many photos, choose a preset pattern, adjust size and opacity, and download privately from your device.",
};

export default function HomePage() {
  return <WatermarkWorkspace />;
}
