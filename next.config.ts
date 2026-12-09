import type { NextConfig } from "next";

// Proteções do site enviadas ao navegador em todas as páginas (Fase 5).
//   * Nenhum outro site pode abrir o sistema "por dentro" (moldura/iframe): evita golpes de clique.
//   * O navegador só conversa com o próprio sistema e com o Supabase do escritório.
//   * Sempre HTTPS; o endereço de origem não vaza para sites externos.

const emProducao = process.env.NODE_ENV === "production";
const supabase = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";

const politica = [
  "default-src 'self'",
  // O Next.js coloca pequenos scripts na própria página; em desenvolvimento ele também precisa de eval.
  `script-src 'self' 'unsafe-inline'${emProducao ? "" : " 'unsafe-eval'"}`,
  "style-src 'self' 'unsafe-inline'",
  // data: é o QR code do MFA, gerado pelo Supabase.
  "img-src 'self' data: blob:",
  "font-src 'self'",
  `connect-src 'self' ${supabase}`.trim(),
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");

const cabecalhos = [
  { key: "Content-Security-Policy", value: politica },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  ...(emProducao ? [{ key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" }] : []),
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: cabecalhos }];
  },
};

export default nextConfig;
