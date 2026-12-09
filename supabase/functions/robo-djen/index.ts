// Robô do DJEN — função do Supabase, executada na região de São Paulo (o DJEN bloqueia acessos de fora do Brasil).
// Chamada pelo agendamento do banco (06:30 e 12:30, horário de Fortaleza). Toda a lógica está em `logica.ts`.
//
// Segurança:
//   * só roda com a chave do agendamento (cabeçalho x-robo-chave = segredo ROBO_CHAVE da função);
//   * a chave-mestra do banco (service_role) fica só aqui dentro, fornecida pelo próprio Supabase;
//   * nada de nomes ou textos de publicações em logs ou mensagens.

import { type Oab, type Publicacao, type ResultadoDaImportacao, executar } from "./logica.ts";

declare const Deno: {
  serve(tratar: (req: Request) => Response | Promise<Response>): unknown;
  env: { get(nome: string): string | undefined };
};
declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void };

const TEMPO_MAXIMO_DJEN_MS = 30_000;

function config() {
  const url = Deno.env.get("SUPABASE_URL");
  const chaveBanco = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const chaveRobo = Deno.env.get("ROBO_CHAVE");
  if (!url || !chaveBanco || !chaveRobo || chaveRobo.length < 32) return null;
  return { url, chaveBanco, chaveRobo };
}

/** Compara sem revelar, pelo tempo de resposta, quantos caracteres acertou. */
function mesmaChave(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let dif = 0;
  for (let i = 0; i < a.length; i++) dif |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return dif === 0;
}

function banco(url: string, chave: string) {
  return async (caminho: string, init: RequestInit = {}): Promise<unknown> => {
    const r = await fetch(`${url}/rest/v1/${caminho}`, {
      ...init,
      headers: {
        apikey: chave,
        Authorization: `Bearer ${chave}`,
        "Content-Type": "application/json",
        Prefer: "return=representation",
        ...(init.headers ?? {}),
      },
    });
    if (!r.ok) throw new Error(`banco respondeu ${r.status} em ${caminho.split("?")[0]}`);
    const t = await r.text();
    return t ? JSON.parse(t) : null;
  };
}

async function rodar(cfg: NonNullable<ReturnType<typeof config>>) {
  const db = banco(cfg.url, cfg.chaveBanco);
  const criada = (await db("robo_execucoes", { method: "POST", body: JSON.stringify({ situacao: "rodando" }) })) as { id: number }[];
  const id = criada[0]?.id;
  if (typeof id !== "number") throw new Error("não foi possível registrar a execução");

  let resumo;
  try {
    resumo = await executar({
      oabsAtivas: async () => (await db("oabs_monitoradas?select=numero,uf&ativo=eq.true&order=uf,numero")) as Oab[],
      buscar: async (url) => {
        const r = await fetch(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(TEMPO_MAXIMO_DJEN_MS) });
        return { status: r.status, corpo: await r.text() };
      },
      esperar: (ms) => new Promise((ok) => setTimeout(ok, ms)),
      agora: () => new Date(),
      importar: async (lista: Publicacao[]) =>
        (await db("rpc/importar_publicacoes_djen", { method: "POST", body: JSON.stringify({ p: lista }) })) as ResultadoDaImportacao,
    });
  } catch (e) {
    resumo = {
      situacao: "erro" as const,
      oabs: 0,
      encontradas: 0,
      novas: 0,
      canceladas: 0,
      mensagem: `Falha inesperada: ${e instanceof Error ? e.message.slice(0, 300) : "desconhecida"}.`,
    };
  }

  await db(`robo_execucoes?id=eq.${id}`, {
    method: "PATCH",
    body: JSON.stringify({ ...resumo, fim: new Date().toISOString() }),
  });
  return { execucao: id, ...resumo };
}

Deno.serve(async (req) => {
  const cfg = config();
  if (!cfg) return Response.json({ erro: "robô não configurado" }, { status: 500 });
  if (req.method !== "POST" || !mesmaChave(req.headers.get("x-robo-chave") ?? "", cfg.chaveRobo)) {
    return Response.json({ erro: "não autorizado" }, { status: 401 });
  }
  const tarefa = rodar(cfg);
  if (new URL(req.url).searchParams.get("esperar") === "1") {
    try {
      return Response.json(await tarefa);
    } catch (e) {
      return Response.json({ erro: e instanceof Error ? e.message : "falha" }, { status: 500 });
    }
  }
  // Agendamento: responde na hora e continua trabalhando; o resultado fica em robo_execucoes.
  EdgeRuntime.waitUntil(tarefa.catch(() => undefined));
  return Response.json({ aceito: true }, { status: 202 });
});
