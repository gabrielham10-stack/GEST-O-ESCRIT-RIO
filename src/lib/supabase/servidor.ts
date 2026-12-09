import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { AVISO_SEM_CONFIG, configSupabase } from "./config";

/**
 * Conexão com o Supabase usada pelas páginas no servidor, com o login da pessoa que pediu a página
 * (lido dos cookies). Usa só a chave pública: o banco aplica as permissões (RLS) dessa pessoa.
 */
export async function supabaseNoServidor(): Promise<SupabaseClient> {
  const config = configSupabase();
  if (!config) {
    throw new Error(AVISO_SEM_CONFIG);
  }
  const loja = await cookies();
  return createServerClient(config.url, config.chavePublica, {
    cookies: {
      getAll() {
        return loja.getAll();
      },
      setAll(novos) {
        try {
          for (const { name, value, options } of novos) {
            loja.set(name, value, options);
          }
        } catch {
          // Páginas não podem gravar cookies; quem renova o login é o src/proxy.ts.
        }
      },
    },
  });
}
