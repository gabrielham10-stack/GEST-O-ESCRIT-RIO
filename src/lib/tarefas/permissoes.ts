import type { SupabaseClient } from "@supabase/supabase-js";
import type { PermissoesCompletas } from "./edicao";

export type MinhasPermissoes = PermissoesCompletas;

/**
 * Pergunta ao banco o que a pessoa logada pode fazer (a mesma função que as regras do banco usam).
 * Serve só para mostrar ou esconder campos e botões; quem barra de verdade é o banco.
 * Na dúvida (erro), responde "não pode".
 */
export async function minhasPermissoes(supabase: SupabaseClient): Promise<MinhasPermissoes> {
  const pergunta = async (p: keyof PermissoesCompletas) => {
    const r = await supabase.rpc("permissao", { p });
    return !r.error && r.data === true;
  };
  const [finalizar, excluir, prazo, designar] = await Promise.all([
    pergunta("finalizar"),
    pergunta("excluir"),
    pergunta("prazo"),
    pergunta("designar"),
  ]);
  return { finalizar, excluir, prazo, designar };
}
