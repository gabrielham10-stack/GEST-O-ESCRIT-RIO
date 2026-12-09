import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { calcularPrazo, type Contagem } from "@/lib/prazos/calcular";
import { FERIADOS_PADRAO } from "@/lib/prazos/feriados";
import { USUARIOS, como, comoServidor, criarBanco } from "./banco/ambiente";

// O prazo fatal agora é calculado pelo banco. Estes testes provam que:
//  1. o cálculo do banco dá EXATAMENTE o mesmo resultado do cálculo testado em src/lib/prazos/calcular.ts;
//  2. ninguém digita a data do prazo, a não ser sócio/advogado com motivo (ajuste manual).

let db: PGlite;

interface LinhaPrazo {
  vencimento: string | null;
  vencimento_sugerido: string | null;
  prazo_conferido: boolean;
  prazo_conferido_por: string | null;
  ajuste_manual_motivo: string | null;
}

async function prazoDa(id: string): Promise<LinhaPrazo> {
  const r = await db.query<LinhaPrazo>(
    `select vencimento::text, vencimento_sugerido::text, prazo_conferido, prazo_conferido_por, ajuste_manual_motivo
     from tarefas where id = $1`,
    [id],
  );
  return r.rows[0]!;
}

/** Cria uma tarefa informando só os dados do prazo (disponibilizada em 04/11/2026, 15 dias úteis → 27/11/2026). */
async function criar(usuario: (typeof USUARIOS)[keyof typeof USUARIOS] = USUARIOS.advogado) {
  const r = await como<{ id: string }>(
    db,
    usuario,
    `insert into tarefas (processo, disponibilizacao, prazo_dias, contagem)
     values ('0001234-55.2026.8.06.0001', '2026-11-04', 15, 'uteis') returning id`,
  );
  return r.rows[0]!.id;
}

describe("o cálculo do banco é igual ao cálculo testado", () => {
  let banco: PGlite;
  beforeAll(async () => {
    banco = await criarBanco();
  });

  it("os feriados do banco são os mesmos da lista padrão", async () => {
    const r = await banco.query<{ data: string }>(`select data::text from feriados order by data`);
    expect(r.rows.map((f) => f.data)).toEqual(FERIADOS_PADRAO.map((f) => f.data).sort());
  });

  it("mesmo resultado em milhares de combinações (out/2026 a mar/2027, inclui recesso e feriados)", async () => {
    const r = await banco.query<{ disp: string; dias: number; contagem: Contagem; suspender: boolean; venc: string }>(`
      select d::date::text as disp, n as dias, c as contagem, s as suspender,
             calcular_vencimento(d::date, n, c, s)::text as venc
      from generate_series('2026-10-01'::date, '2027-03-31'::date, interval '1 day') d,
           unnest(array[1, 2, 5, 10, 15, 30]) n,
           unnest(array['uteis', 'corridos']) c,
           unnest(array[true, false]) s`);
    expect(r.rows.length).toBe(182 * 6 * 2 * 2);
    const diferentes = r.rows.filter(
      (l) =>
        calcularPrazo({ disponibilizacao: l.disp, dias: l.dias, contagem: l.contagem, suspenderNoRecesso: l.suspender })
          .vencimento !== l.venc,
    );
    expect(diferentes).toEqual([]);
  });

  it("recusa quantidade de dias fora de 1 a 365", async () => {
    await expect(banco.query(`select calcular_vencimento('2026-11-04', 0, 'uteis', true)`)).rejects.toThrow(/dias inválida/);
    await expect(banco.query(`select calcular_vencimento('2026-11-04', 366, 'uteis', true)`)).rejects.toThrow(/dias inválida/);
  });

  it("visitante sem login não usa o cálculo", async () => {
    await banco.exec(`set role anon`);
    await expect(banco.query(`select calcular_vencimento('2026-11-04', 15, 'uteis', true)`)).rejects.toThrow(/permission denied/);
    await banco.exec(`reset role`);
  });
});

