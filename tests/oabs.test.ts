import { describe, expect, it } from "vitest";
import { codigoDoErroDaOab, validarOab } from "@/lib/djen/oabs";
import { USUARIOS, como, criarBanco } from "./banco/ambiente";

describe("validar OAB", () => {
  it("aceita com ou sem pontos e guarda só os dígitos", () => {
    expect(validarOab("12.345", "ce", " Gabriel ")).toEqual({ ok: true, numero: "12345", uf: "CE", advogado: "Gabriel" });
    expect(validarOab("012345", "CE", "")).toEqual({ ok: true, numero: "12345", uf: "CE", advogado: "" });
  });

  it("recusa número, UF ou nome inválidos", () => {
    expect(validarOab("12a45", "CE", "")).toEqual({ ok: false, erro: "numero-invalido" });
    expect(validarOab("", "CE", "")).toEqual({ ok: false, erro: "numero-invalido" });
    expect(validarOab("0", "CE", "")).toEqual({ ok: false, erro: "numero-invalido" });
    expect(validarOab("12345678", "CE", "")).toEqual({ ok: false, erro: "numero-invalido" });
    expect(validarOab("12345", "XX", "")).toEqual({ ok: false, erro: "uf-invalida" });
    expect(validarOab("12345", "CE", "x".repeat(121))).toEqual({ ok: false, erro: "nome-longo" });
  });

  it("mensagens dos erros do banco", () => {
    expect(codigoDoErroDaOab({ code: "23505" })).toBe("ja-cadastrada");
    expect(codigoDoErroDaOab({ code: "42501" })).toBe("sem-permissao");
    expect(codigoDoErroDaOab({ code: "x" })).toBe("falha");
  });
});

describe("OABs monitoradas no banco", () => {
  it("sócio cadastra; advogado e estagiário só veem; repetida é recusada", async () => {
    const db = await criarBanco();
    await como(db, USUARIOS.socio, `insert into oabs_monitoradas (numero, uf, advogado) values ('12345', 'CE', 'Fictício')`);
    for (const u of [USUARIOS.advogado, USUARIOS.estagiario]) {
      await expect(como(db, u, `insert into oabs_monitoradas (numero, uf) values ('999', 'CE')`)).rejects.toThrow(/row-level security/);
      const r = await como(db, u, `update oabs_monitoradas set ativo = false`);
      expect(r.affectedRows).toBe(0);
      const ver = await como(db, u, `select numero from oabs_monitoradas`);
      expect(ver.rows).toHaveLength(1);
    }
    await expect(
      como(db, USUARIOS.socio, `insert into oabs_monitoradas (numero, uf) values ('12345', 'CE')`),
    ).rejects.toThrow(/duplicate key|unique/);
  });
});

describe("apagar OAB", () => {
  async function bancoComOab() {
    const db = await criarBanco();
    await como(db, USUARIOS.socio, `insert into oabs_monitoradas (numero, uf) values ('12345', 'CE')`);
    const id = (await db.query<{ id: string }>(`select id from oabs_monitoradas`)).rows[0]!.id;
    return { db, id };
  }

  it("quem tem \"config\" (sócio) apaga, e a exclusão fica na auditoria com os dados da OAB", async () => {
    const { db, id } = await bancoComOab();
    const r = await como(db, USUARIOS.socio, `delete from oabs_monitoradas where id = $1`, [id]);
    expect(r.affectedRows).toBe(1);
    const a = await db.query<{ usuario: string; antes: { numero: string; uf: string } }>(
      `select usuario, antes from auditoria where tabela = 'oabs_monitoradas' and acao = 'DELETE'`,
    );
    expect(a.rows).toEqual([{ usuario: USUARIOS.socio, antes: expect.objectContaining({ numero: "12345", uf: "CE" }) }]);
  });

  it("advogado e estagiário (sem \"config\") não apagam", async () => {
    const { db, id } = await bancoComOab();
    for (const u of [USUARIOS.advogado, USUARIOS.estagiario]) {
      const r = await como(db, u, `delete from oabs_monitoradas where id = $1`, [id]);
      expect(r.affectedRows).toBe(0);
    }
    const n = await db.query<{ n: number }>(`select count(*)::int as n from oabs_monitoradas`);
    expect(n.rows[0]!.n).toBe(1);
  });
});
