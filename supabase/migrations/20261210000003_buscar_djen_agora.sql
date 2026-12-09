-- =====================================================================
-- Botão "Buscar no DJEN agora" (aprovado pelo Gabriel em 2026-12-09)
--
--   * Quem tem a permissão "importar" pode pedir uma busca fora dos horários (06:30 e 12:30).
--   * O banco confere a permissão e aciona o robô com a chave guardada no cofre (Vault):
--     a chave nunca passa pelo navegador nem pelo servidor do site.
--   * Intervalo mínimo de 5 minutos entre buscas, e nada de pedido enquanto uma busca roda
--     (evita cliques repetidos e o bloqueio do DJEN por excesso de consultas).
--   * Cada pedido fica registrado (tabela robo_pedidos) e aparece em Atividades.
-- =====================================================================

create table public.robo_pedidos (
  id         bigint generated always as identity primary key,
  pedido_em  timestamptz not null default now(),
  pedido_por uuid references public.perfis (id)
);

create index robo_pedidos_recentes on public.robo_pedidos (pedido_em desc);

comment on table public.robo_pedidos is 'Pedidos de busca no DJEN feitos pelo botão "Buscar no DJEN agora".';

revoke all on public.robo_pedidos from public, anon, authenticated;
grant select on public.robo_pedidos to authenticated;
grant select on public.robo_pedidos to service_role;
alter table public.robo_pedidos enable row level security;
create policy robo_pedidos_ver on public.robo_pedidos for select to authenticated using (eh_membro());

create trigger auditar after insert or update or delete on public.robo_pedidos
  for each row execute function public.registrar_auditoria();

-- Intervalo mínimo entre buscas (pedidas ou agendadas).
create or replace function public.buscar_djen_agora()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  ultimo timestamptz;
  espera integer;
  url text;
  chave text;
begin
  if not permissao('importar') then
    raise exception 'Seu papel não permite buscar no DJEN.' using errcode = '42501';
  end if;

  -- Dois cliques ao mesmo tempo: um espera o outro terminar esta conferência.
  perform pg_advisory_xact_lock(hashtext('buscar_djen_agora'));

  if exists (
    select 1 from robo_execucoes
    where situacao = 'rodando' and inicio > now() - interval '15 minutes'
  ) then
    raise exception 'Já há uma busca no DJEN em andamento.' using errcode = 'RB001';
  end if;

  select max(m) into ultimo from (
    select max(inicio) as m from robo_execucoes
    union all
    select max(pedido_em) from robo_pedidos
  ) x;
  if ultimo is not null and ultimo > now() - interval '5 minutes' then
    espera := greatest(1, ceil(extract(epoch from (ultimo + interval '5 minutes' - now())) / 60)::integer);
    raise exception 'A última busca foi há menos de 5 minutos.' using errcode = 'RB002', detail = espera::text;
  end if;

  select decrypted_secret into url from vault.decrypted_secrets where name = 'robo_djen_url';
  select decrypted_secret into chave from vault.decrypted_secrets where name = 'robo_djen_chave';
  if url is null or chave is null then
    raise exception 'O robô do DJEN não está configurado no cofre do Supabase.' using errcode = 'RB003';
  end if;

  insert into robo_pedidos (pedido_por) values (auth.uid());

  -- Mesmo pedido que o agendamento faz. O pg_net só envia depois que esta transação confirma.
  perform net.http_post(
    url := url,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-region', 'sa-east-1', 'x-robo-chave', chave),
    body := '{}'::jsonb,
    timeout_milliseconds := 10000
  );
end;
$$;

revoke all on function public.buscar_djen_agora() from public, anon;
grant execute on function public.buscar_djen_agora() to authenticated;
