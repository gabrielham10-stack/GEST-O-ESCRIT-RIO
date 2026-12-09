"use server";

import { redirect } from "next/navigation";
import {
  type CodigoEquipe,
  codigoDoErroDaEquipe,
  ehPapel,
  lerAjustesDoFormulario,
  validarNome,
  validarNovaPessoa,
} from "@/lib/equipe/equipe";
import { supabaseNoServidor } from "@/lib/supabase/servidor";
import { ehIdValido } from "@/lib/tarefas/edicao";

// Ações da tela Equipe. Tudo é gravado com o login da própria pessoa: o banco aplica as
// permissões e as proteções (último sócio, não mexer em si mesmo, só sócio faz sócio).
// Cada ação volta com um CÓDIGO de mensagem, nunca com texto livre.

function texto(form: FormData, campo: string): string {
  const v = form.get(campo);
  return typeof v === "string" ? v : "";
}

function voltarParaLista(codigo: CodigoEquipe): never {
  redirect(`/equipe?m=${codigo}`);
}

function voltarParaPessoa(id: string, codigo: CodigoEquipe): never {
  redirect(`/equipe/${id}?m=${codigo}`);
}

function idDoFormulario(form: FormData): string {
  const id = texto(form, "id");
  if (!ehIdValido(id)) redirect("/equipe");
  return id;
}

/** Altera a pessoa e confere que a alteração aconteceu (o banco nega sem erro quando a regra de acesso barra). */
async function alterar(id: string, campos: Record<string, string | boolean | Record<string, boolean>>) {
  const supabase = await supabaseNoServidor();
  const { data, error } = await supabase.from("perfis").update(campos).eq("id", id).select("id");
  if (error) return codigoDoErroDaEquipe(error);
  if (!data || data.length === 0) return "sem-permissao" as const;
  return null;
}

export async function adicionarPessoa(form: FormData) {
  const v = validarNovaPessoa(texto(form, "email"), texto(form, "nome"), texto(form, "papel"));
  if (!v.ok) voltarParaLista(v.erro);
  const supabase = await supabaseNoServidor();
  const { data, error } = await supabase.rpc("adicionar_a_equipe", {
    p_email: v.email,
    p_nome: v.nome,
    p_papel: v.papel,
  });
  if (error) voltarParaLista(codigoDoErroDaEquipe(error));
  if (typeof data === "string" && ehIdValido(data)) voltarParaPessoa(data, "adicionada");
  voltarParaLista("adicionada");
}

export async function salvarPessoa(form: FormData) {
  const id = idDoFormulario(form);
  const nome = validarNome(texto(form, "nome"));
  if (!nome) voltarParaPessoa(id, "nome-invalido");
  const papel = texto(form, "papel");
  const ajustes = lerAjustesDoFormulario((campo) => texto(form, campo));
  if (!ehPapel(papel) || !ajustes) voltarParaPessoa(id, "dados-invalidos");
  voltarParaPessoa(id, (await alterar(id, { nome, papel, permissoes: ajustes })) ?? "salvo");
}

export async function salvarMeuNome(form: FormData) {
  const id = idDoFormulario(form);
  const nome = validarNome(texto(form, "nome"));
  if (!nome) voltarParaPessoa(id, "nome-invalido");
  voltarParaPessoa(id, (await alterar(id, { nome })) ?? "salvo");
}

export async function desativarPessoa(form: FormData) {
  const id = idDoFormulario(form);
  if (texto(form, "confirmar") !== "sim") voltarParaPessoa(id, "dados-invalidos");
  voltarParaPessoa(id, (await alterar(id, { ativo: false })) ?? "desativada");
}

export async function reativarPessoa(form: FormData) {
  const id = idDoFormulario(form);
  voltarParaPessoa(id, (await alterar(id, { ativo: true })) ?? "reativada");
}
