/** @type {import('next').NextConfig} */
const nextConfig = {
  // Static export: the server (apps/server) serves these files on the same origin as its API.
  output: "export",
  trailingSlash: false,
  images: { unoptimized: true },
  // In `next dev`, forward API calls to the server running on :3000.
  async rewrites() {
    return process.env.NODE_ENV === "development"
      ? [{ source: "/api/:path*", destination: "http://localhost:3000/api/:path*" }]
      : [];
  },
  webpack: (config) => {
    // Optional peer deps of WalletConnect/MetaMask SDK that we don't use in the browser.
    config.externals.push("pino-pretty", "lokijs", "encoding");
    config.resolve.fallback = { ...config.resolve.fallback, "@react-native-async-storage/async-storage": false };
    // wagmi/connectors re-exports the Base Account connector, whose Coinbase SDK imports optional
    // x402 packages. We don't use that connector, so resolve them to empty modules.
    for (const mod of ["@x402/core/client", "@x402/evm", "@x402/evm/exact/client", "@x402/evm/upto/client", "@x402/svm/exact/client"]) {
      config.resolve.alias[mod] = false;
    }
    return config;
  },
};

export default nextConfig;
