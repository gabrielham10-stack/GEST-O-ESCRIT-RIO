-- =====================================================================
-- Proteções da equipe (tela "Equipe", Fase 3). Aprovado em 09/12/2026 (ver DECISOES.md).
--
--   1. Ajustes individuais de permissão só com nomes que existem e valores sim/não.
--   2. Sempre há pelo menos um sócio ativo (o escritório nunca fica trancado para fora).
--   3. Ninguém altera o próprio papel, os próprios ajustes nem a própria situação (ativo).
--   4. Só sócio cria, altera, promove ou rebaixa sócio.
--   5. Adicionar pessoa à equipe pelo e-mail do login (função `adicionar_a_equipe`).
--   6. E-mails da equipe visíveis só para quem gerencia a equipe (função `emails_da_equipe`).
--
-- As regras 3 e 4 valem para quem está logado no sistema. O administrador do banco
-- (SQL Editor, primeiro sócio) não tem login no sistema e não é barrado por elas.
-- A regra 2 vale para todos.
-- =====================================================================

-- ---------- 1. Ajustes individuais válidos -----------------------------

create or replace function public.permissoes_validas(p jsonb)
returns boolean
language sql
immutable
set search_path = public
as $$
  select jsonb_typeof(p) = 'object'
     and not exists (
       select 1
       from jsonb_each(p) as e (chave, valor)
       where e.chave not in ('finalizar', 'excluir', 'prazo', 'designar', 'importar', 'config', 'equipe')
          or jsonb_typeof(e.valor) <> 'boolean'
     );
$$;

alter table public.perfis
  add constraint perfis_permissoes_validas check (public.permissoes_validas(permissoes));

-- ---------- 2, 3 e 4. Gatilho de proteção ------------------------------

create or replace function public.perfis_proteger()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  quem uuid := auth.uid();
  quem_eh_socio boolean;
  mexe_em_socio boolean;
  tirava_socio_ativo boolean;
begin
  if tg_op = 'UPDATE' and new.id is distinct from old.id then
    raise exception 'Não é permitido trocar a identificação de uma pessoa.' using errcode = '42501';
  end if;

  if quem is not null then
    -- 3. Ninguém mexe no próprio acesso.
    if tg_op = 'UPDATE' and new.id = quem
       and (new.papel is distinct from old.papel
            or new.permissoes is distinct from old.permissoes
            or new.ativo is distinct from old.ativo) then
      raise exception 'Você não pode alterar o próprio papel, permissões ou situação. Peça a outro sócio.'
        using errcode = '42501';
    end if;

    -- 4. Só sócio mexe em sócio (criar, alterar, promover ou rebaixar).
    mexe_em_socio := new.papel = 'socio' or (tg_op = 'UPDATE' and old.papel = 'socio');
    if mexe_em_socio then
      select exists (select 1 from perfis where id = quem and papel = 'socio' and ativo) into quem_eh_socio;
      if not quem_eh_socio then
        raise exception 'Só um sócio pode cadastrar, alterar, promover ou rebaixar sócios.' using errcode = '42501';
      end if;
    end if;
  end if;

  -- 2. Sempre pelo menos um sócio ativo.
  if tg_op = 'UPDATE' then
    tirava_socio_ativo := old.papel = 'socio' and old.ativo and not (new.papel = 'socio' and new.ativo);
    if tirava_socio_ativo then
      -- Uma alteração de sócio por vez: impede que dois sócios se desativem ao mesmo tempo.
      perform pg_advisory_xact_lock(hashtext('perfis_ultimo_socio'));
      if not exists (select 1 from perfis where papel = 'socio' and ativo and id <> old.id) then
        raise exception 'O escritório precisa ter pelo menos um sócio ativo. Cadastre outro sócio antes.'
          using errcode = '42501';
      end if;
    end if;
  end if;

  return new;
end;
$$;

create trigger perfis_proteger
  before insert or update on public.perfis
  for each row execute function public.perfis_proteger();

-- Pessoas não são apagadas (decisão 14), mas, se o administrador tentar, o último sócio fica.
create or replace function public.perfis_proteger_exclusao()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.papel = 'socio' and old.ativo then
    perform pg_advisory_xact_lock(hashtext('perfis_ultimo_socio'));
    if not exists (select 1 from perfis where papel = 'socio' and ativo and id <> old.id) then
      raise exception 'O escritório precisa ter pelo menos um sócio ativo.' using errcode = '42501';
    end if;
  end if;
  return old;
end;
$$;

create trigger perfis_proteger_exclusao
  before delete on public.perfis
  for each row execute function public.perfis_proteger_exclusao();

-- ---------- 5. Adicionar à equipe pelo e-mail --------------------------

-- O login (e-mail e senha) é criado antes no painel do Supabase (Authentication → Users).
-- Esta função liga esse login à equipe, com nome e papel. As regras do gatilho acima continuam valendo.
create or replace function public.adicionar_a_equipe(p_email text, p_nome text, p_papel text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  novo uuid;
begin
  if not permissao('equipe') then
    raise exception 'Seu papel não permite gerenciar a equipe.' using errcode = '42501';
  end if;

  select u.id into novo from auth.users u where lower(u.email) = lower(trim(p_email));
  if novo is null then
    raise exception 'Não existe login com esse e-mail. Crie o login no painel do Supabase primeiro.'
      using errcode = 'P0002';
  end if;
  if exists (select 1 from perfis where id = novo) then
    raise exception 'Essa pessoa já está na equipe.' using errcode = '23505';
  end if;

  insert into perfis (id, nome, papel) values (novo, trim(p_nome), p_papel);
  return novo;
end;
$$;

-- ---------- 6. E-mails só para quem gerencia a equipe ------------------

create or replace function public.emails_da_equipe()
returns table (id uuid, email text)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, u.email::text
  from perfis p
  join auth.users u on u.id = p.id
  where permissao('equipe');
$$;

revoke execute on function public.adicionar_a_equipe(text, text, text), public.emails_da_equipe() from public, anon;
grant execute on function public.adicionar_a_equipe(text, text, text), public.emails_da_equipe() to authenticated;
