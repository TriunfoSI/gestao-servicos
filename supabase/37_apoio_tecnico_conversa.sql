-- =====================================================================
-- 37. Apoio técnico em forma de conversa (22/12/2026, pedido da Loretha)
--
-- * O pedido continua "Apoio técnico" mesmo com subtarefas. A situação das
--   subtarefas (em aberto, vencidas, concluídas) é mostrada à parte.
-- * "Adicionar Retorno/Dúvida": cada mensagem de quem responde passa o
--   pedido para quem pediu ("Retorno recebido"), e a mensagem de quem pediu
--   o devolve para quem responde. Mensagem de outra pessoa não muda com
--   quem está o pedido. No banco: situação "Apoio técnico" = está com quem
--   responde; "Respondida" = está com quem pediu.
-- * Só quem pediu finaliza o apoio técnico (nem a coordenação finaliza por
--   ela). A coordenação pode trocar o solicitante ou cancelar o pedido.
--   Com subtarefa em aberto o pedido não pode ser finalizado.
-- * Prazo: vale a data do último retorno de quem responde. Se quem pediu
--   devolve, o prazo volta a contar.
-- * Quem responde também pode criar subtarefas do pedido e acompanhá-las.
-- * Pedidos que hoje estão em "Subtarefas" (ou outra situação) voltam para
--   "Apoio técnico".
--
-- Rodar inteiro no SQL Editor do Supabase. Pode rodar mais de uma vez.
-- =====================================================================

-- 1. Histórico: separa a conversa dos registros automáticos ---------------
alter table tarefa_atualizacao add column if not exists tipo text not null default 'mensagem';
alter table tarefa_atualizacao drop constraint if exists tarefa_atualizacao_tipo_check;
alter table tarefa_atualizacao add constraint tarefa_atualizacao_tipo_check check (tipo in ('mensagem','evento'));

update tarefa_atualizacao set tipo = 'evento'
 where tipo = 'mensagem' and (comentario is null or comentario like 'Situação alterada de "%');
update tarefa_atualizacao set comentario = substr(comentario, length('Resposta/Decisão: ') + 1)
 where tipo = 'mensagem' and comentario like 'Resposta/Decisão: %';

create or replace function tarefa_registrar() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.atualizado_em := now();
  -- no apoio técnico, a passagem de um para o outro já aparece na conversa
  if new.situacao is distinct from old.situacao
     and not (new.solicitante_id is not null and new.situacao in ('Apoio técnico','Respondida') and old.situacao in ('Apoio técnico','Respondida')) then
    insert into tarefa_atualizacao(tarefa_id, situacao, comentario, tipo)
    values (new.id, new.situacao, 'Situação alterada de "' || old.situacao || '" para "' || new.situacao || '"', 'evento');
  end if;
  return new;
end $$;

-- 2. Regras do apoio técnico ------------------------------------------------
create or replace function tarefa_apoio_tecnico() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  eu bigint := meu_equipe_id();
  sistema boolean := auth.uid() is null;   -- SQL Editor / scripts
  nome_solic text;
begin
  -- quem pede o apoio técnico fica registrado como solicitante
  if new.situacao = 'Apoio técnico' and new.solicitante_id is null then
    new.solicitante_id := eu;
  end if;
  if tg_op = 'UPDATE' and not sistema and not e_gestor()
     and old.solicitante_id is not null and new.solicitante_id is distinct from old.solicitante_id then
    raise exception 'Só a coordenação pode trocar o solicitante do apoio técnico.';
  end if;

  -- resposta gravada direto na tarefa (tela antiga): vira mensagem da conversa
  if nullif(btrim(new.resposta), '') is not null
     and (tg_op = 'INSERT' or new.resposta is distinct from old.resposta) then
    if not sistema and not e_gestor() and new.responsavel_id is distinct from eu then
      raise exception 'Só o responsável pelo apoio técnico (ou a coordenação) pode registrar a resposta.';
    end if;
    new.resposta := btrim(new.resposta);
    new.respondido_em := now();
    new.respondido_por := coalesce(eu, new.respondido_por);
    if new.situacao = 'Apoio técnico' then new.situacao := 'Respondida'; end if;
    if tg_op = 'UPDATE' then
      insert into tarefa_atualizacao(tarefa_id, situacao, comentario) values (new.id, 'Respondida', new.resposta);
    end if;
  end if;

  -- pedido de apoio técnico só tem estas situações: as subtarefas aparecem à parte
  if new.solicitante_id is not null and new.situacao not in ('Apoio técnico','Respondida','Concluída','Cancelada') then
    new.situacao := case when tg_op = 'UPDATE' and old.situacao = 'Respondida' then 'Respondida' else 'Apoio técnico' end;
  end if;

  if new.situacao = 'Respondida' and (new.solicitante_id is null or new.respondido_em is null) then
    raise exception 'A situação "Respondida" é automática: ela é usada quando o apoio técnico recebe um retorno.';
  end if;

  -- só quem pediu finaliza
  if new.situacao = 'Concluída' and new.solicitante_id is not null and not sistema
     and (tg_op = 'INSERT' or old.situacao is distinct from 'Concluída')
     and new.solicitante_id is distinct from eu then
    select nome into nome_solic from equipe where id = new.solicitante_id;
    raise exception 'Só quem pediu o apoio técnico (%) pode finalizar este pedido.', coalesce(nome_solic, 'solicitante');
  end if;
  return new;
