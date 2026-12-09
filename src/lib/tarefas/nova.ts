import { ehDataValida } from "@/lib/prazos/datas";

// Regras da tela "Nova tarefa". O banco confere de novo (permissões e prazo);
// esta conferência existe para dar mensagens claras antes de tentar salvar.

export const TIPOS = ["Intimação", "Citação", "Manifestação", "Petição", "Audiência", "Recurso"] as const;
export type TipoTarefa = (typeof TIPOS)[number];

export const CONTAGENS = { uteis: "Dias úteis (CPC)", corridos: "Dias corridos (CPP)" } as const;
export type ContagemTarefa = keyof typeof CONTAGENS;

/** O que a tela envia (tudo como texto, como vem de um formulário). */
export type CamposEnviados = Partial<Record<CampoNovaTarefa, string>>;

export type CampoNovaTarefa =
  | "tipo"
  | "processo"
  | "cliente"
  | "tribunal"
  | "orgao"
  | "polo_ativo"
  | "polo_passivo"
  | "teor"
  | "link"
  | "notas"
  | "disponibilizacao"
  | "prazo_dias"
  | "contagem"
  | "suspender_no_recesso"
  | "responsavel"
  | "prazo_conferido";

/** O que vai para o banco. Repare: não há campo de data do prazo — o banco calcula. */
export interface NovaTarefa {
  tipo: TipoTarefa;
  processo: string;
  cliente: string;
  tribunal: string;
  orgao: string;
  polo_ativo: string;
  polo_passivo: string;
  teor: string;
  link: string;
  notas: string;
  disponibilizacao: string | null;
  prazo_dias: number | null;
  contagem: ContagemTarefa;
  suspender_no_recesso: boolean;
  responsavel: string | null;
  prazo_conferido: boolean;
}

export type ResultadoValidacao =
  | { ok: true; tarefa: NovaTarefa }
  | { ok: false; erros: Partial<Record<CampoNovaTarefa, string>> };

const LIMITES: Partial<Record<CampoNovaTarefa, number>> = {
  processo: 40,
  cliente: 200,
  tribunal: 100,
  orgao: 200,
  polo_ativo: 500,
  polo_passivo: 500,
  link: 500,
  teor: 20000,
  notas: 5000,
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function validarNovaTarefa(
  campos: CamposEnviados,
  pode: { designar: boolean; prazo: boolean },
): ResultadoValidacao {
  const erros: Partial<Record<CampoNovaTarefa, string>> = {};
  const texto = (c: CampoNovaTarefa) => (campos[c] ?? "").trim();

  for (const [campo, limite] of Object.entries(LIMITES) as [CampoNovaTarefa, number][]) {
    if (texto(campo).length > limite) erros[campo] = `Texto longo demais (máximo de ${limite} caracteres).`;
  }

  const tipo = texto("tipo");
  if (!(TIPOS as readonly string[]).includes(tipo)) erros.tipo = "Escolha o tipo da tarefa.";

  const link = texto("link");
  if (link && !link.startsWith("https://")) erros.link = "O link deve começar com https://";

  const prazo = validarDadosPrazo(campos);
  Object.assign(erros, prazo.erros);
  const { disponibilizacao, prazoDias, contagem } = prazo;

  const responsavel = texto("responsavel");
  if (responsavel && !pode.designar) erros.responsavel = "Seu papel não permite designar tarefas.";
  else if (responsavel && !UUID.test(responsavel)) erros.responsavel = "Responsável inválido.";

  const conferido = campos.prazo_conferido === "on";
  if (conferido && !pode.prazo) erros.prazo_conferido = "Seu papel não permite marcar o prazo como conferido.";
  else if (conferido && prazoDias === null) erros.prazo_conferido = "Não há prazo para conferir.";

  if (Object.keys(erros).length > 0) return { ok: false, erros };

  return {
    ok: true,
    tarefa: {
      tipo: tipo as TipoTarefa,
      processo: texto("processo"),
      cliente: texto("cliente"),
      tribunal: texto("tribunal"),
      orgao: texto("orgao"),
      polo_ativo: texto("polo_ativo"),
      polo_passivo: texto("polo_passivo"),
      teor: texto("teor"),
      link,
      notas: texto("notas"),
      disponibilizacao: disponibilizacao || null,
      prazo_dias: prazoDias,
      contagem: contagem as ContagemTarefa,
      // Caixa marcada por padrão na tela; desmarcar só nas exceções do art. 798-A do CPP.
      suspender_no_recesso: campos.suspender_no_recesso === "on",
      responsavel: responsavel || null,
      prazo_conferido: conferido,
    },
  };
}

export interface DadosPrazo {
  disponibilizacao: string;
  prazoDias: number | null;
  contagem: string;
  erros: Partial<Record<CampoNovaTarefa, string>>;
}

/** Disponibilização, dias e contagem: os dados que o banco usa para calcular o prazo. */
export function validarDadosPrazo(campos: CamposEnviados): DadosPrazo {
  const erros: Partial<Record<CampoNovaTarefa, string>> = {};
  const texto = (c: CampoNovaTarefa) => (campos[c] ?? "").trim();
  // Disponibilização e dias andam juntos (os dois ou nenhum).
  const disponibilizacao = texto("disponibilizacao");
  const diasTexto = texto("prazo_dias");
  let prazoDias: number | null = null;
  if (disponibilizacao || diasTexto) {
    if (!disponibilizacao) {
      erros.disponibilizacao = "Informe a data de disponibilização para o sistema calcular o prazo.";
    } else if (!ehDataValida(disponibilizacao) || disponibilizacao < "2000-01-01" || disponibilizacao > "2100-12-31") {
      erros.disponibilizacao = "Data inválida.";
    }
    if (!diasTexto) {
      erros.prazo_dias = "Informe a quantidade de dias do prazo.";
    } else if (!/^\d{1,3}$/.test(diasTexto) || Number(diasTexto) < 1 || Number(diasTexto) > 365) {
      erros.prazo_dias = "Informe um número inteiro de 1 a 365.";
    } else {
      prazoDias = Number(diasTexto);
    }
  }
  const contagem = texto("contagem") || "uteis";
  if (contagem !== "uteis" && contagem !== "corridos") erros.contagem = "Escolha dias úteis ou corridos.";
  return { disponibilizacao, prazoDias, contagem, erros };
}
