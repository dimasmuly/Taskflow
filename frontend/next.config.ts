import type { NextConfig } from "next";

// The browser only ever talks to this Next.js origin. Requests to /api/* are
// proxied to the NestJS API, so the auth cookie is first-party and no CORS
// round trips are needed.
const API_URL = process.env.API_URL ?? "http://localhost:4000";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${API_URL}/api/:path*` }];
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
