-- =====================================================================
-- Prazo fatal calculado pelo próprio banco.
--
-- Decisão do Gabriel (ver DECISOES.md): ninguém digita a data do prazo. A pessoa informa
-- disponibilização no DJEN, quantidade de dias, contagem (úteis/corridos) e se o recesso suspende;
-- o banco calcula. Só quem tem a permissão "prazo" (sócio/advogado) pode, em caso excepcional,
-- ajustar a data à mão, com MOTIVO obrigatório — que fica registrado na auditoria.
--
-- O cálculo abaixo é a mesma regra de src/lib/prazos/calcular.ts (testado caso a caso);
-- tests/prazo-no-banco.test.ts compara as duas versões em milhares de combinações.
-- =====================================================================

alter table public.tarefas
  add column ajuste_manual_motivo text
  check (ajuste_manual_motivo is null or length(trim(ajuste_manual_motivo)) > 0);

comment on column public.tarefas.ajuste_manual_motivo is
  'Preenchido só quando o prazo fatal foi ajustado à mão (sócio/advogado). Vazio = prazo calculado pelo sistema.';

-- Dia com expediente forense: não é sábado, domingo nem feriado cadastrado.
create or replace function public.dia_tem_expediente(d date)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select extract(isodow from d) < 6 and not exists (select 1 from public.feriados f where f.data = d);
$$;

-- Recesso forense: 20/12 a 20/01, inclusive (art. 220 do CPC; art. 798-A do CPP).
create or replace function public.dia_no_recesso(d date)
returns boolean
language sql
immutable
as $$
  select to_char(d, 'MM-DD') >= '12-20' or to_char(d, 'MM-DD') <= '01-20';
$$;

-- Prazo fatal a partir da disponibilização no DJEN. Mesma regra de src/lib/prazos/calcular.ts:
--   publicação = 1º dia com expediente após a disponibilização;
--   início     = 1º dia que conta após a publicação;
--   úteis      = conta só dias que contam; corridos = conta todos (menos recesso, se suspende)
--                e prorroga para o próximo dia que conta.
create or replace function public.calcular_vencimento(
  p_disponibilizacao date,
  p_dias integer,
  p_contagem text,
  p_suspender_no_recesso boolean
)
returns date
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  d        date;
  contados integer;
  passos   integer := 0;
begin
  if p_disponibilizacao is null or p_dias is null then
    return null;
  end if;
  if p_dias < 1 or p_dias > 365 then
    raise exception 'Quantidade de dias inválida: %. Informe de 1 a 365.', p_dias using errcode = '22023';
  end if;
  if p_contagem is null or p_contagem not in ('uteis', 'corridos') then
    raise exception 'Contagem inválida. Use "uteis" ou "corridos".' using errcode = '22023';
  end if;

  -- Publicação
  d := p_disponibilizacao + 1;
  while not dia_tem_expediente(d) loop
    d := d + 1; passos := passos + 1;
    if passos > 20000 then raise exception 'Não foi possível calcular o prazo.'; end if;
  end loop;

  -- Início da contagem
  d := d + 1;
  while not (dia_tem_expediente(d) and not (p_suspender_no_recesso and dia_no_recesso(d))) loop
    d := d + 1; passos := passos + 1;
    if passos > 20000 then raise exception 'Não foi possível calcular o prazo.'; end if;
  end loop;

  contados := 1;
  if p_contagem = 'uteis' then
    while contados < p_dias loop
      d := d + 1;
      while not (dia_tem_expediente(d) and not (p_suspender_no_recesso and dia_no_recesso(d))) loop
        d := d + 1; passos := passos + 1;
        if passos > 20000 then raise exception 'Não foi possível calcular o prazo.'; end if;
      end loop;
      contados := contados + 1;
    end loop;
  else
    while contados < p_dias loop
      d := d + 1;
      while p_suspender_no_recesso and dia_no_recesso(d) loop
        d := d + 1; passos := passos + 1;
        if passos > 20000 then raise exception 'Não foi possível calcular o prazo.'; end if;
      end loop;
      contados := contados + 1;
    end loop;
    while not (dia_tem_expediente(d) and not (p_suspender_no_recesso and dia_no_recesso(d))) loop
      d := d + 1; passos := passos + 1;
      if passos > 20000 then raise exception 'Não foi possível calcular o prazo.'; end if;
    end loop;
  end if;

  return d;
