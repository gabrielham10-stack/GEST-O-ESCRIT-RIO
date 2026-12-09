// Regras da tela "Equipe". As permissões de verdade ficam no banco (função `permissao`);
// aqui só repetimos o padrão de cada papel para MOSTRAR na tela — o teste
// `tests/equipe.test.ts` confere que esta cópia é idêntica à do banco.

export const PAPEIS = ["socio", "advogado", "estagiario"] as const;
export type Papel = (typeof PAPEIS)[number];

export const NOME_DO_PAPEL: Record<Papel, string> = {
  socio: "Sócio",
  advogado: "Advogado",
  estagiario: "Estagiário",
};

export const PERMISSOES = ["finalizar", "excluir", "prazo", "designar", "importar", "config", "equipe"] as const;
export type Permissao = (typeof PERMISSOES)[number];

export const NOME_DA_PERMISSAO: Record<Permissao, string> = {
  finalizar: "Finalizar e reabrir tarefas",
  excluir: "Excluir tarefas",
  prazo: "Conferir e ajustar prazos",
  designar: "Designar responsável",
  importar: "Importar intimações",
  config: "Configurações (feriados, etiquetas, OABs)",
  equipe: "Gerenciar a equipe",
};

export type Ajustes = Partial<Record<Permissao, boolean>>;

/** O que cada papel pode por padrão (cópia, só para exibir, da função `permissao` do banco). */
export function padraoDoPapel(papel: Papel, p: Permissao): boolean {
  if (papel === "socio") return true;
  if (papel === "advogado") return p === "finalizar" || p === "prazo" || p === "designar" || p === "importar";
  return p === "importar";
}

/** O que a pessoa pode de fato: o ajuste individual, se houver; senão, o padrão do papel. */
export function permissaoEfetiva(papel: Papel, ajustes: Ajustes, p: Permissao): boolean {
  return ajustes[p] ?? padraoDoPapel(papel, p);
}

export function ehPapel(valor: string): valor is Papel {
  return (PAPEIS as readonly string[]).includes(valor);
}

function ehPermissao(valor: string): valor is Permissao {
  return (PERMISSOES as readonly string[]).includes(valor);
}

/** Lê os ajustes gravados no banco, ignorando qualquer coisa fora do formato esperado. */
export function lerAjustesDoBanco(valor: unknown): Ajustes {
  const ajustes: Ajustes = {};
  if (typeof valor !== "object" || valor === null || Array.isArray(valor)) return ajustes;
  for (const [chave, v] of Object.entries(valor)) {
    if (ehPermissao(chave) && typeof v === "boolean") ajustes[chave] = v;
  }
  return ajustes;
}

export type EscolhaDeAjuste = "padrao" | "sim" | "nao";

/**
 * Lê os ajustes do formulário: para cada permissão, um campo `p_<nome>` com
 * "padrao" (segue o papel), "sim" (permitir) ou "nao" (proibir).
 * Devolve null se algum valor vier fora dessas três opções.
 */
export function lerAjustesDoFormulario(campo: (nome: string) => string): Ajustes | null {
  const ajustes: Ajustes = {};
  for (const p of PERMISSOES) {
    const v = campo(`p_${p}`) || "padrao";
    if (v === "sim") ajustes[p] = true;
    else if (v === "nao") ajustes[p] = false;
    else if (v !== "padrao") return null;
  }
  return ajustes;
}

export function escolhaDoAjuste(ajustes: Ajustes, p: Permissao): EscolhaDeAjuste {
  const v = ajustes[p];
  return v === undefined ? "padrao" : v ? "sim" : "nao";
}

export const LIMITE_NOME = 120;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type ResultadoNovaPessoa =
  | { ok: true; email: string; nome: string; papel: Papel }
  | { ok: false; erro: CodigoEquipe };

export function validarNovaPessoa(email: string, nome: string, papel: string): ResultadoNovaPessoa {
  const e = email.trim();
  const n = nome.trim();
  if (!EMAIL.test(e)) return { ok: false, erro: "email-invalido" };
  if (n.length === 0 || n.length > LIMITE_NOME) return { ok: false, erro: "nome-invalido" };
  if (!ehPapel(papel)) return { ok: false, erro: "dados-invalidos" };
  return { ok: true, email: e, nome: n, papel };
}

export function validarNome(nome: string): string | null {
  const n = nome.trim();
  return n.length === 0 || n.length > LIMITE_NOME ? null : n;
}

/** Erro do banco → código de mensagem. As mensagens do banco não têm dados de clientes. */
export function codigoDoErroDaEquipe(erro: { code?: string; message?: string }): CodigoEquipe {
  const msg = erro.message ?? "";
  if (/próprio papel/.test(msg)) return "proprio-acesso";
  if (/Só um sócio/.test(msg)) return "so-socio";
  if (/pelo menos um sócio ativo/.test(msg)) return "ultimo-socio";
  if (erro.code === "P0002") return "sem-login";
  if (erro.code === "23505") return "ja-na-equipe";
  if (erro.code === "42501") return "sem-permissao";
  if (erro.code === "23514" || erro.code === "22023") return "dados-invalidos";
  return "falha";
}

export const MENSAGENS_EQUIPE = {
  adicionada: { tipo: "sucesso", texto: "Pessoa adicionada à equipe. No primeiro acesso, ela cadastra o MFA." },
  salvo: { tipo: "sucesso", texto: "Alterações salvas." },
  desativada: { tipo: "sucesso", texto: "Pessoa desativada: ela perdeu o acesso ao sistema." },
  reativada: { tipo: "sucesso", texto: "Pessoa reativada: ela voltou a ter acesso." },
  "email-invalido": { tipo: "erro", texto: "Informe um e-mail válido." },
  "nome-invalido": { tipo: "erro", texto: `Informe o nome (até ${LIMITE_NOME} caracteres).` },
  "sem-login": {
    tipo: "erro",
    texto:
      "Não existe login com esse e-mail. Crie o login antes no painel do Supabase (Authentication → Users → Add user).",
  },
  "ja-na-equipe": { tipo: "erro", texto: "Essa pessoa já está na equipe." },
  "proprio-acesso": {
    tipo: "erro",
    texto: "Você não pode alterar o próprio papel, permissões ou situação. Peça a outro sócio.",
  },
  "so-socio": { tipo: "erro", texto: "Só um sócio pode cadastrar, alterar, promover ou rebaixar sócios." },
  "ultimo-socio": {
    tipo: "erro",
    texto: "O escritório precisa ter pelo menos um sócio ativo. Cadastre outro sócio antes.",
  },
  "sem-permissao": { tipo: "erro", texto: "Seu papel não permite gerenciar a equipe." },
  "dados-invalidos": { tipo: "erro", texto: "Dados inválidos. Confira os campos e tente de novo." },
  falha: { tipo: "erro", texto: "Não foi possível salvar. Tente de novo; se continuar, avise o responsável pelo sistema." },
} as const;

export type CodigoEquipe = keyof typeof MENSAGENS_EQUIPE;

export function mensagemDaEquipe(codigo: string | undefined): (typeof MENSAGENS_EQUIPE)[CodigoEquipe] | null {
  return codigo && codigo in MENSAGENS_EQUIPE ? MENSAGENS_EQUIPE[codigo as CodigoEquipe] : null;
}
