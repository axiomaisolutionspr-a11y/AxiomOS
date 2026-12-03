import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Demo público de Axira AutoParts 360 (página estática en public/autoparts-demo).
  async rewrites() {
    return [
      { source: "/autoparts-demo", destination: "/autoparts-demo/index.html" },
    ];
  },
};

export default nextConfig;
