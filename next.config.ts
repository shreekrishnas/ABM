import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // One id per deployment: a tab still running the previous release reloads itself on its next
  // click instead of failing quietly (buttons that "do nothing" until a manual refresh).
  deploymentId: process.env.VERCEL_DEPLOYMENT_ID || undefined,
  // The same id in the page's code and on the server (a new one for every build), so an open tab can
  // see that a new release is live, count down, keep what was typed and reload (src/lib/release.ts).
  env: { ABM_RELEASE: process.env.VERCEL_DEPLOYMENT_ID || `build-${Date.now().toString(36)}` },
  serverExternalPackages: ["@prisma/client"],
  // The assistant was renamed from JARVIS to Vega; keep old links working.
  async redirects() {
    return [{ source: "/jarvis", destination: "/vega", permanent: true }];
  },
};

export default nextConfig;
