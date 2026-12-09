-- Rode UMA ÚNICA VEZ, no SQL Editor do Supabase, depois de criar sua conta no sistema.
-- É a única exceção à regra "nunca alterar o banco pelo painel": alguém precisa ser
-- o primeiro sócio para poder cadastrar o resto da equipe pelas telas.
--
-- Troque o e-mail e o nome abaixo antes de rodar.

insert into public.perfis (id, nome, papel)
select id, 'Gabriel Maia', 'socio'
from auth.users
where email = 'SEU-EMAIL@exemplo.com';
