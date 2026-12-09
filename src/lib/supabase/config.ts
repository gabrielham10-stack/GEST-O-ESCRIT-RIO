// Endereço e chave PÚBLICA (anon) do Supabase, lidos do .env.local.
// A chave service_role nunca é lida aqui: ela não pode chegar ao navegador.

export interface ConfigSupabase {
  url: string;
  chavePublica: string;
}

/** Devolve a configuração, ou `null` se o .env.local não foi preenchido. */
export function configSupabase(): ConfigSupabase | null {
  // Precisam ser escritas por extenso para o Next.js embutir os valores no navegador.
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const chavePublica = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !chavePublica) {
    return null;
  }
  return { url, chavePublica };
}

export const AVISO_SEM_CONFIG =
  "O sistema não está configurado: preencha NEXT_PUBLIC_SUPABASE_URL e NEXT_PUBLIC_SUPABASE_ANON_KEY no arquivo .env.local.";
