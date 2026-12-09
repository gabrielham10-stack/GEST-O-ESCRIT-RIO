import Link from "next/link";
import type { ReactNode } from "react";
import { diaDaSemana, formatarBR } from "@/lib/prazos/datas";
import { hojeEmFortaleza, situacaoDoPrazo } from "@/lib/prazos/situacao";
import { supabaseNoServidor } from "@/lib/supabase/servidor";
import { ETAPAS, acoesPermitidas, ehIdValido, mensagemDoCodigo } from "@/lib/tarefas/edicao";
import { CONTAGENS } from "@/lib/tarefas/nova";
import { minhasPermissoes } from "@/lib/tarefas/permissoes";
import { formatarDataHora } from "@/lib/atividades/atividades";
import { Topo } from "../../topo";
import {
  ajustarAMao,
  conferirPrazo,
  corrigirDadosDoPrazo,
  designar,
  desfazerConferencia,
  excluir,
  finalizar,
  reabrir,
  salvarAndamento,
  voltarAoCalculado,
} from "./acoes";

// Tela de uma tarefa. Mostra só os botões que a pessoa pode usar; o banco barra de qualquer jeito.

interface Tarefa {
  id: string;
  tipo: string;
  processo: string;
  cliente: string;
  tribunal: string;
  orgao: string;
  polo_ativo: string;
  polo_passivo: string;
  teor: string;
  link: string;
  notas: string;
  etapa: string;
  status: "aberta" | "finalizada";
  responsavel: string | null;
  disponibilizacao: string | null;
  prazo_dias: number | null;
  contagem: "uteis" | "corridos";
  suspender_no_recesso: boolean;
  vencimento: string | null;
  vencimento_sugerido: string | null;
  prazo_conferido: boolean;
  prazo_conferido_por: string | null;
  ajuste_manual_motivo: string | null;
  fonte: string;
  djen_id: string | null;
  djen_cancelada_em: string | null;
}

// Numa linha só: o TypeScript lê esta lista para conferir os tipos da consulta.
const COLUNAS =
  "id, tipo, processo, cliente, tribunal, orgao, polo_ativo, polo_passivo, teor, link, notas, etapa, status, responsavel, disponibilizacao, prazo_dias, contagem, suspender_no_recesso, vencimento, vencimento_sugerido, prazo_conferido, prazo_conferido_por, ajuste_manual_motivo, fonte, djen_id, djen_cancelada_em";

const DIAS_SEMANA = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];

function dataPorExtenso(data: string): string {
  return `${formatarBR(data)} (${DIAS_SEMANA[diaDaSemana(data)]})`;
}

function Estrutura({ children }: { children: ReactNode }) {
  return (
    <>
      <Topo atual="tarefas" />
      <main className="conteudo">
        <p className="pequeno">
          <Link href="/">← Voltar para a lista</Link>
        </p>
        {children}
      </main>
    </>
  );
}

function Dado({ nome, valor }: { nome: string; valor: ReactNode }) {
  return (
    <div className="dado">
      <span className="mut pequeno">{nome}</span>
      <div>{valor || "—"}</div>
    </div>
  );
}

