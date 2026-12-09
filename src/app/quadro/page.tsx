import Link from "next/link";
import { formatarBR } from "@/lib/prazos/datas";
import { hojeEmFortaleza } from "@/lib/prazos/situacao";
import { supabaseNoServidor } from "@/lib/supabase/servidor";
import { montarLista, type TarefaDaLista } from "@/lib/tarefas/lista";
import { agruparPorEtapa } from "@/lib/tarefas/quadro";
import { Topo } from "../topo";

// Quadro: tarefas abertas em colunas por etapa (somente leitura).
// Para mudar a etapa, a pessoa abre a tarefa e usa "Andamento", que já registra na auditoria.
// Os dados são lidos com o login da própria pessoa: o banco (RLS) decide o que aparece.

const COLUNAS_TAREFA =
  "id, tipo, processo, cliente, etapa, status, responsavel, vencimento, vencimento_sugerido, prazo_conferido, ajuste_manual_motivo, fonte, djen_cancelada_em";

export default async function Quadro({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const soOsMeus = (await searchParams).meus === "1";
  const supabase = await supabaseNoServidor();
  const { data: login } = await supabase.auth.getClaims();
  const meuId = login?.claims.sub ?? null;

  const [tarefasR, pessoasR, feriadosR] = await Promise.all([
    supabase.from("tarefas").select(COLUNAS_TAREFA).eq("status", "aberta"),
    supabase.from("perfis").select("id, nome"),
    supabase.from("feriados").select("data"),
  ]);

  if (tarefasR.error || pessoasR.error || feriadosR.error) {
    return (
      <>
        <Topo atual="quadro" />
        <main className="conteudo">
          <p className="cartao erro">
            Não foi possível carregar o quadro. Recarregue a página. Se continuar, não confie nesta tela para prazos
            até ser resolvido.
          </p>
        </main>
      </>
    );
  }

  const pessoas: { id: string; nome: string }[] = pessoasR.data ?? [];
  const nomeDe = new Map(pessoas.map((p) => [p.id, p.nome]));
  const datasFeriado: { data: string }[] = feriadosR.data ?? [];
  const feriados = new Set(datasFeriado.map((f) => f.data));
  const tarefas: TarefaDaLista[] = tarefasR.data ?? [];
  const hoje = hojeEmFortaleza(new Date());
  const linhas = montarLista(
    tarefas,
    { status: "abertas", responsavel: soOsMeus && meuId ? meuId : "todos", busca: "" },
    hoje,
    feriados,
  );
  const colunas = agruparPorEtapa(linhas);

  return (
    <>
      <Topo atual="quadro" />
      <main className="conteudo largo">
        <div className="cabecalho-lista">
          <h1 className="titulo">Quadro</h1>
          <span className="mut">
            Hoje: {formatarBR(hoje)}
            <Link className="botao secundario link-botao" href={soOsMeus ? "/quadro" : "/quadro?meus=1"}>
              {soOsMeus ? "Ver de todos" : "Só os meus"}
            </Link>
          </span>
        </div>
        <p className="mut pequeno">
          {soOsMeus ? "Só as tarefas em que você é responsável. " : ""}
          Tarefas abertas por etapa, prazo mais próximo no alto. Para mudar a etapa, abra a tarefa.
        </p>

        <div className="quadro">
          {colunas.map((c) => (
            <section key={c.etapa} className="coluna">
              <h2 className="subtitulo">
                {c.etapa} <span className="mut pequeno">· {c.linhas.length}</span>
              </h2>
              {c.linhas.length === 0 && <p className="mut pequeno sem-margem">Nenhuma tarefa.</p>}
              {c.linhas.map(({ tarefa, prazo, conferido, situacao, aDefinir, cancelada }) => (
                <article key={tarefa.id} className={`cartao ficha nivel-${situacao.nivel}`}>
                  <Link href={`/tarefas/${tarefa.id}`}>{tarefa.processo || "(sem número)"}</Link>
                  <div>
                    {tarefa.tipo}
                    {tarefa.cliente && <> · {tarefa.cliente}</>}
                  </div>
                  <div>
                    {prazo ? (
                      <>
                        Prazo {formatarBR(prazo)} · <span className="situacao">{situacao.rotulo}</span>
                      </>
                    ) : (
                      aDefinir ? <span className="situacao">Prazo a definir</span> : <span className="mut">Sem prazo</span>
                    )}
                    {prazo && !conferido && <span className="sugestao inline"> conferir</span>}
                    {tarefa.ajuste_manual_motivo && <span className="sugestao inline"> ajustado à mão</span>}
                    {cancelada && <span className="marca-cancelada">publicação cancelada</span>}
                  </div>
                  <div className="mut">
                    {tarefa.responsavel ? (nomeDe.get(tarefa.responsavel) ?? "—") : "sem responsável"}
                  </div>
                </article>
              ))}
            </section>
          ))}
        </div>
      </main>
    </>
  );
}
