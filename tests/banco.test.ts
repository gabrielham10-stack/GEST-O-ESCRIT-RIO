import type { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it } from "vitest";
import { USUARIOS, como, comoSemMfa, comoServidor, criarBanco } from "./banco/ambiente";

// Estes testes provam que as regras valem NO BANCO: mesmo alguém com conhecimento técnico,
// fora das telas, não consegue fazer o que o papel dele não permite.

let db: PGlite;

async function criarTarefa(usuario: (typeof USUARIOS)[keyof typeof USUARIOS] = USUARIOS.advogado) {
  const r = await como<{ id: string }>(
    db,
    usuario,
    `insert into tarefas (processo, disponibilizacao, prazo_dias, vencimento_sugerido, vencimento)
     values ('0001234-55.2026.8.06.0001', '2026-11-04', 15, '2026-11-27', '2026-11-27')
     returning id`,
  );
  return r.rows[0]!.id;
}

async function tarefa(id: string) {
  const r = await db.query<{ status: string; vencimento: string | null; responsavel: string | null; prazo_conferido: boolean; prazo_conferido_por: string | null; finalizada_em: string | null }>(
    `select status, vencimento::text, responsavel, prazo_conferido, prazo_conferido_por, finalizada_em::text from tarefas where id = $1`,
    [id],
  );
  return r.rows[0];
}

beforeEach(async () => {
  db = await criarBanco();
});

describe("acesso", () => {
  it("quem não é da equipe não vê nada", async () => {
    await criarTarefa();
    const r = await como(db, USUARIOS.desconhecido, `select * from tarefas`);
    expect(r.rows).toHaveLength(0);
    const p = await como(db, USUARIOS.desconhecido, `select * from perfis`);
    expect(p.rows).toHaveLength(0);
  });

  it("quem não é da equipe não cria tarefa", async () => {
    await expect(
      como(db, USUARIOS.desconhecido, `insert into tarefas (processo) values ('x')`),
    ).rejects.toThrow(/row-level security/);
  });

  it("pessoa desativada perde o acesso", async () => {
    await criarTarefa();
    await db.query(`update perfis set ativo = false where id = $1`, [USUARIOS.advogado]);
    const r = await como(db, USUARIOS.advogado, `select * from tarefas`);
    expect(r.rows).toHaveLength(0);
  });

  it("visitante sem login não acessa nenhuma tabela", async () => {
    await db.exec(`set role anon`);
    await expect(db.query(`select * from tarefas`)).rejects.toThrow(/permission denied/);
    await db.exec(`reset role`);
  });
});

describe("segunda etapa de segurança (MFA)", () => {
  it("quem entrou só com a senha não vê tarefas, equipe nem auditoria", async () => {
    await criarTarefa();
    const t = await comoSemMfa(db, USUARIOS.advogado, `select * from tarefas`);
    expect(t.rows).toHaveLength(0);
    const p = await comoSemMfa(db, USUARIOS.advogado, `select * from perfis`);
    expect(p.rows).toHaveLength(0);
    const a = await comoSemMfa(db, USUARIOS.advogado, `select * from auditoria`);
    expect(a.rows).toHaveLength(0);
  });

  it("quem entrou só com a senha não cria tarefa", async () => {
    await expect(
      comoSemMfa(db, USUARIOS.advogado, `insert into tarefas (processo) values ('x')`),
    ).rejects.toThrow(/row-level security/);
  });

  it("nem o sócio, sem MFA, altera ou exclui tarefa ou mexe na equipe", async () => {
    const id = await criarTarefa();
    const u = await comoSemMfa(db, USUARIOS.socio, `update tarefas set etapa = 'Em revisão' where id = $1`, [id]);
    expect(u.affectedRows).toBe(0);
    const d = await comoSemMfa(db, USUARIOS.socio, `delete from tarefas where id = $1`, [id]);
    expect(d.affectedRows).toBe(0);
    const p = await comoSemMfa(db, USUARIOS.socio, `update perfis set papel = 'socio' where id = $1`, [USUARIOS.estagiario]);
    expect(p.affectedRows).toBe(0);
    const t = await tarefa(id);
    expect(t).toBeDefined(); // a tarefa continua lá
  });

  it("sem MFA, nenhuma permissão vale", async () => {
    const r = await comoSemMfa<{ ok: boolean }>(db, USUARIOS.socio, `select permissao('excluir') as ok`);
    expect(r.rows[0]!.ok).toBe(false);
  });
});

