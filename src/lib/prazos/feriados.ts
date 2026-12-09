import type { DataISO } from "./datas";

export interface Feriado {
  data: DataISO;
  nome: string;
  abrangencia: "nacional" | "estadual-CE" | "municipal-Fortaleza" | "forense";
}

/**
 * Lista padrão inicial (2026–2027): só feriados previstos em lei (nacionais, do Ceará e de Fortaleza).
 *
 * Regra de segurança: na dúvida, um dia NÃO entra como feriado. Feriado esquecido deixa o prazo
 * sugerido um dia ANTES (inofensivo); feriado inventado deixa o prazo DEPOIS (pode causar perda de prazo).
 * Fechamentos por portaria do tribunal (Carnaval, Quinta-feira Santa, Dia da Justiça, Corpus Christi
 * quando não é feriado municipal) são cadastrados pelos sócios com abrangência "forense".
 * No sistema em produção, os feriados ficam na tabela `feriados` do banco, editável por sócios,
 * porque cada comarca e cada tribunal tem os seus. Esta lista só serve de ponto de partida.
 * Sempre confira o calendário oficial do tribunal.
 */
export const FERIADOS_PADRAO: readonly Feriado[] = [
  { data: "2026-01-01", nome: "Confraternização Universal", abrangencia: "nacional" },
  { data: "2026-03-19", nome: "São José", abrangencia: "estadual-CE" },
  { data: "2026-03-25", nome: "Data Magna do Ceará", abrangencia: "estadual-CE" },
  { data: "2026-04-03", nome: "Sexta-feira da Paixão", abrangencia: "nacional" },
  { data: "2026-04-13", nome: "Aniversário de Fortaleza", abrangencia: "municipal-Fortaleza" },
  { data: "2026-04-21", nome: "Tiradentes", abrangencia: "nacional" },
  { data: "2026-05-01", nome: "Dia do Trabalho", abrangencia: "nacional" },
  { data: "2026-08-15", nome: "Nossa Senhora da Assunção", abrangencia: "municipal-Fortaleza" },
  { data: "2026-09-07", nome: "Independência", abrangencia: "nacional" },
  { data: "2026-10-12", nome: "Nossa Senhora Aparecida", abrangencia: "nacional" },
  { data: "2026-11-02", nome: "Finados", abrangencia: "nacional" },
  { data: "2026-11-15", nome: "Proclamação da República", abrangencia: "nacional" },
  { data: "2026-11-20", nome: "Dia Nacional de Zumbi e da Consciência Negra", abrangencia: "nacional" },
  { data: "2026-12-25", nome: "Natal", abrangencia: "nacional" },
  { data: "2027-01-01", nome: "Confraternização Universal", abrangencia: "nacional" },
  { data: "2027-03-19", nome: "São José", abrangencia: "estadual-CE" },
  { data: "2027-03-25", nome: "Data Magna do Ceará", abrangencia: "estadual-CE" },
  { data: "2027-03-26", nome: "Sexta-feira da Paixão", abrangencia: "nacional" },
  { data: "2027-04-13", nome: "Aniversário de Fortaleza", abrangencia: "municipal-Fortaleza" },
  { data: "2027-04-21", nome: "Tiradentes", abrangencia: "nacional" },
  { data: "2027-05-01", nome: "Dia do Trabalho", abrangencia: "nacional" },
  { data: "2027-08-15", nome: "Nossa Senhora da Assunção", abrangencia: "municipal-Fortaleza" },
  { data: "2027-09-07", nome: "Independência", abrangencia: "nacional" },
  { data: "2027-10-12", nome: "Nossa Senhora Aparecida", abrangencia: "nacional" },
  { data: "2027-11-02", nome: "Finados", abrangencia: "nacional" },
  { data: "2027-11-15", nome: "Proclamação da República", abrangencia: "nacional" },
  { data: "2027-11-20", nome: "Dia Nacional de Zumbi e da Consciência Negra", abrangencia: "nacional" },
  { data: "2027-12-25", nome: "Natal", abrangencia: "nacional" },
];

/**
 * Recesso forense: 20 de dezembro a 20 de janeiro, inclusive.
 * Suspende prazos no processo civil (art. 220 do CPC) e no processo penal (art. 798-A do CPP),
 * com as exceções do art. 798-A (réu preso, Lei Maria da Penha, medidas urgentes).
 */
export function estaNoRecesso(data: DataISO): boolean {
  const mesDia = data.slice(5);
  return mesDia >= "12-20" || mesDia <= "01-20";
}
