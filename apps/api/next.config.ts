import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  outputFileTracingRoot: path.join(__dirname, "..", ".."),
  transpilePackages: [
    "@mono/components",
    "@mono/auth",
    "@mono/rose",
    "@mono/database",
    "@mono/api-client",
    "@mono/app-config",
  ],
  serverExternalPackages: [
    "faster-whisper-ts",
    "koffi",
    "onnxruntime-node",
    "@huggingface/tokenizers",
    "ioredis",
  ],
  experimental: {
    turbopackFileSystemCacheForBuild: false,
    serverSourceMaps: false,
    optimizePackageImports: ["@mono/components", "@mono/rose", "lucide-react"],
  },
};

export default nextConfig;
