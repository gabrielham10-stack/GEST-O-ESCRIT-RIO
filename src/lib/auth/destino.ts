// Regra de "para onde mandar a pessoa" antes de abrir qualquer página.
// Fica numa função separada, sem dependência do Supabase, para ser testada à parte.
//
// Situações:
//   * Sem login                      → só pode ver a tela de entrar.
//   * Login só com senha (aal1)      → só pode ver a tela do código MFA (MFA é obrigatório para todos).
//   * Login completo (aal2)          → acessa o sistema; se abrir a tela de entrar, volta para o início.

export const ROTA_ENTRAR = "/entrar";
export const ROTA_MFA = "/entrar/mfa";
export const ROTA_INICIO = "/";

export interface SituacaoLogin {
  logado: boolean;
  /** Nível do login no token do Supabase: "aal1" (só senha) ou "aal2" (senha + MFA). */
  nivel: string | null;
}

/** Devolve a rota para onde redirecionar, ou `null` se a pessoa pode ver a página pedida. */
export function destinoDoAcesso(caminho: string, situacao: SituacaoLogin): string | null {
  const naTelaDeEntrar = caminho === ROTA_ENTRAR;
  const naTelaDoMfa = caminho === ROTA_MFA;

  if (!situacao.logado) {
    return naTelaDeEntrar ? null : ROTA_ENTRAR;
  }
  if (situacao.nivel !== "aal2") {
    return naTelaDoMfa ? null : ROTA_MFA;
  }
  if (naTelaDeEntrar || naTelaDoMfa) {
    return ROTA_INICIO;
  }
  return null;
}
