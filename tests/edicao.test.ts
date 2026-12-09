import { describe, expect, it } from "vitest";
import {
  acoesPermitidas,
  ehEtapaValida,
  lerDataBR,
  ehIdValido,
  mensagemDoCodigo,
  validarAjusteManual,
  type EstadoDaTarefa,
} from "@/lib/tarefas/edicao";

// Mesmas permissões padrão do banco (função permissao() na migration de fundação).
const socio = { finalizar: true, excluir: true, prazo: true, designar: true };
const advogado = { finalizar: true, excluir: false, prazo: true, designar: true };
const estagiario = { finalizar: false, excluir: false, prazo: false, designar: false };
const estagiariaDeConfianca = { ...estagiario, finalizar: true };

const aberta: EstadoDaTarefa = { status: "aberta", vencimento: "2026-11-27", prazo_conferido: false, ajuste_manual_motivo: null };

describe("o que cada papel vê na tela da tarefa", () => {
  it("estagiário: só etapa e anotações — NÃO confere, NÃO ajusta, NÃO designa, NÃO finaliza, NÃO exclui", () => {
    expect(acoesPermitidas(estagiario, aberta)).toEqual({
      andamento: true,
      corrigirDadosDoPrazo: false,
      conferir: false,
      desfazerConferencia: false,
      ajustarAMao: false,
      voltarAoCalculado: false,
      designar: false,
      finalizar: false,
      reabrir: false,
      excluir: false,
    });
  });

  it("estagiária com permissão extra: finaliza, mas continua sem mexer no prazo", () => {
    const a = acoesPermitidas(estagiariaDeConfianca, aberta);
    expect(a.finalizar).toBe(true);
    expect([a.conferir, a.ajustarAMao, a.corrigirDadosDoPrazo]).toEqual([false, false, false]);
  });

  it("advogado: confere, ajusta, designa e finaliza — NÃO exclui", () => {
    const a = acoesPermitidas(advogado, aberta);
    expect([a.conferir, a.ajustarAMao, a.designar, a.finalizar]).toEqual([true, true, true, true]);
    expect(a.excluir).toBe(false);
  });

  it("sócio: tudo, inclusive excluir", () => {
    expect(acoesPermitidas(socio, aberta).excluir).toBe(true);
  });

  it("não há o que conferir sem prazo; já conferido mostra 'desfazer'", () => {
    expect(acoesPermitidas(socio, { ...aberta, vencimento: null }).conferir).toBe(false);
    const c = acoesPermitidas(socio, { ...aberta, prazo_conferido: true });
    expect([c.conferir, c.desfazerConferencia]).toEqual([false, true]);
  });

  it("'voltar ao calculado' só aparece quando há ajuste manual", () => {
    expect(acoesPermitidas(socio, aberta).voltarAoCalculado).toBe(false);
    expect(acoesPermitidas(socio, { ...aberta, ajuste_manual_motivo: "Portaria" }).voltarAoCalculado).toBe(true);
  });

  it("tarefa finalizada: nada se edita; quem pode finalizar pode reabrir", () => {
    const f = acoesPermitidas(advogado, { ...aberta, status: "finalizada" });
    expect([f.andamento, f.conferir, f.ajustarAMao, f.designar, f.finalizar]).toEqual([false, false, false, false, false]);
    expect(f.reabrir).toBe(true);
    expect(acoesPermitidas(estagiario, { ...aberta, status: "finalizada" }).reabrir).toBe(false);
  });
});

describe("ajuste manual", () => {
  it("a data é lida como DD/MM/AAAA (dia antes do mês)", () => {
    expect(lerDataBR("04/11/2026")).toBe("2026-11-04");
    expect(lerDataBR(" 14/12/2026 ")).toBe("2026-12-14");
  });

  it("recusa datas inexistentes ou em outro formato, em vez de adivinhar", () => {
    for (const t of ["30/02/2026", "31/04/2026", "2026-12-14", "4/11/2026", "11/13/2026", "14-12-2026", ""]) {
      expect(lerDataBR(t), t).toBeNull();
    }
  });

  it("exige data válida e motivo", () => {
    expect(validarAjusteManual("14/12/2026", " Prazo em dobro ")).toEqual({ ok: true, data: "2026-12-14", motivo: "Prazo em dobro" });
    expect(validarAjusteManual("30/02/2026", "x")).toEqual({ ok: false, erro: "ajuste-data" });
    expect(validarAjusteManual("14/12/2026", "   ")).toEqual({ ok: false, erro: "ajuste-motivo" });
    expect(validarAjusteManual("14/12/2026", "x".repeat(501))).toEqual({ ok: false, erro: "ajuste-motivo-longo" });
  });
});

describe("entradas e mensagens", () => {
  it("só aceita etapas do sistema e identificadores válidos", () => {
    expect(ehEtapaValida("Em revisão")).toBe(true);
    expect(ehEtapaValida("Arquivada")).toBe(false);
    expect(ehIdValido("00000000-0000-0000-0000-000000000001")).toBe(true);
    expect(ehIdValido("1 or 1=1")).toBe(false);
  });

  it("mensagem vem de lista fixa: código desconhecido não mostra nada", () => {
    expect(mensagemDoCodigo("conferido")?.tipo).toBe("sucesso");
    expect(mensagemDoCodigo("<script>")).toBeNull();
    expect(mensagemDoCodigo(undefined)).toBeNull();
  });
});
