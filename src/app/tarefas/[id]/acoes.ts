"use server";

import type { PostgrestError, SupabaseClient } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import { ehDataValida } from "@/lib/prazos/datas";
import { supabaseNoServidor } from "@/lib/supabase/servidor";
import {
  type CodigoMensagem,
  ehEtapaValida,
  ehIdValido,
  validarAjusteManual,
} from "@/lib/tarefas/edicao";
import { validarDadosPrazo } from "@/lib/tarefas/nova";

// Ações da tela da tarefa. Todas gravam com o login da própria pessoa: o banco aplica as permissões.
// Cada ação volta para a tela com um CÓDIGO de mensagem (nunca texto livre nem dados de clientes).

const LIMITE_NOTAS = 5000;

function texto(form: FormData, campo: string): string {
  const v = form.get(campo);
  return typeof v === "string" ? v : "";
}

function voltar(id: string, codigo: CodigoMensagem): never {
  redirect(`/tarefas/${id}?m=${codigo}`);
}

function codigoDoErro(error: PostgrestError): CodigoMensagem {
  if (error.code === "42501") return "sem-permissao";
  if (error.code === "23514" || error.code === "22023") return "dados-invalidos";
  return "falha";
}

/**
 * Altera a tarefa e confere que a alteração aconteceu de fato: quando o banco nega pelas regras
 * de acesso, ele não dá erro, simplesmente não altera nenhuma linha.
 */
async function alterar(
  supabase: SupabaseClient,
  id: string,
  campos: Record<string, string | number | boolean | null>,
): Promise<CodigoMensagem | null> {
  const { data, error } = await supabase.from("tarefas").update(campos).eq("id", id).select("id");
  if (error) return codigoDoErro(error);
  if (!data || data.length === 0) return "sem-permissao";
  return null;
}

async function idDoFormulario(form: FormData): Promise<{ id: string; supabase: SupabaseClient }> {
  const id = texto(form, "id");
  if (!ehIdValido(id)) redirect("/");
  return { id, supabase: await supabaseNoServidor() };
}

export async function salvarAndamento(form: FormData) {
  const { id, supabase } = await idDoFormulario(form);
  const etapa = texto(form, "etapa");
  const notas = texto(form, "notas").trim();
  if (!ehEtapaValida(etapa) || notas.length > LIMITE_NOTAS) voltar(id, "dados-invalidos");
  voltar(id, (await alterar(supabase, id, { etapa, notas })) ?? "salvo");
}

export async function conferirPrazo(form: FormData) {
  const { id, supabase } = await idDoFormulario(form);
  // Confere exatamente o prazo que a pessoa viu na tela: se outra pessoa mudou o prazo nesse meio-tempo,
  // nada é gravado e a tela avisa.
  const vistoNaTela = texto(form, "vencimento");
  if (!ehDataValida(vistoNaTela)) voltar(id, "dados-invalidos");
  const { data, error } = await supabase
    .from("tarefas")
    .update({ prazo_conferido: true })
    .eq("id", id)
    .eq("vencimento", vistoNaTela)
    .eq("prazo_conferido", false)
    .select("id");
  if (error) voltar(id, codigoDoErro(error));
  if (!data || data.length === 0) {
    const atual = await supabase.from("tarefas").select("vencimento").eq("id", id).maybeSingle();
    voltar(id, atual.data && atual.data.vencimento !== vistoNaTela ? "prazo-mudou" : "sem-permissao");
  }
  voltar(id, "conferido");
}

export async function desfazerConferencia(form: FormData) {
  const { id, supabase } = await idDoFormulario(form);
  voltar(id, (await alterar(supabase, id, { prazo_conferido: false })) ?? "conferencia-desfeita");
}

export async function corrigirDadosDoPrazo(form: FormData) {
  const { id, supabase } = await idDoFormulario(form);
  const dados = validarDadosPrazo({
    disponibilizacao: texto(form, "disponibilizacao"),
    prazo_dias: texto(form, "prazo_dias"),
    contagem: texto(form, "contagem"),
  });
  if (Object.keys(dados.erros).length > 0) voltar(id, "dados-invalidos");
  const codigo = await alterar(supabase, id, {
    disponibilizacao: dados.disponibilizacao || null,
    prazo_dias: dados.prazoDias,
    contagem: dados.contagem,
    suspender_no_recesso: texto(form, "suspender_no_recesso") === "on",
  });
  voltar(id, codigo ?? "recalculado");
}

export async function ajustarAMao(form: FormData) {
  const { id, supabase } = await idDoFormulario(form);
  const ajuste = validarAjusteManual(texto(form, "data"), texto(form, "motivo"));
  if (!ajuste.ok) voltar(id, ajuste.erro);
  const codigo = await alterar(supabase, id, { vencimento: ajuste.data, ajuste_manual_motivo: ajuste.motivo });
  voltar(id, codigo ?? "ajustado");
}

export async function voltarAoCalculado(form: FormData) {
  const { id, supabase } = await idDoFormulario(form);
  voltar(id, (await alterar(supabase, id, { ajuste_manual_motivo: null })) ?? "volta-calculado");
}

export async function designar(form: FormData) {
  const { id, supabase } = await idDoFormulario(form);
  const responsavel = texto(form, "responsavel");
  if (responsavel && !ehIdValido(responsavel)) voltar(id, "dados-invalidos");
  voltar(id, (await alterar(supabase, id, { responsavel: responsavel || null })) ?? "salvo");
}

export async function finalizar(form: FormData) {
  const { id, supabase } = await idDoFormulario(form);
  voltar(id, (await alterar(supabase, id, { status: "finalizada" })) ?? "finalizada");
}

export async function reabrir(form: FormData) {
  const { id, supabase } = await idDoFormulario(form);
  voltar(id, (await alterar(supabase, id, { status: "aberta" })) ?? "reaberta");
}

export async function excluir(form: FormData) {
  const { id, supabase } = await idDoFormulario(form);
  if (texto(form, "confirmar") !== "on") voltar(id, "confirme-exclusao");
  const { data, error } = await supabase.from("tarefas").delete().eq("id", id).select("id");
  if (error) voltar(id, codigoDoErro(error));
  if (!data || data.length === 0) voltar(id, "sem-permissao");
  redirect("/?excluida=1");
}
