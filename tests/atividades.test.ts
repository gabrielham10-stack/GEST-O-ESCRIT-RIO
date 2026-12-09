import { describe, expect, it } from "vitest";
import {
  TABELAS_DO_TIPO,
  type RegistroDeAuditoria,
  descreverAtividade,
  enderecoDeAtividades,
  formatarDataHora,
  formatarValor,
  lerFiltrosDeAtividade,
} from "@/lib/atividades/atividades";

const ANA = "22222222-2222-2222-2222-222222222222";
const BIA = "33333333-3333-3333-3333-333333333333";
const TAREFA = "00000000-0000-0000-0000-000000000001";
const nomes: Record<string, string> = { [ANA]: "Ana", [BIA]: "Bia" };
const nomeDe = (id: string) => nomes[id];

const base = {
  id: TAREFA,
  tipo: "Intimação",
  processo: "0001234-55.2026.8.06.0001",
  cliente: "Cliente Fictício",
  teor: "",
  disponibilizacao: "2026-11-04",
  prazo_dias: 15,
  contagem: "uteis",
  vencimento_sugerido: "2026-11-27",
  vencimento: "2026-11-27",
  prazo_conferido: false,
  prazo_conferido_por: null,
  ajuste_manual_motivo: null,
  etapa: "A elaborar",
  status: "aberta",
  responsavel: null,
  fonte: "Manual",
  atualizado_em: "2026-12-09T10:00:00+00:00",
};

function registro(acao: RegistroDeAuditoria["acao"], antes: object | null, depois: object | null, tabela = "tarefas"): RegistroDeAuditoria {
  return { id: 1, em: "2026-12-09T17:35:00+00:00", usuario: ANA, tabela, registro_id: TAREFA, acao, antes, depois };
}

describe("data e hora", () => {
  it("mostra no horário de Fortaleza (UTC−3)", () => {
    expect(formatarDataHora("2026-12-09T17:35:00+00:00")).toBe("09/12/2026 14:35");
    expect(formatarDataHora("2026-12-10T01:05:00Z")).toBe("09/12/2026 22:05");
  });
});

describe("valores", () => {
  it("datas, sim/não, pessoas, contagem, papel e textos longos", () => {
    expect(formatarValor("vencimento", "2026-11-27", nomeDe)).toBe("27/11/2026");
    expect(formatarValor("prazo_conferido", true, nomeDe)).toBe("sim");
    expect(formatarValor("responsavel", ANA, nomeDe)).toBe("Ana");
    expect(formatarValor("responsavel", null, nomeDe)).toBe("—");
    expect(formatarValor("contagem", "corridos", nomeDe)).toBe("dias corridos");
    expect(formatarValor("papel", "estagiario", nomeDe)).toBe("Estagiário");
    expect(formatarValor("permissoes", { finalizar: true }, nomeDe)).toBe("pode finalizar e reabrir tarefas");
    expect(formatarValor("permissoes", {}, nomeDe)).toBe("segue o papel");
    expect(formatarValor("teor", "x".repeat(300), nomeDe)).toBe(`${"x".repeat(200)}…`);
  });
});

