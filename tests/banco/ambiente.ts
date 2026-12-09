import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

export const USUARIOS = {
  socio: "00000000-0000-0000-0000-000000000001",
  advogado: "00000000-0000-0000-0000-000000000002",
  estagiario: "00000000-0000-0000-0000-000000000003",
  estagiarioDeConfianca: "00000000-0000-0000-0000-000000000004",
  desconhecido: "00000000-0000-0000-0000-000000000009",
  // Só usado em testes que cadastram um segundo sócio (não entra na equipe padrão).
  outroSocio: "00000000-0000-0000-0000-000000000011",
} as const;

export type Usuario = (typeof USUARIOS)[keyof typeof USUARIOS];

/** Cria um Postgres em memória com a simulação do Supabase + todas as migrations do projeto. */
export async function criarBanco(): Promise<PGlite> {
  const db = new PGlite();
  await db.exec(readFileSync(join(RAIZ, "tests", "banco", "supabase-simulado.sql"), "utf8"));

  const pasta = join(RAIZ, "supabase", "migrations");
  for (const arquivo of readdirSync(pasta).filter((a) => a.endsWith(".sql")).sort()) {
    await db.exec(readFileSync(join(pasta, arquivo), "utf8"));
  }

  // No Supabase, o servidor (service_role) já tem acesso a todas as tabelas.
  await db.exec(`grant all on all tables in schema public to service_role;`);

  // Equipe de teste (cadastrada pelo administrador do banco, como no primeiro acesso real).
  await db.exec(`
    insert into auth.users (id, email) values
      ('${USUARIOS.socio}', 'socio@teste'),
      ('${USUARIOS.advogado}', 'advogado@teste'),
      ('${USUARIOS.estagiario}', 'estagiario@teste'),
      ('${USUARIOS.estagiarioDeConfianca}', 'confianca@teste'),
      ('${USUARIOS.desconhecido}', 'desconhecido@teste');
    insert into public.perfis (id, nome, papel, permissoes) values
      ('${USUARIOS.socio}', 'Sócia', 'socio', '{}'),
      ('${USUARIOS.advogado}', 'Advogado', 'advogado', '{}'),
      ('${USUARIOS.estagiario}', 'Estagiário', 'estagiario', '{}'),
      ('${USUARIOS.estagiarioDeConfianca}', 'Estagiária de confiança', 'estagiario', '{"finalizar": true}');
  `);
  return db;
}

/** Nível do login: "aal1" = só senha; "aal2" = senha + código do aplicativo autenticador (MFA). */
export type NivelLogin = "aal1" | "aal2";

/**
 * Executa um comando como um usuário logado, com as mesmas restrições que ele teria no sistema.
 * Por padrão, o login é completo (com MFA); use `comoSemMfa` para simular quem entrou só com a senha.
 */
export async function como<T>(db: PGlite, usuario: Usuario, sql: string, params: unknown[] = []) {
  return comoComNivel<T>(db, usuario, "aal2", sql, params);
}

/** Executa como alguém que digitou a senha certa, mas ainda não passou pelo MFA. */
export async function comoSemMfa<T>(db: PGlite, usuario: Usuario, sql: string, params: unknown[] = []) {
  return comoComNivel<T>(db, usuario, "aal1", sql, params);
}

async function comoComNivel<T>(db: PGlite, usuario: Usuario, aal: NivelLogin, sql: string, params: unknown[]) {
  await db.exec(`set role authenticated`);
  await db.query(`select set_config('request.jwt.claims', $1, false)`, [JSON.stringify({ sub: usuario, aal })]);
  try {
    return await db.query<T>(sql, params);
  } finally {
    await db.exec(`reset role; select set_config('request.jwt.claims', '', false);`);
  }
}

/** Executa como o servidor (robô do DJEN), que usa a chave service_role. */
export async function comoServidor<T>(db: PGlite, sql: string, params: unknown[] = []) {
  await db.exec(`set role service_role`);
  try {
    return await db.query<T>(sql, params);
  } finally {
    await db.exec(`reset role`);
  }
}
