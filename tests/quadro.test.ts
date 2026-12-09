import { describe, expect, it } from "vitest";
import { montarLista, type TarefaDaLista } from "@/lib/tarefas/lista";
import { agruparPorEtapa } from "@/lib/tarefas/quadro";

const HOJE = "2026-12-09";

function tarefa(id: string, campos: Partial<TarefaDaLista>): TarefaDaLista {
  return {
    id,
    tipo: "Intimação",
    processo: id,
    cliente: "",
    etapa: "A elaborar",
    status: "aberta",
    responsavel: null,
    vencimento: null,
    vencimento_sugerido: null,
    prazo_conferido: false,
    ajuste_manual_motivo: null,
    ...campos,
  };
}

function colunas(tarefas: TarefaDaLista[]) {
  const linhas = montarLista(tarefas, { status: "todas", responsavel: "todos", busca: "" }, HOJE, new Set());
  return agruparPorEtapa(linhas);
}

describe("quadro por etapa", () => {
  it("tem as 4 etapas na ordem do trabalho, mesmo vazias", () => {
    expect(colunas([]).map((c) => c.etapa)).toEqual(["A elaborar", "Em elaboração", "Em revisão", "Protocolar"]);
  });

  it("põe cada tarefa aberta na coluna da sua etapa e deixa finalizadas de fora", () => {
    const c = colunas([
      tarefa("a", { etapa: "Em revisão" }),
      tarefa("b", { etapa: "Protocolar" }),
      tarefa("c", { etapa: "Em revisão", status: "finalizada" }),
    ]);
    expect(c.map((x) => x.linhas.map((l) => l.tarefa.id))).toEqual([[], [], ["a"], ["b"]]);
  });

  it("dentro da coluna: prazo mais próximo primeiro, sem prazo no fim", () => {
    const c = colunas([
      tarefa("sem", {}),
      tarefa("longe", { vencimento_sugerido: "2026-12-20" }),
      tarefa("vencida", { vencimento: "2026-12-01", prazo_conferido: true }),
      tarefa("perto", { vencimento_sugerido: "2026-12-10" }),
    ]);
    expect(c[0]!.linhas.map((l) => l.tarefa.id)).toEqual(["vencida", "perto", "longe", "sem"]);
  });

  it("nenhuma tarefa aberta some, mesmo com etapa desconhecida", () => {
    const c = colunas([tarefa("x", { etapa: "Etapa estranha" }), tarefa("y", {})]);
    expect(c.map((x) => x.etapa)).toEqual(["A elaborar", "Em elaboração", "Em revisão", "Protocolar", "Etapa estranha"]);
    expect(c.reduce((n, x) => n + x.linhas.length, 0)).toBe(2);
  });
});