end;
$$;

revoke execute on function public.dia_tem_expediente(date), public.dia_no_recesso(date),
  public.calcular_vencimento(date, integer, text, boolean) from public, anon;
-- A equipe pode chamar o cálculo (a tela mostra a prévia com a mesma regra do banco).
grant execute on function public.dia_tem_expediente(date), public.dia_no_recesso(date),
  public.calcular_vencimento(date, integer, text, boolean) to authenticated, service_role;

-- Regras do prazo em cada gravação de tarefa.
-- ATENÇÃO À ORDEM: o Postgres roda os gatilhos "before" em ordem alfabética de nome.
-- Este se chama "tarefas_x_..." para rodar DEPOIS de "tarefas_verificar_permissoes",
-- que continua barrando quem não tem permissão de alterar o prazo.
create or replace function public.tarefas_calcular_prazo()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  entradas_mudaram boolean;
  pode_prazo boolean := true; -- servidor (robô do DJEN) não passa pelas permissões de usuário
begin
  if current_user = 'authenticated' then
    pode_prazo := permissao('prazo');
  end if;

  entradas_mudaram := tg_op = 'INSERT'
    or (new.disponibilizacao, new.prazo_dias, new.contagem, new.suspender_no_recesso)
       is distinct from (old.disponibilizacao, old.prazo_dias, old.contagem, old.suspender_no_recesso);

  -- O cálculo é sempre do sistema: ninguém escolhe o valor sugerido.
  if entradas_mudaram then
    new.vencimento_sugerido := calcular_vencimento(new.disponibilizacao, new.prazo_dias, new.contagem, new.suspender_no_recesso);
  elsif new.vencimento_sugerido is distinct from old.vencimento_sugerido then
    raise exception 'O prazo sugerido é calculado pelo sistema e não pode ser alterado à mão.' using errcode = '42501';
  end if;

  -- Ajuste manual: só com permissão de prazo e com motivo.
  if new.ajuste_manual_motivo is distinct from (case when tg_op = 'UPDATE' then old.ajuste_manual_motivo end)
     and not pode_prazo then
    raise exception 'Seu papel não permite ajustar o prazo à mão.' using errcode = '42501';
  end if;

  if new.ajuste_manual_motivo is not null then
    if new.vencimento is null then
      raise exception 'Para ajustar o prazo à mão, informe a data do prazo fatal.' using errcode = '23514';
    end if;
  else
    -- Sem ajuste manual, o prazo fatal é o calculado.
    if new.vencimento is distinct from new.vencimento_sugerido then
      if tg_op = 'INSERT' and new.vencimento is null then
        null; -- não informado: usa o calculado
      elsif tg_op = 'UPDATE' and (entradas_mudaram or old.ajuste_manual_motivo is not null)
            and new.vencimento is not distinct from old.vencimento then
        null; -- recálculo ou fim do ajuste manual: usa o calculado
      else
        raise exception 'O prazo fatal é calculado pelo sistema. Para usar outra data, informe o motivo do ajuste manual.'
          using errcode = '23514';
      end if;
    end if;
    new.vencimento := new.vencimento_sugerido;
  end if;

  -- Se o prazo fatal mudou e ninguém o conferiu de novo nesta mesma gravação, volta a "conferir".
  if tg_op = 'UPDATE' and new.vencimento is distinct from old.vencimento
     and new.prazo_conferido and old.prazo_conferido then
    new.prazo_conferido := false;
    new.prazo_conferido_por := null;
  end if;

  return new;
end;
$$;

create trigger tarefas_x_calcular_prazo
  before insert or update on public.tarefas
  for each row execute function public.tarefas_calcular_prazo();
