"use client";

import { useActionState, useEffect, useState } from "react";
import { diaDaSemana, ehDataValida, formatarBR } from "@/lib/prazos/datas";
import { supabaseNoNavegador } from "@/lib/supabase/navegador";
import { CONTAGENS, TIPOS, type CampoNovaTarefa } from "@/lib/tarefas/nova";
import type { MinhasPermissoes } from "@/lib/tarefas/permissoes";
import { criarTarefa, type EstadoFormulario } from "./acoes";

const DIAS_SEMANA = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];

const INICIAL: EstadoFormulario = {
  versao: 0,
  erros: {},
  geral: null,
  valores: { tipo: "Intimação", contagem: "uteis", suspender_no_recesso: "on" },
};

type Previa =
  | { estado: "vazio" }
  | { estado: "calculando" }
  | { estado: "pronto"; vencimento: string }
  | { estado: "erro" };

function Erro({ campo, erros }: { campo: CampoNovaTarefa; erros: EstadoFormulario["erros"] }) {
  const msg = erros[campo];
  return msg ? <span className="erro pequeno">{msg}</span> : null;
}

export function FormularioNovaTarefa({
  pode,
  pessoas,
}: {
  pode: MinhasPermissoes;
  pessoas: { id: string; nome: string }[];
}) {
  const [estado, enviar, enviando] = useActionState(criarTarefa, INICIAL);
  // "key" recria os campos a cada envio, mantendo o que a pessoa digitou quando há erro.
  return (
    <form action={enviar} key={estado.versao}>
      {estado.geral && (
        <p className="erro cartao" role="alert">
          {estado.geral}
        </p>
      )}
      <Campos estado={estado} pode={pode} pessoas={pessoas} />
      <button className="botao" type="submit" disabled={enviando}>
        {enviando ? "Salvando…" : "Criar tarefa"}
      </button>
    </form>
  );
}

