-- =====================================================================
-- "Prazo conferido por" é preenchido SÓ pelo banco, com quem está logado.
--
-- Falha encontrada no teste no Supabase real (ver DECISOES.md):
--   * tarefa criada já como "prazo conferido" ficava sem o nome de quem conferiu;
--   * dava para trocar o nome de quem conferiu sem conferir de novo.
--
-- Regra: quem conferiu é sempre quem estava logado no momento em que o prazo passou a
-- "conferido". O campo não aceita valor enviado pela tela; volta a vazio quando o prazo
-- deixa de estar conferido (ex.: recálculo ou ajuste manual).
--
-- O nome "tarefas_y_..." faz este gatilho rodar por último (ordem alfabética), depois do
-- cálculo do prazo, que pode desfazer a conferência.
-- =====================================================================

create or replace function public.tarefas_registrar_quem_conferiu()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if not new.prazo_conferido then
    new.prazo_conferido_por := null;
  elsif tg_op = 'INSERT' or not old.prazo_conferido then
    -- Acabou de ser conferido: registra quem está logado (no robô/servidor, fica vazio).
    new.prazo_conferido_por := auth.uid();
  else
    -- Já estava conferido: ninguém troca o nome de quem conferiu.
    new.prazo_conferido_por := old.prazo_conferido_por;
  end if;
  return new;
end;
$$;

create trigger tarefas_y_registrar_quem_conferiu
  before insert or update on public.tarefas
  for each row execute function public.tarefas_registrar_quem_conferiu();
