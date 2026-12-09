"use client";

import { useEffect, useState, type FormEvent } from "react";
import { ROTA_INICIO } from "@/lib/auth/destino";
import { supabaseNoNavegador } from "@/lib/supabase/navegador";
import { BotaoSair } from "../../botao-sair";

// Segunda etapa do login: código de 6 dígitos do aplicativo autenticador.
// No primeiro acesso, mostra o QR code para cadastrar o aplicativo.

type Estado =
  | { fase: "carregando" }
  | { fase: "cadastrar"; fatorId: string; qrCode: string; segredo: string }
  | { fase: "codigo"; fatorId: string }
  | { fase: "falha"; mensagem: string };

export default function SegundaEtapa() {
  const [estado, setEstado] = useState<Estado>({ fase: "carregando" });
  const [codigo, setCodigo] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    let ativo = true;
    async function preparar(): Promise<Estado> {
      const mfa = supabaseNoNavegador().auth.mfa;
      const fatores = await mfa.listFactors();
      if (fatores.error) {
        return { fase: "falha", mensagem: "Não foi possível carregar a verificação. Saia e entre de novo." };
      }
      const cadastrado = fatores.data.totp[0];
      if (cadastrado) {
        return { fase: "codigo", fatorId: cadastrado.id };
      }
      // Cadastros que ficaram pela metade (QR code gerado e nunca confirmado) são descartados.
      for (const fator of fatores.data.all) {
        if (fator.factor_type === "totp" && fator.status === "unverified") {
          await mfa.unenroll({ factorId: fator.id });
        }
      }
      const novo = await mfa.enroll({ factorType: "totp", friendlyName: "Aplicativo autenticador" });
      if (novo.error) {
        return { fase: "falha", mensagem: "Não foi possível gerar o QR code. Saia e entre de novo." };
      }
      return { fase: "cadastrar", fatorId: novo.data.id, qrCode: novo.data.totp.qr_code, segredo: novo.data.totp.secret };
    }
    preparar()
      .catch((): Estado => ({ fase: "falha", mensagem: "Não foi possível carregar a verificação. Verifique a conexão." }))
      .then((resultado) => {
        if (ativo) setEstado(resultado);
      });
    return () => {
      ativo = false;
    };
  }, []);

  async function confirmar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (estado.fase !== "cadastrar" && estado.fase !== "codigo") return;
    setErro(null);
    setEnviando(true);
    try {
      const { error } = await supabaseNoNavegador().auth.mfa.challengeAndVerify({
        factorId: estado.fatorId,
        code: codigo.trim(),
      });
      if (error) {
        setErro("Código incorreto ou expirado. Confira o aplicativo e tente de novo.");
        return;
      }
      window.location.assign(ROTA_INICIO);
    } catch {
      setErro("Não foi possível conferir o código agora. Verifique a conexão e tente de novo.");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <>
      <div className="topo">
        Painel de Prazos
        <BotaoSair />
      </div>
      <main className="conteudo estreito">
        <div className="cartao">
          <h1 className="titulo">Código de verificação</h1>

          {estado.fase === "carregando" && <p className="mut">Carregando…</p>}
          {estado.fase === "falha" && <p className="erro" role="alert">{estado.mensagem}</p>}

          {estado.fase === "cadastrar" && (
            <>
              <p>
                Primeiro acesso: abra o aplicativo autenticador no celular (Google Authenticator ou Microsoft
                Authenticator), toque em adicionar conta e leia o QR code abaixo.
              </p>
              {/* O QR code vem pronto do Supabase como imagem SVG. */}
              <img className="qrcode" src={estado.qrCode} alt="QR code para cadastrar o aplicativo autenticador" width={180} height={180} />
              <p className="mut pequeno">
                Se não conseguir ler o QR code, digite no aplicativo esta chave: <code>{estado.segredo}</code>
              </p>
            </>
          )}

          {(estado.fase === "cadastrar" || estado.fase === "codigo") && (
            <form onSubmit={confirmar}>
              <label className="campo">
                Código de 6 dígitos mostrado no aplicativo
                <input
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  required
                  value={codigo}
                  onChange={(e) => setCodigo(e.target.value.replace(/\D/g, ""))}
                />
              </label>
              {erro && <p className="erro" role="alert">{erro}</p>}
              <button className="botao" type="submit" disabled={enviando}>
                {enviando ? "Conferindo…" : "Confirmar"}
              </button>
            </form>
          )}
        </div>
      </main>
    </>
  );
}
