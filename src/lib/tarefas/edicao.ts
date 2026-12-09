import { ehDataValida } from "@/lib/prazos/datas";

// Regras da tela "Tarefa" (abrir e editar). Servem para mostrar só o que a pessoa pode fazer
// e dar mensagens claras; o banco continua barrando por conta própria.

export const ETAPAS = ["A elaborar", "Em elaboração", "Em revisão", "Protocolar"] as const;
export type Etapa = (typeof ETAPAS)[number];

export interface PermissoesCompletas {
  finalizar: boolean;
  excluir: boolean;
  prazo: boolean;
  designar: boolean;
}

export interface EstadoDaTarefa {
  status: "aberta" | "finalizada";
  vencimento: string | null;
  prazo_conferido: boolean;
  ajuste_manual_motivo: string | null;
}

export interface AcoesPermitidas {
  /** Etapa e anotações: qualquer membro da equipe, com a tarefa aberta. */
  andamento: boolean;
  corrigirDadosDoPrazo: boolean;
  conferir: boolean;
  desfazerConferencia: boolean;
  ajustarAMao: boolean;
  voltarAoCalculado: boolean;
  designar: boolean;
  finalizar: boolean;
  reabrir: boolean;
  excluir: boolean;
}

export function acoesPermitidas(pode: PermissoesCompletas, t: EstadoDaTarefa): AcoesPermitidas {
  const aberta = t.status === "aberta";
  return {
    andamento: aberta,
    corrigirDadosDoPrazo: aberta && pode.prazo,
    conferir: aberta && pode.prazo && t.vencimento !== null && !t.prazo_conferido,
    desfazerConferencia: aberta && pode.prazo && t.prazo_conferido,
    ajustarAMao: aberta && pode.prazo,
    voltarAoCalculado: aberta && pode.prazo && t.ajuste_manual_motivo !== null,
    designar: aberta && pode.designar,
    finalizar: aberta && pode.finalizar,
    reabrir: !aberta && pode.finalizar,
    excluir: pode.excluir,
  };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function ehIdValido(id: string): boolean {
  return UUID.test(id);
}

export function ehEtapaValida(etapa: string): etapa is Etapa {
  return (ETAPAS as readonly string[]).includes(etapa);
}

export const LIMITE_MOTIVO = 500;

export type ResultadoAjuste = { ok: true; data: string; motivo: string } | { ok: false; erro: CodigoMensagem };

/**
 * Lê uma data digitada como DD/MM/AAAA (formato brasileiro, sem ambiguidade de dia e mês).
 * Devolve AAAA-MM-DD, ou null se o texto não for uma data real.
 */
export function lerDataBR(texto: string): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(texto.trim());
  if (!m) return null;
  const iso = `${m[3]}-${m[2]}-${m[1]}`;
  return ehDataValida(iso) ? iso : null;
}

/** Ajuste manual do prazo: data (DD/MM/AAAA) válida e motivo obrigatório. */
export function validarAjusteManual(dataBR: string, motivo: string): ResultadoAjuste {
  const d = lerDataBR(dataBR) ?? "";
  const m = motivo.trim();
  if (!ehDataValida(d) || d < "2000-01-01" || d > "2100-12-31") return { ok: false, erro: "ajuste-data" };
  if (!m) return { ok: false, erro: "ajuste-motivo" };
  if (m.length > LIMITE_MOTIVO) return { ok: false, erro: "ajuste-motivo-longo" };
  return { ok: true, data: d, motivo: m };
}

/**
 * Mensagens da tela. A ação devolve só um código na barra de endereço (nunca texto livre
 * nem dados de clientes); a tela traduz o código em mensagem.
 */
export const MENSAGENS = {
  salvo: { tipo: "sucesso", texto: "Alterações salvas." },
  conferido: { tipo: "sucesso", texto: "Prazo conferido. Seu nome ficou registrado." },
  "conferencia-desfeita": { tipo: "sucesso", texto: "Conferência desfeita: o prazo volta a “conferir”." },
  ajustado: { tipo: "sucesso", texto: "Prazo ajustado à mão. O motivo ficou registrado na auditoria." },
  "volta-calculado": { tipo: "sucesso", texto: "O prazo voltou a ser o calculado pelo sistema." },
  recalculado: { tipo: "sucesso", texto: "Dados do prazo corrigidos e prazo recalculado. Confira de novo." },
  finalizada: { tipo: "sucesso", texto: "Tarefa finalizada." },
  reaberta: { tipo: "sucesso", texto: "Tarefa reaberta." },
  "prazo-mudou": {
    tipo: "erro",
    texto: "O prazo mudou desde que você abriu a tela (outra pessoa alterou). Confira o novo prazo antes de conferir.",
  },
  "sem-permissao": { tipo: "erro", texto: "Seu papel não permite essa ação, ou a tarefa não existe mais." },
  "dados-invalidos": { tipo: "erro", texto: "Dados inválidos. Confira os campos e tente de novo." },
  "ajuste-data": { tipo: "erro", texto: "Informe uma data válida para o prazo ajustado." },
  "ajuste-motivo": { tipo: "erro", texto: "O motivo do ajuste manual é obrigatório." },
  "ajuste-motivo-longo": { tipo: "erro", texto: `O motivo pode ter no máximo ${LIMITE_MOTIVO} caracteres.` },
  "confirme-exclusao": { tipo: "erro", texto: "Marque a confirmação para excluir a tarefa." },
  falha: { tipo: "erro", texto: "Não foi possível salvar. Tente de novo; se continuar, avise o responsável pelo sistema." },
} as const;

export type CodigoMensagem = keyof typeof MENSAGENS;

export function mensagemDoCodigo(codigo: string | undefined): (typeof MENSAGENS)[CodigoMensagem] | null {
  return codigo && codigo in MENSAGENS ? MENSAGENS[codigo as CodigoMensagem] : null;
}