describe("prazo calculado automaticamente", () => {
  beforeEach(async () => {
    db = await criarBanco();
  });

  it("ao criar, o banco calcula o prazo fatal (inclusive para estagiário)", async () => {
    const id = await criar(USUARIOS.estagiario);
    const p = await prazoDa(id);
    expect(p.vencimento_sugerido).toBe("2026-11-27");
    expect(p.vencimento).toBe("2026-11-27");
    expect(p.prazo_conferido).toBe(false);
    expect(p.ajuste_manual_motivo).toBeNull();
  });

  it("ninguém escolhe o prazo sugerido: o valor enviado é substituído pelo cálculo", async () => {
    const r = await como<{ id: string }>(
      db,
      USUARIOS.socio,
      `insert into tarefas (disponibilizacao, prazo_dias, vencimento_sugerido) values ('2026-11-04', 15, '2030-01-01') returning id`,
    );
    expect((await prazoDa(r.rows[0]!.id)).vencimento_sugerido).toBe("2026-11-27");
  });

  it("sem dados do prazo, não há prazo fatal", async () => {
    const r = await como<{ id: string }>(db, USUARIOS.advogado, `insert into tarefas (processo) values ('x') returning id`);
    const p = await prazoDa(r.rows[0]!.id);
    expect(p.vencimento).toBeNull();
    expect(p.vencimento_sugerido).toBeNull();
  });

  it("digitar uma data diferente da calculada, sem motivo, é recusado — nem o sócio", async () => {
    await expect(
      como(db, USUARIOS.socio, `insert into tarefas (disponibilizacao, prazo_dias, vencimento) values ('2026-11-04', 15, '2026-12-30')`),
    ).rejects.toThrow(/calculado pelo sistema/);
    const id = await criar();
    await expect(
      como(db, USUARIOS.socio, `update tarefas set vencimento = '2026-12-30' where id = $1`, [id]),
    ).rejects.toThrow(/calculado pelo sistema/);
    expect((await prazoDa(id)).vencimento).toBe("2026-11-27");
  });

  it("corrigir a quantidade de dias recalcula o prazo e exige nova conferência", async () => {
    const id = await criar();
    await como(db, USUARIOS.advogado, `update tarefas set prazo_conferido = true where id = $1`, [id]);
    await como(db, USUARIOS.advogado, `update tarefas set prazo_dias = 10 where id = $1`, [id]);
    const p = await prazoDa(id);
    // 04/11 → publicação 05/11 → início 06/11; 10 dias úteis (20/11 é feriado) → 19/11
    expect(p.vencimento).toBe("2026-11-19");
    expect(p.prazo_conferido).toBe(false);
    expect(p.prazo_conferido_por).toBeNull();
  });

  it("estagiário NÃO muda os dados do prazo depois de criado", async () => {
    const id = await criar(USUARIOS.estagiario);
    await expect(
      como(db, USUARIOS.estagiario, `update tarefas set prazo_dias = 30 where id = $1`, [id]),
    ).rejects.toThrow(/não permite alterar o prazo/);
  });

  it("feriado cadastrado depois não trava quem só mexe nas anotações", async () => {
    const id = await criar(USUARIOS.estagiario);
    await comoServidor(db, `insert into feriados (data, nome, abrangencia) values ('2026-11-25', 'Portaria do tribunal', 'forense')`);
    await como(db, USUARIOS.estagiario, `update tarefas set notas = 'minuta pronta' where id = $1`, [id]);
    expect((await prazoDa(id)).vencimento).toBe("2026-11-27"); // continua o mesmo até alguém recalcular
  });

  it("o robô do DJEN também recebe o prazo calculado", async () => {
    const r = await comoServidor<{ id: string }>(
      db,
      `insert into tarefas (fonte, djen_id, disponibilizacao, prazo_dias) values ('DJEN', '1', '2026-12-03', 15) returning id`,
    );
    // 03/12 → publicação 04/12 → início 07/12; 07–18/12 = 10 úteis; recesso 20/12–20/01; 21–27/01 = 5 úteis
    expect((await prazoDa(r.rows[0]!.id)).vencimento).toBe("2027-01-27");
  });
});

describe("quem conferiu o prazo é registrado pelo banco", () => {
  beforeEach(async () => {
    db = await criarBanco();
  });

  it("tarefa criada já conferida registra quem conferiu (falha achada no teste real)", async () => {
    const r = await como<{ id: string }>(
      db,
      USUARIOS.advogado,
      `insert into tarefas (disponibilizacao, prazo_dias, prazo_conferido) values ('2026-11-04', 15, true) returning id`,
    );
    expect((await prazoDa(r.rows[0]!.id)).prazo_conferido_por).toBe(USUARIOS.advogado);
  });

  it("ao criar, o nome enviado pela tela é ignorado: vale quem está logado", async () => {
    const r = await como<{ id: string }>(
      db,
      USUARIOS.advogado,
      `insert into tarefas (disponibilizacao, prazo_dias, prazo_conferido, prazo_conferido_por) values ('2026-11-04', 15, true, $1) returning id`,
      [USUARIOS.socio],
    );
    expect((await prazoDa(r.rows[0]!.id)).prazo_conferido_por).toBe(USUARIOS.advogado);
  });

  it("ninguém troca o nome de quem conferiu sem conferir de novo", async () => {
    const id = await criar();
    await como(db, USUARIOS.advogado, `update tarefas set prazo_conferido = true where id = $1`, [id]);
    await como(db, USUARIOS.socio, `update tarefas set prazo_conferido_por = $2 where id = $1`, [id, USUARIOS.socio]);
    await como(db, USUARIOS.estagiario, `update tarefas set prazo_conferido_por = $2 where id = $1`, [id, USUARIOS.estagiario]);
    expect((await prazoDa(id)).prazo_conferido_por).toBe(USUARIOS.advogado);
  });

  it("tarefa não conferida não tem 'conferido por'", async () => {
    const r = await como<{ id: string }>(
      db,
      USUARIOS.socio,
      `insert into tarefas (disponibilizacao, prazo_dias, prazo_conferido_por) values ('2026-11-04', 15, $1) returning id`,
      [USUARIOS.socio],
    );
    expect((await prazoDa(r.rows[0]!.id)).prazo_conferido_por).toBeNull();
  });
});

