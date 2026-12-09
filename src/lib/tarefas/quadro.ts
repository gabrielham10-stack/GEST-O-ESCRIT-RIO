import { ETAPAS } from "./edicao";
import type { LinhaDaLista } from "./lista";

export interface ColunaDoQuadro {
  etapa: string;
  linhas: LinhaDaLista[];
}

/**
 * Separa as tarefas abertas em uma coluna por etapa, na ordem do trabalho
 * (A elaborar → Em elaboração → Em revisão → Protocolar).
 * Dentro da coluna a ordem é a da lista: prazo mais próximo primeiro, sem prazo no fim.
 * Nenhuma tarefa aberta some: se aparecer uma etapa fora da lista (não deveria, o banco
 * impede), ela ganha uma coluna própria no fim.
 */
export function agruparPorEtapa(linhas: readonly LinhaDaLista[]): ColunaDoQuadro[] {
  const abertas = linhas.filter((l) => l.tarefa.status === "aberta");
  const colunas: ColunaDoQuadro[] = ETAPAS.map((etapa) => ({ etapa, linhas: [] }));
  for (const linha of abertas) {
    let coluna = colunas.find((c) => c.etapa === linha.tarefa.etapa);
    if (!coluna) {
      coluna = { etapa: linha.tarefa.etapa, linhas: [] };
      colunas.push(coluna);
    }
    coluna.linhas.push(linha);
  }
  return colunas;
}
