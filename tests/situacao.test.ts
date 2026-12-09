import { describe, expect, it } from "vitest";
import { hojeEmFortaleza, situacaoDoPrazo } from "@/lib/prazos/situacao";
import { FERIADOS_PADRAO } from "@/lib/prazos/feriados";

// Cada caso foi contado à mão no calendário. Regra: na dúvida, parecer mais urgente.

const feriados = new Set(FERIADOS_PADRAO.map((f) => f.data));
const sit = (hoje: string, vencimento: string | null, finalizada = false) =>
  situacaoDoPrazo({ hoje, vencimento, feriados, finalizada });

describe("situação do prazo", () => {
  it("vencido ontem", () => {
    const s = sit("2026-12-09", "2026-12-08");
    expect(s.nivel).toBe("vencido");
    expect(s.rotulo).toBe("Vencido há 1 dia");
  });

  it("vencido há vários dias, atravessando o mês", () => {
    expect(sit("2026-12-02", "2026-11-27").rotulo).toBe("Vencido há 5 dias");
  });

  it("vence hoje", () => {
    const s = sit("2026-12-09", "2026-12-09");
    expect(s.nivel).toBe("hoje");
    expect(s.rotulo).toBe("Vence hoje");
  });

  it("amanhã é 1 dia útil: destacado como próximo", () => {
    // qua 09/12 → qui 10/12
    const s = sit("2026-12-09", "2026-12-10");
    expect(s.nivel).toBe("proximo");
    expect(s.diasUteis).toBe(1);
    expect(s.rotulo).toBe("1 dia útil (1 corrido)");
  });

  it("fim de semana não conta como dia útil", () => {
    // sex 04/12 → seg 07/12: sáb e dom não contam; só a segunda
    const s = sit("2026-12-04", "2026-12-07");
    expect(s.diasUteis).toBe(1);
    expect(s.diasCorridos).toBe(3);
    expect(s.nivel).toBe("proximo");
  });

  it("feriado não conta como dia útil", () => {
    // qui 19/11 → seg 23/11: sex 20/11 é feriado (Consciência Negra), sáb e dom não contam
    const s = sit("2026-11-19", "2026-11-23");
    expect(s.diasUteis).toBe(1);
    expect(s.nivel).toBe("proximo");
  });

  it("exatamente 3 dias úteis ainda é destacado; 4 já não", () => {
    // qua 02/12 → seg 07/12: qui, sex, seg = 3 úteis
    expect(sit("2026-12-02", "2026-12-07").nivel).toBe("proximo");
    // qua 02/12 → ter 08/12: qui, sex, seg, ter = 4 úteis
    const s = sit("2026-12-02", "2026-12-08");
    expect(s.diasUteis).toBe(4);
    expect(s.nivel).toBe("normal");
  });

  it("dias do recesso não contam como úteis (mostra a situação mais urgente)", () => {
    // sex 18/12/2026 → qui 21/01/2027: de 19/12 a 20/01 é fim de semana ou recesso; só 21/01 conta
    const s = sit("2026-12-18", "2027-01-21");
    expect(s.diasUteis).toBe(1);
    expect(s.diasCorridos).toBe(34);
    expect(s.nivel).toBe("proximo");
  });

  it("sem prazo", () => {
    const s = sit("2026-12-09", null);
    expect(s.nivel).toBe("sem-prazo");
    expect(s.rotulo).toBe("Sem prazo");
  });

  it("tarefa finalizada não é destacada, mesmo com prazo vencido", () => {
    const s = sit("2026-12-09", "2026-12-01", true);
    expect(s.nivel).toBe("finalizada");
  });

  it("recusa datas inválidas em vez de mostrar algo errado", () => {
    expect(() => sit("2026-12-09", "2026-02-30")).toThrow(/inválida/);
    expect(() => sit("09/12/2026", "2026-12-10")).toThrow(/inválida/);
  });
});

describe("hoje no fuso de Fortaleza", () => {
  it("às 23h30 em Fortaleza ainda é o mesmo dia (já é o dia seguinte em UTC)", () => {
    // 10/12 às 02:30 UTC = 09/12 às 23:30 em Fortaleza (UTC-3)
    expect(hojeEmFortaleza(new Date("2026-12-10T02:30:00Z"))).toBe("2026-12-09");
  });
  it("à meia-noite e meia em Fortaleza já é o dia seguinte", () => {
    expect(hojeEmFortaleza(new Date("2026-12-10T03:30:00Z"))).toBe("2026-12-10");
  });
});