describe("frases das atividades", () => {
  it("criar tarefa mostra o essencial e o link", () => {
    const a = descreverAtividade(registro("INSERT", null, base), nomeDe);
    expect(a.titulo).toBe("Criou a tarefa");
    expect(a.alvo).toBe("Intimação · 0001234-55.2026.8.06.0001");
    expect(a.tarefaId).toBe(TAREFA);
    expect(a.mudancas).toContainEqual({ campo: "Prazo fatal", antes: "—", depois: "27/11/2026" });
    expect(a.mudancas.map((m) => m.campo)).not.toContain("Teor"); // vazio
  });

  it("alteração mostra só o que mudou, sem campos internos", () => {
    const a = descreverAtividade(
      registro("UPDATE", base, { ...base, etapa: "Em revisão", atualizado_em: "2026-12-09T11:00:00+00:00" }),
      nomeDe,
    );
    expect(a.titulo).toBe("Alterou a tarefa");
    expect(a.mudancas).toEqual([{ campo: "Etapa", antes: "A elaborar", depois: "Em revisão" }]);
  });

  it("reconhece finalizar, reabrir, conferir, ajuste manual e designar", () => {
    const t = (depois: object, antes: object = base) => descreverAtividade(registro("UPDATE", antes, { ...antes, ...depois }), nomeDe).titulo;
    expect(t({ status: "finalizada" })).toBe("Finalizou a tarefa");
    expect(t({ status: "aberta" }, { ...base, status: "finalizada" })).toBe("Reabriu a tarefa");
    expect(t({ prazo_conferido: true, prazo_conferido_por: ANA })).toBe("Conferiu o prazo");
    expect(t({ prazo_conferido: false }, { ...base, prazo_conferido: true })).toBe("Desfez a conferência do prazo");
    expect(t({ vencimento: "2026-11-30", ajuste_manual_motivo: "Feriado local" })).toBe("Ajustou o prazo à mão");
    expect(t({ ajuste_manual_motivo: null }, { ...base, ajuste_manual_motivo: "x" })).toBe("Voltou o prazo ao calculado");
    expect(t({ responsavel: BIA })).toBe("Designou a tarefa");
  });

  it("conferência mostra quem conferiu pelo nome", () => {
    const a = descreverAtividade(registro("UPDATE", base, { ...base, prazo_conferido: true, prazo_conferido_por: ANA }), nomeDe);
    expect(a.mudancas).toContainEqual({ campo: "Conferido por", antes: "—", depois: "Ana" });
  });

  it("exclusão guarda o que foi excluído e não tem link", () => {
    const a = descreverAtividade(registro("DELETE", base, null), nomeDe);
    expect(a.titulo).toBe("Excluiu a tarefa");
    expect(a.tarefaId).toBeNull();
    expect(a.mudancas).toContainEqual({ campo: "Processo", antes: "0001234-55.2026.8.06.0001", depois: "—" });
  });

  it("equipe: adicionar, desativar, reativar e mudar papel", () => {
    const p = { id: BIA, nome: "Bia", papel: "estagiario", permissoes: {}, ativo: true };
    expect(descreverAtividade(registro("INSERT", null, p, "perfis"), nomeDe)).toMatchObject({ titulo: "Adicionou à equipe", alvo: "Bia" });
    expect(descreverAtividade(registro("UPDATE", p, { ...p, ativo: false }, "perfis"), nomeDe).titulo).toBe("Desativou");
    expect(descreverAtividade(registro("UPDATE", { ...p, ativo: false }, p, "perfis"), nomeDe).titulo).toBe("Reativou");
    const papel = descreverAtividade(registro("UPDATE", p, { ...p, papel: "advogado" }, "perfis"), nomeDe);
    expect(papel.mudancas).toEqual([{ campo: "Papel", antes: "Estagiário", depois: "Advogado" }]);
  });

  it("feriado e tabela desconhecida não quebram", () => {
    const f = descreverAtividade(registro("INSERT", null, { id: "x", data: "2026-12-25", nome: "Natal", abrangencia: "nacional" }, "feriados"), nomeDe);
    expect(f).toMatchObject({ titulo: "Cadastrou feriado", alvo: "25/12/2026 · Natal" });
    expect(descreverAtividade(registro("UPDATE", null, null, "outra"), nomeDe).titulo).toBe("Alterou registro");
  });

  it("pedido de busca no DJEN pelo botão aparece em Configurações", () => {
    expect(descreverAtividade(registro("INSERT", null, { id: 1, pedido_por: BIA }, "robo_pedidos"), nomeDe)).toMatchObject({
      titulo: "Pediu busca no DJEN agora",
      tarefaId: null,
    });
    expect(TABELAS_DO_TIPO.config).toContain("robo_pedidos");
  });
});

describe("filtros", () => {
  it("aceita só valores válidos", () => {
    expect(lerFiltrosDeAtividade({ tipo: "equipe", pessoa: ANA, tarefa: TAREFA, antes: "120" })).toEqual({
      tipo: "equipe",
      pessoa: ANA,
      tarefa: TAREFA,
      antes: 120,
    });
    expect(lerFiltrosDeAtividade({ tipo: "x", pessoa: "1; drop", tarefa: "abc", antes: "-5" })).toEqual({
      tipo: "todas",
      pessoa: "",
      tarefa: "",
      antes: null,
    });
  });

  it("monta o endereço com os filtros", () => {
    expect(enderecoDeAtividades({})).toBe("/atividades");
    expect(enderecoDeAtividades({ tipo: "tarefas", antes: 51 })).toBe("/atividades?tipo=tarefas&antes=51");
  });
});
