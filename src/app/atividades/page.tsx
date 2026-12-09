import Link from "next/link";
import {
  POR_PAGINA,
  type RegistroDeAuditoria,
  TABELAS_DO_TIPO,
  TIPOS_DE_ATIVIDADE,
  descreverAtividade,
  enderecoDeAtividades,
  formatarDataHora,
  lerFiltrosDeAtividade,
} from "@/lib/atividades/atividades";
import { supabaseNoServidor } from "@/lib/supabase/servidor";
import { Topo } from "../topo";

// Atividades: o histórico da auditoria (quem fez o quê e quando), do mais recente para o mais antigo.
// Somente leitura. A auditoria é gravada pelo banco e ninguém consegue alterá-la nem apagá-la.

export default async function Atividades({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const filtros = lerFiltrosDeAtividade(await searchParams);
  const supabase = await supabaseNoServidor();

  let consulta = supabase
    .from("auditoria")
    .select("id, em, usuario, tabela, registro_id, acao, antes, depois")
    .order("id", { ascending: false })
    .limit(POR_PAGINA + 1);
  const tabelas = TABELAS_DO_TIPO[filtros.tipo];
  if (filtros.tarefa) consulta = consulta.eq("tabela", "tarefas").eq("registro_id", filtros.tarefa);
  else if (tabelas) consulta = consulta.in("tabela", tabelas);
  if (filtros.pessoa) consulta = consulta.eq("usuario", filtros.pessoa);
  if (filtros.antes) consulta = consulta.lt("id", filtros.antes);

  const [registrosR, pessoasR] = await Promise.all([consulta, supabase.from("perfis").select("id, nome, ativo").order("nome")]);

  if (registrosR.error || pessoasR.error) {
    return (
      <>
        <Topo atual="atividades" />
        <main className="conteudo">
          <p className="cartao erro">Não foi possível carregar as atividades. Recarregue a página.</p>
        </main>
      </>
    );
  }

  const pessoas: { id: string; nome: string; ativo: boolean }[] = pessoasR.data ?? [];
  const nomes = new Map(pessoas.map((p) => [p.id, p.nome]));
  const nomeDe = (id: string) => nomes.get(id);
  const todos: RegistroDeAuditoria[] = registrosR.data ?? [];
  const temMais = todos.length > POR_PAGINA;
  const registros = todos.slice(0, POR_PAGINA);
  const ultimo = registros.at(-1);

  return (
    <>
      <Topo atual="atividades" />
      <main className="conteudo largo">
        <h1 className="titulo">Atividades</h1>
        <p className="mut pequeno">
          Tudo o que foi feito no sistema, do mais recente para o mais antigo. Este histórico é gravado pelo banco e
          ninguém consegue alterá-lo nem apagá-lo. Horários de Fortaleza.
        </p>

        {filtros.tarefa ? (
          <p className="cartao">
            Mostrando o histórico de uma tarefa. <Link href={`/tarefas/${filtros.tarefa}`}>Abrir a tarefa</Link>
            {" · "}
            <Link href="/atividades">Ver todas as atividades</Link>
          </p>
        ) : (
          <form className="cartao filtros" method="get">
            <label>
              Tipo
              <select name="tipo" defaultValue={filtros.tipo}>
                {Object.entries(TIPOS_DE_ATIVIDADE).map(([valor, nome]) => (
                  <option key={valor} value={valor}>
                    {nome}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Quem fez
              <select name="pessoa" defaultValue={filtros.pessoa}>
                <option value="">Todos</option>
                {pessoas.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nome}
                    {p.ativo ? "" : " (desativado)"}
                  </option>
                ))}
              </select>
            </label>
            <button className="botao" type="submit">
              Filtrar
            </button>
          </form>
        )}

        <section className="cartao">
          {registros.length === 0 ? (
            <p className="mut sem-margem">Nenhuma atividade encontrada.</p>
          ) : (
            <table className="tabela">
              <thead>
                <tr>
                  <th>Quando</th>
                  <th>Quem</th>
                  <th>O quê</th>
                  <th>Detalhes</th>
                </tr>
              </thead>
              <tbody>
                {registros.map((r) => {
                  const a = descreverAtividade(r, nomeDe);
                  return (
                    <tr key={r.id}>
                      <td className="sem-quebra">{formatarDataHora(r.em)}</td>
                      <td>{r.usuario ? (nomeDe(r.usuario) ?? "—") : <span className="mut">Sistema</span>}</td>
                      <td>
                        <strong>{a.titulo}</strong>
                        {a.alvo && (
                          <div>
                            {a.tarefaId ? <Link href={`/tarefas/${a.tarefaId}`}>{a.alvo}</Link> : a.alvo}
                          </div>
                        )}
                        {!a.alvo && a.tarefaId && <div><Link href={`/tarefas/${a.tarefaId}`}>Abrir a tarefa</Link></div>}
                      </td>
                      <td className="pequeno">
                        {a.mudancas.length === 0 ? (
                          <span className="mut">—</span>
                        ) : (
                          <ul className="mudancas">
                            {a.mudancas.map((m) => (
                              <li key={m.campo}>
                                <span className="mut">{m.campo}:</span>{" "}
                                {r.acao === "UPDATE" ? (
                                  <>
                                    {m.antes} → {m.depois}
                                  </>
                                ) : r.acao === "INSERT" ? (
                                  m.depois
                                ) : (
                                  m.antes
                                )}
                              </li>
                            ))}
                          </ul>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          <p className="pequeno sem-margem">
            {filtros.antes && <Link href={enderecoDeAtividades({ ...filtros, antes: null })}>← Voltar às mais recentes</Link>}
            {filtros.antes && temMais && " · "}
            {temMais && ultimo && <Link href={enderecoDeAtividades({ ...filtros, antes: ultimo.id })}>Ver mais antigas →</Link>}
          </p>
        </section>
      </main>
    </>
  );
}