end $$;

-- cada mensagem passa o pedido para a outra pessoa
create or replace function tarefa_mensagem_apoio() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  eu bigint := meu_equipe_id();
  t tarefa;
begin
  -- depth > 1: mensagem gravada pela própria regra da tarefa (acima)
  if new.tipo <> 'mensagem' or nullif(btrim(new.comentario), '') is null or pg_trigger_depth() > 1 then return null; end if;
  select * into t from tarefa where id = new.tarefa_id for update;
  if eu is null or t.solicitante_id is null or t.solicitante_id is not distinct from t.responsavel_id then return null; end if;
  if eu = t.responsavel_id and t.situacao = 'Apoio técnico' then
    update tarefa set situacao = 'Respondida', respondido_em = now(), respondido_por = eu where id = t.id;
  elsif eu = t.solicitante_id and t.situacao = 'Respondida' then
    update tarefa set situacao = 'Apoio técnico' where id = t.id;
  end if;
  return null;
end $$;
revoke all on function tarefa_mensagem_apoio() from public, anon;
drop trigger if exists tarefa_mensagem_apoio on tarefa_atualizacao;
create trigger tarefa_mensagem_apoio after insert on tarefa_atualizacao
  for each row execute function tarefa_mensagem_apoio();

-- data de atendimento do apoio técnico = dia do último retorno
create or replace function tarefa_data_atendimento() returns trigger
language plpgsql as $$
begin
  if new.situacao = 'Concluída' then
    if new.data_atendimento is null then
      new.data_atendimento := coalesce(case when new.solicitante_id is not null then (new.respondido_em at time zone 'America/Sao_Paulo')::date end, current_date);
    end if;
  elsif new.situacao = 'Respondida' then
    new.data_atendimento := coalesce((new.respondido_em at time zone 'America/Sao_Paulo')::date, new.data_atendimento, current_date);
  else
    new.data_atendimento := null;
  end if;
  return new;
end $$;

-- 3. Subtarefas: não trocam mais a situação do apoio técnico ----------------
create or replace function tarefa_regras_subtarefas() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  abertas int;
  pai_situacao text;
