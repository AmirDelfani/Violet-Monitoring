import type { NextConfig } from "next";

// Baseline hardening headers applied to every response — so they protect the
// plain-HTTP Docker deploy too (the Caddy HTTPS overlay adds HSTS on top).
// Deliberately NOT a script CSP: the app ships an inline no-flash theme script,
// which a strict script-src would block without a nonce/hash. `frame-ancestors`
// is the clickjacking half of CSP and is safe to set here.
const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
];

const nextConfig: NextConfig = {
  // Emit a self-contained server bundle for small production / Docker images.
  output: "standalone",
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
