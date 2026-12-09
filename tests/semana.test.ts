import { describe, expect, it } from "vitest";
import { montarLista, type TarefaDaLista } from "@/lib/tarefas/lista";
import { agruparPorDia } from "@/lib/tarefas/semana";

const HOJE = "2026-12-09"; // quarta-feira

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

function grupos(tarefas: TarefaDaLista[]) {
  const linhas = montarLista(tarefas, { status: "todas", responsavel: "todos", busca: "" }, HOJE, new Set());
  return agruparPorDia(linhas, HOJE);
}

describe("prazos da semana", () => {
  it("mostra prazo a definir, vencidos e os 7 dias de hoje em diante, inclusive dias sem prazo", () => {
    const g = grupos([]);
    expect(g.map((x) => x.chave)).toEqual([
      "a-definir",
      "vencidos",
      "2026-12-09",
      "2026-12-10",
      "2026-12-11",
      "2026-12-12",
      "2026-12-13",
      "2026-12-14",
      "2026-12-15",
    ]);
    expect(g.every((x) => x.linhas.length === 0)).toBe(true);
  });

  it("coloca cada tarefa no seu dia; vencidas de qualquer data vão para 'vencidos'", () => {
    const g = grupos([
      tarefa("muito-antiga", { vencimento: "2026-10-01" }),
      tarefa("ontem", { vencimento: "2026-12-08" }),
      tarefa("hoje", { vencimento: "2026-12-09" }),
      tarefa("ultimo-dia", { vencimento: "2026-12-15" }),
    ]);
    const em = (chave: string) => g.find((x) => x.chave === chave)!.linhas.map((l) => l.tarefa.id);
    expect(em("vencidos")).toEqual(["muito-antiga", "ontem"]);
    expect(em("2026-12-09")).toEqual(["hoje"]);
    expect(em("2026-12-15")).toEqual(["ultimo-dia"]);
  });

  it("deixa de fora: prazo depois da janela, sem prazo e tarefas finalizadas", () => {
    const g = grupos([
      tarefa("depois", { vencimento: "2026-12-16" }),
      tarefa("sem-prazo", {}),
      tarefa("finalizada-vencida", { vencimento: "2026-12-01", status: "finalizada" }),
      tarefa("finalizada-hoje", { vencimento: "2026-12-09", status: "finalizada" }),
    ]);
    expect(g.flatMap((x) => x.linhas)).toEqual([]);
  });

  it("vira o ano corretamente", () => {
    const linhas = montarLista([tarefa("ano-novo", { vencimento: "2027-01-02" })], { status: "abertas", responsavel: "todos", busca: "" }, "2026-12-29", new Set());
    const g = agruparPorDia(linhas, "2026-12-29");
    expect(g.at(-1)!.chave).toBe("2027-01-04");
    expect(g.find((x) => x.chave === "2027-01-02")!.linhas).toHaveLength(1);
  });
});

describe("prazos da semana — tarefas do DJEN", () => {
  it("tarefa do DJEN sem dias no texto vai para 'a-definir', no topo; manual sem prazo continua de fora", () => {
    const g = grupos([
      tarefa("djen-sem-prazo", { fonte: "DJEN" }),
      tarefa("manual-sem-prazo", {}),
      tarefa("djen-finalizada", { fonte: "DJEN", status: "finalizada" }),
      tarefa("hoje", { vencimento: "2026-12-09" }),
    ]);
    expect(g[0]!.chave).toBe("a-definir");
    expect(g[0]!.linhas.map((l) => l.tarefa.id)).toEqual(["djen-sem-prazo"]);
    expect(g.flatMap((x) => x.linhas.map((l) => l.tarefa.id))).toEqual(["djen-sem-prazo", "hoje"]);
  });
});

