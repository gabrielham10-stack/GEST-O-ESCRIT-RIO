-- =====================================================================
-- Robô do DJEN (Fase 4). Plano aprovado em 09/12/2026 (ver DECISOES.md).
--
--   1. Registro de cada execução do robô (`robo_execucoes`), para nenhuma falha passar despercebida.
--      A equipe só lê; só o robô (servidor) grava.
--   2. Importação das publicações por uma função do banco (`importar_publicacoes_djen`), que:
--        * não duplica (o código do DJEN é único);
--        * deixa o banco calcular o prazo, como nas tarefas manuais (entra como "conferir");
--        * marca, sem apagar, a tarefa cuja publicação foi cancelada no DJEN;
--        * se uma publicação vier com problema, importa as outras e devolve o código dela,
--          para o robô registrar a execução como erro.
--   3. Só o robô cria tarefas com origem "DJEN" e marca cancelamento: ninguém finge uma importação.
-- =====================================================================

-- ---------- 1. Aviso de publicação cancelada ---------------------------

alter table public.tarefas add column djen_cancelada_em timestamptz;

comment on column public.tarefas.djen_cancelada_em is
  'Quando o robô viu que a publicação foi cancelada no DJEN. A tarefa não é apagada: alguém confere.';

create or replace function public.tarefas_proteger_djen()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user <> 'authenticated' then
    return new;
  end if;
  if tg_op = 'INSERT' and (new.fonte <> 'Manual' or new.djen_id is not null or new.djen_cancelada_em is not null) then
    raise exception 'Só o robô do DJEN registra publicações do DJEN.' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and new.djen_cancelada_em is distinct from old.djen_cancelada_em then
    raise exception 'Só o robô do DJEN registra o cancelamento de uma publicação.' using errcode = '42501';
  end if;
  return new;
end;
$$;

-- "z" no nome: roda depois dos outros gatilhos de tarefas (ordem alfabética).
create trigger tarefas_z_proteger_djen
  before insert or update on public.tarefas
  for each row execute function public.tarefas_proteger_djen();

-- ---------- 2. Registro das execuções ----------------------------------

create table public.robo_execucoes (
  id          bigint generated always as identity primary key,
  inicio      timestamptz not null default now(),
  fim         timestamptz,
  situacao    text not null default 'rodando' check (situacao in ('rodando', 'ok', 'erro')),
  oabs        integer not null default 0,
  encontradas integer not null default 0,
  novas       integer not null default 0,
  canceladas  integer not null default 0,
  -- Só mensagens técnicas e códigos do DJEN; nunca nomes de partes ou textos das publicações.
  mensagem    text not null default '' check (length(mensagem) <= 2000)
);

create index robo_execucoes_recentes on public.robo_execucoes (inicio desc);

comment on table public.robo_execucoes is 'Cada busca do robô do DJEN: quando, quanto achou e se deu erro.';

revoke all on public.robo_execucoes from public, anon, authenticated;
grant select on public.robo_execucoes to authenticated;
grant select, insert, update on public.robo_execucoes to service_role;

alter table public.robo_execucoes enable row level security;
create policy robo_execucoes_ver on public.robo_execucoes for select to authenticated using (eh_membro());

-- ---------- 3. Importação ----------------------------------------------

-- Recebe uma lista de publicações já lidas pelo robô, no formato:
--   { djen_id, cancelada, tipo, processo, classe, tribunal, orgao, polo_ativo, polo_passivo,
--     teor, link, disponibilizacao (AAAA-MM-DD), prazo_dias (ou null), contagem }
-- Devolve { novas, ja_existiam, canceladas, erros: [códigos do DJEN que não entraram] }.
create or replace function public.importar_publicacoes_djen(p jsonb)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  item jsonb;
  linhas integer;
  novas integer := 0;
  ja_existiam integer := 0;
  canceladas integer := 0;
  erros jsonb := '[]'::jsonb;
begin
  if jsonb_typeof(p) <> 'array' then
    raise exception 'A importação espera uma lista de publicações.' using errcode = '22023';
  end if;

  for item in select value from jsonb_array_elements(p)
  loop
    begin
      if coalesce(item ->> 'djen_id', '') = '' then
        raise exception 'publicação sem código do DJEN';
      end if;

      if coalesce((item ->> 'cancelada')::boolean, false) then
        -- Cancelada: marca a tarefa que já existe; não cria tarefa nova para publicação cancelada.
        update tarefas set djen_cancelada_em = now()
         where djen_id = item ->> 'djen_id' and djen_cancelada_em is null;
        get diagnostics linhas = row_count;
        canceladas := canceladas + linhas;
        continue;
      end if;

      insert into tarefas (fonte, djen_id, tipo, processo, classe, tribunal, orgao, polo_ativo, polo_passivo,
                           teor, link, disponibilizacao, prazo_dias, contagem)
      values ('DJEN',
              item ->> 'djen_id',
              coalesce(item ->> 'tipo', 'Intimação'),
              coalesce(item ->> 'processo', ''),
              coalesce(item ->> 'classe', ''),
              coalesce(item ->> 'tribunal', ''),
              coalesce(item ->> 'orgao', ''),
              coalesce(item ->> 'polo_ativo', ''),
              coalesce(item ->> 'polo_passivo', ''),
              coalesce(item ->> 'teor', ''),
              coalesce(item ->> 'link', ''),
              (item ->> 'disponibilizacao')::date,
              (item ->> 'prazo_dias')::integer,
              coalesce(item ->> 'contagem', 'uteis'))
      on conflict (djen_id) do nothing;
      get diagnostics linhas = row_count;
      if linhas = 1 then
        novas := novas + 1;
      else
        ja_existiam := ja_existiam + 1;
      end if;
    exception when others then
      -- Uma publicação com problema não impede as outras; o código dela volta para o robô.
      erros := erros || to_jsonb(coalesce(item ->> 'djen_id', '(sem código)'));
    end;
  end loop;

  return jsonb_build_object('novas', novas, 'ja_existiam', ja_existiam, 'canceladas', canceladas, 'erros', erros);
end;
$$;

revoke execute on function public.importar_publicacoes_djen(jsonb) from public, anon, authenticated;
grant execute on function public.importar_publicacoes_djen(jsonb) to service_role;
