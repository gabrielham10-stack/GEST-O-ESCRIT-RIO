import type { SupabaseClient } from "@supabase/supabase-js";

export interface MinhasPermissoes {
  designar: boolean;
  prazo: boolean;
}

/**
 * Pergunta ao banco o que a pessoa logada pode fazer (a mesma função que as regras do banco usam).
 * Serve só para mostrar ou esconder campos; quem barra de verdade é o banco.
 * Na dúvida (erro), responde "não pode".
 */
export async function minhasPermissoes(supabase: SupabaseClient): Promise<MinhasPermissoes> {
  const [designar, prazo] = await Promise.all([
    supabase.rpc("permissao", { p: "designar" }),
    supabase.rpc("permissao", { p: "prazo" }),
  ]);
  return {
    designar: designar.error ? false : designar.data === true,
    prazo: prazo.error ? false : prazo.data === true,
  };
}