describe("estagiário", () => {
  it("vê e cria tarefas", async () => {
    const id = await criarTarefa(USUARIOS.estagiario);
    const r = await como(db, USUARIOS.estagiario, `select id from tarefas`);
    expect(r.rows).toHaveLength(1);
    expect(id).toBeTruthy();
  });

  it("muda a etapa e as anotações", async () => {
    const id = await criarTarefa();
    await como(db, USUARIOS.estagiario, `update tarefas set etapa = 'Em elaboração', notas = 'minuta pronta' where id = $1`, [id]);
    const r = await db.query<{ etapa: string }>(`select etapa from tarefas where id = $1`, [id]);
    expect(r.rows[0]!.etapa).toBe("Em elaboração");
  });

  it("NÃO finaliza tarefa", async () => {
    const id = await criarTarefa();
    await expect(
      como(db, USUARIOS.estagiario, `update tarefas set status = 'finalizada' where id = $1`, [id]),
    ).rejects.toThrow(/não permite finalizar/);
    expect((await tarefa(id))!.status).toBe("aberta");
  });

  it("NÃO altera o prazo fatal", async () => {
    const id = await criarTarefa();
    await expect(
      como(db, USUARIOS.estagiario, `update tarefas set vencimento = '2026-12-30' where id = $1`, [id]),
    ).rejects.toThrow(/não permite alterar o prazo/);
    expect((await tarefa(id))!.vencimento).toBe("2026-11-27");
  });

  it("NÃO marca prazo como conferido, nem ao criar", async () => {
    const id = await criarTarefa();
    await expect(
      como(db, USUARIOS.estagiario, `update tarefas set prazo_conferido = true where id = $1`, [id]),
    ).rejects.toThrow(/não permite alterar o prazo/);
    await expect(
      como(db, USUARIOS.estagiario, `insert into tarefas (processo, prazo_conferido) values ('x', true)`),
    ).rejects.toThrow(/conferido/);
  });

  it("NÃO designa tarefas", async () => {
    const id = await criarTarefa();
    await expect(
      como(db, USUARIOS.estagiario, `update tarefas set responsavel = $2 where id = $1`, [id, USUARIOS.estagiario]),
    ).rejects.toThrow(/não permite designar/);
  });

  it("NÃO exclui tarefas (a exclusão simplesmente não acontece)", async () => {
    const id = await criarTarefa();
    const r = await como(db, USUARIOS.estagiario, `delete from tarefas where id = $1`, [id]);
    expect(r.affectedRows).toBe(0);
    expect(await tarefa(id)).toBeDefined();
  });

  it("NÃO muda o próprio papel", async () => {
    const r = await como(db, USUARIOS.estagiario, `update perfis set papel = 'socio' where id = $1`, [USUARIOS.estagiario]);
    expect(r.affectedRows).toBe(0);
    const p = await db.query<{ papel: string }>(`select papel from perfis where id = $1`, [USUARIOS.estagiario]);
    expect(p.rows[0]!.papel).toBe("estagiario");
  });

  it("NÃO altera configurações (OABs, feriados, etiquetas)", async () => {
    await expect(
      como(db, USUARIOS.estagiario, `insert into oabs_monitoradas (numero, uf) values ('12345', 'CE')`),
    ).rejects.toThrow(/row-level security/);
    const r = await como(db, USUARIOS.estagiario, `delete from feriados`);
    expect(r.affectedRows).toBe(0);
  });
});

describe("ajuste individual de permissão", () => {
  it("estagiária com permissão extra consegue finalizar", async () => {
    const id = await criarTarefa();
    await como(db, USUARIOS.estagiarioDeConfianca, `update tarefas set status = 'finalizada' where id = $1`, [id]);
    const t = await tarefa(id);
    expect(t!.status).toBe("finalizada");
    expect(t!.finalizada_em).not.toBeNull();
  });

  it("mas continua sem poder alterar prazo", async () => {
    const id = await criarTarefa();
    await expect(
      como(db, USUARIOS.estagiarioDeConfianca, `update tarefas set vencimento = '2026-12-30' where id = $1`, [id]),
    ).rejects.toThrow(/prazo/);
  });
});

describe("advogado", () => {
  it("finaliza, confere prazo e designa", async () => {
    const id = await criarTarefa();
    await como(
      db,
      USUARIOS.advogado,
      `update tarefas set prazo_conferido = true, responsavel = $2, status = 'finalizada' where id = $1`,
      [id, USUARIOS.estagiario],
    );
    const t = await tarefa(id);
    expect(t!.status).toBe("finalizada");
    expect(t!.prazo_conferido).toBe(true);
    expect(t!.prazo_conferido_por).toBe(USUARIOS.advogado); // registrado pelo banco, não pela tela
    expect(t!.responsavel).toBe(USUARIOS.estagiario);
  });

  it("NÃO exclui tarefas", async () => {
    const id = await criarTarefa();
    const r = await como(db, USUARIOS.advogado, `delete from tarefas where id = $1`, [id]);
    expect(r.affectedRows).toBe(0);
  });

  it("NÃO gerencia a equipe", async () => {
    const r = await como(db, USUARIOS.advogado, `update perfis set papel = 'estagiario' where id = $1`, [USUARIOS.socio]);
    expect(r.affectedRows).toBe(0);
  });
});