describe("ajuste manual do prazo (caso excepcional)", () => {
  beforeEach(async () => {
    db = await criarBanco();
  });

  it("advogado ajusta com motivo: a data muda, a sugestão do cálculo continua guardada", async () => {
    const id = await criar();
    await como(
      db,
      USUARIOS.advogado,
      `update tarefas set vencimento = '2026-12-14', ajuste_manual_motivo = 'Prazo em dobro (art. 229 do CPC)' where id = $1`,
      [id],
    );
    const p = await prazoDa(id);
    expect(p.vencimento).toBe("2026-12-14");
    expect(p.vencimento_sugerido).toBe("2026-11-27");
    expect(p.ajuste_manual_motivo).toBe("Prazo em dobro (art. 229 do CPC)");
  });

  it("o motivo fica registrado na auditoria, com quem ajustou", async () => {
    const id = await criar();
    await como(db, USUARIOS.advogado, `update tarefas set vencimento = '2026-12-14', ajuste_manual_motivo = 'Portaria' where id = $1`, [id]);
    const a = await db.query<{ usuario: string; motivo: string; antes: string; depois: string }>(
      `select usuario, depois->>'ajuste_manual_motivo' as motivo, antes->>'vencimento' as antes, depois->>'vencimento' as depois
       from auditoria where tabela = 'tarefas' and acao = 'UPDATE' and registro_id = $1`,
      [id],
    );
    expect(a.rows[0]).toEqual({ usuario: USUARIOS.advogado, motivo: "Portaria", antes: "2026-11-27", depois: "2026-12-14" });
  });

  it("ajuste manual desfaz a conferência anterior", async () => {
    const id = await criar();
    await como(db, USUARIOS.advogado, `update tarefas set prazo_conferido = true where id = $1`, [id]);
    await como(db, USUARIOS.socio, `update tarefas set vencimento = '2026-12-14', ajuste_manual_motivo = 'Portaria' where id = $1`, [id]);
    expect((await prazoDa(id)).prazo_conferido).toBe(false);
  });

  it("motivo em branco não vale", async () => {
    const id = await criar();
    await expect(
      como(db, USUARIOS.advogado, `update tarefas set vencimento = '2026-12-14', ajuste_manual_motivo = '   ' where id = $1`, [id]),
    ).rejects.toThrow(/check constraint|violates/);
  });

  it("ajuste manual sem data é recusado", async () => {
    await expect(
      como(db, USUARIOS.advogado, `insert into tarefas (processo, ajuste_manual_motivo) values ('x', 'Audiência marcada')`),
    ).rejects.toThrow(/informe a data/);
  });

  it("tirar o motivo volta ao prazo calculado", async () => {
    const id = await criar();
    await como(db, USUARIOS.advogado, `update tarefas set vencimento = '2026-12-14', ajuste_manual_motivo = 'Portaria' where id = $1`, [id]);
    await como(db, USUARIOS.advogado, `update tarefas set ajuste_manual_motivo = null where id = $1`, [id]);
    expect((await prazoDa(id)).vencimento).toBe("2026-11-27");
  });

  it("estagiário NÃO ajusta à mão — nem ao criar, nem depois, nem só escrevendo o motivo", async () => {
    await expect(
      como(
        db,
        USUARIOS.estagiario,
        `insert into tarefas (disponibilizacao, prazo_dias, vencimento, ajuste_manual_motivo) values ('2026-11-04', 15, '2026-12-14', 'x')`,
      ),
    ).rejects.toThrow(/não permite/);
    const id = await criar();
    await expect(
      como(db, USUARIOS.estagiario, `update tarefas set vencimento = '2026-12-14', ajuste_manual_motivo = 'x' where id = $1`, [id]),
    ).rejects.toThrow(/não permite/);
    await expect(
      como(db, USUARIOS.estagiario, `update tarefas set ajuste_manual_motivo = 'x' where id = $1`, [id]),
    ).rejects.toThrow(/não permite/);
    expect((await prazoDa(id)).vencimento).toBe("2026-11-27");
  });

  it("estagiária com permissão extra de finalizar continua sem ajustar prazo", async () => {
    const id = await criar();
    await expect(
      como(db, USUARIOS.estagiarioDeConfianca, `update tarefas set vencimento = '2026-12-14', ajuste_manual_motivo = 'x' where id = $1`, [id]),
    ).rejects.toThrow(/não permite/);
  });
});
