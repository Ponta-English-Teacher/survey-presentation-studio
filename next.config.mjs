/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    // Prevent the server webpack from creating a pdfjs-dist chunk alongside
    // the client webpack's chunk. Without this, the two compilations generate
    // conflicting chunk IDs and the client-side chunk URL resolves to
    // /_next/undefined at runtime. Marking it external keeps server bundling
    // out of pdfjs-dist entirely.
    serverComponentsExternalPackages: ["pdfjs-dist"],
  },
  webpack: (config) => {
    // pdfjs-dist optionally requires @napi-rs/canvas (a native Node.js addon).
    // Alias it to false so webpack emits an empty module instead of bundling
    // the native binary for the browser.
    config.resolve.alias["@napi-rs/canvas"] = false;
    return config;
  },
};

export default nextConfig;
