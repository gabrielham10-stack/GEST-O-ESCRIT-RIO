import { describe, expect, it } from "vitest";
import {
  type DependenciasDaExecucao,
  ESPERA_QUANDO_LIMITADO_MS,
  ITENS_POR_PAGINA,
  MAXIMO_DE_PAGINAS,
  type Publicacao,
  type RespostaHttp,
  buscarPublicacoesDaOab,
  executar,
  extrairDiasDoPrazo,
  hojeEmFortaleza,
  janelaDeBusca,
  lerData,
  lerPublicacao,
  numeroPorExtenso,
  urlDaBusca,
} from "../supabase/functions/robo-djen/logica";

// Publicação fictícia, no mesmo formato que o DJEN devolve (campos vistos no teste real de 09/12/2026).
function itemDjen(id: number, campos: Record<string, unknown> = {}) {
  return {
    id,
    data_disponibilizacao: "2026-12-07",
    siglaTribunal: "TJCE",
    tipoComunicacao: "Intimação",
    nomeOrgao: "1ª Vara Cível da Comarca de Fortaleza",
    idOrgao: 1,
    texto: "<p>Intime-se a parte autora para se manifestar no prazo de 15 (quinze) dias.</p>",
    numero_processo: "00012345520268060001",
    meio: "D",
    link: "https://pje.tjce.jus.br/consulta/x",
    tipoDocumento: "Despacho",
    nomeClasse: "PROCEDIMENTO COMUM CÍVEL",
    codigoClasse: "7",
    numeroComunicacao: 1,
    ativo: true,
    hash: "abc",
    status: "P",
    motivo_cancelamento: null,
    data_cancelamento: null,
    datadisponibilizacao: "07/12/2026",
    meiocompleto: "Diário de Justiça Eletrônico Nacional",
    numeroprocessocommascara: "0001234-55.2026.8.06.0001",
    destinatarios: [
      { comunicacao_id: id, nome: "AUTOR FICTÍCIO", polo: "A" },
      { comunicacao_id: id, nome: "RÉU FICTÍCIO", polo: "P" },
    ],
    destinatarioadvogados: [{ id: 1, comunicacao_id: id, advogado_id: 1, advogado: { id: 1, nome: "ADV", numero_oab: "12345", uf_oab: "CE" } }],
    ...campos,
  };
}

describe("dias do prazo no texto", () => {
  it.each([
    ["Intime-se para manifestação no prazo de 15 (quinze) dias.", 15, "uteis"],
    ["no prazo de 05 (cinco) dias, sob pena de preclusão", 5, "uteis"],
    ["no prazo legal de 15 dias úteis", 15, "uteis"],
    ["Manifeste-se em 10 (dez) dias.", 10, "uteis"],
    ["prazo de quinze dias", 15, "uteis"],
    ["prazo de 30 (trinta) dias corridos", 30, "corridos"],
    ["PRAZO DE 15 (QUINZE) DIAS", 15, "uteis"],
    ["prazo comum de 15 (quinze) dias. Decorrido o prazo de 15 dias, conclusos.", 15, "uteis"],
    ["prazo de 25 (vinte e cinco) dias", 25, "uteis"],
  ])("%s → %i dias %s", (t, dias, contagem) => {
    expect(extrairDiasDoPrazo(t)).toEqual({ dias, contagem });
  });

  it.each([
    ["Cite-se. Cumpra-se.", "sem menção a prazo"],
    ["no prazo de 48 (quarenta e oito) horas", "horas não são dias"],
    ["prazo de 15 (quinze) dias para contestar e 5 (cinco) dias para custas; prazo de 5 dias", "dois prazos diferentes"],
    ["prazo de 15 (cinco) dias", "número e extenso não batem"],
    ["prazo de 15 dias úteis; prazo de 15 dias corridos", "contagens diferentes"],
    ["prazo de 0 dias", "zero"],
    ["prazo de 900 dias", "fora do limite"],
  ])("%s → sem sugestão (%s)", (t) => {
    expect(extrairDiasDoPrazo(t)).toBeNull();
  });

  it("número por extenso", () => {
    expect(numeroPorExtenso("quinze")).toBe(15);
    expect(numeroPorExtenso("Três")).toBe(3);
    expect(numeroPorExtenso("vinte e cinco")).toBe(25);
    expect(numeroPorExtenso("muitos")).toBeNull();
  });
});

