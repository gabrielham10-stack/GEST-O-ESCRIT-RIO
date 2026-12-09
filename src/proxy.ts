import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { destinoDoAcesso } from "@/lib/auth/destino";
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
  const claims = error ? null : (data?.claims ?? null);
  const destino = destinoDoAcesso(request.nextUrl.pathname, {
    logado: claims !== null,
    nivel: claims?.aal ?? null,
  });

  if (destino === null) {
    return resposta;
  }
  const url = request.nextUrl.clone();
  url.pathname = destino;
  url.search = "";
  const redirecionar = NextResponse.redirect(url);
  // Mantém os cookies renovados também no redirecionamento.
  for (const cookie of resposta.cookies.getAll()) {
    redirecionar.cookies.set(cookie);
  }
  return redirecionar;
}

export const config = {
  // Vale para todas as páginas, menos os arquivos internos do Next.js e o ícone.
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
