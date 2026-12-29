import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async redirects() {
    return [
      // Ranija "akcije" verzija je zamijenjena prodajnim kolekcijama — stari
      // linkovi (npr. iz već objavljenih reklama) vode na isti slug.
      { source: "/akcija/:path*", destination: "/kolekcije/:path*", permanent: false },
      { source: "/admin/akcije", destination: "/admin/kolekcije", permanent: false },
    ];
  },
};

export default nextConfig;
