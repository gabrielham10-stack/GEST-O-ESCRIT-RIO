import type { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it } from "vitest";
import { USUARIOS, como, comoSemMfa, criarBanco } from "./banco/ambiente";

// Botão "Buscar no DJEN agora": só quem tem "importar", no máximo a cada 5 minutos,
// nunca durante uma busca em andamento, e cada pedido fica na auditoria.

let db: PGlite;

// O Supabase real tem o cofre (Vault) e o pg_net; aqui simulamos os dois para ver o que seria enviado.
async function simularCofreEPgNet(comChave = true) {
  await db.exec(`
    create schema vault;
    create table vault.decrypted_secrets (name text primary key, decrypted_secret text);
    create schema net;
    create table net.chamadas (url text, headers jsonb);
    create function net.http_post(url text, headers jsonb, body jsonb, timeout_milliseconds integer)
    returns bigint language sql as $$ insert into net.chamadas values (url, headers); select 1::bigint $$;
    insert into vault.decrypted_secrets values ('robo_djen_url', 'https://exemplo.invalid/functions/v1/robo-djen');
  `);
  if (comChave) {
    await db.exec(`insert into vault.decrypted_secrets values ('robo_djen_chave', 'chave-de-teste')`);
  }
}

async function chamadas() {
  return (await db.query<{ url: string; headers: Record<string, string> }>(`select * from net.chamadas`)).rows;
}

async function pedir(usuario: string) {
  return como(db, usuario as (typeof USUARIOS)[keyof typeof USUARIOS], `select buscar_djen_agora()`);
}

beforeEach(async () => {
  db = await criarBanco();
});

describe("quem pode pedir", () => {
  it("sócio pede: o robô é acionado em São Paulo, com a chave do cofre", async () => {
    await simularCofreEPgNet();
    await pedir(USUARIOS.socio);
    const c = await chamadas();
    expect(c).toHaveLength(1);
    expect(c[0]?.url).toBe("https://exemplo.invalid/functions/v1/robo-djen");
    expect(c[0]?.headers["x-region"]).toBe("sa-east-1");
    expect(c[0]?.headers["x-robo-chave"]).toBe("chave-de-teste");
  });

  it("estagiário também pode (tem \"importar\" por padrão)", async () => {
    await simularCofreEPgNet();
    await pedir(USUARIOS.estagiario);
    expect(await chamadas()).toHaveLength(1);
  });

  it("quem teve \"importar\" retirado não consegue", async () => {
    await simularCofreEPgNet();
    await db.exec(`update perfis set permissoes = '{"importar": false}' where id = '${USUARIOS.advogado}'`);
    await expect(pedir(USUARIOS.advogado)).rejects.toThrow(/não permite/);
    expect(await chamadas()).toHaveLength(0);
  });

  it("sem MFA não consegue", async () => {
    await simularCofreEPgNet();
    await expect(comoSemMfa(db, USUARIOS.socio, `select buscar_djen_agora()`)).rejects.toThrow(/não permite/);
    expect(await chamadas()).toHaveLength(0);
  });

  it("quem não é da equipe não consegue", async () => {
    await simularCofreEPgNet();
    await expect(pedir(USUARIOS.desconhecido)).rejects.toThrow(/não permite/);
  });

  it("ninguém grava pedido direto na tabela nem lê a chave do cofre", async () => {
    await simularCofreEPgNet();
    await expect(como(db, USUARIOS.socio, `insert into robo_pedidos (pedido_por) values ('${USUARIOS.socio}')`)).rejects.toThrow(
      /permission denied/,
    );
    await expect(como(db, USUARIOS.socio, `select * from vault.decrypted_secrets`)).rejects.toThrow(/permission denied/);
  });
});

describe("intervalo e busca em andamento", () => {
  it("segundo pedido em menos de 5 minutos é recusado e diz quanto esperar", async () => {
    await simularCofreEPgNet();
    await pedir(USUARIOS.socio);
    const erro = await pedir(USUARIOS.advogado).catch((e: { code?: string; detail?: string }) => e);
    expect(erro).toMatchObject({ code: "RB002", detail: "5" });
    expect(await chamadas()).toHaveLength(1);
  });

  it("busca agendada há 2 minutos também conta para o intervalo", async () => {
    await simularCofreEPgNet();
    await db.exec(`insert into robo_execucoes (inicio, fim, situacao) values (now() - interval '2 minutes', now(), 'ok')`);
    const erro = await pedir(USUARIOS.socio).catch((e: { code?: string; detail?: string }) => e);
    expect(erro).toMatchObject({ code: "RB002", detail: "3" });
  });

  it("depois de 5 minutos pode pedir de novo", async () => {
    await simularCofreEPgNet();
    await db.exec(`insert into robo_execucoes (inicio, fim, situacao) values (now() - interval '6 minutes', now(), 'ok')`);
    await db.exec(`alter table robo_pedidos disable trigger auditar;
      insert into robo_pedidos (pedido_em) values (now() - interval '6 minutes');
      alter table robo_pedidos enable trigger auditar;`);
    await pedir(USUARIOS.socio);
    expect(await chamadas()).toHaveLength(1);
  });

  it("com busca em andamento, recusa", async () => {
    await simularCofreEPgNet();
    await db.exec(`insert into robo_execucoes (inicio, situacao) values (now() - interval '6 minutes', 'rodando')`);
    await expect(pedir(USUARIOS.socio)).rejects.toMatchObject({ code: "RB001" });
    expect(await chamadas()).toHaveLength(0);
  });

  it("busca travada há mais de 15 minutos não bloqueia um pedido novo", async () => {
    await simularCofreEPgNet();
    await db.exec(`insert into robo_execucoes (inicio, situacao) values (now() - interval '20 minutes', 'rodando')`);
    await pedir(USUARIOS.socio);
    expect(await chamadas()).toHaveLength(1);
  });
});

describe("configuração e registro", () => {
  it("sem a chave no cofre, recusa com aviso claro e não registra pedido", async () => {
    await simularCofreEPgNet(false);
    await expect(pedir(USUARIOS.socio)).rejects.toMatchObject({ code: "RB003" });
    const n = await db.query<{ n: number }>(`select count(*)::int as n from robo_pedidos`);
    expect(n.rows[0]?.n).toBe(0);
  });

  it("o pedido fica na auditoria com quem pediu, e a equipe vê os pedidos", async () => {
    await simularCofreEPgNet();
    await pedir(USUARIOS.estagiario);
    const a = await db.query<{ usuario: string; acao: string }>(`select usuario, acao from auditoria where tabela = 'robo_pedidos'`);
    expect(a.rows).toEqual([{ usuario: USUARIOS.estagiario, acao: "INSERT" }]);
    const vistos = await como<{ pedido_por: string }>(db, USUARIOS.advogado, `select pedido_por from robo_pedidos`);
    expect(vistos.rows).toEqual([{ pedido_por: USUARIOS.estagiario }]);
    const deFora = await como(db, USUARIOS.desconhecido, `select * from robo_pedidos`);
    expect(deFora.rows).toHaveLength(0);
  });
});
