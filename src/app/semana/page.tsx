import Link from "next/link";
import { diaDaSemana, formatarBR } from "@/lib/prazos/datas";
import { hojeEmFortaleza } from "@/lib/prazos/situacao";
import { supabaseNoServidor } from "@/lib/supabase/servidor";
import { montarLista, type TarefaDaLista } from "@/lib/tarefas/lista";
import { DIAS_DA_SEMANA_VISTA, agruparPorDia } from "@/lib/tarefas/semana";
import { Topo } from "../topo";

// Prazos da semana: prazo a definir (DJEN) + vencidos + cada dia de hoje até hoje + 6 (somente leitura).
// Os dados são lidos com o login da própria pessoa: o banco (RLS) decide o que aparece.

const COLUNAS_TAREFA =
  "id, tipo, processo, cliente, etapa, status, responsavel, vencimento, vencimento_sugerido, prazo_conferido, ajuste_manual_motivo, fonte, djen_cancelada_em";
const DIAS_SEMANA = ["Domingo", "Segunda-feira", "Terça-feira", "Quarta-feira", "Quinta-feira", "Sexta-feira", "Sábado"];

export default async function PrazosDaSemana({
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
        <Topo atual="semana" />
        <main className="conteudo">
          <p className="cartao erro">
            Não foi possível carregar os prazos. Recarregue a página. Se continuar, não confie nesta tela para prazos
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
  const grupos = agruparPorDia(linhas, hoje);
  const total = grupos.reduce((n, g) => n + g.linhas.length, 0);

  return (
    <>
      <Topo atual="semana" />
      <main className="conteudo largo">
        <div className="cabecalho-lista">
          <h1 className="titulo">Prazos da semana</h1>
          <span className="mut">
            Hoje: {formatarBR(hoje)}
            <Link className="botao secundario link-botao" href={soOsMeus ? "/semana" : "/semana?meus=1"}>
              {soOsMeus ? "Ver de todos" : "Só os meus"}
            </Link>
          </span>
        </div>
        <p className="mut pequeno">
          {soOsMeus ? "Só as tarefas em que você é responsável. " : ""}
          Tarefas abertas vencidas e com prazo nos próximos {DIAS_DA_SEMANA_VISTA} dias (corridos, contando hoje).
          Total: {total}.
        </p>

        {grupos.map((g) => {
          const aDefinir = g.chave === "a-definir";
          // "vencidos" vale para os dois grupos especiais (sem data): mesma aparência vermelha.
          const vencidos = g.chave === "vencidos" || aDefinir;
          if (vencidos && g.linhas.length === 0) return null;
          const titulo = aDefinir
            ? "Prazo a definir (DJEN — abra e informe os dias)"
            : vencidos
            ? "Vencidos"
            : g.data === hoje
              ? `Hoje — ${formatarBR(g.data!)}`
              : `${DIAS_SEMANA[diaDaSemana(g.data!)]} — ${formatarBR(g.data!)}`;
          const fimDeSemana = !vencidos && [0, 6].includes(diaDaSemana(g.data!));
          const feriado = !vencidos && feriados.has(g.data!);
          return (
            <section key={g.chave} className={`cartao dia ${vencidos ? "nivel-vencido" : g.data === hoje ? "nivel-hoje" : ""}`}>
              <h2 className="subtitulo">
                {titulo}
                {fimDeSemana && <span className="mut pequeno"> (fim de semana)</span>}
                {feriado && <span className="mut pequeno"> (feriado)</span>}
                <span className="mut pequeno"> · {g.linhas.length === 1 ? "1 tarefa" : `${g.linhas.length} tarefas`}</span>
              </h2>
              {g.linhas.length === 0 ? (
                <p className="mut pequeno sem-margem">Nenhum prazo.</p>
              ) : (
                <ul className="itens">
                  {g.linhas.map(({ tarefa, prazo, conferido, situacao, cancelada }) => (
                    <li key={tarefa.id}>
                      {vencidos && prazo && <strong className="situacao">{formatarBR(prazo)} · </strong>}
                      <Link href={`/tarefas/${tarefa.id}`}>{tarefa.processo || "(sem número)"}</Link>
                      {" · "}
                      {tarefa.tipo}
                      {tarefa.cliente && <> · {tarefa.cliente}</>}
                      {" · "}
                      <span className="mut">{tarefa.etapa}</span>
                      {" · "}
                      {tarefa.responsavel ? (nomeDe.get(tarefa.responsavel) ?? "—") : <span className="mut">sem responsável</span>}
                      {!vencidos && <span className="mut"> · {situacao.rotulo}</span>}
                      {!conferido && !aDefinir && <span className="sugestao inline"> conferir</span>}
                      {tarefa.ajuste_manual_motivo && <span className="sugestao inline"> ajustado à mão</span>}
                      {cancelada && <span className="marca-cancelada">publicação cancelada</span>}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          );
        })}
      </main>
    </>
  );
}
