import Link from "next/link";
import { supabaseNoServidor } from "@/lib/supabase/servidor";
import { minhasPermissoes } from "@/lib/tarefas/permissoes";
import { BotaoSair } from "../../botao-sair";
import { FormularioNovaTarefa } from "./formulario";

// Tela "Nova tarefa". Os campos que a pessoa não pode usar nem aparecem; o banco barra de qualquer jeito.
export default async function NovaTarefa() {
  const supabase = await supabaseNoServidor();
  const [pode, pessoasR] = await Promise.all([
    minhasPermissoes(supabase),
    supabase.from("perfis").select("id, nome").eq("ativo", true).order("nome"),
  ]);
  const pessoas: { id: string; nome: string }[] = pessoasR.data ?? [];

  return (
    <>
      <div className="topo">
        Painel de Prazos
        <BotaoSair />
      </div>
      <main className="conteudo">
        <p className="pequeno">
          <Link href="/">← Voltar para a lista</Link>
        </p>
        <h1 className="titulo">Nova tarefa</h1>
        <FormularioNovaTarefa pode={pode} pessoas={pessoas} />
      </main>
    </>
  );
}
