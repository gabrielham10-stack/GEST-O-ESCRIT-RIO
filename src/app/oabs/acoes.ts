"use server";

import { redirect } from "next/navigation";
import { type CodigoOab, codigoDoErroDaOab, validarOab } from "@/lib/djen/oabs";
import { consultaDoResultado, resultadoDaBusca } from "@/lib/djen/buscar-agora";
import { supabaseNoServidor } from "@/lib/supabase/servidor";
import { ehIdValido } from "@/lib/tarefas/edicao";

// Ações da tela OABs monitoradas. Gravam com o login da pessoa: o banco só deixa quem tem "config".

function texto(form: FormData, campo: string): string {
  const v = form.get(campo);
  return typeof v === "string" ? v : "";
}

function voltar(codigo: CodigoOab): never {
  redirect(`/oabs?m=${codigo}`);
}

export async function adicionarOab(form: FormData) {
  const v = validarOab(texto(form, "numero"), texto(form, "uf"), texto(form, "advogado"));
  if (!v.ok) voltar(v.erro);
  const supabase = await supabaseNoServidor();
  const { error } = await supabase.from("oabs_monitoradas").insert({ numero: v.numero, uf: v.uf, advogado: v.advogado });
  voltar(error ? codigoDoErroDaOab(error) : "adicionada");
}

async function mudarAtivo(form: FormData, ativo: boolean) {
  const id = texto(form, "id");
  if (!ehIdValido(id)) redirect("/oabs");
  const supabase = await supabaseNoServidor();
  const { data, error } = await supabase.from("oabs_monitoradas").update({ ativo }).eq("id", id).select("id");
  if (error) voltar(codigoDoErroDaOab(error));
  if (!data || data.length === 0) voltar("sem-permissao");
  voltar(ativo ? "reativada" : "desativada");
}

export async function desativarOab(form: FormData) {
  await mudarAtivo(form, false);
}

export async function reativarOab(form: FormData) {
  await mudarAtivo(form, true);
}

/** Apaga a OAB (só com a confirmação). O banco só deixa quem tem "config" e guarda a exclusão na auditoria. */
export async function apagarOab(form: FormData) {
  const id = texto(form, "id");
  if (!ehIdValido(id) || texto(form, "confirmar") !== "sim") redirect("/oabs");
  const supabase = await supabaseNoServidor();
  const { data, error } = await supabase.from("oabs_monitoradas").delete().eq("id", id).select("id");
  if (error) voltar(codigoDoErroDaOab(error));
  if (!data || data.length === 0) voltar("sem-permissao");
  voltar("apagada");
}

/** Botão "Buscar no DJEN agora". O banco confere a permissão ("importar") e o intervalo de 5 minutos. */
export async function buscarNoDjenAgora() {
  const supabase = await supabaseNoServidor();
  const { error } = await supabase.rpc("buscar_djen_agora");
  redirect(`/oabs?${consultaDoResultado(resultadoDaBusca(error))}`);
}
