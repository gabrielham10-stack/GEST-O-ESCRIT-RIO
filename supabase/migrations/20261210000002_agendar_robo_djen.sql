-- =====================================================================
-- Fase 4 — Agendamento do robô do DJEN
--
-- Todos os dias às 06:30 e às 12:30 de Fortaleza (UTC-3, sem horário de verão),
-- ou seja, 09:30 e 15:30 em UTC, o banco chama a função "robo-djen".
--
--   * A chamada pede para rodar em São Paulo (cabeçalho x-region: sa-east-1), porque o DJEN
--     bloqueia acessos de fora do Brasil.
--   * O endereço da função e a chave do robô ficam no cofre do Supabase (Vault), com os nomes
--     "robo_djen_url" e "robo_djen_chave". Nenhuma chave fica neste arquivo.
--   * Se o cofre estiver sem a chave, o robô recusa a chamada, nada é importado e a faixa
--     do robô nas telas fica vermelha ("mais de 20 horas sem busca").
--
-- Os testes automáticos rodam num Postgres sem agendador: lá esta migration não faz nada.
-- =====================================================================

do $$
begin
  if not exists (select 1 from pg_available_extensions where name = 'pg_cron')
     or not exists (select 1 from pg_available_extensions where name = 'pg_net')
     or not exists (select 1 from pg_namespace where nspname = 'vault') then
    raise notice 'Agendamento do robô não criado: este banco não tem pg_cron, pg_net ou Vault.';
    return;
  end if;

  create extension if not exists pg_cron with schema pg_catalog;
  create extension if not exists pg_net with schema extensions;

  -- Mesmo nome = substitui o agendamento anterior, se houver.
  perform cron.schedule(
    'robo-djen',
    '30 9,15 * * *',
    $job$
      select net.http_post(
        url := (select decrypted_secret from vault.decrypted_secrets where name = 'robo_djen_url'),
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'x-region', 'sa-east-1',
          'x-robo-chave', (select decrypted_secret from vault.decrypted_secrets where name = 'robo_djen_chave')
        ),
        body := '{}'::jsonb,
        timeout_milliseconds := 10000
      );
    $job$
  );
end $$;
