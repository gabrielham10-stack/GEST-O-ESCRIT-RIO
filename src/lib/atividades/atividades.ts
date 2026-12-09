import { NOME_DA_PERMISSAO, NOME_DO_PAPEL, PERMISSOES, ehPapel, lerAjustesDoBanco } from "@/lib/equipe/equipe";
import { ehDataValida, formatarBR } from "@/lib/prazos/datas";
import { ehIdValido } from "@/lib/tarefas/edicao";

// Tela "Atividades": transforma os registros da auditoria (o "antes" e o "depois" de cada
// mudança) em frases simples. Só lê; a auditoria é gravada pelo banco e nunca muda.

export interface RegistroDeAuditoria {
  id: number;
  em: string;
  usuario: string | null;
  tabela: string;
  registro_id: string;
  acao: "INSERT" | "UPDATE" | "DELETE";
  antes: unknown;
  depois: unknown;
}

export interface Mudanca {
  campo: string;
  antes: string;
  depois: string;
}

export interface Atividade {
  titulo: string;
  alvo: string;
  /** Link para a tarefa, quando ela ainda existe (não foi excluída neste registro). */
  tarefaId: string | null;
  mudancas: Mudanca[];
}

export type NomeDe = (id: string) => string | undefined;

const CAMPOS: Record<string, string> = {
  tipo: "Tipo",
  processo: "Processo",
  classe: "Classe",
  assunto: "Assunto",
  tribunal: "Tribunal",
  orgao: "Órgão",
  polo_ativo: "Polo ativo",
  polo_passivo: "Polo passivo",
  cliente: "Cliente",
  teor: "Teor",
  link: "Link",
  notas: "Notas",
  disponibilizacao: "Disponibilizado em",
  prazo_dias: "Prazo (dias)",
  contagem: "Contagem",
  suspender_no_recesso: "Suspende no recesso",
  vencimento_sugerido: "Prazo calculado",
  vencimento: "Prazo fatal",
  prazo_conferido: "Prazo conferido",
  prazo_conferido_por: "Conferido por",
  ajuste_manual_motivo: "Motivo do ajuste manual",
  etapa: "Etapa",
  status: "Situação",
  responsavel: "Responsável",
  finalizada_em: "Finalizada em",
  fonte: "Origem",
  djen_id: "Código no DJEN",
  criado_por: "Criada por",
  nome: "Nome",
  papel: "Papel",
  permissoes: "Ajustes de permissão",
  ativo: "Ativo",
  data: "Data",
  abrangencia: "Abrangência",
  cor: "Cor",
  numero: "Número",
  uf: "UF",
  advogado: "Advogado",
  tarefa_id: "Tarefa",
  etiqueta_id: "Etiqueta",
};

/** Campos de controle interno: mudam sozinhos e não interessam a quem lê. */
const IGNORADOS = new Set(["id", "criado_em", "atualizado_em"]);
const CAMPOS_DE_PESSOA = new Set(["responsavel", "prazo_conferido_por", "criado_por"]);
/** Ao criar ou excluir uma tarefa, mostra só o essencial (o resto continua na auditoria). */
const ESSENCIAL_DA_TAREFA = [
  "tipo",
  "processo",
  "cliente",
  "disponibilizacao",
  "prazo_dias",
  "contagem",
  "vencimento",
  "ajuste_manual_motivo",
  "etapa",
  "status",
  "responsavel",
  "fonte",
];
const LIMITE_TEXTO = 200;

