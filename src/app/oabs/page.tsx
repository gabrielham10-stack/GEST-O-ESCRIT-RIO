import { UFS, mensagemDaOab } from "@/lib/djen/oabs";
import { lerResultadoDaBusca, mensagemDaBusca } from "@/lib/djen/buscar-agora";
import { formatarDataHora } from "@/lib/atividades/atividades";
import { supabaseNoServidor } from "@/lib/supabase/servidor";
import { Topo } from "../topo";
import { adicionarOab, apagarOab, buscarNoDjenAgora, desativarOab, reativarOab } from "./acoes";

// OABs monitoradas pelo robô do DJEN e as últimas buscas. Toda a equipe vê; só quem tem "config" altera.

export default async function Oabs({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const consulta = await searchParams;
  const mensagem = mensagemDaOab(typeof consulta.m === "string" ? consulta.m : undefined);
  const busca = lerResultadoDaBusca(
    typeof consulta.busca === "string" ? consulta.busca : undefined,
    typeof consulta.min === "string" ? consulta.min : undefined,
  );
  const mensagemBusca = busca ? mensagemDaBusca(busca) : null;
  const supabase = await supabaseNoServidor();
  const [oabsR, execR, podeR, podeBuscarR] = await Promise.all([
    supabase.from("oabs_monitoradas").select("id, numero, uf, advogado, ativo").order("uf").order("numero"),
    supabase
      .from("robo_execucoes")
      .select("id, inicio, situacao, oabs, encontradas, novas, canceladas, mensagem")
      .order("inicio", { ascending: false })
      .limit(15),
    supabase.rpc("permissao", { p: "config" }),
    supabase.rpc("permissao", { p: "importar" }),
  ]);

  if (oabsR.error || execR.error) {
    return (
      <>
        <Topo atual="oabs" />
        <main className="conteudo">
          <p className="cartao erro">Não foi possível carregar as OABs. Recarregue a página.</p>
        </main>
      </>
    );
  }
  const pode = podeR.data === true;
  const podeBuscar = podeBuscarR.data === true;
  const oabs = oabsR.data ?? [];
  const execucoes = execR.data ?? [];
  const NOME_SITUACAO = { rodando: "rodando", ok: "certo", erro: "com problema" } as const;

  return (
    <>
      <Topo atual="oabs" />
      <main className="conteudo largo">
        <h1 className="titulo">OABs monitoradas</h1>
        <p className="mut pequeno">
          Todos os dias, às 06:30 e às 12:30 (Fortaleza), e quando alguém aperta &ldquo;Buscar no DJEN agora&rdquo;, o robô busca no DJEN as intimações destas OABs dos últimos 7
          dias e cria as tarefas. O prazo é calculado pelo sistema e entra como &ldquo;conferir&rdquo;; quando o texto
          não diz os dias, a tarefa aparece como &ldquo;Prazo a definir&rdquo;.
        </p>
        {mensagem && <p className={`cartao ${mensagem.tipo}`}>{mensagem.texto}</p>}
        {mensagemBusca && (
          <p className={`cartao ${mensagemBusca.tipo}`} role={mensagemBusca.tipo === "erro" ? "alert" : "status"}>
            {mensagemBusca.texto}
          </p>
        )}
        {podeBuscar && (
          <form action={buscarNoDjenAgora} className="cartao filtros">
            <p className="mut pequeno">
              Precisa conferir agora, fora dos horários? O robô busca na hora (no máximo uma vez a cada 5 minutos).
            </p>
            <button className="botao" type="submit">
              Buscar no DJEN agora
            </button>
          </form>
        )}

        {pode && (
          <form action={adicionarOab} className="cartao filtros">
            <label>
              Número da OAB
              <input name="numero" required inputMode="numeric" maxLength={10} placeholder="12345" autoComplete="off" />
            </label>
            <label>
              UF
              <select name="uf" defaultValue="CE">
                {UFS.map((u) => (
                  <option key={u}>{u}</option>
                ))}
              </select>
            </label>
            <label className="busca">
              Advogado(a) (opcional)
              <input name="advogado" maxLength={120} autoComplete="off" />
            </label>
            <button className="botao" type="submit">
              Cadastrar OAB
            </button>
          </form>
        )}

        <section className="cartao">
          <h2 className="subtitulo">OABs ({oabs.filter((o) => o.ativo).length} ativas)</h2>
          {oabs.length === 0 ? (
            <p className="erro sem-margem">Nenhuma OAB cadastrada: o robô não está buscando nada.</p>
          ) : (
            <table className="tabela">
              <thead>
                <tr>
                  <th>OAB</th>
                  <th>Advogado(a)</th>
                  <th>Situação</th>
                  {pode && <th></th>}
                </tr>
              </thead>
              <tbody>
                {oabs.map((o) => (
                  <tr key={o.id} className={o.ativo ? undefined : "nivel-finalizada"}>
                    <td>
                      {o.numero}/{o.uf}
                    </td>
                    <td>{o.advogado || <span className="mut">—</span>}</td>
                    <td>{o.ativo ? "Buscando" : "Desativada"}</td>
                    {pode && (
                      <td>
                        <form action={o.ativo ? desativarOab : reativarOab}>
                          <input type="hidden" name="id" value={o.id} />
                          <button className="botao secundario" type="submit">
                            {o.ativo ? "Desativar" : "Reativar"}
                          </button>
                        </form>
                        <details className="apagar-oab">
                          <summary>Apagar</summary>
                          <form action={apagarOab}>
                            <input type="hidden" name="id" value={o.id} />
                            <input type="hidden" name="confirmar" value="sim" />
                            <p className="pequeno">
                              Apagar a OAB {o.numero}/{o.uf}? O robô deixa de buscá-la. As tarefas já criadas continuam.
                            </p>
                            <button className="botao perigo" type="submit">
                              Sim, apagar
                            </button>
                          </form>
                        </details>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section className="cartao">
          <h2 className="subtitulo">Últimas buscas</h2>
          {execucoes.length === 0 ? (
            <p className="mut sem-margem">O robô ainda não rodou.</p>
          ) : (
            <table className="tabela">
              <thead>
                <tr>
                  <th>Quando</th>
                  <th>Resultado</th>
                  <th>OABs</th>
                  <th>Encontradas</th>
                  <th>Novas</th>
                  <th>Canceladas</th>
                  <th>Detalhe</th>
                </tr>
              </thead>
              <tbody>
                {execucoes.map((e) => (
                  <tr key={e.id} className={e.situacao === "erro" ? "nivel-vencido" : undefined}>
                    <td className="sem-quebra">{formatarDataHora(e.inicio)}</td>
                    <td className={e.situacao === "erro" ? "situacao" : undefined}>
                      {NOME_SITUACAO[e.situacao as keyof typeof NOME_SITUACAO] ?? e.situacao}
                    </td>
                    <td>{e.oabs}</td>
                    <td>{e.encontradas}</td>
                    <td>{e.novas}</td>
                    <td>{e.canceladas}</td>
                    <td className="pequeno">{e.mensagem}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </main>
    </>
  );
}
