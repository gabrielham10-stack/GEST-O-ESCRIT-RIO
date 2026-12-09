import { describe, expect, it } from "vitest";
import { ROTA_ENTRAR, ROTA_INICIO, ROTA_MFA, destinoDoAcesso } from "@/lib/auth/destino";

// Estes testes provam a regra das telas: ninguém chega ao sistema sem login E sem MFA.
// (O banco também bloqueia por conta própria — ver tests/banco.test.ts, "segunda etapa de segurança".)

const semLogin = { logado: false, nivel: null };
const soSenha = { logado: true, nivel: "aal1" };
const completo = { logado: true, nivel: "aal2" };

describe("quem não entrou", () => {
  it("é levado à tela de entrar ao abrir o sistema", () => {
    expect(destinoDoAcesso(ROTA_INICIO, semLogin)).toBe(ROTA_ENTRAR);
  });
  it("não pula direto para a tela do código", () => {
    expect(destinoDoAcesso(ROTA_MFA, semLogin)).toBe(ROTA_ENTRAR);
  });
  it("consegue ver a tela de entrar", () => {
    expect(destinoDoAcesso(ROTA_ENTRAR, semLogin)).toBeNull();
  });
});

describe("quem entrou só com a senha (sem MFA)", () => {
  it("NÃO abre o sistema: é levado à tela do código", () => {
    expect(destinoDoAcesso(ROTA_INICIO, soSenha)).toBe(ROTA_MFA);
    expect(destinoDoAcesso("/qualquer/outra", soSenha)).toBe(ROTA_MFA);
  });
  it("vale também para quem ainda não cadastrou o aplicativo (nível desconhecido)", () => {
    expect(destinoDoAcesso(ROTA_INICIO, { logado: true, nivel: null })).toBe(ROTA_MFA);
  });
  it("consegue ver a tela do código", () => {
    expect(destinoDoAcesso(ROTA_MFA, soSenha)).toBeNull();
  });
});

describe("quem entrou com senha + MFA", () => {
  it("abre o sistema", () => {
    expect(destinoDoAcesso(ROTA_INICIO, completo)).toBeNull();
  });
  it("ao abrir as telas de entrar, volta para o início", () => {
    expect(destinoDoAcesso(ROTA_ENTRAR, completo)).toBe(ROTA_INICIO);
    expect(destinoDoAcesso(ROTA_MFA, completo)).toBe(ROTA_INICIO);
  });
});