describe("datas", () => {
  it("lê os formatos do DJEN e recusa data inválida", () => {
    expect(lerData("2026-12-07")).toBe("2026-12-07");
    expect(lerData("2026-12-07T00:00:00")).toBe("2026-12-07");
    expect(lerData("07/12/2026")).toBe("2026-12-07");
    expect(lerData("31/02/2026")).toBeNull();
    expect(lerData("")).toBeNull();
    expect(lerData(20261207)).toBeNull();
  });

  it("hoje em Fortaleza e janela de 7 dias", () => {
    expect(hojeEmFortaleza(new Date("2026-12-10T02:00:00Z"))).toBe("2026-12-09"); // 23h em Fortaleza
    expect(janelaDeBusca("2026-12-09")).toEqual({ inicio: "2026-12-03", fim: "2026-12-09" });
  });

  it("monta a busca por OAB e período", () => {
    const u = new URL(urlDaBusca({ numero: "12345", uf: "CE" }, "2026-12-03", "2026-12-09", 2));
    expect(u.origin + u.pathname).toBe("https://comunicaapi.pje.jus.br/api/v1/comunicacao");
    expect(Object.fromEntries(u.searchParams)).toEqual({
      numeroOab: "12345",
      ufOab: "CE",
      dataDisponibilizacaoInicio: "2026-12-03",
      dataDisponibilizacaoFim: "2026-12-09",
      pagina: "2",
      itensPorPagina: String(ITENS_POR_PAGINA),
    });
  });
});

describe("publicação → tarefa", () => {
  it("lê todos os campos e sugere os dias", () => {
    const l = lerPublicacao(itemDjen(806022858));
    expect(l).toEqual({
      ok: true,
      publicacao: {
        djen_id: "806022858",
        cancelada: false,
        tipo: "Intimação",
        processo: "0001234-55.2026.8.06.0001",
        classe: "PROCEDIMENTO COMUM CÍVEL",
        tribunal: "TJCE",
        orgao: "1ª Vara Cível da Comarca de Fortaleza",
        polo_ativo: "AUTOR FICTÍCIO",
        polo_passivo: "RÉU FICTÍCIO",
        teor: "Intime-se a parte autora para se manifestar no prazo de 15 (quinze) dias.",
        link: "https://pje.tjce.jus.br/consulta/x",
        disponibilizacao: "2026-12-07",
        prazo_dias: 15,
        contagem: "uteis",
      } satisfies Publicacao,
    });
  });

  it("citação, cancelamento, link sem https e data no formato brasileiro", () => {
    const l = lerPublicacao(
      itemDjen(2, { tipoComunicacao: "Citação", ativo: false, link: "http://x", data_disponibilizacao: null }),
    );
    expect(l.ok && l.publicacao).toMatchObject({ tipo: "Citação", cancelada: true, link: "", disponibilizacao: "2026-12-07" });
    const c = lerPublicacao(itemDjen(3, { data_cancelamento: "2026-12-08" }));
    expect(c.ok && c.publicacao.cancelada).toBe(true);
  });

  it("processo criminal: não sugere dias (a contagem é outra)", () => {
    const l = lerPublicacao(itemDjen(4, { nomeClasse: "AÇÃO PENAL - PROCEDIMENTO ORDINÁRIO" }));
    expect(l.ok && l.publicacao.prazo_dias).toBeNull();
  });

  it("sem dias no texto: prazo a definir", () => {
    const l = lerPublicacao(itemDjen(5, { texto: "Cite-se." }));
    expect(l.ok && l.publicacao.prazo_dias).toBeNull();
  });

  it("recusa item sem código ou sem data", () => {
    expect(lerPublicacao(null)).toMatchObject({ ok: false });
    expect(lerPublicacao(itemDjen(0, { id: "abc" }))).toMatchObject({ ok: false, motivo: "sem código do DJEN" });
    expect(lerPublicacao(itemDjen(6, { data_disponibilizacao: "x", datadisponibilizacao: "y" }))).toMatchObject({
      ok: false,
      djen_id: "6",
    });
  });

  it("limpa HTML do teor", () => {
    const l = lerPublicacao(itemDjen(7, { texto: "Linha 1<br>Linha&nbsp;2 &amp; 3<p>fim</p>" }));
    expect(l.ok && l.publicacao.teor).toBe("Linha 1\nLinha 2 & 3fim");
  });
});

// ---------- Busca com DJEN simulado ----------

function respostaDjen(itens: unknown[], count = itens.length): RespostaHttp {
  return { status: 200, corpo: JSON.stringify({ status: "success", message: "", count, items: itens }) };
}

function djenSimulado(respostas: RespostaHttp[]) {
  const urls: string[] = [];
  const esperas: number[] = [];
  let i = 0;
  return {
    urls,
    esperas,
    buscar: async (url: string) => {
      urls.push(url);
      const r = respostas[Math.min(i, respostas.length - 1)]!;
      i++;
      return r;
    },
    esperar: async (ms: number) => {
      esperas.push(ms);
    },
  };
}

const OAB = { numero: "12345", uf: "CE" };

