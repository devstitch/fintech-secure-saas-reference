import type { NextConfig } from "next";

/**
 * `output: "standalone"` is required for the Docker image (`node server.js`).
 * On Windows it intermittently fails during file tracing / pages-manifest moves
 * (ENOENT on `*.nft.json`, `pages-manifest.json`, `export/500.html`).
 * Enable only when STANDALONE_OUTPUT=1 (Dockerfile + CI).
 */
const nextConfig: NextConfig = {
  ...(process.env.STANDALONE_OUTPUT === "1" ? { output: "standalone" as const } : {}),
  poweredByHeader: false,
  productionBrowserSourceMaps: false,
  reactStrictMode: true,
  compiler: {
    // H14 — strip console.* from production client/server bundles.
    removeConsole: process.env.NODE_ENV === "production",
  },
};

export default nextConfig;
