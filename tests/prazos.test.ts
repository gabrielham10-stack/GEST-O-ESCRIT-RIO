import { describe, expect, it } from "vitest";
import { calcularPrazo } from "@/lib/prazos/calcular";
import { ehDataValida, formatarBR, somarDias } from "@/lib/prazos/datas";
import { FERIADOS_PADRAO, estaNoRecesso } from "@/lib/prazos/feriados";

// Cada caso abaixo foi contado à mão no calendário, dia a dia, antes de escrever o teste.

describe("datas", () => {
  it("rejeita datas inexistentes e formatos errados", () => {
    expect(ehDataValida("2026-02-30")).toBe(false);
    expect(ehDataValida("2026-04-31")).toBe(false);
    expect(ehDataValida("09/12/2026")).toBe(false);
    expect(ehDataValida("2026-1-5")).toBe(false);
    expect(ehDataValida("2028-02-29")).toBe(true); // ano bissexto
    expect(ehDataValida("2027-02-29")).toBe(false);
  });

  it("soma dias atravessando mês e ano", () => {
    expect(somarDias("2026-12-31", 1)).toBe("2027-01-01");
    expect(somarDias("2026-03-01", -1)).toBe("2026-02-28");
  });

  it("formata para o padrão brasileiro", () => {
    expect(formatarBR("2026-12-09")).toBe("09/12/2026");
  });

  it("identifica o recesso de 20/12 a 20/01, inclusive", () => {
    expect(estaNoRecesso("2026-12-19")).toBe(false);
    expect(estaNoRecesso("2026-12-20")).toBe(true);
    expect(estaNoRecesso("2027-01-20")).toBe(true);
    expect(estaNoRecesso("2027-01-21")).toBe(false);
  });

  it("a lista padrão não tem datas inválidas nem repetidas", () => {
    for (const f of FERIADOS_PADRAO) expect(ehDataValida(f.data)).toBe(true);
    const datas = FERIADOS_PADRAO.map((f) => f.data);
    expect(new Set(datas).size).toBe(datas.length);
  });
});

describe("prazo em dias úteis (CPC)", () => {
  it("caso simples, pulando fins de semana e o feriado de 20/11", () => {
    // Disponibilizado qua 04/11 → publicação qui 05/11 → início sex 06/11.
    // 15 dias úteis, sem contar 20/11 (Consciência Negra) → sex 27/11.
    expect(calcularPrazo({ disponibilizacao: "2026-11-04", dias: 15, contagem: "uteis" })).toEqual({
      publicacao: "2026-11-05",
      inicio: "2026-11-06",
      vencimento: "2026-11-27",
    });
  });

  it("disponibilização na sexta: publicação na segunda", () => {
    // Sex 04/12 → publicação seg 07/12 → início ter 08/12 → 5 úteis: 08, 09, 10, 11, 14.
    expect(calcularPrazo({ disponibilizacao: "2026-12-04", dias: 5, contagem: "uteis" }).vencimento).toBe(
      "2026-12-14",
    );
  });

  it("feriado cadastrado pelo escritório (ex.: Dia da Justiça) desloca o prazo", () => {
    const feriados = [...FERIADOS_PADRAO, { data: "2026-12-08", nome: "Dia da Justiça", abrangencia: "forense" as const }];
    // Início passa para qua 09/12 → 5 úteis: 09, 10, 11, 14, 15.
    const r = calcularPrazo({ disponibilizacao: "2026-12-04", dias: 5, contagem: "uteis", feriados });
    expect(r.inicio).toBe("2026-12-09");
    expect(r.vencimento).toBe("2026-12-15");
  });

  it("disponibilização na véspera de feriado: publicação após o feriado", () => {
    // Qui 19/11 → 20/11 é feriado → publicação seg 23/11 → início ter 24/11.
    const r = calcularPrazo({ disponibilizacao: "2026-11-19", dias: 1, contagem: "uteis" });
    expect(r.publicacao).toBe("2026-11-23");
    expect(r.vencimento).toBe("2026-11-24");
  });

  it("disponibilização no sábado", () => {
    // Sáb 07/11 → publicação seg 09/11 → início ter 10/11.
    expect(calcularPrazo({ disponibilizacao: "2026-11-07", dias: 1, contagem: "uteis" })).toEqual({
      publicacao: "2026-11-09",
      inicio: "2026-11-10",
      vencimento: "2026-11-10",
    });
  });

  it("prazo que termina antes do recesso não é afetado", () => {
    // Seg 14/12 → publicação 15/12 → início 16/12 → 3 úteis: 16, 17, 18.
    expect(calcularPrazo({ disponibilizacao: "2026-12-14", dias: 3, contagem: "uteis" }).vencimento).toBe(
      "2026-12-18",
    );
  });

  it("recesso suspende a contagem (art. 220 do CPC)", () => {
    // Ter 15/12 → publicação 16/12 → início 17/12 (1), 18/12 (2), recesso,
    // 21/01 (3), 22/01 (4), 25/01 (5).
    expect(calcularPrazo({ disponibilizacao: "2026-12-15", dias: 5, contagem: "uteis" })).toEqual({
      publicacao: "2026-12-16",
      inicio: "2026-12-17",
      vencimento: "2027-01-25",
    });
  });

  it("publicação durante o recesso: contagem começa em 21/01", () => {
    // Ter 05/01/2027 → publicação qua 06/01 → início só em 21/01.
    const r = calcularPrazo({ disponibilizacao: "2027-01-05", dias: 1, contagem: "uteis" });
    expect(r.publicacao).toBe("2027-01-06");
    expect(r.inicio).toBe("2027-01-21");
    expect(r.vencimento).toBe("2027-01-21");
  });
});

