import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // One id per deployment: a tab still running the previous release reloads itself on its next
  // click instead of failing quietly (buttons that "do nothing" until a manual refresh).
  deploymentId: process.env.VERCEL_DEPLOYMENT_ID || undefined,
  serverExternalPackages: ["@prisma/client"],
  // The assistant was renamed from JARVIS to Vega; keep old links working.
  async redirects() {
    return [{ source: "/jarvis", destination: "/vega", permanent: true }];
  },
};

export default nextConfig;
