import type { NextConfig } from "next";

const nextConfig: NextConfig = {};

export default nextConfig;

// Make Cloudflare bindings available to the regular `next dev` server.
if (process.env.NODE_ENV === "development") {
  void import("@opennextjs/cloudflare").then(({ initOpenNextCloudflareForDev }) => {
    void initOpenNextCloudflareForDev();
  });
}
