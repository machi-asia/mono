import path from "node:path";
import type { NextConfig } from "next";

const isStaticExport =
  process.env.NODE_ENV === "production" ||
  process.env.STATIC_EXPORT === "true" ||
  process.env.CAPACITOR_BUILD === "true";

const nextConfig: NextConfig = {
  outputFileTracingRoot: path.join(__dirname, "..", ".."),
  experimental: {
    turbopackFileSystemCacheForBuild: false,
    serverSourceMaps: false,
    optimizePackageImports: ["@mono/components", "@mono/rose", "lucide-react"],
  },
  ...(isStaticExport ? { output: "export" } : {}),
  images: {
    ...(isStaticExport ? { unoptimized: true } : {}),
    remotePatterns: [
      {
        protocol: "https",
        hostname: "ailxxxnezfdgbtqxjoil.supabase.co",
      },
    ],
  },
  ...(!isStaticExport
    ? {
        async rewrites() {
          return [
            {
              source: "/models/girl",
              destination: "/models/girl/index.html",
            },
            {
              source: "/models/girl/",
              destination: "/models/girl/index.html",
            },
            {
              source: "/api/:path*",
              destination: "http://localhost:3005/api/:path*",
            },
          ];
        },
      }
    : {}),
};

export default nextConfig;
