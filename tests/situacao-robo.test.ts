import { describe, expect, it } from "vitest";
import { type ExecucaoDoRobo, avisoDoRobo } from "@/lib/djen/situacao-robo";

const AGORA = new Date("2026-12-09T15:00:00Z"); // 12:00 em Fortaleza

function exec(inicio: string, situacao: ExecucaoDoRobo["situacao"], campos: Partial<ExecucaoDoRobo> = {}): ExecucaoDoRobo {
  return { inicio, fim: situacao === "rodando" ? null : inicio, situacao, novas: 0, mensagem: "", ...campos };
}

describe("aviso da busca automática no DJEN", () => {
  it("tudo certo: mostra quando foi e quantas novas", () => {
    expect(avisoDoRobo([exec("2026-12-09T09:31:00Z", "ok", { novas: 3 })], AGORA)).toEqual({
      nivel: "ok",
      texto: "Última busca no DJEN: 09/12 às 06:31 — 3 intimações novas.",
      detalhe: null,
    });
    expect(avisoDoRobo([exec("2026-12-09T09:31:00Z", "ok", { novas: 1 })], AGORA).texto).toMatch(/1 intimação nova\.$/);
    expect(avisoDoRobo([exec("2026-12-09T09:31:00Z", "ok")], AGORA).texto).toMatch(/nenhuma intimação nova/);
  });

  it("busca pedida pelo botão, em andamento: avisa que está buscando", () => {
    const a = avisoDoRobo([exec("2026-12-09T14:58:00Z", "rodando"), exec("2026-12-09T09:31:00Z", "ok")], AGORA);
    expect(a).toEqual({
      nivel: "ok",
      texto: "Buscando no DJEN agora (começou 09/12 às 11:58). Atualize a página em instantes para ver o resultado.",
      detalhe: null,
    });
  });

  it("nunca rodou: alerta", () => {
    expect(avisoDoRobo([], AGORA)).toMatchObject({ nivel: "alerta", texto: expect.stringMatching(/ainda não rodou/) });
  });

  it("última busca com erro: alerta com o detalhe, mesmo que a anterior tenha dado certo", () => {
    const a = avisoDoRobo(
      [exec("2026-12-09T09:31:00Z", "erro", { mensagem: "OAB 12345/CE, página 1: o DJEN respondeu 500." }), exec("2026-12-08T15:31:00Z", "ok")],
      AGORA,
    );
    expect(a).toEqual({
      nivel: "alerta",
      texto: "A busca no DJEN de 09/12 às 06:31 teve problema. Confira as intimações manualmente até normalizar.",
      detalhe: "OAB 12345/CE, página 1: o DJEN respondeu 500.",
    });
  });

  it("busca que não termina: rodando há pouco é normal; há mais de 15 minutos é alerta", () => {
    const ok = exec("2026-12-09T09:31:00Z", "ok");
    expect(avisoDoRobo([exec("2026-12-09T14:55:00Z", "rodando"), ok], AGORA).nivel).toBe("ok");
    const travada = avisoDoRobo([exec("2026-12-09T14:30:00Z", "rodando"), ok], AGORA);
    expect(travada).toMatchObject({ nivel: "alerta", texto: expect.stringMatching(/não terminou/) });
  });

  it("robô parado: mais de 20 horas sem busca certa é alerta", () => {
    const ontemMeioDia = exec("2026-12-08T15:31:00Z", "ok"); // 12:31 de ontem em Fortaleza
    // 06:00 de hoje (antes da busca da manhã): 17h30 depois — normal.
    expect(avisoDoRobo([ontemMeioDia], new Date("2026-12-09T09:00:00Z")).nivel).toBe("ok");
    // 12:00 de hoje: a busca das 06:30 não aconteceu — 23h30 depois — alerta.
    expect(avisoDoRobo([ontemMeioDia], AGORA)).toMatchObject({
      nivel: "alerta",
      texto: "A última busca no DJEN que deu certo foi em 08/12 às 12:31. O robô pode estar parado: confira as intimações manualmente.",
    });
  });

  it("não conseguiu ler as execuções: alerta", () => {
    expect(avisoDoRobo([], AGORA, true).nivel).toBe("alerta");
  });
});
