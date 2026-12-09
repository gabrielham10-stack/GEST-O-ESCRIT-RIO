import { describe, expect, it } from "vitest";
import {
  PAPEIS,
  PERMISSOES,
  codigoDoErroDaEquipe,
  escolhaDoAjuste,
  lerAjustesDoBanco,
  lerAjustesDoFormulario,
  padraoDoPapel,
  permissaoEfetiva,
  validarNovaPessoa,
} from "@/lib/equipe/equipe";
import { como, criarBanco, USUARIOS } from "./banco/ambiente";

describe("permissões mostradas na tela = permissões do banco", () => {
  it("o padrão de cada papel é idêntico ao da função `permissao` do banco", async () => {
    const db = await criarBanco();
    const pessoa = { socio: USUARIOS.socio, advogado: USUARIOS.advogado, estagiario: USUARIOS.estagiario } as const;
    for (const papel of PAPEIS) {
      for (const p of PERMISSOES) {
        const r = await como<{ ok: boolean }>(db, pessoa[papel], `select permissao($1) as ok`, [p]);
        expect({ papel, p, pode: padraoDoPapel(papel, p) }).toEqual({ papel, p, pode: r.rows[0]!.ok });
      }
    }
  });

  it("a lista de permissões da tela é a mesma que o banco aceita nos ajustes", async () => {
    const db = await criarBanco();
    for (const p of PERMISSOES) {
      const r = await db.query<{ ok: boolean }>(`select permissoes_validas(jsonb_build_object($1::text, true)) as ok`, [p]);
      expect(r.rows[0]!.ok).toBe(true);
    }
  });
});

describe("ajustes individuais", () => {
  it("ajuste individual vence o padrão do papel", () => {
    expect(permissaoEfetiva("estagiario", { finalizar: true }, "finalizar")).toBe(true);
    expect(permissaoEfetiva("socio", { excluir: false }, "excluir")).toBe(false);
    expect(permissaoEfetiva("advogado", {}, "prazo")).toBe(true);
  });

  it("lê o formulário: padrão some, sim/não viram ajuste; valor estranho é recusado", () => {
    const campos: Record<string, string> = { p_finalizar: "sim", p_excluir: "nao", p_prazo: "padrao" };
    expect(lerAjustesDoFormulario((n) => campos[n] ?? "")).toEqual({ finalizar: true, excluir: false });
    expect(lerAjustesDoFormulario((n) => (n === "p_equipe" ? "talvez" : ""))).toBeNull();
  });

  it("lê do banco só o que está no formato certo", () => {
    expect(lerAjustesDoBanco({ designar: true, outra: true, prazo: "sim" })).toEqual({ designar: true });
    expect(lerAjustesDoBanco(null)).toEqual({});
    expect(lerAjustesDoBanco([true])).toEqual({});
  });

  it("escolha mostrada na tela", () => {
    expect(escolhaDoAjuste({ prazo: true, excluir: false }, "prazo")).toBe("sim");
    expect(escolhaDoAjuste({ prazo: true, excluir: false }, "excluir")).toBe("nao");
    expect(escolhaDoAjuste({}, "equipe")).toBe("padrao");
  });
});

describe("nova pessoa", () => {
  it("aceita e limpa espaços", () => {
    expect(validarNovaPessoa(" ana@escritorio.com.br ", " Ana ", "advogado")).toEqual({
      ok: true,
      email: "ana@escritorio.com.br",
      nome: "Ana",
      papel: "advogado",
    });
  });

  it("recusa e-mail, nome ou papel inválidos", () => {
    expect(validarNovaPessoa("ana", "Ana", "advogado")).toEqual({ ok: false, erro: "email-invalido" });
    expect(validarNovaPessoa("ana@x.com", "  ", "advogado")).toEqual({ ok: false, erro: "nome-invalido" });
    expect(validarNovaPessoa("ana@x.com", "x".repeat(121), "advogado")).toEqual({ ok: false, erro: "nome-invalido" });
    expect(validarNovaPessoa("ana@x.com", "Ana", "chefe")).toEqual({ ok: false, erro: "dados-invalidos" });
  });
});

describe("mensagens de erro do banco", () => {
  it("cada regra da equipe tem sua mensagem", () => {
    expect(codigoDoErroDaEquipe({ code: "42501", message: "Você não pode alterar o próprio papel, permissões ou situação." })).toBe("proprio-acesso");
    expect(codigoDoErroDaEquipe({ code: "42501", message: "Só um sócio pode cadastrar..." })).toBe("so-socio");
    expect(codigoDoErroDaEquipe({ code: "42501", message: "O escritório precisa ter pelo menos um sócio ativo." })).toBe("ultimo-socio");
    expect(codigoDoErroDaEquipe({ code: "P0002", message: "Não existe login" })).toBe("sem-login");
    expect(codigoDoErroDaEquipe({ code: "23505", message: "" })).toBe("ja-na-equipe");
    expect(codigoDoErroDaEquipe({ code: "42501", message: "Seu papel não permite gerenciar a equipe." })).toBe("sem-permissao");
    expect(codigoDoErroDaEquipe({ code: "23514", message: "" })).toBe("dados-invalidos");
    expect(codigoDoErroDaEquipe({ code: "XX000", message: "" })).toBe("falha");
  });
});
