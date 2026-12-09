import { type DataISO, somarDias } from "@/lib/prazos/datas";
import type { LinhaDaLista } from "./lista";

/** Quantos dias corridos a visão "Prazos da semana" mostra, contando hoje. */
export const DIAS_DA_SEMANA_VISTA = 7;

export interface GrupoDoDia {
  /** "a-definir" (DJEN sem dias no texto), "vencidos" ou a data (AAAA-MM-DD). */
  chave: string;
  data: DataISO | null;
  linhas: LinhaDaLista[];
}

/**
 * Separa as tarefas abertas em: prazo a definir (DJEN sem dias no texto), vencidas (todas, de qualquer data) e cada dia de hoje até
 * hoje + 6. Dias sem prazo aparecem vazios, para a pessoa ver que o dia está livre.
 * Tarefas finalizadas, sem prazo ou com prazo depois da janela ficam de fora.
 */
export function agruparPorDia(linhas: readonly LinhaDaLista[], hoje: DataISO): GrupoDoDia[] {
  const ultimo = somarDias(hoje, DIAS_DA_SEMANA_VISTA - 1);
  const abertas = linhas.filter((l) => l.tarefa.status === "aberta" && l.prazo !== null);

  const grupos: GrupoDoDia[] = [
    { chave: "a-definir", data: null, linhas: linhas.filter((l) => l.aDefinir) },
    { chave: "vencidos", data: null, linhas: abertas.filter((l) => l.prazo! < hoje) },
  ];
  for (let d = hoje; d <= ultimo; d = somarDias(d, 1)) {
    grupos.push({ chave: d, data: d, linhas: abertas.filter((l) => l.prazo === d) });
  }
  // Dentro de cada grupo: prazo mais antigo primeiro, depois número do processo.
  for (const g of grupos) {
    g.linhas.sort((a, b) =>
      a.prazo === b.prazo ? a.tarefa.processo.localeCompare(b.tarefa.processo) : (a.prazo ?? "") < (b.prazo ?? "") ? -1 : 1,
    );
  }
  return grupos;
}
