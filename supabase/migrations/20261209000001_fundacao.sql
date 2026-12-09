-- =====================================================================
-- Fundação do banco: equipe, tarefas, etiquetas, OABs, feriados e auditoria.
--
-- Princípios (ver CLAUDE.md e DECISOES.md):
--   * Toda tabela com RLS: o banco decide quem vê e quem altera.
--   * Quem não está cadastrado (e ativo) em `perfis` não vê nada.
--   * Auditoria preenchida só por trigger; ninguém altera nem apaga.
--   * Prazos são `date` (sem fuso horário).
-- =====================================================================

-- ---------- Equipe ----------------------------------------------------

create table public.perfis (
  id            uuid primary key references auth.users (id) on delete restrict,
  nome          text not null check (length(trim(nome)) > 0),
  papel         text not null check (papel in ('socio', 'advogado', 'estagiario')),
  -- Ajustes individuais por cima do papel, ex.: {"finalizar": true}
  permissoes    jsonb not null default '{}'::jsonb check (jsonb_typeof(permissoes) = 'object'),
  ativo         boolean not null default true,
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

comment on table public.perfis is 'Pessoas do escritório, seu papel e ajustes individuais de permissão.';

-- Permissões padrão de cada papel. Ajustes individuais em perfis.permissoes têm prioridade.
--   finalizar | excluir | prazo | designar | importar | config | equipe
create or replace function public.permissao(p text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select case
             when pf.permissoes ? p then (pf.permissoes ->> p)::boolean
             when pf.papel = 'socio' then true
             when pf.papel = 'advogado' then p in ('finalizar', 'prazo', 'designar', 'importar')
             when pf.papel = 'estagiario' then p in ('importar')
             else false
           end
    from public.perfis pf
    where pf.id = auth.uid() and pf.ativo
  ), false);
$$;

create or replace function public.eh_membro()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.perfis where id = auth.uid() and ativo);
$$;

-- ---------- Cadastros auxiliares --------------------------------------

create table public.etiquetas (
  id        uuid primary key default gen_random_uuid(),
  nome      text not null unique check (length(trim(nome)) > 0),
  cor       text not null default '#0b5394' check (cor ~ '^#[0-9a-fA-F]{6}$'),
  criado_em timestamptz not null default now()
);

create table public.oabs_monitoradas (
  id        uuid primary key default gen_random_uuid(),
  numero    text not null check (numero ~ '^[0-9]+$'),
  uf        char(2) not null check (uf ~ '^[A-Z]{2}$'),
  advogado  text not null default '',
  ativo     boolean not null default true,
  criado_em timestamptz not null default now(),
  unique (numero, uf)
);

create table public.feriados (
  id          uuid primary key default gen_random_uuid(),
  data        date not null,
  nome        text not null,
  abrangencia text not null check (abrangencia in ('nacional', 'estadual-CE', 'municipal-Fortaleza', 'forense')),
  unique (data, abrangencia)
);

-- ---------- Tarefas ---------------------------------------------------

create table public.tarefas (
  id                   uuid primary key default gen_random_uuid(),
  tipo                 text not null default 'Intimação'
                       check (tipo in ('Intimação', 'Citação', 'Manifestação', 'Petição', 'Audiência', 'Recurso')),
  processo             text not null default '',
  classe               text not null default '',
  assunto              text not null default '',
  tribunal             text not null default '',
  orgao                text not null default '',
  polo_ativo           text not null default '',
  polo_passivo         text not null default '',
  cliente              text not null default '',
  teor                 text not null default '',
  link                 text not null default '' check (link = '' or link like 'https://%'),
  notas                text not null default '',

  -- Prazo
  disponibilizacao     date,
  prazo_dias           integer check (prazo_dias between 1 and 365),
  contagem             text not null default 'uteis' check (contagem in ('uteis', 'corridos')),
  suspender_no_recesso boolean not null default true,
  vencimento_sugerido  date,          -- o que o cálculo automático sugeriu
  vencimento           date,          -- prazo fatal adotado pelo escritório
  prazo_conferido      boolean not null default false,
  prazo_conferido_por  uuid references public.perfis (id),

  -- Fluxo
  etapa                text not null default 'A elaborar'
                       check (etapa in ('A elaborar', 'Em elaboração', 'Em revisão', 'Protocolar')),
  status               text not null default 'aberta' check (status in ('aberta', 'finalizada')),
  responsavel          uuid references public.perfis (id),
  finalizada_em        timestamptz,

  -- Origem
  fonte                text not null default 'Manual' check (fonte in ('Manual', 'DJEN')),
  djen_id              text unique,   -- evita importar a mesma publicação duas vezes

  criado_por           uuid default auth.uid() references public.perfis (id),
  criado_em            timestamptz not null default now(),
  atualizado_em        timestamptz not null default now()
);

