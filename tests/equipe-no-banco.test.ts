import type { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it } from "vitest";
import { USUARIOS, como, comoSemMfa, criarBanco } from "./banco/ambiente";

// Regras da equipe que valem NO BANCO, mesmo para quem tentar fora das telas.

let db: PGlite;

const NOVO = "00000000-0000-0000-0000-000000000010"; // tem login, ainda não está na equipe
const SOCIO2 = USUARIOS.outroSocio;

async function perfil(id: string) {
  const r = await db.query<{ papel: string; ativo: boolean; permissoes: Record<string, boolean> }>(
    `select papel, ativo, permissoes from perfis where id = $1`,
    [id],
  );
  return r.rows[0];
}

async function segundoSocio() {
  await db.exec(`
    insert into auth.users (id, email) values ('${SOCIO2}', 'socio2@teste');
    insert into perfis (id, nome, papel) values ('${SOCIO2}', 'Segundo sócio', 'socio');
  `);
}

beforeEach(async () => {
  db = await criarBanco();
  await db.exec(`insert into auth.users (id, email) values ('${NOVO}', 'Nova.Pessoa@Teste')`);
});

describe("adicionar à equipe pelo e-mail", () => {
  it("sócio adiciona quem já tem login (e-mail sem diferença de maiúsculas)", async () => {
    const r = await como<{ id: string }>(db, USUARIOS.socio, `select adicionar_a_equipe($1, $2, $3) as id`, [
      " nova.pessoa@teste ",
      " Nova Pessoa ",
      "estagiario",
    ]);
    expect(r.rows[0]!.id).toBe(NOVO);
    expect(await perfil(NOVO)).toEqual({ papel: "estagiario", ativo: true, permissoes: {} });
    const nome = await db.query<{ nome: string }>(`select nome from perfis where id = $1`, [NOVO]);
    expect(nome.rows[0]!.nome).toBe("Nova Pessoa");
  });

  it("e-mail sem login dá mensagem clara", async () => {
    await expect(
      como(db, USUARIOS.socio, `select adicionar_a_equipe('ninguem@teste', 'X', 'advogado')`),
    ).rejects.toThrow(/Não existe login com esse e-mail/);
  });

  it("quem já está na equipe não é adicionado de novo", async () => {
    await expect(
      como(db, USUARIOS.socio, `select adicionar_a_equipe('advogado@teste', 'X', 'advogado')`),
    ).rejects.toThrow(/já está na equipe/);
  });

  it("advogado e estagiário NÃO adicionam ninguém", async () => {
    for (const u of [USUARIOS.advogado, USUARIOS.estagiario]) {
      await expect(
        como(db, u, `select adicionar_a_equipe('nova.pessoa@teste', 'X', 'estagiario')`),
      ).rejects.toThrow(/não permite gerenciar a equipe/);
    }
    await expect(
      como(db, USUARIOS.advogado, `insert into perfis (id, nome, papel) values ($1, 'X', 'estagiario')`, [NOVO]),
    ).rejects.toThrow(/row-level security/);
    expect(await perfil(NOVO)).toBeUndefined();
  });

  it("nem o sócio, sem MFA, adiciona alguém", async () => {
    await expect(
      comoSemMfa(db, USUARIOS.socio, `select adicionar_a_equipe('nova.pessoa@teste', 'X', 'estagiario')`),
    ).rejects.toThrow(/não permite gerenciar a equipe/);
  });

  it("papel inválido é recusado", async () => {
    await expect(
      como(db, USUARIOS.socio, `select adicionar_a_equipe('nova.pessoa@teste', 'X', 'chefe')`),
    ).rejects.toThrow(/check constraint/);
  });
});