describe("busca no DJEN", () => {
  it("percorre as páginas até acabar", async () => {
    const cheia = Array.from({ length: ITENS_POR_PAGINA }, (_, k) => itemDjen(k + 1));
    const d = djenSimulado([respostaDjen(cheia, 150), respostaDjen(cheia.slice(0, 50), 150)]);
    const itens = await buscarPublicacoesDaOab(OAB, "2026-12-03", "2026-12-09", d);
    expect(itens).toHaveLength(150);
    expect(d.urls.map((u) => new URL(u).searchParams.get("pagina"))).toEqual(["1", "2"]);
  });

  it("espera e tenta de novo quando o DJEN pede para ir devagar (429)", async () => {
    const d = djenSimulado([{ status: 429, corpo: "" }, respostaDjen([itemDjen(1)])]);
    expect(await buscarPublicacoesDaOab(OAB, "a", "b", d)).toHaveLength(1);
    expect(d.esperas).toEqual([ESPERA_QUANDO_LIMITADO_MS]);
  });

  it.each([
    [{ status: 403, corpo: "blocked" }, /recusou o acesso.*Brasil/],
    [{ status: 500, corpo: "" }, /respondeu 500/],
    [{ status: 429, corpo: "" }, /respondeu 429/],
    [{ status: 200, corpo: "<html>" }, /formato esperado/],
    [{ status: 200, corpo: '{"status":"success"}' }, /lista de publicações/],
    [{ status: 200, corpo: '{"status":"error","items":[]}' }, /situação "error"/],
  ])("resposta estranha vira erro, nunca lista vazia calada (%o)", async (r, msg) => {
    await expect(buscarPublicacoesDaOab(OAB, "a", "b", djenSimulado([r]))).rejects.toThrow(msg);
  });

  it("volume fora do normal interrompe com erro, em vez de importar pela metade", async () => {
    const cheia = Array.from({ length: ITENS_POR_PAGINA }, (_, k) => itemDjen(k + 1));
    const d = djenSimulado([respostaDjen(cheia, 999_999)]);
    await expect(buscarPublicacoesDaOab(OAB, "a", "b", d)).rejects.toThrow(/interrompida/);
    expect(d.urls).toHaveLength(MAXIMO_DE_PAGINAS);
  });
});

describe("execução completa", () => {
  function dependencias(respostas: Record<string, RespostaHttp>, oabs = [OAB, { numero: "999", uf: "CE" }]) {
    const importadas: Publicacao[][] = [];
    const dep: DependenciasDaExecucao = {
      oabsAtivas: async () => oabs,
      buscar: async (url) => respostas[new URL(url).searchParams.get("numeroOab")!] ?? respostaDjen([]),
      esperar: async () => {},
      agora: () => new Date("2026-12-09T12:00:00Z"),
      importar: async (lista) => {
        importadas.push(lista);
        return { novas: lista.length, ja_existiam: 0, canceladas: lista.filter((p) => p.cancelada).length, erros: [] };
      },
    };
    return { dep, importadas };
  }

  it("busca todas as OABs, junta repetidas e importa", async () => {
    const { dep, importadas } = dependencias({
      "12345": respostaDjen([itemDjen(1), itemDjen(2)]),
      "999": respostaDjen([itemDjen(2), itemDjen(3)]), // a 2 saiu para as duas OABs
    });
    const r = await executar(dep);
    expect(r).toEqual({
      situacao: "ok",
      oabs: 2,
      encontradas: 4,
      novas: 3,
      canceladas: 0,
      mensagem: "Período 2026-12-03 a 2026-12-09.",
    });
    expect(importadas[0]!.map((p) => p.djen_id)).toEqual(["1", "2", "3"]);
  });

  it("uma OAB falha: importa a outra e registra erro dizendo qual faltou", async () => {
    const { dep, importadas } = dependencias({
      "12345": respostaDjen([itemDjen(1)]),
      "999": { status: 500, corpo: "" },
    });
    const r = await executar(dep);
    expect(r.situacao).toBe("erro");
    expect(r.novas).toBe(1);
    expect(r.mensagem).toMatch(/OAB 999\/CE, página 1: o DJEN respondeu 500/);
    expect(importadas).toHaveLength(1);
  });

  it("publicação ilegível ou recusada pelo banco: execução fica como erro, com o código", async () => {
    const { dep } = dependencias({ "12345": respostaDjen([itemDjen(1), itemDjen(7, { data_disponibilizacao: "x", datadisponibilizacao: "y" })]) }, [OAB]);
    const r = await executar(dep);
    expect(r.situacao).toBe("erro");
    expect(r.mensagem).toMatch(/Publicação 7 ilegível/);

    const recusada = dependencias({ "12345": respostaDjen([itemDjen(1)]) }, [OAB]);
    recusada.dep.importar = async () => ({ novas: 0, ja_existiam: 0, canceladas: 0, erros: ["1"] });
    expect((await executar(recusada.dep)).mensagem).toMatch(/não aceitou: 1\./);
  });

  it("sem OAB cadastrada: erro (o escritório precisa saber que nada está sendo buscado)", async () => {
    const { dep } = dependencias({}, []);
    expect(await executar(dep)).toMatchObject({ situacao: "erro", mensagem: "Nenhuma OAB cadastrada para monitorar." });
  });

  it("a mensagem de erro não leva nomes nem textos das publicações", async () => {
    const { dep } = dependencias({ "12345": respostaDjen([itemDjen(8, { data_disponibilizacao: "x", datadisponibilizacao: "y" })]) }, [OAB]);
    const r = await executar(dep);
    expect(r.mensagem).not.toMatch(/FICTÍCIO|Intime-se|0001234/);
  });
});