create index tarefas_abertas_por_vencimento on public.tarefas (vencimento) where status = 'aberta';
create index tarefas_por_processo on public.tarefas (processo);
create index tarefas_por_responsavel on public.tarefas (responsavel) where status = 'aberta';

create table public.tarefa_etiquetas (
  tarefa_id   uuid not null references public.tarefas (id) on delete cascade,
  etiqueta_id uuid not null references public.etiquetas (id) on delete cascade,
  primary key (tarefa_id, etiqueta_id)
);

-- Regras por campo que o RLS sozinho não expressa.
-- Só vale para usuários logados no sistema (role "authenticated");
-- o robô do DJEN roda no servidor com a role "service_role".
create or replace function public.tarefas_verificar_permissoes()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user <> 'authenticated' then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.prazo_conferido and not permissao('prazo') then
      raise exception 'Seu papel não permite marcar o prazo como conferido.' using errcode = '42501';
    end if;
    if new.responsavel is not null and not permissao('designar') then
      raise exception 'Seu papel não permite designar tarefas.' using errcode = '42501';
    end if;
    if new.status <> 'aberta' then
      raise exception 'Uma tarefa nova começa aberta.' using errcode = '42501';
    end if;
    new.criado_por := auth.uid();
    return new;
  end if;

  -- UPDATE
  if new.status is distinct from old.status and not permissao('finalizar') then
    raise exception 'Seu papel não permite finalizar ou reabrir tarefas.' using errcode = '42501';
  end if;
  if (new.vencimento, new.disponibilizacao, new.prazo_dias, new.contagem, new.suspender_no_recesso, new.prazo_conferido)
     is distinct from
     (old.vencimento, old.disponibilizacao, old.prazo_dias, old.contagem, old.suspender_no_recesso, old.prazo_conferido)
     and not permissao('prazo') then
    raise exception 'Seu papel não permite alterar o prazo.' using errcode = '42501';
  end if;
  if new.responsavel is distinct from old.responsavel and not permissao('designar') then
    raise exception 'Seu papel não permite designar tarefas.' using errcode = '42501';
  end if;
  if (new.criado_por, new.criado_em, new.djen_id, new.fonte)
     is distinct from (old.criado_por, old.criado_em, old.djen_id, old.fonte) then
    raise exception 'Origem e autoria da tarefa não podem ser alteradas.' using errcode = '42501';
  end if;

  if new.prazo_conferido and not old.prazo_conferido then
    new.prazo_conferido_por := auth.uid();
  elsif not new.prazo_conferido then
    new.prazo_conferido_por := null;
  end if;
  if new.status = 'finalizada' and old.status = 'aberta' then
    new.finalizada_em := now();
  elsif new.status = 'aberta' then
    new.finalizada_em := null;
  end if;
  return new;
end;
$$;

create trigger tarefas_verificar_permissoes
  before insert or update on public.tarefas
  for each row execute function public.tarefas_verificar_permissoes();

create or replace function public.marcar_atualizacao()
returns trigger
language plpgsql
as $$
begin
  new.atualizado_em := now();
  return new;
end;
$$;

create trigger tarefas_atualizado_em before update on public.tarefas
  for each row execute function public.marcar_atualizacao();
