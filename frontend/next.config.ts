import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  images: {
    remotePatterns: [
      { protocol: "http", hostname: "localhost" },
      { protocol: "http", hostname: "127.0.0.1" },
    ],
  },
  async redirects() {
    return [
      // Legacy URL: password login was removed for non-admins; send users to face sign-in.
      { source: "/login", destination: "/face-login", permanent: true },
    ];
  },
  async rewrites() {
    const backend =
      process.env.NEXT_PUBLIC_API_URL ?? "http://127.0.0.1:8000";
    return [
      {
        source: "/api/backend/:path*",
        // Ensure Django slash-appended routes don't 308 redirect POSTs.
        destination: `${backend}/api/v1/:path*/`,
      },
      {
        source: "/media/:path*",
        destination: `${backend}/media/:path*/`,
      },
    ];
  },
};

export default nextConfig;