describe("só sócio faz sócio", () => {
  beforeEach(async () => {
    // Advogado de confiança, com a permissão de gerenciar a equipe.
    await db.query(`update perfis set permissoes = '{"equipe": true}' where id = $1`, [USUARIOS.advogado]);
  });

  it("advogado com permissão 'equipe' adiciona estagiário, mas NÃO sócio", async () => {
    await expect(
      como(db, USUARIOS.advogado, `select adicionar_a_equipe('nova.pessoa@teste', 'X', 'socio')`),
    ).rejects.toThrow(/Só um sócio/);
    await como(db, USUARIOS.advogado, `select adicionar_a_equipe('nova.pessoa@teste', 'X', 'estagiario')`);
    expect((await perfil(NOVO))!.papel).toBe("estagiario");
  });

  it("advogado com permissão 'equipe' NÃO promove ninguém a sócio", async () => {
    await expect(
      como(db, USUARIOS.advogado, `update perfis set papel = 'socio' where id = $1`, [USUARIOS.estagiario]),
    ).rejects.toThrow(/Só um sócio/);
    expect((await perfil(USUARIOS.estagiario))!.papel).toBe("estagiario");
  });

  it("advogado com permissão 'equipe' NÃO rebaixa, desativa nem altera sócio", async () => {
    await segundoSocio();
    for (const sql of [
      `update perfis set papel = 'advogado' where id = $1`,
      `update perfis set ativo = false where id = $1`,
      `update perfis set permissoes = '{"excluir": false}' where id = $1`,
    ]) {
      await expect(como(db, USUARIOS.advogado, sql, [SOCIO2])).rejects.toThrow(/Só um sócio/);
    }
    expect(await perfil(SOCIO2)).toEqual({ papel: "socio", ativo: true, permissoes: {} });
  });

  it("sócio promove a sócio", async () => {
    await como(db, USUARIOS.socio, `update perfis set papel = 'socio' where id = $1`, [USUARIOS.advogado]);
    expect((await perfil(USUARIOS.advogado))!.papel).toBe("socio");
  });
});

describe("ninguém mexe no próprio acesso", () => {
  it("sócio não altera o próprio papel, permissões nem se desativa", async () => {
    await segundoSocio();
    for (const sql of [
      `update perfis set papel = 'advogado' where id = $1`,
      `update perfis set permissoes = '{"excluir": false}' where id = $1`,
      `update perfis set ativo = false where id = $1`,
    ]) {
      await expect(como(db, USUARIOS.socio, sql, [USUARIOS.socio])).rejects.toThrow(/próprio papel/);
    }
    expect(await perfil(USUARIOS.socio)).toEqual({ papel: "socio", ativo: true, permissoes: {} });
  });

  it("advogado com permissão 'equipe' não se dá mais permissões", async () => {
    await db.query(`update perfis set permissoes = '{"equipe": true}' where id = $1`, [USUARIOS.advogado]);
    await expect(
      como(db, USUARIOS.advogado, `update perfis set permissoes = '{"equipe": true, "excluir": true}' where id = $1`, [
        USUARIOS.advogado,
      ]),
    ).rejects.toThrow(/próprio papel/);
  });

  it("pode corrigir o próprio nome", async () => {
    const r = await como(db, USUARIOS.socio, `update perfis set nome = 'Sócia Fulana' where id = $1`, [USUARIOS.socio]);
    expect(r.affectedRows).toBe(1);
  });

  it("ninguém troca a identificação de uma pessoa", async () => {
    await expect(
      como(db, USUARIOS.socio, `update perfis set id = $2 where id = $1`, [USUARIOS.estagiario, NOVO]),
    ).rejects.toThrow(/identificação/);
  });
});

describe("sempre pelo menos um sócio ativo", () => {
  it("o último sócio não pode ser desativado nem rebaixado — nem pelo administrador do banco", async () => {
    await expect(db.query(`update perfis set ativo = false where id = $1`, [USUARIOS.socio])).rejects.toThrow(
      /pelo menos um sócio ativo/,
    );
    await expect(db.query(`update perfis set papel = 'advogado' where id = $1`, [USUARIOS.socio])).rejects.toThrow(
      /pelo menos um sócio ativo/,
    );
    await expect(db.query(`delete from perfis where id = $1`, [USUARIOS.socio])).rejects.toThrow(
      /pelo menos um sócio ativo/,
    );
  });

  it("com dois sócios, um desativa o outro; o que sobra não pode sair", async () => {
    await segundoSocio();
    await como(db, USUARIOS.socio, `update perfis set ativo = false where id = $1`, [SOCIO2]);
    expect((await perfil(SOCIO2))!.ativo).toBe(false);
    // Sócio desativado não tem mais acesso a nada, nem para reverter.
    const r = await como(db, SOCIO2, `update perfis set ativo = true where id = $1`, [SOCIO2]);
    expect(r.affectedRows).toBe(0);
    await expect(db.query(`update perfis set ativo = false where id = $1`, [USUARIOS.socio])).rejects.toThrow(
      /pelo menos um sócio ativo/,
    );
  });
});

