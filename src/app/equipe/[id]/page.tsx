import Link from "next/link";
import type { ReactNode } from "react";
import {
  NOME_DA_PERMISSAO,
  NOME_DO_PAPEL,
  PAPEIS,
  PERMISSOES,
  escolhaDoAjuste,
  ehPapel,
  lerAjustesDoBanco,
  mensagemDaEquipe,
  padraoDoPapel,
  permissaoEfetiva,
} from "@/lib/equipe/equipe";
import { supabaseNoServidor } from "@/lib/supabase/servidor";
import { ehIdValido } from "@/lib/tarefas/edicao";
import { Topo } from "../../topo";
import { desativarPessoa, reativarPessoa, salvarMeuNome, salvarPessoa } from "../acoes";

// Editar uma pessoa da equipe. Só quem gerencia a equipe chega aqui pelos links; o banco barra os demais.

function Estrutura({ children }: { children: ReactNode }) {
  return (
    <>
      <Topo atual="equipe" />
      <main className="conteudo">
        <p className="pequeno">
          <Link href="/equipe">← Voltar para a equipe</Link>
        </p>
        {children}
      </main>
    </>
  );
}

export default async function PessoaDaEquipe({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const consulta = await searchParams;
  const mensagem = mensagemDaEquipe(typeof consulta.m === "string" ? consulta.m : undefined);
  if (!ehIdValido(id)) {
    return (
      <Estrutura>
        <p className="cartao">Pessoa não encontrada.</p>
      </Estrutura>
    );
  }

  const supabase = await supabaseNoServidor();
  const [pessoaR, emailsR, podeR, login] = await Promise.all([
    supabase.from("perfis").select("id, nome, papel, permissoes, ativo").eq("id", id).maybeSingle(),
    supabase.rpc("emails_da_equipe"),
    supabase.rpc("permissao", { p: "equipe" }),
    supabase.auth.getClaims(),
  ]);
  const p = pessoaR.data;
  if (pessoaR.error || !p || !ehPapel(p.papel)) {
    return (
      <Estrutura>
        {mensagem && <p className={`cartao ${mensagem.tipo}`}>{mensagem.texto}</p>}
        <p className="cartao">Pessoa não encontrada (ou sua conta não tem acesso).</p>
      </Estrutura>
    );
  }

  const pode = podeR.data === true;
  const souEu = login.data?.claims.sub === p.id;
  const email = ((emailsR.data ?? []) as { id: string; email: string }[]).find((e) => e.id === p.id)?.email;
  const ajustes = lerAjustesDoBanco(p.permissoes);
  const papel = p.papel;

  return (
    <Estrutura>
      <h1 className="titulo">
        {p.nome} {!p.ativo && <span className="mut">(desativado)</span>}
      </h1>
      <p className="mut">
        {NOME_DO_PAPEL[papel]}
        {email && <> · {email}</>}
      </p>
      {mensagem && <p className={`cartao ${mensagem.tipo}`}>{mensagem.texto}</p>}

      {!pode && <p className="cartao">Só quem gerencia a equipe pode alterar pessoas.</p>}

      {pode && souEu && (
        <form action={salvarMeuNome} className="cartao">
          <input type="hidden" name="id" value={p.id} />
          <p className="mut pequeno">
            Este é você. Por segurança, ninguém altera o próprio papel, permissões ou situação: peça a outro sócio.
            Você pode corrigir o seu nome.
          </p>
          <label className="campo">
            Nome
            <input name="nome" defaultValue={p.nome} required maxLength={120} />
          </label>
          <button className="botao" type="submit">
            Salvar nome
          </button>
        </form>
      )}

      {pode && !souEu && (
        <>
          <form action={salvarPessoa} className="cartao">
            <input type="hidden" name="id" value={p.id} />
            <div className="grade">
              <label className="campo">
                Nome
                <input name="nome" defaultValue={p.nome} required maxLength={120} />
              </label>
              <label className="campo">
                Papel
                <select name="papel" defaultValue={papel}>
                  {PAPEIS.map((x) => (
                    <option key={x} value={x}>
                      {NOME_DO_PAPEL[x]}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <h2 className="subtitulo">Permissões</h2>
            <p className="mut pequeno">
              &ldquo;Padrão do papel&rdquo; segue o papel escolhido acima. Use &ldquo;Permitir&rdquo; ou
              &ldquo;Proibir&rdquo; só para exceções desta pessoa.
            </p>
            <table className="tabela">
              <thead>
                <tr>
                  <th>Permissão</th>
                  <th>Padrão do papel</th>
                  <th>Permitir</th>
                  <th>Proibir</th>
                  <th>Hoje</th>
                </tr>
              </thead>
              <tbody>
                {PERMISSOES.map((x) => {
                  const escolha = escolhaDoAjuste(ajustes, x);
                  return (
                    <tr key={x}>
                      <td>{NOME_DA_PERMISSAO[x]}</td>
                      <td>
                        <label className="opcao">
                          <input type="radio" name={`p_${x}`} value="padrao" defaultChecked={escolha === "padrao"} />
                          <span className="mut">({padraoDoPapel(papel, x) ? "pode" : "não pode"})</span>
                        </label>
                      </td>
                      <td>
                        <input type="radio" name={`p_${x}`} value="sim" defaultChecked={escolha === "sim"} aria-label="Permitir" />
                      </td>
                      <td>
                        <input type="radio" name={`p_${x}`} value="nao" defaultChecked={escolha === "nao"} aria-label="Proibir" />
                      </td>
                      <td>{permissaoEfetiva(papel, ajustes, x) ? "pode" : <span className="mut">não pode</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="mut pequeno">
              A coluna &ldquo;Hoje&rdquo; mostra o que vale agora. Se trocar o papel, o padrão muda ao salvar.
            </p>
            <button className="botao" type="submit">
              Salvar
            </button>
          </form>

          {p.ativo ? (
            <form action={desativarPessoa} className="cartao">
              <input type="hidden" name="id" value={p.id} />
              <h2 className="subtitulo">Desativar</h2>
              <p className="mut pequeno">
                A pessoa perde o acesso ao sistema na hora. Nada é apagado: o nome continua nas tarefas e na auditoria,
                e você pode reativar depois.
              </p>
              <label className="marcar">
                <input type="checkbox" name="confirmar" value="sim" required />
                Confirmo que quero desativar {p.nome}
              </label>
              <button className="botao perigo" type="submit">
                Desativar
              </button>
            </form>
          ) : (
            <form action={reativarPessoa} className="cartao">
              <input type="hidden" name="id" value={p.id} />
              <h2 className="subtitulo">Reativar</h2>
              <p className="mut pequeno">A pessoa volta a ter acesso, com o papel e as permissões acima.</p>
              <button className="botao" type="submit">
                Reativar
              </button>
            </form>
          )}
        </>
      )}
    </Estrutura>
  );
}