export default async function PaginaDaTarefa({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const consulta = await searchParams;
  const codigo = typeof consulta.m === "string" ? consulta.m : undefined;
  const mensagem = mensagemDoCodigo(codigo);

  if (!ehIdValido(id)) {
    return (
      <Estrutura>
        <p className="cartao">Tarefa não encontrada.</p>
      </Estrutura>
    );
  }

  const supabase = await supabaseNoServidor();
  const [tarefaR, pessoasR, feriadosR, pode] = await Promise.all([
    supabase.from("tarefas").select(COLUNAS).eq("id", id).maybeSingle(),
    supabase.from("perfis").select("id, nome, ativo").order("nome"),
    supabase.from("feriados").select("data"),
    minhasPermissoes(supabase),
  ]);

  if (tarefaR.error || pessoasR.error || feriadosR.error) {
    return (
      <Estrutura>
        <p className="cartao erro">Não foi possível carregar a tarefa. Recarregue a página.</p>
      </Estrutura>
    );
  }
  const t: Tarefa | null = tarefaR.data;
  if (!t) {
    return (
      <Estrutura>
        {mensagem && <p className={`cartao ${mensagem.tipo}`}>{mensagem.texto}</p>}
        <p className="cartao">Tarefa não encontrada (ou sua conta não tem acesso a ela).</p>
      </Estrutura>
    );
  }

  const pessoas: { id: string; nome: string; ativo: boolean }[] = pessoasR.data ?? [];
  const nomeDe = (pid: string | null) => (pid ? (pessoas.find((p) => p.id === pid)?.nome ?? "—") : "—");
  const datasFeriado: { data: string }[] = feriadosR.data ?? [];
  const situacao = situacaoDoPrazo({
    vencimento: t.vencimento,
    hoje: hojeEmFortaleza(new Date()),
    feriados: new Set(datasFeriado.map((f) => f.data)),
    finalizada: t.status === "finalizada",
  });
  const pode2 = acoesPermitidas(pode, t);
  // Intimação do DJEN cujo texto não diz os dias: alguém precisa ler o teor e informar.
  const aDefinir = t.fonte === "DJEN" && t.status === "aberta" && t.vencimento === null;
  const IdOculto = () => <input type="hidden" name="id" value={t.id} />;

  return (
    <Estrutura>
      <h1 className="titulo">
        {t.tipo} — {t.processo || "sem número de processo"}
      </h1>
      <p className="pequeno">
        <Link href={`/atividades?tarefa=${t.id}`}>Ver o histórico desta tarefa</Link>
      </p>
      {mensagem && (
        <p className={`cartao ${mensagem.tipo}`} role={mensagem.tipo === "erro" ? "alert" : "status"}>
          {mensagem.texto}
        </p>
      )}

      {t.fonte === "DJEN" && (
        <p className="mut pequeno">
          Importada automaticamente do DJEN{t.djen_id ? ` (código ${t.djen_id})` : ""}.
        </p>
      )}
      {t.djen_cancelada_em && (
        <p className="cartao nivel-vencido" role="alert">
          <strong className="situacao">Publicação cancelada no DJEN</strong> (visto pelo robô em{" "}
          {formatarDataHora(t.djen_cancelada_em)}). Confira se a intimação ainda vale. Se não valer, finalize ou
          exclua a tarefa.
        </p>
      )}

      {/* ---------- Prazo ---------- */}
      <section className={`cartao nivel-${aDefinir ? "vencido" : situacao.nivel}`}>
        <h2 className="subtitulo">Prazo</h2>
        {aDefinir ? (
          <p className="prazo-grande">
            <strong className="situacao">Prazo a definir.</strong> O texto da publicação não diz claramente os dias
            (ou o processo é criminal). Leia o teor abaixo e informe os dias em &ldquo;Corrigir dados do prazo&rdquo;:
            o sistema calcula o prazo fatal.
          </p>
        ) : t.vencimento ? (
          <p className="prazo-grande">
            Prazo fatal: <strong>{dataPorExtenso(t.vencimento)}</strong>
            <span className="situacao"> — {situacao.rotulo}</span>
          </p>
        ) : (
          <p className="mut">Sem prazo (informe a disponibilização e os dias para o sistema calcular).</p>
        )}
        {t.vencimento && (
          <p>
            {t.ajuste_manual_motivo ? (
              <>
                <strong>Ajustado à mão.</strong> Motivo: {t.ajuste_manual_motivo}.
                {t.vencimento_sugerido && <> O cálculo do sistema dava {formatarBR(t.vencimento_sugerido)}.</>}
              </>
            ) : (
              <>Calculado pelo sistema.</>
            )}{" "}
            {t.prazo_conferido ? (
              <>Conferido por {nomeDe(t.prazo_conferido_por)}.</>
            ) : (
              <strong className="nao-conferido">Ainda não conferido.</strong>
            )}
          </p>
        )}
        <div className="dados">
          <Dado nome="Disponibilização no DJEN" valor={t.disponibilizacao ? dataPorExtenso(t.disponibilizacao) : null} />
          <Dado nome="Dias" valor={t.prazo_dias ? `${t.prazo_dias} (${CONTAGENS[t.contagem]})` : null} />
          <Dado nome="Recesso" valor={t.suspender_no_recesso ? "Suspende o prazo" : "Não suspende (art. 798-A do CPP)"} />
        </div>

        <div className="botoes">
          {pode2.conferir && t.vencimento && (
            <form action={conferirPrazo}>
              <IdOculto />
              <input type="hidden" name="vencimento" value={t.vencimento} />
              <button className="botao" type="submit">
                Conferi: o prazo é {formatarBR(t.vencimento)}
              </button>
            </form>
          )}
          {pode2.desfazerConferencia && (
            <form action={desfazerConferencia}>
              <IdOculto />
              <button className="botao secundario" type="submit">
                Desfazer conferência
              </button>
            </form>
          )}
          {pode2.voltarAoCalculado && (
            <form action={voltarAoCalculado}>
              <IdOculto />
              <button className="botao secundario" type="submit">
                Voltar ao prazo calculado
              </button>
            </form>
          )}
        </div>

        {pode2.corrigirDadosDoPrazo && (
          <details className="detalhes">
            <summary>Corrigir dados do prazo (o sistema recalcula)</summary>
            <form action={corrigirDadosDoPrazo} className="grade">
              <IdOculto />
              <label className="campo">
                Disponibilização no DJEN
                <input type="date" name="disponibilizacao" defaultValue={t.disponibilizacao ?? ""} />
              </label>
              <label className="campo">
                Quantidade de dias
                <input inputMode="numeric" name="prazo_dias" defaultValue={t.prazo_dias ?? ""} />
              </label>
              <label className="campo">
                Contagem
                <select name="contagem" defaultValue={t.contagem}>
                  {Object.entries(CONTAGENS).map(([valor, nome]) => (
                    <option key={valor} value={valor}>
                      {nome}
                    </option>
                  ))}
                </select>
              </label>
              <label className="campo marcar inteiro">
                <input type="checkbox" name="suspender_no_recesso" defaultChecked={t.suspender_no_recesso} />
                O recesso (20/12 a 20/01) suspende o prazo
              </label>
              <div className="inteiro">
                <button className="botao" type="submit">
                  Recalcular prazo
                </button>
                <span className="mut pequeno"> Depois de salvar, a tela mostra a disponibilização por extenso: confira.</span>
              </div>
            </form>
          </details>
        )}

        {pode2.ajustarAMao && (
          <details className="detalhes">
            <summary>Ajustar o prazo à mão (caso excepcional)</summary>
            <form action={ajustarAMao} className="grade">
              <IdOculto />
              <label className="campo">
                Novo prazo fatal (DD/MM/AAAA)
                <input name="data" inputMode="numeric" placeholder="DD/MM/AAAA" maxLength={10} required />
              </label>
              <label className="campo inteiro">
                Motivo (obrigatório; fica registrado na auditoria)
                <textarea name="motivo" rows={2} maxLength={500} required placeholder="Ex.: prazo em dobro (art. 229 do CPC)" />
              </label>
              <div className="inteiro">
                <button className="botao" type="submit">
                  Ajustar prazo
                </button>
                <span className="mut pequeno"> O prazo volta a “não conferido” depois do ajuste.</span>
              </div>
            </form>
          </details>
        )}
      </section>

      {/* ---------- Andamento ---------- */}
      <section className="cartao">
        <h2 className="subtitulo">Andamento</h2>
        <div className="dados">
          <Dado nome="Situação" valor={t.status === "finalizada" ? "Finalizada" : "Aberta"} />
          <Dado nome="Etapa" valor={t.etapa} />
          <Dado nome="Responsável" valor={nomeDe(t.responsavel)} />
        </div>

        {pode2.andamento ? (
          <form action={salvarAndamento} className="grade">
            <IdOculto />
            <label className="campo">
              Etapa
              <select name="etapa" defaultValue={t.etapa}>
                {ETAPAS.map((e) => (
                  <option key={e}>{e}</option>
                ))}
              </select>
            </label>
            <label className="campo inteiro">
              Anotações
              <textarea name="notas" rows={3} maxLength={5000} defaultValue={t.notas} />
            </label>
            <div className="inteiro">
              <button className="botao" type="submit">
                Salvar etapa e anotações
              </button>
            </div>
          </form>
        ) : (
          t.notas && <Dado nome="Anotações" valor={<span className="pre">{t.notas}</span>} />
        )}

        {pode2.designar && (
          <form action={designar} className="linha">
            <IdOculto />
            <label className="campo">
              Responsável
              <select name="responsavel" defaultValue={t.responsavel ?? ""}>
                <option value="">Sem responsável</option>
                {pessoas
                  .filter((p) => p.ativo || p.id === t.responsavel)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nome}
                    </option>
                  ))}
              </select>
            </label>
            <button className="botao secundario" type="submit">
              Designar
            </button>
          </form>
        )}

        <div className="botoes">
          {pode2.finalizar && (
            <form action={finalizar}>
              <IdOculto />
              <button className="botao" type="submit">
                Finalizar tarefa
              </button>
            </form>
          )}
          {pode2.reabrir && (
            <form action={reabrir}>
              <IdOculto />
              <button className="botao secundario" type="submit">
                Reabrir tarefa
              </button>
            </form>
          )}
        </div>
      </section>

      {/* ---------- Processo ---------- */}
      <section className="cartao">
        <h2 className="subtitulo">Processo</h2>
        <div className="dados">
          <Dado nome="Cliente" valor={t.cliente} />
          <Dado nome="Tribunal" valor={t.tribunal} />
          <Dado nome="Órgão julgador" valor={t.orgao} />
          <Dado nome="Polo ativo" valor={t.polo_ativo} />
          <Dado nome="Polo passivo" valor={t.polo_passivo} />
          <Dado
            nome="Link"
            valor={
              t.link.startsWith("https://") ? (
                <a href={t.link} target="_blank" rel="noopener noreferrer">
                  Abrir processo
                </a>
              ) : null
            }
          />
        </div>
        {t.teor && <Dado nome="Teor da intimação" valor={<span className="pre">{t.teor}</span>} />}
      </section>

      {pode2.excluir && (
        <details className="cartao detalhes">
          <summary>Excluir tarefa</summary>
          <form action={excluir}>
            <IdOculto />
            <label className="campo marcar">
              <input type="checkbox" name="confirmar" required />
              Confirmo que quero excluir esta tarefa. (A exclusão fica registrada na auditoria.)
            </label>
            <button className="botao perigo" type="submit">
              Excluir
            </button>
          </form>
        </details>
      )}
    </Estrutura>
  );
}
