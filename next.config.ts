import type { NextConfig } from "next";

/** Read with process.cwd() inside the commercial-invoice renderer. NFT does not always follow that. */
const commercialInvoiceFiles = [
  "./src/features/logistics/commercial-invoice/fonts/**/*",
  "./src/features/logistics/commercial-invoice/assets/**/*",
  "./public/brand/jordan-wordmark.png",
];

const nextConfig: NextConfig = {
  allowedDevOrigins: ["127.0.0.1"],
  devIndicators: false,
  serverExternalPackages: ["unpdf", "sharp"],
  cacheComponents: true,
  partialPrefetching: true,
  outputFileTracingIncludes: {
    "/api/logistics/commercial-invoices/**": commercialInvoiceFiles,
  },
  experimental: {
    serverActions: {
      bodySizeLimit: "12mb",
    },
    proxyClientMaxBodySize: "12mb",
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [{ key: "X-Content-Type-Options", value: "nosniff" }],
      },
    ];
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
