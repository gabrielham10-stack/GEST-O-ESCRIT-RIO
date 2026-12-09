import { describe, expect, it } from "vitest";
import { consultaDoResultado, lerResultadoDaBusca, mensagemDaBusca, resultadoDaBusca } from "@/lib/djen/buscar-agora";

// Mensagens do botão "Buscar no DJEN agora".

describe("resposta do banco", () => {
  it("sem erro: busca pedida", () => {
    expect(resultadoDaBusca(null)).toEqual({ codigo: "pedida" });
  });
  it("cada recusa vira a mensagem certa", () => {
    expect(resultadoDaBusca({ code: "RB001" })).toEqual({ codigo: "em-andamento" });
    expect(resultadoDaBusca({ code: "RB002", details: "3" })).toEqual({ codigo: "cedo", minutos: 3 });
    expect(resultadoDaBusca({ code: "RB002", details: "lixo" })).toEqual({ codigo: "cedo", minutos: 5 });
    expect(resultadoDaBusca({ code: "42501" })).toEqual({ codigo: "sem-permissao" });
    expect(resultadoDaBusca({ code: "RB003" })).toEqual({ codigo: "nao-configurado" });
    expect(resultadoDaBusca({ code: "XX000" })).toEqual({ codigo: "falha" });
  });
});

describe("endereço da tela", () => {
  it("ida e volta preservam o resultado", () => {
    for (const r of [{ codigo: "pedida" }, { codigo: "cedo", minutos: 2 }, { codigo: "nao-configurado" }] as const) {
      const p = new URLSearchParams(consultaDoResultado(r));
      expect(lerResultadoDaBusca(p.get("busca") ?? undefined, p.get("min") ?? undefined)).toEqual(r);
    }
  });
  it("valores estranhos são ignorados ou limitados", () => {
    expect(lerResultadoDaBusca("<script>", undefined)).toBeNull();
    expect(lerResultadoDaBusca(undefined, undefined)).toBeNull();
    expect(lerResultadoDaBusca("cedo", "999")).toEqual({ codigo: "cedo", minutos: 5 });
  });
  it("mensagens no singular e no plural", () => {
    expect(mensagemDaBusca({ codigo: "cedo", minutos: 1 }).texto).toContain("em 1 minuto.");
    expect(mensagemDaBusca({ codigo: "cedo", minutos: 4 }).texto).toContain("em 4 minutos.");
    expect(mensagemDaBusca({ codigo: "pedida" }).tipo).toBe("sucesso");
  });
});
