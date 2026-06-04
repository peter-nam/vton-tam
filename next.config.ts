import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    serverActions: {
      // Photo/garment uploads run through Server Actions; default body cap is 1 MB.
      // Covers the 10 MB model-photo + 5 MB garment limits with multipart headroom.
      bodySizeLimit: "12mb",
    },
  },
};

export default nextConfig;
