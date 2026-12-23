import type { NextConfig } from "next";

// Em desenvolvimento o painel de pré-visualização encaminha o app por um proxy,
// que troca o x-forwarded-host. Em produção (ex.: Vercel) os dois batem.
const devOrigins =
  process.env.NODE_ENV === "development"
    ? ["*.freebuff.site", "*.agent37.app", "localhost:3001", "127.0.0.1:3001"]
    : [];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // unpdf (PDF.js) roda no servidor sem ser empacotado pelo Next.
  serverExternalPackages: ["unpdf"],
  ...(devOrigins.length > 0
    ? {
        allowedDevOrigins: devOrigins,
        experimental: {
          serverActions: {
            allowedOrigins: devOrigins,
          },
        },
      }
    : {}),
};

export default nextConfig;