create trigger perfis_atualizado_em before update on public.perfis
  for each row execute function public.marcar_atualizacao();

-- ---------- Auditoria imutável ----------------------------------------

create table public.auditoria (
  id          bigint generated always as identity primary key,
  em          timestamptz not null default now(),
  usuario     uuid,            -- null = robô / servidor
  tabela      text not null,
  registro_id text not null,
  acao        text not null check (acao in ('INSERT', 'UPDATE', 'DELETE')),
  antes       jsonb,
  depois      jsonb
);

create index auditoria_por_data on public.auditoria (em desc);
create index auditoria_por_usuario on public.auditoria (usuario, em desc);
create index auditoria_por_registro on public.auditoria (tabela, registro_id);

comment on table public.auditoria is
  'Registro de tudo o que muda no sistema. Preenchido só por trigger. Nunca alterado nem apagado.';

create or replace function public.registrar_auditoria()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  linha jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  chave text := coalesce(linha ->> 'id', concat_ws(':', linha ->> 'tarefa_id', linha ->> 'etiqueta_id'));
begin
  insert into public.auditoria (usuario, tabela, registro_id, acao, antes, depois)
  values (
    auth.uid(),
    tg_table_name,
    chave,
    tg_op,
    case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end,
    case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end
  );
  return null;
end;
$$;

create trigger auditar after insert or update or delete on public.perfis
  for each row execute function public.registrar_auditoria();
create trigger auditar after insert or update or delete on public.tarefas
  for each row execute function public.registrar_auditoria();
create trigger auditar after insert or update or delete on public.tarefa_etiquetas
  for each row execute function public.registrar_auditoria();
create trigger auditar after insert or update or delete on public.etiquetas
  for each row execute function public.registrar_auditoria();
create trigger auditar after insert or update or delete on public.oabs_monitoradas
  for each row execute function public.registrar_auditoria();
create trigger auditar after insert or update or delete on public.feriados
  for each row execute function public.registrar_auditoria();

-- Trava extra: nem o servidor consegue alterar ou apagar a auditoria.
create or replace function public.auditoria_imutavel()
returns trigger
language plpgsql
as $$
begin
  raise exception 'A auditoria não pode ser alterada nem apagada.' using errcode = '42501';
end;
$$;

create trigger auditoria_imutavel before update or delete on public.auditoria
  for each row execute function public.auditoria_imutavel();
create trigger auditoria_sem_truncate before truncate on public.auditoria
  for each statement execute function public.auditoria_imutavel();

-- ---------- Acesso: nada para visitantes, o necessário para a equipe ---

revoke all on public.perfis, public.etiquetas, public.oabs_monitoradas, public.feriados,
              public.tarefas, public.tarefa_etiquetas, public.auditoria
  from anon, authenticated;

grant select, insert, update, delete on public.perfis, public.etiquetas, public.oabs_monitoradas,
              public.feriados, public.tarefas, public.tarefa_etiquetas
  to authenticated;
grant select on public.auditoria to authenticated;

revoke execute on function public.permissao(text), public.eh_membro() from public, anon;
grant execute on function public.permissao(text), public.eh_membro() to authenticated;

alter table public.perfis           enable row level security;
alter table public.etiquetas        enable row level security;
alter table public.oabs_monitoradas enable row level security;
alter table public.feriados         enable row level security;
alter table public.tarefas          enable row level security;
alter table public.tarefa_etiquetas enable row level security;
alter table public.auditoria        enable row level security;

-- perfis: equipe vê a equipe; só quem gerencia a equipe altera
create policy perfis_ver on public.perfis for select to authenticated using (eh_membro());
create policy perfis_criar on public.perfis for insert to authenticated with check (permissao('equipe'));
create policy perfis_alterar on public.perfis for update to authenticated
  using (permissao('equipe')) with check (permissao('equipe'));
-- Pessoas não são apagadas (o histórico aponta para elas): desative com ativo = false.

