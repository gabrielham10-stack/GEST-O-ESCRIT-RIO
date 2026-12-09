import Link from "next/link";
import { formatarBR } from "@/lib/prazos/datas";
import { hojeEmFortaleza } from "@/lib/prazos/situacao";
import { supabaseNoServidor } from "@/lib/supabase/servidor";
import { lerFiltros, montarLista, type TarefaDaLista } from "@/lib/tarefas/lista";
import { Topo } from "./topo";

// Lista de tarefas (somente leitura nesta etapa).
// Os dados são lidos com o login da própria pessoa: o banco (RLS) decide o que ela pode ver.

interface Pessoa {
  id: string;
  nome: string;
}

const COLUNAS_TAREFA =
  "id, tipo, processo, cliente, etapa, status, responsavel, vencimento, vencimento_sugerido, prazo_conferido, ajuste_manual_motivo, fonte, djen_cancelada_em";

function Aviso({ titulo, texto }: { titulo: string; texto: string }) {
  return (
    <>
      <Topo atual="tarefas" />
      <main className="conteudo">
        <div className="cartao">
          <h1 className="titulo">{titulo}</h1>
          <p className="mut" style={{ marginBottom: 0 }}>{texto}</p>
        </div>
      </main>
    </>
  );
}

export default async function ListaDeTarefas({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const parametros = await searchParams;
  const filtros = lerFiltros(parametros);
  const supabase = await supabaseNoServidor();

  const { data: login } = await supabase.auth.getClaims();
  const meuId = login?.claims.sub ?? null;

  const [tarefasR, pessoasR, feriadosR] = await Promise.all([
    supabase.from("tarefas").select(COLUNAS_TAREFA),
    supabase.from("perfis").select("id, nome").order("nome"),
    supabase.from("feriados").select("data"),
  ]);

  // Erro técnico: mostra mensagem genérica (sem dados de clientes) em vez de uma lista incompleta.
  if (tarefasR.error || pessoasR.error || feriadosR.error) {
    return (
      <Aviso
        titulo="Não foi possível carregar as tarefas"
        texto="Recarregue a página. Se o problema continuar, não confie nesta tela para prazos até ser resolvido."
      />
    );
  }

  const pessoas: Pessoa[] = pessoasR.data ?? [];
  if (!meuId || !pessoas.some((p) => p.id === meuId)) {
    return (
      <Aviso
        titulo="Conta sem acesso"
        texto="Sua conta ainda não faz parte da equipe ou foi desativada. Fale com um sócio."
      />
    );
  }

  const tarefas: TarefaDaLista[] = tarefasR.data ?? [];
  const datasFeriado: { data: string }[] = feriadosR.data ?? [];
  const feriados = new Set(datasFeriado.map((f) => f.data));
  const hoje = hojeEmFortaleza(new Date());
  const linhas = montarLista(tarefas, filtros, hoje, feriados);
  const nomeDe = new Map(pessoas.map((p) => [p.id, p.nome]));

  return (
    <>
      <Topo atual="tarefas" />
      <main className="conteudo largo">
        <div className="cabecalho-lista">
          <h1 className="titulo">Tarefas</h1>
          <span className="mut">
            Hoje: {formatarBR(hoje)}
            <Link className="botao link-botao" href="/tarefas/nova">
              Nova tarefa
            </Link>
          </span>
        </div>
        {parametros.excluida === "1" && (
          <p className="cartao sucesso" role="status">
            Tarefa excluída. A exclusão ficou registrada na auditoria.
          </p>
        )}
        {parametros.criada === "1" && (
          <p className="cartao sucesso" role="status">
            Tarefa criada. O prazo fatal foi calculado pelo sistema.
          </p>
        )}

        <form className="filtros cartao" method="get">
          <label>
            Situação
            <select name="status" defaultValue={filtros.status}>
              <option value="abertas">Abertas</option>
              <option value="finalizadas">Finalizadas</option>
              <option value="todas">Todas</option>
            </select>
          </label>
          <label>
            Responsável
            <select name="responsavel" defaultValue={filtros.responsavel}>
              <option value="todos">Todos</option>
              <option value="sem">Sem responsável</option>
              {pessoas.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nome}
                </option>
              ))}
            </select>
          </label>
          <label className="busca">
            Processo ou cliente
            <input type="search" name="busca" defaultValue={filtros.busca} placeholder="Digite para buscar" />
          </label>
          <button className="botao" type="submit">
            Filtrar
          </button>
        </form>

        <div className="cartao sem-padding">
          {linhas.length === 0 ? (
            <p className="mut vazio">Nenhuma tarefa encontrada com esses filtros.</p>
          ) : (
            <table className="tabela">
              <thead>
                <tr>
                  <th>Prazo fatal</th>
                  <th>Situação</th>
                  <th>Processo</th>
                  <th>Cliente</th>
                  <th>Tipo</th>
                  <th>Etapa</th>
                  <th>Responsável</th>
                  <th>Conferido?</th>
                </tr>
              </thead>
              <tbody>
                {linhas.map(({ tarefa, prazo, conferido, situacao, cancelada }) => (
                  <tr key={tarefa.id} className={`nivel-${situacao.nivel}`}>
                    <td className="nowrap">
                      {prazo ? formatarBR(prazo) : "—"}
                      {tarefa.ajuste_manual_motivo && <div className="sugestao">ajustado à mão</div>}
                      {prazo && !conferido && <div className="sugestao">conferir</div>}
                      {cancelada && <div className="marca-cancelada">publicação cancelada</div>}
                    </td>
                    <td className="nowrap situacao">{situacao.rotulo}</td>
                    <td className="nowrap">
                      <Link href={`/tarefas/${tarefa.id}`}>{tarefa.processo || "(sem número)"}</Link>
                    </td>
                    <td>{tarefa.cliente || "—"}</td>
                    <td>{tarefa.tipo}</td>
                    <td>{tarefa.status === "finalizada" ? "Finalizada" : tarefa.etapa}</td>
                    <td>{tarefa.responsavel ? (nomeDe.get(tarefa.responsavel) ?? "—") : "—"}</td>
                    <td>{prazo === null ? "—" : conferido ? "Sim" : <strong className="nao-conferido">Não</strong>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        <p className="mut pequeno">
          {linhas.length} {linhas.length === 1 ? "tarefa" : "tarefas"}. Dias úteis restantes não contam fins de
          semana, feriados nem o recesso (20/12 a 20/01). Prazo marcado “conferir” ainda não foi conferido por quem tem
          permissão. “Prazo a definir”: intimação do DJEN cujo texto não diz os dias — abra, leia o teor e informe.
          Clique no número do processo para abrir a tarefa.
        </p>
      </main>
    </>
  );
}
