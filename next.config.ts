import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  output: "standalone",
  cacheComponents: true,
  partialPrefetching: true,
  // Blink clients look for /actions.json at the site root.
  async rewrites() {
    return [{ source: "/actions.json", destination: "/api/actions-json" }];
  },
  turbopack: {
    // @anchor-lang/core's browser build mentions fs/path for a Node-only helper we never call.
    resolveAlias: { fs: { browser: "./src/lib/empty.cjs" }, path: { browser: "./src/lib/empty.cjs" }, os: { browser: "./src/lib/empty.cjs" } },
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
