// Lógica do robô do DJEN, sem dependência nenhuma: roda igual no Supabase (Deno) e nos testes (Vitest).
// O robô SUGERE; o prazo é calculado pelo banco e sempre entra como "conferir".

export const API_DJEN = "https://comunicaapi.pje.jus.br/api/v1/comunicacao";
/** Dias corridos olhados para trás em cada busca (cobre dias em que o robô tenha falhado). */
export const DIAS_DE_JANELA = 7;
export const ITENS_POR_PAGINA = 100;
/** Acima disto, algo está errado (ou a OAB tem volume fora do normal): o robô para e avisa, em vez de cortar. */
export const MAXIMO_DE_PAGINAS = 30;
export const TENTATIVAS_QUANDO_LIMITADO = 3;
export const ESPERA_QUANDO_LIMITADO_MS = 65_000;

export type Contagem = "uteis" | "corridos";

/** O que o banco recebe (função `importar_publicacoes_djen`). */
export interface Publicacao {
  djen_id: string;
  cancelada: boolean;
  tipo: "Intimação" | "Citação";
  processo: string;
  classe: string;
  tribunal: string;
  orgao: string;
  polo_ativo: string;
  polo_passivo: string;
  teor: string;
  link: string;
  disponibilizacao: string;
  prazo_dias: number | null;
  contagem: Contagem;
}

export interface Oab {
  numero: string;
  uf: string;
}

// ---------- Leitura segura do JSON do DJEN ----------

type Objeto = Record<string, unknown>;

