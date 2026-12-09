import type { DataISO } from "@/lib/prazos/datas";
import { situacaoDoPrazo, type SituacaoPrazo } from "@/lib/prazos/situacao";

/** Uma tarefa como a lista precisa dela (só as colunas usadas). */
export interface TarefaDaLista {
  id: string;
  tipo: string;
  processo: string;
  cliente: string;
  etapa: string;
  status: "aberta" | "finalizada";
  responsavel: string | null;
  vencimento: DataISO | null;
  vencimento_sugerido: DataISO | null;
  prazo_conferido: boolean;
  /** Preenchido quando o prazo foi ajustado à mão (sócio/advogado). */
  ajuste_manual_motivo: string | null;
  /** "Manual" ou "DJEN" (importada pelo robô). */
  fonte?: string;
  /** Quando o robô viu que a publicação foi cancelada no DJEN. */
  djen_cancelada_em?: string | null;
}

export type FiltroStatus = "abertas" | "finalizadas" | "todas";
/** "todos", "sem" (sem responsável) ou o id de uma pessoa. */
export type FiltroResponsavel = string;

export interface Filtros {
  status: FiltroStatus;
  responsavel: FiltroResponsavel;
  busca: string;
}

export interface LinhaDaLista {
  tarefa: TarefaDaLista;
  /**
   * Prazo mostrado: o prazo fatal adotado; se ainda não há, a sugestão do cálculo.
   * Nunca é tratado como definitivo enquanto `conferido` for falso.
   */
  prazo: DataISO | null;
  conferido: boolean;
  situacao: SituacaoPrazo;
  /**
   * Veio do DJEN sem dias de prazo no texto: alguém precisa ler o teor e informar os dias.
   * Aparece no topo, em vermelho, como "Prazo a definir".
   */
  aDefinir: boolean;
  /** A publicação foi cancelada no DJEN (a tarefa não é apagada; alguém confere). */
  cancelada: boolean;
}

/** Lê os filtros da barra de endereço, aceitando só valores conhecidos. */
export function lerFiltros(parametros: Record<string, string | string[] | undefined>): Filtros {
  const um = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const status = um(parametros.status);
  return {
    status: status === "finalizadas" || status === "todas" ? status : "abertas",
    responsavel: um(parametros.responsavel) || "todos",
    busca: um(parametros.busca).trim().slice(0, 100),
  };
}

function normalizar(texto: string): string {
  // Ignora maiúsculas, acentos e pontuação do número do processo.
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[.\-/\s]/g, "");
}

/** Filtra e ordena: "prazo a definir" (DJEN) no topo; depois prazo mais próximo; tarefas sem prazo no fim. */
export function montarLista(
  tarefas: readonly TarefaDaLista[],
  filtros: Filtros,
  hoje: DataISO,
  feriados: ReadonlySet<DataISO>,
): LinhaDaLista[] {
  const busca = normalizar(filtros.busca);

  const linhas = tarefas
    .filter((t) => {
      if (filtros.status === "abertas" && t.status !== "aberta") return false;
      if (filtros.status === "finalizadas" && t.status !== "finalizada") return false;
      if (filtros.responsavel === "sem" && t.responsavel !== null) return false;
      if (filtros.responsavel !== "todos" && filtros.responsavel !== "sem" && t.responsavel !== filtros.responsavel) {
        return false;
      }
      if (busca && !normalizar(t.processo).includes(busca) && !normalizar(t.cliente).includes(busca)) return false;
      return true;
    })
    .map((tarefa): LinhaDaLista => {
      const prazo = tarefa.vencimento ?? tarefa.vencimento_sugerido;
      // Só é "conferido" se o prazo fatal foi adotado E marcado como conferido.
      const conferido = tarefa.vencimento !== null && tarefa.prazo_conferido;
      const aDefinir = tarefa.status === "aberta" && prazo === null && tarefa.fonte === "DJEN";
      const situacao: SituacaoPrazo = aDefinir
        ? { nivel: "vencido", rotulo: "Prazo a definir", diasUteis: null, diasCorridos: null }
        : situacaoDoPrazo({ vencimento: prazo, hoje, feriados, finalizada: tarefa.status === "finalizada" });
      return { tarefa, prazo, conferido, situacao, aDefinir, cancelada: Boolean(tarefa.djen_cancelada_em) };
    });

  return linhas.sort((a, b) => {
    // Prazo a definir (DJEN sem dias no texto) vem antes de tudo: o prazo pode já estar correndo.
    if (a.aDefinir !== b.aDefinir) return a.aDefinir ? -1 : 1;
    if (a.prazo === b.prazo) return a.tarefa.processo.localeCompare(b.tarefa.processo);
    if (a.prazo === null) return 1;
    if (b.prazo === null) return -1;
    return a.prazo < b.prazo ? -1 : 1;
  });
}
