import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The Playwright tests build into their own folder, so they can run while
  // `npm run dev` is running too.
  ...(process.env.NEXT_DIST_DIR ? { distDir: process.env.NEXT_DIST_DIR } : {}),
  // ...and with their own tsconfig, which Next edits instead of tsconfig.json.
  ...(process.env.NEXT_TSCONFIG_PATH ? { typescript: { tsconfigPath: process.env.NEXT_TSCONFIG_PATH } } : {}),
  // The PDF reports read their fonts from disk; ship them with those routes.
  outputFileTracingIncludes: {
    "/*/report": ["./src/lib/fonts/*.ttf"],
  },
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    serverActions: {
      // Bill photos from phones are often a few MB.
      bodySizeLimit: "6mb",
    },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
