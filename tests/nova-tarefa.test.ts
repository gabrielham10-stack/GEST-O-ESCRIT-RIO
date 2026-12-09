import { describe, expect, it } from "vitest";
import { validarNovaTarefa, type CamposEnviados } from "@/lib/tarefas/nova";

const socio = { designar: true, prazo: true };
const estagiario = { designar: false, prazo: false };
const basico: CamposEnviados = {
  tipo: "Intimação",
  processo: " 0001234-55.2026.8.06.0001 ",
  disponibilizacao: "2026-11-04",
  prazo_dias: "15",
  contagem: "uteis",
  suspender_no_recesso: "on",
};

describe("nova tarefa: campos válidos", () => {
  it("aceita uma intimação com dados do prazo e limpa espaços", () => {
    const r = validarNovaTarefa(basico, estagiario);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.tarefa.processo).toBe("0001234-55.2026.8.06.0001");
    expect(r.tarefa.prazo_dias).toBe(15);
    expect(r.tarefa.suspender_no_recesso).toBe(true);
    expect(r.tarefa.responsavel).toBeNull();
    expect(r.tarefa.prazo_conferido).toBe(false);
  });

  it("o resultado não tem campo de data do prazo: quem calcula é o banco", () => {
    const r = validarNovaTarefa({ ...basico, ...({ vencimento: "2030-01-01" } as CamposEnviados) }, socio);
    expect(r.ok && Object.keys(r.tarefa)).not.toContain("vencimento");
  });

  it("aceita tarefa sem prazo (ex.: audiência ainda sem data)", () => {
    const r = validarNovaTarefa({ tipo: "Audiência" }, estagiario);
    expect(r.ok && r.tarefa.disponibilizacao).toBeNull();
  });

  it("recesso desmarcado (exceções do art. 798-A do CPP)", () => {
    const r = validarNovaTarefa({ ...basico, suspender_no_recesso: undefined }, socio);
    expect(r.ok && r.tarefa.suspender_no_recesso).toBe(false);
  });
});

describe("nova tarefa: dados do prazo", () => {
  it("disponibilização sem dias, ou dias sem disponibilização, é recusado", () => {
    expect(validarNovaTarefa({ ...basico, prazo_dias: "" }, socio)).toMatchObject({ ok: false, erros: { prazo_dias: expect.any(String) } });
    expect(validarNovaTarefa({ ...basico, disponibilizacao: "" }, socio)).toMatchObject({ ok: false, erros: { disponibilizacao: expect.any(String) } });
  });

  it("recusa datas que não existem", () => {
    for (const data of ["2026-02-30", "04/11/2026", "1999-12-31"]) {
      expect(validarNovaTarefa({ ...basico, disponibilizacao: data }, socio).ok).toBe(false);
    }
  });

  it("dias: inteiro de 1 a 365", () => {
    for (const dias of ["0", "366", "1.5", "-3", "quinze", "15 "]) {
      const r = validarNovaTarefa({ ...basico, prazo_dias: dias }, socio);
      expect(r.ok, `dias = "${dias}"`).toBe(dias === "15 ");
    }
  });

  it("contagem só úteis ou corridos", () => {
    expect(validarNovaTarefa({ ...basico, contagem: "meses" }, socio).ok).toBe(false);
  });
});

describe("nova tarefa: permissões", () => {
  it("estagiário NÃO designa responsável", () => {
    const r = validarNovaTarefa({ ...basico, responsavel: "00000000-0000-0000-0000-000000000001" }, estagiario);
    expect(r).toMatchObject({ ok: false, erros: { responsavel: expect.stringMatching(/não permite/) } });
  });

  it("estagiário NÃO marca prazo como conferido", () => {
    const r = validarNovaTarefa({ ...basico, prazo_conferido: "on" }, estagiario);
    expect(r).toMatchObject({ ok: false, erros: { prazo_conferido: expect.stringMatching(/não permite/) } });
  });

  it("sócio designa e confere", () => {
    const r = validarNovaTarefa(
      { ...basico, responsavel: "00000000-0000-0000-0000-000000000003", prazo_conferido: "on" },
      socio,
    );
    expect(r.ok && [r.tarefa.responsavel, r.tarefa.prazo_conferido]).toEqual(["00000000-0000-0000-0000-000000000003", true]);
  });

  it("não dá para conferir uma tarefa sem prazo", () => {
    expect(validarNovaTarefa({ tipo: "Petição", prazo_conferido: "on" }, socio).ok).toBe(false);
  });

  it("responsável precisa ser um identificador válido", () => {
    expect(validarNovaTarefa({ ...basico, responsavel: "'; drop table tarefas; --" }, socio).ok).toBe(false);
  });
});

describe("nova tarefa: outros campos", () => {
  it("tipo precisa ser um dos tipos do sistema", () => {
    expect(validarNovaTarefa({ ...basico, tipo: "Outro" }, socio).ok).toBe(false);
  });
  it("link só com https://", () => {
    expect(validarNovaTarefa({ ...basico, link: "http://pje.tjce.jus.br" }, socio).ok).toBe(false);
    expect(validarNovaTarefa({ ...basico, link: "https://pje.tjce.jus.br" }, socio).ok).toBe(true);
  });
  it("textos longos demais são recusados", () => {
    expect(validarNovaTarefa({ ...basico, cliente: "x".repeat(201) }, socio).ok).toBe(false);
  });
});
