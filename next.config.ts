import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["mongoose"],
  experimental: {
    optimizePackageImports: ["lucide-react", "recharts", "@tanstack/react-query"],
    staleTimes: {
      dynamic: 30,
      static: 180,
    },
  },
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
