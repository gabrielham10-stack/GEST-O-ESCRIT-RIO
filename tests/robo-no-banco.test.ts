import type { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it } from "vitest";
import { USUARIOS, como, comoServidor, criarBanco } from "./banco/ambiente";

// Robô do DJEN no banco: importa sem duplicar, deixa o banco calcular o prazo, marca cancelamentos
// e registra cada execução. Só o robô (servidor) faz isso.

let db: PGlite;

interface Resultado {
  novas: number;
  ja_existiam: number;
  canceladas: number;
  erros: string[];
}

function publicacao(djen_id: string, campos: Record<string, unknown> = {}) {
  return {
    djen_id,
    cancelada: false,
    tipo: "Intimação",
    processo: "0001234-55.2026.8.06.0001",
    classe: "Procedimento Comum Cível",
    tribunal: "TJCE",
    orgao: "1ª Vara Cível",
    polo_ativo: "Autor Fictício",
    polo_passivo: "Réu Fictício",
    teor: "Intime-se para manifestação no prazo de 15 (quinze) dias.",
    link: "https://comunicaapi.pje.jus.br/api/v1/comunicacao/x/certidao",
    disponibilizacao: "2026-11-04",
    prazo_dias: 15,
    contagem: "uteis",
    ...campos,
  };
}

async function importar(lista: unknown[]): Promise<Resultado> {
  const r = await comoServidor<{ r: Resultado }>(db, `select importar_publicacoes_djen($1::jsonb) as r`, [JSON.stringify(lista)]);
  return r.rows[0]!.r;
}

async function tarefaDoDjen(djenId: string) {
  const r = await db.query<{
    fonte: string;
    vencimento: string | null;
    vencimento_sugerido: string | null;
    prazo_conferido: boolean;
    criado_por: string | null;
    djen_cancelada_em: string | null;
  }>(
    `select fonte, vencimento::text, vencimento_sugerido::text, prazo_conferido, criado_por, djen_cancelada_em::text
     from tarefas where djen_id = $1`,
    [djenId],
  );
  return r.rows[0];
}

beforeEach(async () => {
  db = await criarBanco();
});

describe("importar publicações", () => {
  it("cria a tarefa com o prazo calculado pelo banco, como 'conferir'", async () => {
    expect(await importar([publicacao("1001")])).toEqual({ novas: 1, ja_existiam: 0, canceladas: 0, erros: [] });
    expect(await tarefaDoDjen("1001")).toEqual({
      fonte: "DJEN",
      vencimento: "2026-11-27", // 04/11 + 15 dias úteis, com o feriado de 20/11 (mesmo cálculo das tarefas manuais)
      vencimento_sugerido: "2026-11-27",
      prazo_conferido: false,
      criado_por: null, // a auditoria mostra que foi o robô
      djen_cancelada_em: null,
    });
  });

  it("sem dias no texto, entra sem prazo (a tela mostra 'Prazo a definir')", async () => {
    await importar([publicacao("1002", { prazo_dias: null })]);
    const t = await tarefaDoDjen("1002");
    expect(t!.vencimento).toBeNull();
    expect(t!.prazo_conferido).toBe(false);
  });

  it("não duplica: a mesma publicação, de novo, não cria outra tarefa", async () => {
    await importar([publicacao("1003")]);
    expect(await importar([publicacao("1003"), publicacao("1004")])).toEqual({
      novas: 1,
      ja_existiam: 1,
      canceladas: 0,
      erros: [],
    });
    const n = await db.query<{ n: number }>(`select count(*)::int as n from tarefas where djen_id in ('1003','1004')`);
    expect(n.rows[0]!.n).toBe(2);
  });

  it("uma publicação com problema não impede as outras, e o código dela volta como erro", async () => {
    const r = await importar([
      publicacao("1005"),
      publicacao("1006", { disponibilizacao: "data-ruim" }),
      publicacao("1007", { tipo: "Tipo inexistente" }),
      publicacao("", {}),
      publicacao("1008"),
    ]);
    expect(r).toEqual({ novas: 2, ja_existiam: 0, canceladas: 0, erros: ["1006", "1007", ""] });
  });

  it("publicação cancelada marca a tarefa (sem apagar) e fica na auditoria", async () => {
    await importar([publicacao("1009")]);
    expect(await importar([publicacao("1009", { cancelada: true })])).toMatchObject({ canceladas: 1, novas: 0 });
    expect((await tarefaDoDjen("1009"))!.djen_cancelada_em).not.toBeNull();
    // Ver o cancelamento de novo não conta de novo.
    expect(await importar([publicacao("1009", { cancelada: true })])).toMatchObject({ canceladas: 0 });
    const a = await db.query<{ n: number }>(
      `select count(*)::int as n from auditoria where tabela = 'tarefas' and acao = 'UPDATE' and depois->>'djen_cancelada_em' is not null`,
    );
    expect(a.rows[0]!.n).toBe(1);
  });

  it("publicação que já chega cancelada não vira tarefa", async () => {
    expect(await importar([publicacao("1010", { cancelada: true })])).toMatchObject({ novas: 0, canceladas: 0 });
    expect(await tarefaDoDjen("1010")).toBeUndefined();
  });

  it("recusa o que não é lista", async () => {
    await expect(comoServidor(db, `select importar_publicacoes_djen('{}'::jsonb)`)).rejects.toThrow(/lista/);
  });
});