describe("desativar e reativar", () => {
  it("sócio desativa: a pessoa deixa de ver tudo na hora; reativada, volta a ver", async () => {
    await como(db, USUARIOS.advogado, `insert into tarefas (processo, disponibilizacao, prazo_dias) values ('1', '2026-11-04', 15)`);
    await como(db, USUARIOS.socio, `update perfis set ativo = false where id = $1`, [USUARIOS.estagiario]);
    const nada = await como(db, USUARIOS.estagiario, `select id from tarefas`);
    expect(nada.rows).toHaveLength(0);
    await expect(
      como(db, USUARIOS.estagiario, `insert into tarefas (processo, disponibilizacao, prazo_dias) values ('2', '2026-11-04', 15)`),
    ).rejects.toThrow(/row-level security/);

    await como(db, USUARIOS.socio, `update perfis set ativo = true where id = $1`, [USUARIOS.estagiario]);
    const tudo = await como(db, USUARIOS.estagiario, `select id from tarefas`);
    expect(tudo.rows).toHaveLength(1);
  });
});

describe("ajustes individuais válidos", () => {
  it("aceita permissões existentes com sim/não", async () => {
    await como(db, USUARIOS.socio, `update perfis set permissoes = '{"designar": true, "importar": false}' where id = $1`, [
      USUARIOS.estagiario,
    ]);
    const r = await como<{ ok: boolean }>(db, USUARIOS.estagiario, `select permissao('designar') as ok`);
    expect(r.rows[0]!.ok).toBe(true);
  });

  it("recusa nome de permissão inexistente ou valor que não seja sim/não", async () => {
    for (const p of ['{"designr": true}', '{"designar": "sim"}', '{"designar": 1}', '{"designar": null}']) {
      await expect(
        como(db, USUARIOS.socio, `update perfis set permissoes = $2::jsonb where id = $1`, [USUARIOS.estagiario, p]),
      ).rejects.toThrow(/perfis_permissoes_validas/);
    }
  });
});

describe("e-mails da equipe", () => {
  it("só quem gerencia a equipe vê os e-mails", async () => {
    const socio = await como<{ email: string }>(db, USUARIOS.socio, `select email from emails_da_equipe() order by email`);
    expect(socio.rows.map((r) => r.email)).toEqual(["advogado@teste", "confianca@teste", "estagiario@teste", "socio@teste"]);
    for (const u of [USUARIOS.advogado, USUARIOS.estagiario]) {
      const r = await como(db, u, `select * from emails_da_equipe()`);
      expect(r.rows).toHaveLength(0);
    }
    const semMfa = await comoSemMfa(db, USUARIOS.socio, `select * from emails_da_equipe()`);
    expect(semMfa.rows).toHaveLength(0);
  });
});

describe("auditoria da equipe", () => {
  it("registra quem adicionou e quem alterou", async () => {
    await como(db, USUARIOS.socio, `select adicionar_a_equipe('nova.pessoa@teste', 'Nova', 'estagiario')`);
    await como(db, USUARIOS.socio, `update perfis set papel = 'advogado' where id = $1`, [NOVO]);
    const r = await db.query<{ usuario: string; acao: string; papel: string }>(
      `select usuario, acao, depois->>'papel' as papel from auditoria where tabela = 'perfis' and registro_id = $1 order by id`,
      [NOVO],
    );
    expect(r.rows).toEqual([
      { usuario: USUARIOS.socio, acao: "INSERT", papel: "estagiario" },
      { usuario: USUARIOS.socio, acao: "UPDATE", papel: "advogado" },
    ]);
  });
});