const HORA = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Fortaleza",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** "2026-12-09T17:35:00Z" → "09/12/2026 14:35" (horário de Fortaleza). */
export function formatarDataHora(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const p = Object.fromEntries(HORA.formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`;
}

function objeto(v: unknown): Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}

function texto(v: unknown): string {
  return typeof v === "string" ? v : "";
}

function encurtar(t: string): string {
  return t.length > LIMITE_TEXTO ? `${t.slice(0, LIMITE_TEXTO)}…` : t;
}

/** Mostra um valor gravado no banco do jeito que uma pessoa leria. */
export function formatarValor(campo: string, v: unknown, nomeDe: NomeDe): string {
  if (v === null || v === undefined || v === "") return "—";
  if (CAMPOS_DE_PESSOA.has(campo) && typeof v === "string") return nomeDe(v) ?? "pessoa não encontrada";
  if (typeof v === "boolean") return v ? "sim" : "não";
  if (typeof v === "number") return String(v);
  if (campo === "permissoes") {
    const a = lerAjustesDoBanco(v);
    const partes = PERMISSOES.filter((p) => a[p] !== undefined).map(
      (p) => `${a[p] ? "pode" : "não pode"} ${NOME_DA_PERMISSAO[p].toLowerCase()}`,
    );
    return partes.length ? partes.join("; ") : "segue o papel";
  }
  if (typeof v !== "string") return encurtar(JSON.stringify(v));
  if (campo === "contagem") return v === "uteis" ? "dias úteis" : v === "corridos" ? "dias corridos" : v;
  if (campo === "papel" && ehPapel(v)) return NOME_DO_PAPEL[v];
  if (ehDataValida(v)) return formatarBR(v);
  if (/^\d{4}-\d{2}-\d{2}T/.test(v)) return formatarDataHora(v);
  return encurtar(v);
}

function igual(a: unknown, b: unknown): boolean {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

function mudancas(r: RegistroDeAuditoria, nomeDe: NomeDe): Mudanca[] {
  const antes = objeto(r.antes);
  const depois = objeto(r.depois);
  let campos: string[];
  if (r.acao === "UPDATE") {
    campos = [...new Set([...Object.keys(antes), ...Object.keys(depois)])].filter(
      (c) => !IGNORADOS.has(c) && !igual(antes[c], depois[c]),
    );
  } else {
    const linha = r.acao === "INSERT" ? depois : antes;
    const base = r.tabela === "tarefas" ? ESSENCIAL_DA_TAREFA : Object.keys(linha).filter((c) => !IGNORADOS.has(c));
    campos = base.filter((c) => linha[c] !== null && linha[c] !== undefined && linha[c] !== "");
  }
  return campos.map((c) => ({
    campo: CAMPOS[c] ?? c,
    antes: r.acao === "INSERT" ? "—" : formatarValor(c, antes[c], nomeDe),
    depois: r.acao === "DELETE" ? "—" : formatarValor(c, depois[c], nomeDe),
  }));
}

function tituloDaTarefa(r: RegistroDeAuditoria): string {
  if (r.acao === "INSERT") return "Criou a tarefa";
  if (r.acao === "DELETE") return "Excluiu a tarefa";
  const a = objeto(r.antes);
  const d = objeto(r.depois);
  if (a.status === "aberta" && d.status === "finalizada") return "Finalizou a tarefa";
  if (a.status === "finalizada" && d.status === "aberta") return "Reabriu a tarefa";
  if (!a.ajuste_manual_motivo && d.ajuste_manual_motivo) return "Ajustou o prazo à mão";
  if (a.ajuste_manual_motivo && !d.ajuste_manual_motivo) return "Voltou o prazo ao calculado";
  if (a.prazo_conferido === false && d.prazo_conferido === true) return "Conferiu o prazo";
  if (a.prazo_conferido === true && d.prazo_conferido === false) return "Desfez a conferência do prazo";
  if (!igual(a.responsavel, d.responsavel)) return "Designou a tarefa";
  return "Alterou a tarefa";
}

function tituloDaPessoa(r: RegistroDeAuditoria): string {
  if (r.acao === "INSERT") return "Adicionou à equipe";
  if (r.acao === "DELETE") return "Removeu da equipe";
  const a = objeto(r.antes);
  const d = objeto(r.depois);
  if (a.ativo === true && d.ativo === false) return "Desativou";
  if (a.ativo === false && d.ativo === true) return "Reativou";
  return "Alterou dados da equipe";
}

const VERBO = { INSERT: "Cadastrou", UPDATE: "Alterou", DELETE: "Removeu" } as const;

export function descreverAtividade(r: RegistroDeAuditoria, nomeDe: NomeDe): Atividade {
  const linha = objeto(r.acao === "DELETE" ? r.antes : r.depois);
  const lista = mudancas(r, nomeDe);
  switch (r.tabela) {
    case "tarefas": {
      const processo = texto(linha.processo) || "(sem número)";
      const tipo = texto(linha.tipo);
      return {
        titulo: tituloDaTarefa(r),
        alvo: tipo ? `${tipo} · ${processo}` : processo,
        tarefaId: r.acao !== "DELETE" && ehIdValido(r.registro_id) ? r.registro_id : null,
        mudancas: lista,
      };
    }
    case "perfis":
      return { titulo: tituloDaPessoa(r), alvo: texto(linha.nome) || "—", tarefaId: null, mudancas: lista };
    case "feriados":
      return {
        titulo: `${VERBO[r.acao]} feriado`,
        alvo: `${formatarValor("data", linha.data, nomeDe)} · ${texto(linha.nome)}`,
        tarefaId: null,
        mudancas: lista,
      };
    case "etiquetas":
      return { titulo: `${VERBO[r.acao]} etiqueta`, alvo: texto(linha.nome), tarefaId: null, mudancas: lista };
    case "oabs_monitoradas":
      return {
        titulo: `${VERBO[r.acao]} OAB monitorada`,
        alvo: `${texto(linha.numero)}/${texto(linha.uf)}`,
        tarefaId: null,
        mudancas: lista,
      };
    case "robo_pedidos":
      return { titulo: "Pediu busca no DJEN agora", alvo: "", tarefaId: null, mudancas: [] };
    case "tarefa_etiquetas": {
      const tarefa = texto(linha.tarefa_id);
      return {
        titulo: r.acao === "DELETE" ? "Tirou etiqueta da tarefa" : "Pôs etiqueta na tarefa",
        alvo: "",
        tarefaId: ehIdValido(tarefa) ? tarefa : null,
        mudancas: [],
      };
    }
    default:
      return { titulo: `${VERBO[r.acao]} registro`, alvo: r.tabela, tarefaId: null, mudancas: lista };
  }
}

// ---------- Filtros ----------

export const TIPOS_DE_ATIVIDADE = {
  todas: "Tudo",
  tarefas: "Tarefas",
  equipe: "Equipe",
  config: "Configurações",
} as const;
export type TipoDeAtividade = keyof typeof TIPOS_DE_ATIVIDADE;

/** Quais tabelas da auditoria cada tipo mostra (null = todas). */
export const TABELAS_DO_TIPO: Record<TipoDeAtividade, string[] | null> = {
  todas: null,
  tarefas: ["tarefas", "tarefa_etiquetas"],
  equipe: ["perfis"],
  config: ["feriados", "etiquetas", "oabs_monitoradas", "robo_pedidos"],
};

export const POR_PAGINA = 50;

export interface FiltrosDeAtividade {
  tipo: TipoDeAtividade;
  pessoa: string;
  tarefa: string;
  /** Mostra registros com número menor que este (páginas mais antigas). */
  antes: number | null;
}

function um(v: string | string[] | undefined): string {
  return typeof v === "string" ? v : "";
}

export function lerFiltrosDeAtividade(p: Record<string, string | string[] | undefined>): FiltrosDeAtividade {
  const tipo = um(p.tipo);
  const pessoa = um(p.pessoa);
  const tarefa = um(p.tarefa);
  const antes = um(p.antes);
  return {
    tipo: tipo in TIPOS_DE_ATIVIDADE ? (tipo as TipoDeAtividade) : "todas",
    pessoa: ehIdValido(pessoa) ? pessoa : "",
    tarefa: ehIdValido(tarefa) ? tarefa : "",
    antes: /^[1-9]\d{0,15}$/.test(antes) ? Number(antes) : null,
  };
}

/** Monta o endereço da tela com os filtros (para links de paginação e de "ver tudo"). */
export function enderecoDeAtividades(f: Partial<FiltrosDeAtividade>): string {
  const q = new URLSearchParams();
  if (f.tipo && f.tipo !== "todas") q.set("tipo", f.tipo);
  if (f.pessoa) q.set("pessoa", f.pessoa);
  if (f.tarefa) q.set("tarefa", f.tarefa);
  if (f.antes) q.set("antes", String(f.antes));
  const s = q.toString();
  return s ? `/atividades?${s}` : "/atividades";
}
