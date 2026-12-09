// Encerra o login depois de 8 horas sem uso (decisão do Gabriel, Fase 5).
// O Supabase só oferece isso no plano pago; aqui o próprio sistema controla, em qualquer plano.
//
// A cada página aberta, o sistema grava num cookie a hora da última atividade. Se a pessoa volta
// depois de mais de 8 horas, o login é encerrado e ela precisa entrar de novo (senha + código).

export const INATIVIDADE_MAXIMA_MS = 8 * 60 * 60 * 1000;
export const COOKIE_ULTIMA_ATIVIDADE = "painel_ultima_atividade";

/**
 * Hora do login (senha ou código MFA mais recente), tirada do token do Supabase (campo "amr").
 * Devolve `null` se o token não trouxer essa informação.
 */
export function inicioDoLogin(amr: unknown): number | null {
  if (!Array.isArray(amr)) {
    return null;
  }
  let maior: number | null = null;
  for (const item of amr) {
    if (typeof item === "object" && item !== null && "timestamp" in item) {
      const t = (item as { timestamp: unknown }).timestamp;
      if (typeof t === "number" && Number.isFinite(t) && t > 0) {
        maior = Math.max(maior ?? 0, t * 1000);
      }
    }
  }
  return maior;
}

/**
 * Diz se o login deve ser encerrado por inatividade.
 * Sem o registro de atividade, vale a hora do login (quem acabou de entrar continua).
 * Registro estragado ou no futuro encerra (na dúvida, pede login de novo).
 */
export function sessaoExpirada(ultimaAtividade: string | undefined, login: number | null, agoraMs: number): boolean {
  let quando: number;
  if (ultimaAtividade === undefined) {
    if (login === null) {
      return false;
    }
    quando = login;
  } else {
    if (!/^\d{1,16}$/.test(ultimaAtividade)) {
      return true;
    }
    quando = Number(ultimaAtividade);
  }
  // Uma pequena folga (1 minuto) para diferença de relógio; mais que isso no futuro é suspeito.
  if (quando > agoraMs + 60_000) {
    return true;
  }
  return agoraMs - quando > INATIVIDADE_MAXIMA_MS;
}