describe("prazo em dias corridos (CPP)", () => {
  it("último dia em domingo/feriado prorroga para o próximo dia útil", () => {
    // Qua 04/11 → publicação 05/11 → início sex 06/11 → +9 dias = dom 15/11 (também feriado) → seg 16/11.
    expect(calcularPrazo({ disponibilizacao: "2026-11-04", dias: 10, contagem: "corridos" }).vencimento).toBe(
      "2026-11-16",
    );
  });

  it("sábado conta no meio do prazo", () => {
    // Seg 23/11 → publicação 24/11 → início qua 25/11 → 5 dias: 25..29 (dom) → seg 30/11.
    expect(calcularPrazo({ disponibilizacao: "2026-11-23", dias: 5, contagem: "corridos" }).vencimento).toBe(
      "2026-11-30",
    );
  });

  it("recesso suspende a contagem (art. 798-A do CPP)", () => {
    // Seg 14/12 → publicação 15/12 → início qua 16/12: 16, 17, 18, 19 (4 dias), recesso,
    // 21/01 (5) … 26/01 (10).
    expect(calcularPrazo({ disponibilizacao: "2026-12-14", dias: 10, contagem: "corridos" })).toEqual({
      publicacao: "2026-12-15",
      inicio: "2026-12-16",
      vencimento: "2027-01-26",
    });
  });

  it("réu preso / Maria da Penha / urgentes: prazo corre no recesso", () => {
    // Mesmo caso, sem suspensão: 7 dias de 16/12 → ter 22/12.
    expect(
      calcularPrazo({ disponibilizacao: "2026-12-14", dias: 7, contagem: "corridos", suspenderNoRecesso: false })
        .vencimento,
    ).toBe("2026-12-22");
  });
});

describe("validação da entrada", () => {
  it("recusa data inválida", () => {
    expect(() => calcularPrazo({ disponibilizacao: "2026-02-30", dias: 5, contagem: "uteis" })).toThrow(/inválida/);
  });

  it("recusa quantidade de dias inválida", () => {
    for (const dias of [0, -3, 2.5, 366, Number.NaN]) {
      expect(() => calcularPrazo({ disponibilizacao: "2026-11-04", dias, contagem: "uteis" })).toThrow(/dias inválida/);
    }
  });
});
