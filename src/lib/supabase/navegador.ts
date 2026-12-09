import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { AVISO_SEM_CONFIG, configSupabase } from "./config";

/** Conexão com o Supabase usada pelas telas no navegador (com o login da própria pessoa). */
export function supabaseNoNavegador(): SupabaseClient {
  const config = configSupabase();
  if (!config) {
    throw new Error(AVISO_SEM_CONFIG);
  }
  return createBrowserClient(config.url, config.chavePublica);
}