describe("sócio", () => {
  it("exclui tarefas e gerencia a equipe", async () => {
    const id = await criarTarefa();
    const r = await como(db, USUARIOS.socio, `delete from tarefas where id = $1`, [id]);
    expect(r.affectedRows).toBe(1);
    const p = await como(db, USUARIOS.socio, `update perfis set permissoes = '{"designar": true}' where id = $1`, [USUARIOS.estagiario]);
    expect(p.affectedRows).toBe(1);
  });

  it("ninguém altera a autoria nem a origem da tarefa", async () => {
    const id = await criarTarefa();
    await expect(
      como(db, USUARIOS.socio, `update tarefas set criado_por = $2 where id = $1`, [id, USUARIOS.socio]),
    ).rejects.toThrow(/autoria/);
  });
});

describe("auditoria", () => {
  it("registra quem criou, alterou e excluiu, com o antes e o depois", async () => {
    const id = await criarTarefa(USUARIOS.advogado);
    await como(db, USUARIOS.estagiario, `update tarefas set etapa = 'Em revisão' where id = $1`, [id]);
    await como(db, USUARIOS.socio, `delete from tarefas where id = $1`, [id]);

    const r = await db.query<{ usuario: string; acao: string; etapa_antes: string | null; etapa_depois: string | null }>(
      `select usuario, acao, antes->>'etapa' as etapa_antes, depois->>'etapa' as etapa_depois
       from auditoria where tabela = 'tarefas' and registro_id = $1 order by id`,
      [id],
    );
    expect(r.rows).toEqual([
      { usuario: USUARIOS.advogado, acao: "INSERT", etapa_antes: null, etapa_depois: "A elaborar" },
      { usuario: USUARIOS.estagiario, acao: "UPDATE", etapa_antes: "A elaborar", etapa_depois: "Em revisão" },
      { usuario: USUARIOS.socio, acao: "DELETE", etapa_antes: "Em revisão", etapa_depois: null },
    ]);
  });

  it("a equipe lê a auditoria", async () => {
    await criarTarefa();
    const r = await como(db, USUARIOS.estagiario, `select * from auditoria where tabela = 'tarefas'`);
    expect(r.rows.length).toBeGreaterThan(0);
  });

  it("NINGUÉM apaga ou altera a auditoria — nem o sócio", async () => {
    await criarTarefa();
    await expect(como(db, USUARIOS.socio, `delete from auditoria`)).rejects.toThrow(/permission denied/);
    await expect(como(db, USUARIOS.socio, `update auditoria set acao = 'INSERT'`)).rejects.toThrow(/permission denied/);
    await expect(como(db, USUARIOS.socio, `insert into auditoria (tabela, registro_id, acao) values ('x','x','INSERT')`)).rejects.toThrow(/permission denied/);
  });

  it("nem o servidor apaga ou altera a auditoria", async () => {
    await criarTarefa();
    await expect(comoServidor(db, `delete from auditoria`)).rejects.toThrow(/não pode ser alterada/);
    await expect(comoServidor(db, `update auditoria set acao = 'INSERT'`)).rejects.toThrow(/não pode ser alterada/);
    await expect(comoServidor(db, `truncate auditoria`)).rejects.toThrow(/não pode ser alterada/);
  });
});

describe("robô do DJEN (servidor)", () => {
  it("importa publicação e não duplica a mesma publicação", async () => {
    // O prazo não é informado: o banco calcula (ver tests/prazo-no-banco.test.ts).
    const sql = `insert into tarefas (processo, fonte, djen_id, disponibilizacao, prazo_dias)
                 values ('3110912-60.2026.8.06.0001', 'DJEN', '806022858', '2026-12-03', 15)`;
    await comoServidor(db, sql);
    await expect(comoServidor(db, sql)).rejects.toThrow(/duplicate key|unique/);
    const a = await db.query<{ usuario: string | null }>(`select usuario from auditoria where tabela = 'tarefas'`);
    expect(a.rows[0]!.usuario).toBeNull(); // auditoria mostra que foi o robô
  });
});
