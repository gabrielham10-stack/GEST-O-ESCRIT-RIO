"use server";

import { redirect } from "next/navigation";
import { supabaseNoServidor } from "@/lib/supabase/servidor";
import { type CampoNovaTarefa, type CamposEnviados, validarNovaTarefa } from "@/lib/tarefas/nova";
import { minhasPermissoes } from "@/lib/tarefas/permissoes";

export interface EstadoFormulario {
  /** Muda a cada envio, para a tela recarregar os campos com o que foi enviado. */
  versao: number;
  erros: Partial<Record<CampoNovaTarefa, string>>;
  geral: string | null;
  valores: CamposEnviados;
}

const CAMPOS: CampoNovaTarefa[] = [
  "tipo", "processo", "cliente", "tribunal", "orgao", "polo_ativo", "polo_passivo", "teor", "link", "notas",
  "disponibilizacao", "prazo_dias", "contagem", "suspender_no_recesso", "responsavel", "prazo_conferido",
];

// Mensagens escritas por nós nas regras do banco (sem dados de clientes); as demais viram mensagem genérica.
const MENSAGENS_DO_BANCO = /^(Seu papel|O prazo|Para ajustar|Uma tarefa|Quantidade de dias|Contagem inválida)/;

/** Cria a tarefa com o login da própria pessoa: o banco aplica as permissões e calcula o prazo. */
export async function criarTarefa(anterior: EstadoFormulario, form: FormData): Promise<EstadoFormulario> {
  const valores: CamposEnviados = {};
  for (const campo of CAMPOS) {
    const v = form.get(campo);
    if (typeof v === "string") valores[campo] = v;
  }
  const versao = anterior.versao + 1;

  const supabase = await supabaseNoServidor();
  const pode = await minhasPermissoes(supabase);
  const resultado = validarNovaTarefa(valores, pode);
  if (!resultado.ok) {
    return { versao, erros: resultado.erros, geral: "Confira os campos marcados.", valores };
  }

  const { error } = await supabase.from("tarefas").insert(resultado.tarefa);
  if (error) {
    const geral = MENSAGENS_DO_BANCO.test(error.message)
      ? error.message
      : error.code === "42501"
        ? "Sua conta não tem permissão para criar tarefas."
        : "Não foi possível salvar a tarefa. Tente de novo; se continuar, avise o responsável pelo sistema.";
    return { versao, erros: {}, geral, valores };
  }

  redirect("/?criada=1");
}
