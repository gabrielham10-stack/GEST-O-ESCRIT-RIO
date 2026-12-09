"use client";

import { useState, type FormEvent } from "react";
import { ROTA_MFA } from "@/lib/auth/destino";
import { supabaseNoNavegador } from "@/lib/supabase/navegador";

// Primeira etapa do login: e-mail e senha. A segunda (código do aplicativo) é em /entrar/mfa.
export default function Entrar() {
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function entrar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    setErro(null);
    setEnviando(true);
    try {
      const { error } = await supabaseNoNavegador().auth.signInWithPassword({ email: email.trim(), password: senha });
      if (error) {
        // Mensagem genérica de propósito: não revela se o e-mail existe.
        setErro("E-mail ou senha incorretos.");
        return;
      }
      // Recarrega a página para o servidor ler o novo login e pedir o código.
      window.location.assign(ROTA_MFA);
    } catch {
      setErro("Não foi possível entrar agora. Verifique a conexão e tente de novo.");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <>
      <div className="topo">Painel de Prazos</div>
      <main className="conteudo estreito">
        <form className="cartao" onSubmit={entrar}>
          <h1 className="titulo">Entrar</h1>
          <label className="campo">
            E-mail
            <input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <label className="campo">
            Senha
            <input type="password" autoComplete="current-password" required value={senha} onChange={(e) => setSenha(e.target.value)} />
          </label>
          {erro && <p className="erro" role="alert">{erro}</p>}
          <button className="botao" type="submit" disabled={enviando}>
            {enviando ? "Entrando…" : "Entrar"}
          </button>
          <p className="mut pequeno">Na próxima etapa será pedido o código do aplicativo autenticador.</p>
        </form>
      </main>
    </>
  );
}