function Campos({
  estado,
  pode,
  pessoas,
}: {
  estado: EstadoFormulario;
  pode: MinhasPermissoes;
  pessoas: { id: string; nome: string }[];
}) {
  const v = estado.valores;
  const e = estado.erros;
  const [disponibilizacao, setDisponibilizacao] = useState(v.disponibilizacao ?? "");
  const [dias, setDias] = useState(v.prazo_dias ?? "");
  const [contagem, setContagem] = useState(v.contagem ?? "uteis");
  const [suspender, setSuspender] = useState(v.suspender_no_recesso === "on");
  const [previa, setPrevia] = useState<Previa>({ estado: "vazio" });

  // Prévia do prazo: pergunta ao banco, que usa a MESMA regra que vai gravar.
  useEffect(() => {
    const n = Number(dias);
    if (!ehDataValida(disponibilizacao) || !/^\d{1,3}$/.test(dias.trim()) || n < 1 || n > 365) {
      setPrevia({ estado: "vazio" });
      return;
    }
    let ativo = true;
    setPrevia({ estado: "calculando" });
    const espera = setTimeout(() => {
      supabaseNoNavegador()
        .rpc("calcular_vencimento", {
          p_disponibilizacao: disponibilizacao,
          p_dias: n,
          p_contagem: contagem,
          p_suspender_no_recesso: suspender,
        })
        .then(({ data, error }) => {
          if (!ativo) return;
          setPrevia(error || typeof data !== "string" ? { estado: "erro" } : { estado: "pronto", vencimento: data });
        });
    }, 300);
    return () => {
      ativo = false;
      clearTimeout(espera);
    };
  }, [disponibilizacao, dias, contagem, suspender]);

  return (
    <>
      <fieldset className="cartao grade">
        <legend>Processo</legend>
        <label className="campo">
          Tipo
          <select name="tipo" defaultValue={v.tipo ?? "Intimação"}>
            {TIPOS.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
          <Erro campo="tipo" erros={e} />
        </label>
        <label className="campo">
          Número do processo
          <input name="processo" defaultValue={v.processo} placeholder="0000000-00.0000.0.00.0000" />
          <Erro campo="processo" erros={e} />
        </label>
        <label className="campo">
          Cliente
          <input name="cliente" defaultValue={v.cliente} />
          <Erro campo="cliente" erros={e} />
        </label>
        <label className="campo">
          Tribunal
          <input name="tribunal" defaultValue={v.tribunal} placeholder="TJCE" />
          <Erro campo="tribunal" erros={e} />
        </label>
        <label className="campo">
          Órgão julgador
          <input name="orgao" defaultValue={v.orgao} />
          <Erro campo="orgao" erros={e} />
        </label>
        <label className="campo">
          Link do processo
          <input name="link" defaultValue={v.link} placeholder="https://" />
          <Erro campo="link" erros={e} />
        </label>
        <label className="campo">
          Polo ativo
          <input name="polo_ativo" defaultValue={v.polo_ativo} />
          <Erro campo="polo_ativo" erros={e} />
        </label>
        <label className="campo">
          Polo passivo
          <input name="polo_passivo" defaultValue={v.polo_passivo} />
          <Erro campo="polo_passivo" erros={e} />
        </label>
        <label className="campo inteiro">
          Teor da intimação
          <textarea name="teor" rows={4} defaultValue={v.teor} />
          <Erro campo="teor" erros={e} />
        </label>
      </fieldset>

      <fieldset className="cartao grade">
        <legend>Prazo</legend>
        <label className="campo">
          Disponibilização no DJEN
          <input
            type="date"
            name="disponibilizacao"
            value={disponibilizacao}
            onChange={(x) => setDisponibilizacao(x.target.value)}
          />
          <Erro campo="disponibilizacao" erros={e} />
        </label>
        <label className="campo">
          Quantidade de dias
          <input inputMode="numeric" name="prazo_dias" value={dias} onChange={(x) => setDias(x.target.value)} />
          <Erro campo="prazo_dias" erros={e} />
        </label>
        <label className="campo">
          Contagem
          <select name="contagem" value={contagem} onChange={(x) => setContagem(x.target.value)}>
            {Object.entries(CONTAGENS).map(([valor, nome]) => (
              <option key={valor} value={valor}>
                {nome}
              </option>
            ))}
          </select>
          <Erro campo="contagem" erros={e} />
        </label>
        <label className="campo marcar">
          <input
            type="checkbox"
            name="suspender_no_recesso"
            checked={suspender}
            onChange={(x) => setSuspender(x.target.checked)}
          />
          O recesso (20/12 a 20/01) suspende o prazo
          <span className="mut pequeno">
            Desmarque só nas exceções do art. 798-A do CPP (réu preso, Maria da Penha, medidas urgentes).
          </span>
        </label>

        <div className="inteiro previa">
          {previa.estado === "vazio" && (
            <span className="mut">Informe a disponibilização e os dias: o sistema calcula o prazo fatal.</span>
          )}
          {previa.estado === "calculando" && <span className="mut">Calculando…</span>}
          {previa.estado === "erro" && (
            <span className="erro">Não foi possível calcular agora. O prazo será calculado ao salvar.</span>
          )}
          {previa.estado === "pronto" && (
            <>
              {/* Repete a data digitada no formato brasileiro: navegadores em inglês mostram mês/dia/ano. */}
              Disponibilizado em <strong>{formatarBR(disponibilizacao)}</strong> (
              {DIAS_SEMANA[diaDaSemana(disponibilizacao)]}) — confira.
              <br />
              Prazo fatal calculado: <strong>{formatarBR(previa.vencimento)}</strong> (
              {DIAS_SEMANA[diaDaSemana(previa.vencimento)]})
              <div className="mut pequeno">
                Calculado pelo sistema. Fica como “conferir” até alguém com permissão confirmar.
              </div>
            </>
          )}
        </div>

        {pode.prazo && (
          <label className="campo marcar inteiro">
            <input type="checkbox" name="prazo_conferido" defaultChecked={v.prazo_conferido === "on"} />
            Conferi o prazo calculado
            <Erro campo="prazo_conferido" erros={e} />
          </label>
        )}
      </fieldset>

      <fieldset className="cartao grade">
        <legend>Andamento</legend>
        {pode.designar && (
          <label className="campo">
            Responsável
            <select name="responsavel" defaultValue={v.responsavel ?? ""}>
              <option value="">Sem responsável</option>
              {pessoas.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nome}
                </option>
              ))}
            </select>
            <Erro campo="responsavel" erros={e} />
          </label>
        )}
        <label className="campo inteiro">
          Anotações
          <textarea name="notas" rows={3} defaultValue={v.notas} />
          <Erro campo="notas" erros={e} />
        </label>
      </fieldset>
    </>
  );
}
