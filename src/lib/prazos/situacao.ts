import { type DataISO, ehDataValida, ehFimDeSemana, somarDias } from "./datas";
import { estaNoRecesso } from "./feriados";

/**
 * Situação de um prazo em relação a "hoje", para a lista de tarefas.
 *
 * Regra de segurança: na dúvida, a tela deve parecer MAIS urgente, nunca menos.
 * Por isso, nos "dias úteis restantes" não contam fins de semana, feriados nem dias do
 * recesso (20/12 a 20/01). Assim o número mostrado nunca é maior do que o tempo real de trabalho.
 */

export type NivelPrazo = "vencido" | "hoje" | "proximo" | "normal" | "sem-prazo" | "finalizada";

export interface SituacaoPrazo {
  nivel: NivelPrazo;
  /** Texto curto para a coluna "Situação". */
  rotulo: string;
  /** Dias úteis de hoje (exclusive) até o vencimento (inclusive); null se não se aplica. */
  diasUteis: number | null;
  /** Dias corridos até o vencimento (negativo se vencido); null se não há prazo. */
  diasCorridos: number | null;
}

/** A partir de quantos dias úteis restantes o prazo é destacado como próximo. */
export const LIMITE_PROXIMO = 3;

// Trava contra laço muito longo (prazos absurdamente distantes).
const MAX_DIAS = 3000;

/** Data de hoje no fuso do escritório (Fortaleza), no formato AAAA-MM-DD. */
export function hojeEmFortaleza(agora: Date): DataISO {
  // "en-CA" escreve a data como AAAA-MM-DD.
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Fortaleza",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(agora);
}

function diferencaEmDias(de: DataISO, ate: DataISO): number {
  const [a1, m1, d1] = de.split("-").map(Number) as [number, number, number];
  const [a2, m2, d2] = ate.split("-").map(Number) as [number, number, number];
  return Math.round((Date.UTC(a2, m2 - 1, d2) - Date.UTC(a1, m1 - 1, d1)) / 86_400_000);
}

function plural(n: number, singular: string, pluralTexto: string): string {
  return `${n} ${n === 1 ? singular : pluralTexto}`;
}

export function situacaoDoPrazo(entrada: {
  vencimento: DataISO | null;
  hoje: DataISO;
  /** Datas de feriado (AAAA-MM-DD), normalmente lidas da tabela `feriados`. */
  feriados: ReadonlySet<DataISO>;
  finalizada: boolean;
}): SituacaoPrazo {
  const { vencimento, hoje, feriados, finalizada } = entrada;

  if (!ehDataValida(hoje)) {
    throw new Error(`Data de hoje inválida: "${hoje}".`);
  }
  if (vencimento === null) {
    return { nivel: finalizada ? "finalizada" : "sem-prazo", rotulo: finalizada ? "Finalizada" : "Sem prazo", diasUteis: null, diasCorridos: null };
  }
  if (!ehDataValida(vencimento)) {
    throw new Error(`Data de vencimento inválida: "${vencimento}".`);
  }

  const diasCorridos = diferencaEmDias(hoje, vencimento);

  if (finalizada) {
    return { nivel: "finalizada", rotulo: "Finalizada", diasUteis: null, diasCorridos };
  }
  if (diasCorridos < 0) {
    return { nivel: "vencido", rotulo: `Vencido há ${plural(-diasCorridos, "dia", "dias")}`, diasUteis: null, diasCorridos };
  }
  if (diasCorridos === 0) {
    return { nivel: "hoje", rotulo: "Vence hoje", diasUteis: 0, diasCorridos };
  }
  if (diasCorridos > MAX_DIAS) {
    return { nivel: "normal", rotulo: `Faltam ${diasCorridos} dias`, diasUteis: null, diasCorridos };
  }

  let diasUteis = 0;
  for (let d = somarDias(hoje, 1); d <= vencimento; d = somarDias(d, 1)) {
    if (!ehFimDeSemana(d) && !feriados.has(d) && !estaNoRecesso(d)) diasUteis++;
  }

  const rotulo = `${plural(diasUteis, "dia útil", "dias úteis")} (${plural(diasCorridos, "corrido", "corridos")})`;
  return { nivel: diasUteis <= LIMITE_PROXIMO ? "proximo" : "normal", rotulo, diasUteis, diasCorridos };
}