function ehObjeto(v: unknown): v is Objeto {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function texto(v: unknown): string {
  return typeof v === "string" ? v : typeof v === "number" ? String(v) : "";
}

// ---------- Datas (horário de Fortaleza) ----------

export function hojeEmFortaleza(agora: Date): string {
  const p = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Fortaleza",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(agora);
  return p; // "AAAA-MM-DD"
}

export function somarDias(data: string, dias: number): string {
  const d = new Date(`${data}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

export function janelaDeBusca(hoje: string): { inicio: string; fim: string } {
  return { inicio: somarDias(hoje, -(DIAS_DE_JANELA - 1)), fim: hoje };
}

/** Aceita "AAAA-MM-DD", "AAAA-MM-DDThh:mm..." ou "DD/MM/AAAA". Devolve "AAAA-MM-DD" ou null. */
export function lerData(v: unknown): string | null {
  const t = texto(v).trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})(?:$|[T ])/.exec(t);
  let ano: string | undefined, mes: string | undefined, dia: string | undefined;
  if (m) [, ano, mes, dia] = m;
  else {
    m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(t);
    if (m) [, dia, mes, ano] = m;
  }
  if (!ano || !mes || !dia) return null;
  const iso = `${ano}-${mes}-${dia}`;
  const d = new Date(`${iso}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso ? iso : null;
}

// ---------- Dias do prazo a partir do texto ----------

const POR_EXTENSO: Record<string, number> = {
  um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10,
  onze: 11, doze: 12, treze: 13, quatorze: 14, catorze: 14, quinze: 15, dezesseis: 16, dezessete: 17,
  dezoito: 18, dezenove: 19, vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60, noventa: 90,
};

function normalizar(t: string): string {
  return t
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ");
}

/** "quinze" → 15; "vinte e cinco" → 25; desconhecido → null. */
export function numeroPorExtenso(t: string): number | null {
  const partes = normalizar(t).trim().split(/\s+e\s+/);
  let total = 0;
  for (const p of partes) {
    const n = POR_EXTENSO[p.trim()];
    if (n === undefined) return null;
    total += n;
  }
  return total > 0 ? total : null;
}

// "prazo [legal|comum|sucessivo] de 15 (quinze) dias [úteis|corridos]", "no prazo de quinze dias",
// "em 5 (cinco) dias", "em 05 dias". Horas ("48 horas") e meses não contam.
const NUMERO = String.raw`(\d{1,3}|[a-z]+(?: e [a-z]+)?)`;
const EXTENSO_ENTRE_PARENTESES = String.raw`(?:\s*\(([a-z ]+)\))?`;
const DIAS = String.raw`\s+dias?(?:\s+(uteis|corridos))?\b`;
const PADROES = [
  new RegExp(String.raw`\bprazo(?:\s+(?:legal|comum|sucessivo|improrrogavel))?\s+de\s+${NUMERO}${EXTENSO_ENTRE_PARENTESES}${DIAS}`, "g"),
  new RegExp(String.raw`\b(?:em|no prazo de|dentro de)\s+${NUMERO}${EXTENSO_ENTRE_PARENTESES}${DIAS}`, "g"),
];

export interface DiasDoPrazo {
  dias: number;
  contagem: Contagem;
}

/**
 * Procura no texto da publicação quantos dias de prazo foram dados.
 * Só devolve um valor se TODAS as menções concordarem (mesmo número e mesma contagem) e,
 * quando houver número e extenso ("15 (quinze)"), se os dois baterem. Na dúvida, devolve null:
 * a tarefa entra como "Prazo a definir" e uma pessoa lê o teor.
 */
export function extrairDiasDoPrazo(textoOriginal: string): DiasDoPrazo | null {
  const t = normalizar(textoOriginal.replace(/<[^>]*>/g, " "));
  const achados: DiasDoPrazo[] = [];
  for (const padrao of PADROES) {
    for (const m of t.matchAll(padrao)) {
      const [, bruto, extenso, tipo] = m;
      if (!bruto) continue;
      const n = /^\d+$/.test(bruto) ? Number(bruto) : numeroPorExtenso(bruto);
      if (n === null) continue;
      if (extenso !== undefined) {
        const e = numeroPorExtenso(extenso);
        if (e === null || e !== n) return null; // número e extenso não batem: não arrisca
      }
      if (n < 1 || n > 365) return null;
      achados.push({ dias: n, contagem: tipo === "corridos" ? "corridos" : "uteis" });
    }
  }
  if (achados.length === 0) return null;
  const primeiro = achados[0]!;
  return achados.every((a) => a.dias === primeiro.dias && a.contagem === primeiro.contagem) ? primeiro : null;
}

/** Processos criminais contam prazo de outro jeito (CPP): o robô não sugere, uma pessoa define. */
export function ehCriminal(classe: string): boolean {
  return /penal|criminal|crime|habeas|inquerito|execucao da pena/.test(normalizar(classe));
}

// ---------- Uma publicação do DJEN → uma tarefa ----------

function limparHtml(t: string): string {
  return t
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export type Leitura = { ok: true; publicacao: Publicacao } | { ok: false; djen_id: string; motivo: string };

export function lerPublicacao(item: unknown): Leitura {
  if (!ehObjeto(item)) return { ok: false, djen_id: "", motivo: "item não é um objeto" };
  const djenId = texto(item.id).trim();
  if (!/^\d+$/.test(djenId)) return { ok: false, djen_id: djenId, motivo: "sem código do DJEN" };
  const disponibilizacao = lerData(item.data_disponibilizacao) ?? lerData(item.datadisponibilizacao);
  if (!disponibilizacao) return { ok: false, djen_id: djenId, motivo: "data de disponibilização inválida" };

  const destinatarios = Array.isArray(item.destinatarios) ? item.destinatarios.filter(ehObjeto) : [];
  const nomesDoPolo = (polo: string) =>
    destinatarios
      .filter((d) => texto(d.polo).toUpperCase() === polo)
      .map((d) => texto(d.nome).trim())
      .filter(Boolean)
      .join("; ");

  const classe = texto(item.nomeClasse).trim();
  const teor = limparHtml(texto(item.texto));
  const prazo = ehCriminal(classe) ? null : extrairDiasDoPrazo(teor);
  const link = texto(item.link).trim();
  const status = normalizar(texto(item.status));

  return {
    ok: true,
    publicacao: {
      djen_id: djenId,
      cancelada: item.ativo === false || item.data_cancelamento != null || status.includes("cancel"),
      tipo: normalizar(texto(item.tipoComunicacao)).includes("citacao") ? "Citação" : "Intimação",
      processo: (texto(item.numeroprocessocommascara) || texto(item.numero_processo)).trim(),
      classe,
      tribunal: texto(item.siglaTribunal).trim(),
      orgao: texto(item.nomeOrgao).trim(),
      polo_ativo: nomesDoPolo("A"),
      polo_passivo: nomesDoPolo("P"),
      teor,
      link: link.startsWith("https://") ? link : "",
      disponibilizacao,
      prazo_dias: prazo?.dias ?? null,
      contagem: prazo?.contagem ?? "uteis",
    },
  };
}

// ---------- Busca paginada ----------

export function urlDaBusca(oab: Oab, inicio: string, fim: string, pagina: number): string {
  const q = new URLSearchParams({
    numeroOab: oab.numero,
    ufOab: oab.uf,
    dataDisponibilizacaoInicio: inicio,
    dataDisponibilizacaoFim: fim,
    pagina: String(pagina),
    itensPorPagina: String(ITENS_POR_PAGINA),
  });
  return `${API_DJEN}?${q.toString()}`;
}

export interface RespostaHttp {
  status: number;
  corpo: string;
}

export interface Dependencias {
  buscar: (url: string) => Promise<RespostaHttp>;
  esperar: (ms: number) => Promise<void>;
}

/** Erro que o robô registra. A mensagem nunca leva nomes ou textos das publicações. */
export class ErroDoRobo extends Error {}

/** Busca todas as páginas de uma OAB no período. Qualquer resposta estranha interrompe com erro (nunca corta calado). */
export async function buscarPublicacoesDaOab(oab: Oab, inicio: string, fim: string, dep: Dependencias): Promise<unknown[]> {
  const todos: unknown[] = [];
  for (let pagina = 1; pagina <= MAXIMO_DE_PAGINAS; pagina++) {
    const url = urlDaBusca(oab, inicio, fim, pagina);
    let resposta = await dep.buscar(url);
    for (let t = 1; resposta.status === 429 && t <= TENTATIVAS_QUANDO_LIMITADO; t++) {
      await dep.esperar(ESPERA_QUANDO_LIMITADO_MS);
      resposta = await dep.buscar(url);
    }
    const quem = `OAB ${oab.numero}/${oab.uf}, página ${pagina}`;
    if (resposta.status === 403) throw new ErroDoRobo(`${quem}: o DJEN recusou o acesso (403). O robô precisa rodar no Brasil.`);
    if (resposta.status !== 200) throw new ErroDoRobo(`${quem}: o DJEN respondeu ${resposta.status}.`);
    let json: unknown;
    try {
      json = JSON.parse(resposta.corpo);
    } catch {
      throw new ErroDoRobo(`${quem}: a resposta do DJEN não veio no formato esperado.`);
    }
    if (!ehObjeto(json) || !Array.isArray(json.items)) {
      throw new ErroDoRobo(`${quem}: a resposta do DJEN não trouxe a lista de publicações.`);
    }
    if (texto(json.status) && texto(json.status) !== "success") {
      throw new ErroDoRobo(`${quem}: o DJEN informou situação "${texto(json.status).slice(0, 40)}".`);
    }
    todos.push(...json.items);
    const total = typeof json.count === "number" ? json.count : null;
    if (json.items.length < ITENS_POR_PAGINA || (total !== null && todos.length >= total)) return todos;
  }
  throw new ErroDoRobo(
    `OAB ${oab.numero}/${oab.uf}: mais de ${MAXIMO_DE_PAGINAS * ITENS_POR_PAGINA} publicações em ${DIAS_DE_JANELA} dias. ` +
      "Busca interrompida para não importar pela metade.",
  );
}

// ---------- Execução completa ----------

export interface ResultadoDaImportacao {
  novas: number;
  ja_existiam: number;
  canceladas: number;
  erros: string[];
}

export interface DependenciasDaExecucao extends Dependencias {
  oabsAtivas: () => Promise<Oab[]>;
  importar: (lista: Publicacao[]) => Promise<ResultadoDaImportacao>;
  agora: () => Date;
}

export interface Resumo {
  situacao: "ok" | "erro";
  oabs: number;
  encontradas: number;
  novas: number;
  canceladas: number;
  mensagem: string;
}

/**
 * Uma execução do robô: busca cada OAB, lê as publicações e importa no banco.
 * O que já foi buscado é importado mesmo que outra OAB falhe; a execução fica como "erro" e a
 * mensagem diz o que faltou — a busca seguinte (janela de 7 dias) tenta de novo.
 */
export async function executar(dep: DependenciasDaExecucao): Promise<Resumo> {
  const problemas: string[] = [];
  const oabs = await dep.oabsAtivas();
  if (oabs.length === 0) {
    return { situacao: "erro", oabs: 0, encontradas: 0, novas: 0, canceladas: 0, mensagem: "Nenhuma OAB cadastrada para monitorar." };
  }
  const { inicio, fim } = janelaDeBusca(hojeEmFortaleza(dep.agora()));
  const porCodigo = new Map<string, Publicacao>();
  let encontradas = 0;

  for (const oab of oabs) {
    try {
      const itens = await buscarPublicacoesDaOab(oab, inicio, fim, dep);
      encontradas += itens.length;
      for (const item of itens) {
        const l = lerPublicacao(item);
        if (l.ok) porCodigo.set(l.publicacao.djen_id, l.publicacao); // a mesma publicação pode vir por duas OABs
        else problemas.push(`Publicação ${l.djen_id || "(sem código)"} ilegível: ${l.motivo}.`);
      }
    } catch (e) {
      problemas.push(e instanceof ErroDoRobo ? e.message : `OAB ${oab.numero}/${oab.uf}: falha ao consultar o DJEN.`);
    }
  }

  let novas = 0;
  let canceladas = 0;
  if (porCodigo.size > 0) {
    const r = await dep.importar([...porCodigo.values()]);
    novas = r.novas;
    canceladas = r.canceladas;
    if (r.erros.length > 0) problemas.push(`Publicações que o banco não aceitou: ${r.erros.slice(0, 20).join(", ")}.`);
  }

  const periodo = `Período ${inicio} a ${fim}.`;
  return {
    situacao: problemas.length ? "erro" : "ok",
    oabs: oabs.length,
    encontradas,
    novas,
    canceladas,
    mensagem: (problemas.length ? `${problemas.join(" ")} ${periodo}` : periodo).slice(0, 2000),
  };
}
