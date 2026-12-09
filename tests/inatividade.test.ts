import { describe, expect, it } from "vitest";
import { INATIVIDADE_MAXIMA_MS, inicioDoLogin, sessaoExpirada } from "@/lib/auth/inatividade";

// Login encerrado após 8 horas sem uso.

const agora = Date.UTC(2026, 11, 9, 18, 0, 0);
const hora = 60 * 60 * 1000;

describe("encerrar o login por inatividade", () => {
  it("o limite é de 8 horas", () => {
    expect(INATIVIDADE_MAXIMA_MS).toBe(8 * hora);
  });
  it("quem acabou de entrar (sem registro, login agora) continua", () => {
    expect(sessaoExpirada(undefined, agora - 5000, agora)).toBe(false);
  });
  it("sem registro e login há mais de 8 horas encerra (registro apagado não dá passe livre)", () => {
    expect(sessaoExpirada(undefined, agora - 9 * hora, agora)).toBe(true);
  });
  it("sem registro e sem hora do login continua (não tranca a pessoa fora; o registro é gravado em seguida)", () => {
    expect(sessaoExpirada(undefined, null, agora)).toBe(false);
  });
  it("com registro, vale o registro, não a hora do login", () => {
    expect(sessaoExpirada(String(agora - hora), agora - 20 * hora, agora)).toBe(false);
  });
  it("uso há 1 hora continua", () => {
    expect(sessaoExpirada(String(agora - hora), null, agora)).toBe(false);
  });
  it("exatamente 8 horas ainda continua; 1 segundo a mais encerra", () => {
    expect(sessaoExpirada(String(agora - 8 * hora), null, agora)).toBe(false);
    expect(sessaoExpirada(String(agora - 8 * hora - 1000), null, agora)).toBe(true);
  });
  it("computador esquecido aberto de um dia para o outro encerra", () => {
    expect(sessaoExpirada(String(agora - 15 * hora), null, agora)).toBe(true);
  });
  it("registro estragado encerra (na dúvida, pede login de novo)", () => {
    expect(sessaoExpirada("", null, agora)).toBe(true);
    expect(sessaoExpirada("abc", null, agora)).toBe(true);
    expect(sessaoExpirada("-5", null, agora)).toBe(true);
    expect(sessaoExpirada("1e20", null, agora)).toBe(true);
  });
  it("registro no futuro encerra (alguém mexeu no cookie); 30 segundos de diferença de relógio passam", () => {
    expect(sessaoExpirada(String(agora + 2 * hora), null, agora)).toBe(true);
    expect(sessaoExpirada(String(agora + 30_000), null, agora)).toBe(false);
  });
});

describe("hora do login no token", () => {
  it("usa a etapa mais recente (senha e depois código)", () => {
    expect(inicioDoLogin([{ method: "password", timestamp: 1000 }, { method: "totp", timestamp: 1060 }])).toBe(1_060_000);
  });
  it("sem a informação devolve nulo", () => {
    expect(inicioDoLogin(undefined)).toBeNull();
    expect(inicioDoLogin([])).toBeNull();
    expect(inicioDoLogin(["password"])).toBeNull();
    expect(inicioDoLogin([{ method: "password", timestamp: "x" }])).toBeNull();
  });
});