begin
  -- 1) vínculo sem voltas
  if new.tarefa_pai_id is not null and (tg_op = 'INSERT' or new.tarefa_pai_id is distinct from old.tarefa_pai_id) then
    if new.tarefa_pai_id = new.id then
      raise exception 'Uma tarefa não pode ser a tarefa de origem dela mesma.';
    end if;
    if tg_op = 'UPDATE' and exists (
      with recursive acima(id, pai) as (
        select id, tarefa_pai_id from tarefa where id = new.tarefa_pai_id
        union
        select t.id, t.tarefa_pai_id from tarefa t join acima a on t.id = a.pai
      ) select 1 from acima where id = new.id) then
      raise exception 'Esta tarefa não pode ficar vinculada a uma das próprias subtarefas.';
    end if;
  end if;

  abertas := case when tg_op = 'UPDATE' then tarefa_subtarefas_abertas(new.id) else 0 end;

  -- 2) tarefa de origem só conclui com as subtarefas fechadas
  if new.situacao = 'Concluída' and tg_op = 'UPDATE' and old.situacao is distinct from 'Concluída' and abertas > 0 then
    raise exception 'Esta tarefa tem % subtarefa(s) em aberto. Ela só pode ser concluída depois que todas as subtarefas forem concluídas ou canceladas.', abertas;
  end if;

  -- 3) "Subtarefas" é automática: só vale com subtarefas em aberto,
  --    e com subtarefas em aberto a tarefa só sai dela para "Cancelada"
  if new.situacao = 'Subtarefas' and (tg_op = 'INSERT' or old.situacao is distinct from 'Subtarefas') and abertas = 0 then
    raise exception 'A situação "Subtarefas" é automática: ela é usada quando a tarefa tem subtarefas em aberto.';
  end if;
  if new.situacao = 'Subtarefas concluídas' and (tg_op = 'INSERT' or old.situacao is distinct from 'Subtarefas concluídas')
     and (abertas > 0 or not exists (select 1 from tarefa where tarefa_pai_id = new.id)) then
    raise exception 'A situação "Subtarefas concluídas" é automática: ela é usada quando todas as subtarefas da tarefa terminaram.';
  end if;
  if tg_op = 'UPDATE' and new.solicitante_id is null and old.situacao = 'Subtarefas' and new.situacao not in ('Subtarefas', 'Cancelada', 'Concluída') and abertas > 0 then
    raise exception 'Esta tarefa tem % subtarefa(s) em aberto e fica na situação "Subtarefas" até que todas sejam concluídas ou canceladas.', abertas;
  end if;

  -- 4) subtarefa aberta não pode ficar pendurada numa tarefa já concluída
  if new.tarefa_pai_id is not null and new.situacao not in ('Concluída', 'Cancelada')
     and (tg_op = 'INSERT' or new.tarefa_pai_id is distinct from old.tarefa_pai_id
          or old.situacao in ('Concluída', 'Cancelada')) then
    select situacao into pai_situacao from tarefa where id = new.tarefa_pai_id;
    if pai_situacao = 'Concluída' then
      raise exception 'A tarefa de origem já está concluída. Reabra a tarefa de origem antes de criar ou reabrir uma subtarefa dela.';
    end if;
  end if;

  return new;
end $$;

create or replace function tarefa_acertar_origem(p_pai bigint) returns void
language plpgsql security definer set search_path = public as $$
declare abertas int;
begin
  if p_pai is null then return; end if;
  abertas := tarefa_subtarefas_abertas(p_pai);
  if abertas > 0 then
    update tarefa set situacao = 'Subtarefas'
     where id = p_pai and solicitante_id is null and situacao not in ('Subtarefas', 'Concluída', 'Cancelada');
  else
    update tarefa set situacao = 'Subtarefas concluídas'
     where id = p_pai and solicitante_id is null and situacao = 'Subtarefas';
  end if;
end $$;

-- registra na conversa do apoio técnico as subtarefas criadas e encerradas
create or replace function tarefa_evento_subtarefa() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  txt text;
  quem text;
begin
  if new.tarefa_pai_id is null
     or not exists (select 1 from tarefa where id = new.tarefa_pai_id and solicitante_id is not null) then return null; end if;
  if tg_op = 'INSERT' or new.tarefa_pai_id is distinct from old.tarefa_pai_id then
    select nome into quem from equipe where id = new.responsavel_id;
    txt := 'Subtarefa criada' || coalesce(' para ' || quem, '');
  elsif new.situacao is distinct from old.situacao then
    txt := case when new.situacao = 'Concluída' then 'Subtarefa concluída'
                when new.situacao = 'Cancelada' then 'Subtarefa cancelada'
                when old.situacao in ('Concluída','Cancelada') then 'Subtarefa reaberta' end;
  end if;
  if txt is not null then
    insert into tarefa_atualizacao(tarefa_id, comentario, tipo)
    values (new.tarefa_pai_id, txt || ': ' || left(regexp_replace(new.descricao, '\s+', ' ', 'g'), 120), 'evento');
  end if;
  return null;
end $$;
revoke all on function tarefa_evento_subtarefa() from public, anon;
drop trigger if exists tarefa_evento_subtarefa on tarefa;
create trigger tarefa_evento_subtarefa after insert or update of situacao, tarefa_pai_id on tarefa
  for each row execute function tarefa_evento_subtarefa();

