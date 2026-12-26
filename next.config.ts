import type { NextConfig } from "next";

const IMMUTABLE_CACHE = "public, max-age=31536000, immutable";

const nextConfig: NextConfig = {
  output: "standalone",
  compress: true,
  serverExternalPackages: ["@resvg/resvg-js"],
  outputFileTracingExcludes: {
    "*": [
      "./Ad_bible/**",
      "./Ad_bible*/**",
      "./TYPE OF ADS SAMPLE/**",
      "./TYPE OF ADS SAMPLE*/**",
      "./data/**",
    ],
  },
  async headers() {
    return [
      {
        source: "/templates/:path*",
        headers: [{ key: "Cache-Control", value: IMMUTABLE_CACHE }],
      },
      {
        source: "/_next/static/:path*",
        headers: [{ key: "Cache-Control", value: IMMUTABLE_CACHE }],
      },
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
    ];
  },
};

export default nextConfig;
