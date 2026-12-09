import Link from "next/link";
import {
  NOME_DA_PERMISSAO,
  NOME_DO_PAPEL,
  PAPEIS,
  PERMISSOES,
  ehPapel,
  lerAjustesDoBanco,
  mensagemDaEquipe,
} from "@/lib/equipe/equipe";
import { supabaseNoServidor } from "@/lib/supabase/servidor";
import { Topo } from "../topo";
import { adicionarPessoa } from "./acoes";

// Tela Equipe: todos da equipe veem nomes, papéis e situação. E-mails, o botão de adicionar e a
// edição aparecem só para quem gerencia a equipe — e o banco barra os demais de qualquer jeito.

export default async function Equipe({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const consulta = await searchParams;
  const mensagem = mensagemDaEquipe(typeof consulta.m === "string" ? consulta.m : undefined);
  const supabase = await supabaseNoServidor();
  const [pessoasR, emailsR, podeR, login] = await Promise.all([
    supabase.from("perfis").select("id, nome, papel, permissoes, ativo").order("nome"),
    supabase.rpc("emails_da_equipe"),
    supabase.rpc("permissao", { p: "equipe" }),
    supabase.auth.getClaims(),
  ]);

  if (pessoasR.error) {
    return (
      <>
        <Topo atual="equipe" />
        <main className="conteudo">
          <p className="cartao erro">Não foi possível carregar a equipe. Recarregue a página.</p>
        </main>
      </>
    );
  }

  const pode = podeR.data === true;
  const meuId = login.data?.claims.sub ?? null;
  const emails = new Map<string, string>();
  for (const e of (emailsR.data ?? []) as { id: string; email: string }[]) emails.set(e.id, e.email);
  const pessoas = pessoasR.data ?? [];
  const ativas = pessoas.filter((p) => p.ativo);
  const inativas = pessoas.filter((p) => !p.ativo);

  const Tabela = ({ lista }: { lista: typeof pessoas }) => (
    <table className="tabela">
      <thead>
        <tr>
          <th>Nome</th>
          {pode && <th>E-mail</th>}
          <th>Papel</th>
          <th>Ajustes individuais</th>
        </tr>
      </thead>
      <tbody>
        {lista.map((p) => {
          const ajustes = lerAjustesDoBanco(p.permissoes);
          const lista = PERMISSOES.filter((x) => ajustes[x] !== undefined).map(
            (x) => `${ajustes[x] ? "pode" : "não pode"}: ${NOME_DA_PERMISSAO[x].toLowerCase()}`,
          );
          return (
            <tr key={p.id} className={p.ativo ? undefined : "nivel-finalizada"}>
              <td>
                {pode ? <Link href={`/equipe/${p.id}`}>{p.nome}</Link> : p.nome}
                {p.id === meuId && <span className="mut"> (você)</span>}
              </td>
              {pode && <td>{emails.get(p.id) ?? "—"}</td>}
              <td>{ehPapel(p.papel) ? NOME_DO_PAPEL[p.papel] : p.papel}</td>
              <td className="pequeno">{lista.length ? lista.join("; ") : <span className="mut">segue o papel</span>}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );

  return (
    <>
      <Topo atual="equipe" />
      <main className="conteudo largo">
        <h1 className="titulo">Equipe</h1>
        {mensagem && <p className={`cartao ${mensagem.tipo}`}>{mensagem.texto}</p>}

        {pode && (
          <form action={adicionarPessoa} className="cartao">
            <h2 className="subtitulo">Adicionar pessoa</h2>
            <p className="mut pequeno">
              Antes, crie o login da pessoa no painel do Supabase (Authentication → Users → Add user), com uma senha
              provisória. Depois, informe aqui o mesmo e-mail. No primeiro acesso, ela cadastra o MFA.
            </p>
            <div className="grade">
              <label className="campo">
                E-mail do login
                <input name="email" type="email" required autoComplete="off" />
              </label>
              <label className="campo">
                Nome
                <input name="nome" required maxLength={120} autoComplete="off" />
              </label>
              <label className="campo">
                Papel
                <select name="papel" defaultValue="estagiario">
                  {PAPEIS.map((p) => (
                    <option key={p} value={p}>
                      {NOME_DO_PAPEL[p]}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <button className="botao" type="submit">
              Adicionar
            </button>
          </form>
        )}

        <section className="cartao">
          <h2 className="subtitulo">Ativos ({ativas.length})</h2>
          <Tabela lista={ativas} />
        </section>
        {inativas.length > 0 && (
          <section className="cartao">
            <h2 className="subtitulo">Desativados ({inativas.length})</h2>
            <p className="mut pequeno">Não têm acesso ao sistema. Continuam no histórico das tarefas e da auditoria.</p>
            <Tabela lista={inativas} />
          </section>
        )}
      </main>
    </>
  );
}
