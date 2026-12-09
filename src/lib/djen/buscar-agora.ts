// Botão "Buscar no DJEN agora": tradução da resposta do banco em mensagem para a tela.

export const MINUTOS_ENTRE_BUSCAS = 5;

export type ResultadoDaBusca =
  | { codigo: "pedida" }
  | { codigo: "em-andamento" }
  | { codigo: "cedo"; minutos: number }
  | { codigo: "sem-permissao" }
  | { codigo: "nao-configurado" }
  | { codigo: "falha" };

/** Converte o erro devolvido pelo banco (função buscar_djen_agora) num resultado. */
export function resultadoDaBusca(erro: { code?: string; details?: string | null } | null): ResultadoDaBusca {
  if (!erro) return { codigo: "pedida" };
  if (erro.code === "RB001") return { codigo: "em-andamento" };
  if (erro.code === "RB002") {
    const n = Number(erro.details);
    const minutos = Number.isInteger(n) && n >= 1 && n <= MINUTOS_ENTRE_BUSCAS ? n : MINUTOS_ENTRE_BUSCAS;
    return { codigo: "cedo", minutos };
  }
  if (erro.code === "42501") return { codigo: "sem-permissao" };
  if (erro.code === "RB003") return { codigo: "nao-configurado" };
  return { codigo: "falha" };
}

/** Parâmetros do endereço para mostrar o resultado na tela OABs monitoradas. */
export function consultaDoResultado(r: ResultadoDaBusca): string {
  return r.codigo === "cedo" ? `busca=cedo&min=${r.minutos}` : `busca=${r.codigo}`;
}

/** Lê o resultado do endereço (?busca=...&min=...); valores estranhos são ignorados. */
export function lerResultadoDaBusca(busca: string | undefined, min: string | undefined): ResultadoDaBusca | null {
  switch (busca) {
    case "pedida":
    case "em-andamento":
    case "sem-permissao":
    case "nao-configurado":
    case "falha":
      return { codigo: busca };
    case "cedo": {
      const n = Number(min);
      return { codigo: "cedo", minutos: Number.isInteger(n) && n >= 1 && n <= MINUTOS_ENTRE_BUSCAS ? n : MINUTOS_ENTRE_BUSCAS };
    }
    default:
      return null;
  }
}

export function mensagemDaBusca(r: ResultadoDaBusca): { tipo: "sucesso" | "erro"; texto: string } {
  switch (r.codigo) {
    case "pedida":
      return {
        tipo: "sucesso",
        texto: "Busca no DJEN pedida. Leva de alguns segundos a 2 minutos: atualize a página para ver o resultado.",
      };
    case "em-andamento":
      return { tipo: "erro", texto: "Já há uma busca no DJEN em andamento. Aguarde e atualize a página." };
    case "cedo":
      return {
        tipo: "erro",
        texto: `A última busca foi há menos de ${MINUTOS_ENTRE_BUSCAS} minutos. Tente de novo em ${r.minutos === 1 ? "1 minuto" : `${r.minutos} minutos`}.`,
      };
    case "sem-permissao":
      return { tipo: "erro", texto: "Seu papel não permite buscar no DJEN." };
    case "nao-configurado":
      return { tipo: "erro", texto: "O robô do DJEN não está configurado. Avise o responsável pelo sistema." };
    case "falha":
      return { tipo: "erro", texto: "Não foi possível pedir a busca. Tente de novo; se continuar, avise o responsável pelo sistema." };
  }
}
