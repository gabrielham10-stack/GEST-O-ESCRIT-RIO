-- =====================================================================
-- Exige a segunda etapa de segurança (MFA) para acessar qualquer dado.
--
-- No Supabase, o token de login traz o campo "aal":
--   aal1 = entrou só com e-mail e senha
--   aal2 = entrou com e-mail, senha E o código do aplicativo autenticador
-- A partir daqui, só quem está em aal2 é tratado como membro da equipe.
-- Assim, uma senha vazada sozinha não dá acesso a nada, nem fora das telas.
--
-- As duas funções abaixo são as mesmas da migration de fundação,
-- acrescidas apenas da exigência de aal2.
-- =====================================================================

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
      and coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
  ), false);
$$;

create or replace function public.eh_membro()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
     and exists (select 1 from public.perfis where id = auth.uid() and ativo);
$$;
