/**
 * Datas de calendário no formato AAAA-MM-DD.
 *
 * Prazos são datas, não momentos: por isso toda conta é feita em UTC,
 * o que elimina o risco de "pular" ou "perder" um dia por causa de fuso horário
 * ou horário de verão.
 */

export type DataISO = string; // sempre "AAAA-MM-DD"

const FORMATO = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Confere se o texto é uma data real no formato AAAA-MM-DD (rejeita 30/02, 31/04 etc.). */
export function ehDataValida(texto: string): boolean {
  const m = FORMATO.exec(texto);
  if (!m) return false;
  const ano = Number(m[1]);
  const mes = Number(m[2]);
  const dia = Number(m[3]);
  const d = new Date(Date.UTC(ano, mes - 1, dia));
  return d.getUTCFullYear() === ano && d.getUTCMonth() === mes - 1 && d.getUTCDate() === dia;
}

function paraDate(data: DataISO): Date {
  if (!ehDataValida(data)) throw new Error(`Data inválida: "${data}". Use o formato AAAA-MM-DD.`);
  const [ano, mes, dia] = data.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(ano, mes - 1, dia));
}

function deDate(d: Date): DataISO {
  const mes = String(d.getUTCMonth() + 1).padStart(2, "0");
  const dia = String(d.getUTCDate()).padStart(2, "0");
  return `${d.getUTCFullYear()}-${mes}-${dia}`;
}

/** Soma (ou subtrai, com número negativo) dias corridos. */
export function somarDias(data: DataISO, dias: number): DataISO {
  const d = paraDate(data);
  d.setUTCDate(d.getUTCDate() + dias);
  return deDate(d);
}

/** 0 = domingo … 6 = sábado. */
export function diaDaSemana(data: DataISO): number {
  return paraDate(data).getUTCDay();
}

export function ehFimDeSemana(data: DataISO): boolean {
  const d = diaDaSemana(data);
  return d === 0 || d === 6;
}

/** Converte AAAA-MM-DD para DD/MM/AAAA, para exibir. */
export function formatarBR(data: DataISO): string {
  paraDate(data);
  return `${data.slice(8, 10)}/${data.slice(5, 7)}/${data.slice(0, 4)}`;
}