describe("só o robô importa", () => {
  it("ninguém da equipe chama a importação — nem o sócio", async () => {
    await expect(
      como(db, USUARIOS.socio, `select importar_publicacoes_djen($1::jsonb)`, [JSON.stringify([publicacao("2001")])]),
    ).rejects.toThrow(/permission denied/);
  });

  it("ninguém da equipe cria tarefa fingindo que veio do DJEN", async () => {
    await expect(
      como(db, USUARIOS.socio, `insert into tarefas (processo, fonte) values ('x', 'DJEN')`),
    ).rejects.toThrow(/Só o robô/);
    await expect(
      como(db, USUARIOS.socio, `insert into tarefas (processo, djen_id) values ('x', '2002')`),
    ).rejects.toThrow(/Só o robô/);
  });

  it("ninguém da equipe marca nem desfaz o cancelamento", async () => {
    await importar([publicacao("2003")]);
    await expect(
      como(db, USUARIOS.socio, `update tarefas set djen_cancelada_em = now() where djen_id = '2003'`),
    ).rejects.toThrow(/Só o robô/);
    await importar([publicacao("2003", { cancelada: true })]);
    await expect(
      como(db, USUARIOS.socio, `update tarefas set djen_cancelada_em = null where djen_id = '2003'`),
    ).rejects.toThrow(/Só o robô/);
  });

  it("a equipe trabalha normalmente na tarefa importada (etapa, conferir, finalizar)", async () => {
    await importar([publicacao("2004")]);
    const r = await como(
      db,
      USUARIOS.advogado,
      `update tarefas set etapa = 'Em revisão', prazo_conferido = true, status = 'finalizada' where djen_id = '2004'`,
    );
    expect(r.affectedRows).toBe(1);
  });

  it("tarefa manual continua funcionando como antes", async () => {
    const r = await como(db, USUARIOS.estagiario, `insert into tarefas (processo) values ('Manual')`);
    expect(r.affectedRows).toBe(1);
  });
});

describe("registro das execuções", () => {
  it("o robô registra; a equipe lê; ninguém da equipe grava ou altera", async () => {
    await comoServidor(db, `insert into robo_execucoes (situacao, oabs, encontradas, novas) values ('ok', 2, 5, 3)`);
    const lido = await como<{ novas: number }>(db, USUARIOS.estagiario, `select novas from robo_execucoes`);
    expect(lido.rows).toEqual([{ novas: 3 }]);
    await expect(como(db, USUARIOS.socio, `insert into robo_execucoes (situacao) values ('ok')`)).rejects.toThrow(
      /permission denied/,
    );
    await expect(como(db, USUARIOS.socio, `update robo_execucoes set situacao = 'ok'`)).rejects.toThrow(/permission denied/);
    await expect(como(db, USUARIOS.socio, `delete from robo_execucoes`)).rejects.toThrow(/permission denied/);
  });

  it("quem não é da equipe não lê as execuções", async () => {
    await comoServidor(db, `insert into robo_execucoes (situacao) values ('erro')`);
    const r = await como(db, USUARIOS.desconhecido, `select * from robo_execucoes`);
    expect(r.rows).toHaveLength(0);
  });

  it("só aceita as situações rodando, ok e erro", async () => {
    await expect(comoServidor(db, `insert into robo_execucoes (situacao) values ('talvez')`)).rejects.toThrow(/check/);
  });
});
