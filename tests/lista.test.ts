import { describe, expect, it } from "vitest";
import { lerFiltros, montarLista, type TarefaDaLista } from "@/lib/tarefas/lista";

const HOJE = "2026-12-09";
const feriados = new Set<string>();

function tarefa(campos: Partial<TarefaDaLista> & { id: string }): TarefaDaLista {
  return {
    tipo: "Intimação",
    processo: "",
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

const padrao = { status: "abertas", responsavel: "todos", busca: "" } as const;

describe("ordem da lista", () => {
  it("prazo mais próximo primeiro; vencidos no topo; sem prazo no fim", () => {
    const lista = montarLista(
      [
        tarefa({ id: "sem", processo: "A" }),
        tarefa({ id: "longe", vencimento: "2027-02-01" }),
        tarefa({ id: "vencido", vencimento: "2026-12-01" }),
        tarefa({ id: "hoje", vencimento: HOJE }),
      ],
      padrao,
      HOJE,
      feriados,
    );
    expect(lista.map((l) => l.tarefa.id)).toEqual(["vencido", "hoje", "longe", "sem"]);
  });

  it("usa a sugestão do cálculo para ordenar quando ainda não há prazo fatal adotado", () => {
    const lista = montarLista(
      [tarefa({ id: "b", vencimento: "2026-12-20" }), tarefa({ id: "a", vencimento_sugerido: "2026-12-10" })],
      padrao,
      HOJE,
      feriados,
    );
    expect(lista.map((l) => l.tarefa.id)).toEqual(["a", "b"]);
  });
});

describe("prazo conferido", () => {
  it("só aparece como conferido se o prazo fatal foi adotado e marcado como conferido", () => {
    const [sugestao, adotadoSemConferir, conferido] = montarLista(
      [
        tarefa({ id: "1", vencimento_sugerido: "2026-12-10" }),
        tarefa({ id: "2", vencimento: "2026-12-11" }),
        tarefa({ id: "3", vencimento: "2026-12-14", prazo_conferido: true }),
      ],
      padrao,
      HOJE,
      feriados,
    );
    expect(sugestao!.conferido).toBe(false);
    expect(adotadoSemConferir!.conferido).toBe(false);
    expect(conferido!.conferido).toBe(true);
  });

  it("a sugestão do cálculo também gera alerta de prazo próximo", () => {
    const [linha] = montarLista([tarefa({ id: "1", vencimento_sugerido: "2026-12-10" })], padrao, HOJE, feriados);
    expect(linha!.situacao.nivel).toBe("proximo");
  });
});

describe("filtros", () => {
  const tarefas = [
    tarefa({ id: "aberta-ana", responsavel: "ana", processo: "0001234-55.2026.8.06.0001", cliente: "João Ávila" }),
    tarefa({ id: "aberta-sem", processo: "0009999-11.2026.8.06.0001", cliente: "Maria" }),
    tarefa({ id: "finalizada", status: "finalizada", responsavel: "ana" }),
  ];
  const ids = (f: Partial<typeof padrao> | Record<string, string>) =>
    montarLista(tarefas, { ...padrao, ...f }, HOJE, feriados).map((l) => l.tarefa.id).sort();

  it("por padrão mostra só as abertas", () => {
    expect(ids({})).toEqual(["aberta-ana", "aberta-sem"]);
  });
  it("finalizadas e todas", () => {
    expect(ids({ status: "finalizadas" })).toEqual(["finalizada"]);
    expect(ids({ status: "todas" })).toHaveLength(3);
  });
  it("por responsável e sem responsável", () => {
    expect(ids({ responsavel: "ana" })).toEqual(["aberta-ana"]);
    expect(ids({ responsavel: "sem" })).toEqual(["aberta-sem"]);
  });
  it("busca por processo, com ou sem pontuação", () => {
    expect(ids({ busca: "0001234-55" })).toEqual(["aberta-ana"]);
    expect(ids({ busca: "000123455" })).toEqual(["aberta-ana"]);
  });
  it("busca por cliente ignora maiúsculas e acentos", () => {
    expect(ids({ busca: "joao avila" })).toEqual(["aberta-ana"]);
  });
});

describe("leitura dos filtros do endereço", () => {
  it("valores desconhecidos voltam ao padrão (abertas, todos)", () => {
    expect(lerFiltros({ status: "qualquer", responsavel: "" })).toEqual({ status: "abertas", responsavel: "todos", busca: "" });
  });
  it("aceita os valores válidos e limita o tamanho da busca", () => {
    const f = lerFiltros({ status: "todas", responsavel: "sem", busca: ` ${"x".repeat(300)} ` });
    expect(f.status).toBe("todas");
    expect(f.responsavel).toBe("sem");
    expect(f.busca).toHaveLength(100);
  });
});

describe("tarefas do robô do DJEN", () => {
  it("sem dias no texto: 'Prazo a definir', em vermelho, antes até dos vencidos", () => {
    const lista = montarLista(
      [
        tarefa({ id: "vencido", vencimento: "2026-12-01" }),
        tarefa({ id: "manual-sem-prazo" }),
        tarefa({ id: "djen-a-definir", fonte: "DJEN" }),
        tarefa({ id: "djen-com-prazo", fonte: "DJEN", vencimento_sugerido: "2026-12-20" }),
      ],
      padrao,
      HOJE,
      feriados,
    );
    expect(lista.map((l) => l.tarefa.id)).toEqual(["djen-a-definir", "vencido", "djen-com-prazo", "manual-sem-prazo"]);
    expect(lista[0]).toMatchObject({ aDefinir: true, situacao: { nivel: "vencido", rotulo: "Prazo a definir" } });
    expect(lista[3]).toMatchObject({ aDefinir: false, situacao: { nivel: "sem-prazo" } });
  });

  it("finalizada do DJEN sem prazo não fica 'a definir'", () => {
    const [l] = montarLista([tarefa({ id: "x", fonte: "DJEN", status: "finalizada" })], { ...padrao, status: "todas" }, HOJE, feriados);
    expect(l).toMatchObject({ aDefinir: false, situacao: { nivel: "finalizada" } });
  });

  it("publicação cancelada no DJEN fica marcada", () => {
    const [l] = montarLista([tarefa({ id: "x", fonte: "DJEN", vencimento_sugerido: "2026-12-20", djen_cancelada_em: "2026-12-09T10:00:00Z" })], padrao, HOJE, feriados);
    expect(l!.cancelada).toBe(true);
  });
});

