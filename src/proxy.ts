import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { destinoDoAcesso } from "@/lib/auth/destino";
import { COOKIE_ULTIMA_ATIVIDADE, inicioDoLogin, sessaoExpirada } from "@/lib/auth/inatividade";
import { AVISO_SEM_CONFIG, configSupabase } from "@/lib/supabase/config";

// Roda antes de qualquer página: renova o login (cookies) e barra quem não entrou com senha + MFA.
// No Next.js 16 este arquivo se chama "proxy" (antes era "middleware").
export async function proxy(request: NextRequest) {
  const config = configSupabase();
  if (!config) {
    // Sem configuração, não abre nada (falha fechada).
    return new NextResponse(AVISO_SEM_CONFIG, { status: 503, headers: { "content-type": "text/plain; charset=utf-8" } });
  }

  let resposta = NextResponse.next({ request });
  const supabase = createServerClient(config.url, config.chavePublica, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(novos) {
        for (const { name, value } of novos) {
          request.cookies.set(name, value);
        }
        resposta = NextResponse.next({ request });
        for (const { name, value, options } of novos) {
          resposta.cookies.set(name, value, options);
        }
      },
    },
  });

  // getClaims() confere a assinatura do token; não confiamos em cookie sem conferir.
  const { data, error } = await supabase.auth.getClaims();
  let claims = error ? null : (data?.claims ?? null);

  // Mais de 8 horas sem uso: encerra o login (o Supabase invalida a renovação desta sessão).
  const agora = Date.now();
  if (claims !== null && sessaoExpirada(request.cookies.get(COOKIE_ULTIMA_ATIVIDADE)?.value, inicioDoLogin(claims.amr), agora)) {
    await supabase.auth.signOut({ scope: "local" });
    claims = null;
  }

  const destino = destinoDoAcesso(request.nextUrl.pathname, {
    logado: claims !== null,
    nivel: claims?.aal ?? null,
  });

  if (destino === null) {
    return registrarAtividade(resposta, claims !== null, agora);
  }
  const url = request.nextUrl.clone();
  url.pathname = destino;
  url.search = "";
  const redirecionar = NextResponse.redirect(url);
  // Mantém os cookies renovados também no redirecionamento.
  for (const cookie of resposta.cookies.getAll()) {
    redirecionar.cookies.set(cookie);
  }
  return registrarAtividade(redirecionar, claims !== null, agora);
}

// Logado: grava a hora desta atividade. Fora do login: apaga o registro, para um login novo
// não herdar a inatividade do anterior.
function registrarAtividade(resposta: NextResponse, logado: boolean, agora: number): NextResponse {
  if (logado) {
    resposta.cookies.set(COOKIE_ULTIMA_ATIVIDADE, String(agora), {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 30 * 24 * 60 * 60,
    });
  } else {
    resposta.cookies.delete(COOKIE_ULTIMA_ATIVIDADE);
  }
  return resposta;
}

export const config = {
  // Vale para todas as páginas, menos os arquivos internos do Next.js e o ícone.
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
