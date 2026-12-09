import { type DataISO, ehDataValida, ehFimDeSemana, somarDias } from "./datas";
import { FERIADOS_PADRAO, estaNoRecesso, type Feriado } from "./feriados";

/**
 * Cálculo do prazo fatal SUGERIDO a partir de uma publicação no DJEN.
 *
 * O resultado é uma sugestão: no sistema, todo prazo calculado fica marcado como
 * "conferir prazo" até uma pessoa com permissão confirmá-lo.
 *
 * Regras aplicadas:
 * 1. Publicação = primeiro dia útil seguinte à disponibilização no DJEN (Lei 11.419/2006, art. 4º, § 3º).
 * 2. Início da contagem = primeiro dia útil seguinte à publicação (art. 224 do CPC; art. 798, § 1º, do CPP).
 * 3. Dias úteis (CPC, art. 219; Juizados, Lei 9.099, art. 12-A): conta só dias úteis.
 * 4. Dias corridos (CPP, art. 798): conta todos os dias; se o último cair em dia não útil,
 *    prorroga para o próximo dia útil (art. 798, § 3º).
 * 5. Recesso de 20/12 a 20/01 suspende a contagem (art. 220 do CPC; art. 798-A do CPP).
 *    Use `suspenderNoRecesso: false` para as exceções do art. 798-A (réu preso, Maria da Penha, urgentes).
 *
 * Não trata (o usuário ajusta à mão): prazo em dobro, suspensões por portaria do tribunal,
 * indisponibilidade do sistema, intimação pessoal ou por outro meio.
 */

export type Contagem = "uteis" | "corridos";

export interface EntradaPrazo {
  /** Data em que a comunicação foi disponibilizada no DJEN (AAAA-MM-DD). */
  disponibilizacao: DataISO;
  /** Quantidade de dias do prazo (inteiro de 1 a 365). */
  dias: number;
  contagem: Contagem;
  /** Feriados a considerar. Padrão: FERIADOS_PADRAO. */
  feriados?: readonly Feriado[];
  /** Se o recesso de 20/12 a 20/01 suspende a contagem. Padrão: true. */
  suspenderNoRecesso?: boolean;
}

export interface ResultadoPrazo {
  publicacao: DataISO;
  inicio: DataISO;
  vencimento: DataISO;
}

const LIMITE_DIAS = 365;
// Trava de segurança contra laço infinito (ex.: lista de feriados corrompida).
const MAX_PASSOS = 3000;

export function calcularPrazo(entrada: EntradaPrazo): ResultadoPrazo {
  const { disponibilizacao, dias, contagem } = entrada;
  const suspender = entrada.suspenderNoRecesso ?? true;

  if (!ehDataValida(disponibilizacao)) {
    throw new Error(`Data de disponibilização inválida: "${disponibilizacao}". Use o formato AAAA-MM-DD.`);
  }
  if (!Number.isInteger(dias) || dias < 1 || dias > LIMITE_DIAS) {
    throw new Error(`Quantidade de dias inválida: ${dias}. Informe um número inteiro de 1 a ${LIMITE_DIAS}.`);
  }
  if (contagem !== "uteis" && contagem !== "corridos") {
    throw new Error(`Contagem inválida: "${String(contagem)}". Use "uteis" ou "corridos".`);
  }

  const feriados = new Set((entrada.feriados ?? FERIADOS_PADRAO).map((f) => f.data));

  /** Dia em que há expediente forense (sem fim de semana nem feriado). */
  const temExpediente = (d: DataISO) => !ehFimDeSemana(d) && !feriados.has(d);
  /** Dia que conta para o prazo: tem expediente e não está suspenso pelo recesso. */
  const contaParaPrazo = (d: DataISO) => temExpediente(d) && !(suspender && estaNoRecesso(d));

  const proximo = (d: DataISO, aceita: (x: DataISO) => boolean): DataISO => {
    let x = somarDias(d, 1);
    for (let i = 0; !aceita(x); i++) {
      if (i > MAX_PASSOS) throw new Error("Não foi possível calcular o prazo: nenhum dia útil encontrado.");
      x = somarDias(x, 1);
    }
    return x;
  };

  const publicacao = proximo(disponibilizacao, temExpediente);
  const inicio = proximo(publicacao, contaParaPrazo);

  let vencimento = inicio;
  if (contagem === "uteis") {
    for (let contados = 1; contados < dias; contados++) {
      vencimento = proximo(vencimento, contaParaPrazo);
    }
  } else {
    // Corridos: todo dia conta, exceto os dias suspensos pelo recesso.
    const suspenso = (d: DataISO) => suspender && estaNoRecesso(d);
    for (let contados = 1; contados < dias; contados++) {
      vencimento = proximo(vencimento, (x) => !suspenso(x));
    }
    if (!contaParaPrazo(vencimento)) vencimento = proximo(vencimento, contaParaPrazo);
  }

  return { publicacao, inicio, vencimento };
}