-- tarefas
create policy tarefas_ver on public.tarefas for select to authenticated using (eh_membro());
create policy tarefas_criar on public.tarefas for insert to authenticated with check (eh_membro());
create policy tarefas_alterar on public.tarefas for update to authenticated
  using (eh_membro()) with check (eh_membro());
create policy tarefas_excluir on public.tarefas for delete to authenticated using (permissao('excluir'));

-- etiquetas nas tarefas: qualquer membro
create policy tarefa_etiquetas_ver on public.tarefa_etiquetas for select to authenticated using (eh_membro());
create policy tarefa_etiquetas_por on public.tarefa_etiquetas for insert to authenticated with check (eh_membro());
create policy tarefa_etiquetas_tirar on public.tarefa_etiquetas for delete to authenticated using (eh_membro());

-- etiquetas, OABs e feriados: equipe vê; só quem tem "config" altera
create policy etiquetas_ver on public.etiquetas for select to authenticated using (eh_membro());
create policy etiquetas_gerir on public.etiquetas for all to authenticated
  using (permissao('config')) with check (permissao('config'));
create policy oabs_ver on public.oabs_monitoradas for select to authenticated using (eh_membro());
create policy oabs_gerir on public.oabs_monitoradas for all to authenticated
  using (permissao('config')) with check (permissao('config'));
create policy feriados_ver on public.feriados for select to authenticated using (eh_membro());
create policy feriados_gerir on public.feriados for all to authenticated
  using (permissao('config')) with check (permissao('config'));

-- auditoria: equipe lê; ninguém escreve diretamente (só o trigger)
create policy auditoria_ver on public.auditoria for select to authenticated using (eh_membro());

-- ---------- Feriados legais iniciais (ver src/lib/prazos/feriados.ts) ---

insert into public.feriados (data, nome, abrangencia) values
  ('2026-01-01', 'Confraternização Universal', 'nacional'),
  ('2026-03-19', 'São José', 'estadual-CE'),
  ('2026-03-25', 'Data Magna do Ceará', 'estadual-CE'),
  ('2026-04-03', 'Sexta-feira da Paixão', 'nacional'),
  ('2026-04-13', 'Aniversário de Fortaleza', 'municipal-Fortaleza'),
  ('2026-04-21', 'Tiradentes', 'nacional'),
  ('2026-05-01', 'Dia do Trabalho', 'nacional'),
  ('2026-08-15', 'Nossa Senhora da Assunção', 'municipal-Fortaleza'),
  ('2026-09-07', 'Independência', 'nacional'),
  ('2026-10-12', 'Nossa Senhora Aparecida', 'nacional'),
  ('2026-11-02', 'Finados', 'nacional'),
  ('2026-11-15', 'Proclamação da República', 'nacional'),
  ('2026-11-20', 'Dia Nacional de Zumbi e da Consciência Negra', 'nacional'),
  ('2026-12-25', 'Natal', 'nacional'),
  ('2027-01-01', 'Confraternização Universal', 'nacional'),
  ('2027-03-19', 'São José', 'estadual-CE'),
  ('2027-03-25', 'Data Magna do Ceará', 'estadual-CE'),
  ('2027-03-26', 'Sexta-feira da Paixão', 'nacional'),
  ('2027-04-13', 'Aniversário de Fortaleza', 'municipal-Fortaleza'),
  ('2027-04-21', 'Tiradentes', 'nacional'),
  ('2027-05-01', 'Dia do Trabalho', 'nacional'),
  ('2027-08-15', 'Nossa Senhora da Assunção', 'municipal-Fortaleza'),
  ('2027-09-07', 'Independência', 'nacional'),
  ('2027-10-12', 'Nossa Senhora Aparecida', 'nacional'),
  ('2027-11-02', 'Finados', 'nacional'),
  ('2027-11-15', 'Proclamação da República', 'nacional'),
  ('2027-11-20', 'Dia Nacional de Zumbi e da Consciência Negra', 'nacional'),
  ('2027-12-25', 'Natal', 'nacional');