-- 4. Quem responde também cria e acompanha as subtarefas do pedido -----------
create or replace function e_responsavel_do_apoio(p_tarefa bigint) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from tarefa where id = p_tarefa and solicitante_id is not null and responsavel_id = meu_equipe_id())
$$;
revoke all on function e_responsavel_do_apoio(bigint) from public, anon;
grant execute on function e_responsavel_do_apoio(bigint) to authenticated;

drop policy if exists ler on tarefa;
create policy ler on tarefa for select to authenticated
  using (e_gestor() or responsavel_id = meu_equipe_id() or solicitante_id = meu_equipe_id()
         or (os_id is not null and pode_ver_os(os_id))
         or (tarefa_pai_id is not null and (e_solicitante_da_tarefa(tarefa_pai_id) or e_responsavel_do_apoio(tarefa_pai_id))));

drop policy if exists criar on tarefa;
create policy criar on tarefa for insert to authenticated
  with check (
    e_gestor()
    or (os_id is not null and pode_editar_os(os_id))
    -- pedido de apoio técnico, feito em nome próprio
    or (tem_acesso() and situacao = 'Apoio técnico' and solicitante_id = meu_equipe_id()
        and (os_id is null or pode_ver_os(os_id)))
    -- subtarefa de um pedido que a pessoa fez ou que ela responde
    or (tarefa_pai_id is not null and (e_solicitante_da_tarefa(tarefa_pai_id) or e_responsavel_do_apoio(tarefa_pai_id))
        and (os_id is null or pode_ver_os(os_id))));

-- 5. Visão das tarefas com as subtarefas vencidas -----------------------------
drop view if exists v_tarefa;
create view v_tarefa with (security_invoker = true) as
select t.*,
       o.numero as os_numero,
       o.titulo as os_titulo,
       o.responsavel_id as os_responsavel_id,
       coalesce(c.nome_reduzido, c.nome) as cliente_curto,
       e.nome as responsavel_nome,
       e.iniciais as responsavel_iniciais,
       coalesce((select max(em) from tarefa_atualizacao a where a.tarefa_id = t.id), t.atualizado_em) as ultima_atualizacao,
       case t.prioridade when 'Alta' then 1 when 'Média' then 2 else 3 end as prioridade_ordem,
       tarefa_situacao_prazo(t.situacao, t.prazo, t.data_atendimento) as situacao_prazo,
       p.descricao as tarefa_pai_descricao,
       (select count(*) from tarefa s where s.tarefa_pai_id = t.id and s.situacao <> 'Cancelada')::int as subtarefas_total,
       (select count(*) from tarefa s where s.tarefa_pai_id = t.id and s.situacao = 'Concluída')::int as subtarefas_concluidas,
       (select count(*) from tarefa s where s.tarefa_pai_id = t.id and s.situacao not in ('Concluída','Cancelada')
          and s.prazo < (now() at time zone 'America/Sao_Paulo')::date)::int as subtarefas_vencidas,
       so.nome as solicitante_nome,
       so.iniciais as solicitante_iniciais,
       rp.nome as respondido_por_nome
  from tarefa t
  left join tarefa p on p.id = t.tarefa_pai_id
  left join os o on o.id = t.os_id
  left join cliente c on c.id = o.cliente_id
  left join equipe e on e.id = t.responsavel_id
  left join equipe so on so.id = t.solicitante_id
  left join equipe rp on rp.id = t.respondido_por;

grant select on v_tarefa to authenticated;
revoke all on v_tarefa from anon;

-- 6. Pedidos que já existem: voltam a ser "Apoio técnico" ----------------------
update tarefa
   set situacao = case when respondido_em is not null then 'Respondida' else 'Apoio técnico' end
 where solicitante_id is not null and situacao not in ('Apoio técnico','Respondida','Concluída','Cancelada');

-- conferência: pedidos de apoio técnico em aberto e com quem estão
select t.id, left(t.descricao, 60) as pedido, so.nome as pedido_por, r.nome as quem_responde,
       case when t.situacao = 'Respondida' then so.nome else r.nome end as com_quem_esta,
       tarefa_subtarefas_abertas(t.id) as subtarefas_em_aberto
  from tarefa t
  left join equipe so on so.id = t.solicitante_id
  left join equipe r on r.id = t.responsavel_id
 where t.situacao in ('Apoio técnico','Respondida')
 order by t.id;
