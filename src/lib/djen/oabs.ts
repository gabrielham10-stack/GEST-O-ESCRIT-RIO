// OABs que o robô do DJEN busca todos os dias. Quem tem a permissão "config" (sócios, por padrão) cadastra.

export const UFS = [
  "AC", "AL", "AM", "AP", "BA", "CE", "DF", "ES", "GO", "MA", "MG", "MS", "MT", "PA", "PB", "PE", "PI", "PR",
  "RJ", "RN", "RO", "RR", "RS", "SC", "SE", "SP", "TO",
] as const;

export const LIMITE_NOME_ADVOGADO = 120;

export type ResultadoOab =
  | { ok: true; numero: string; uf: string; advogado: string }
  | { ok: false; erro: CodigoOab };

/** Aceita "12.345", "12345" ou "012345"; guarda só os dígitos, sem zeros à esquerda. */
export function validarOab(numero: string, uf: string, advogado: string): ResultadoOab {
  const digitos = numero.replace(/[\s.\-/]/g, "");
  if (!/^\d{1,7}$/.test(digitos) || Number(digitos) === 0) return { ok: false, erro: "numero-invalido" };
  const u = uf.trim().toUpperCase();
  if (!(UFS as readonly string[]).includes(u)) return { ok: false, erro: "uf-invalida" };
  const a = advogado.trim();
  if (a.length > LIMITE_NOME_ADVOGADO) return { ok: false, erro: "nome-longo" };
  return { ok: true, numero: String(Number(digitos)), uf: u, advogado: a };
}

export function codigoDoErroDaOab(erro: { code?: string }): CodigoOab {
  if (erro.code === "23505") return "ja-cadastrada";
  if (erro.code === "42501") return "sem-permissao";
  if (erro.code === "23514") return "numero-invalido";
  return "falha";
}

export const MENSAGENS_OAB = {
  adicionada: { tipo: "sucesso", texto: "OAB cadastrada. O robô passa a buscá-la na próxima execução (06:30 ou 12:30)." },
  desativada: { tipo: "sucesso", texto: "OAB desativada: o robô deixa de buscá-la." },
  reativada: { tipo: "sucesso", texto: "OAB reativada: o robô volta a buscá-la." },
  apagada: { tipo: "sucesso", texto: "OAB apagada: o robô deixa de buscá-la. O registro fica no histórico de Atividades." },
  "numero-invalido": { tipo: "erro", texto: "Informe o número da OAB só com dígitos (ex.: 12345)." },
  "uf-invalida": { tipo: "erro", texto: "Escolha a UF da OAB." },
  "nome-longo": { tipo: "erro", texto: `O nome pode ter até ${LIMITE_NOME_ADVOGADO} caracteres.` },
  "ja-cadastrada": { tipo: "erro", texto: "Essa OAB já está cadastrada." },
  "sem-permissao": { tipo: "erro", texto: "Seu papel não permite alterar as OABs monitoradas." },
  falha: { tipo: "erro", texto: "Não foi possível salvar. Tente de novo; se continuar, avise o responsável pelo sistema." },
} as const;

export type CodigoOab = keyof typeof MENSAGENS_OAB;

export function mensagemDaOab(codigo: string | undefined): (typeof MENSAGENS_OAB)[CodigoOab] | null {
  return codigo && codigo in MENSAGENS_OAB ? MENSAGENS_OAB[codigo as CodigoOab] : null;
}
