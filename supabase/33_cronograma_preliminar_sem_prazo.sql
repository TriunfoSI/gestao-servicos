-- =====================================================================
-- 15/12/2026 — CRONOGRAMA PRELIMINAR NÃO CONTA PRAZO
-- Enquanto o técnico não validar o cronograma montado automaticamente
-- (atividades marcadas "Preliminar"), elas:
--   * não entram na situação da OS (Pendência / "O que vence" no Início);
--   * não aparecem como "Atrasada".
-- (O link do cliente já não mostrava atividades preliminares.)
-- Não apaga nem altera nenhum dado. Pode rodar mais de uma vez.
-- Cole o arquivo inteiro no SQL Editor do Supabase e clique em Run.
-- =====================================================================

-- 1. alertas da OS (mesma visão do script 16, só o cronograma muda) -----
create or replace view v_os_alerta with (security_invoker = true) as
select p.os_id, 'Prazo'::text as origem, p.descricao, p.data_termino as data
  from prazo p
 where not p.atendido and p.data_termino is not null
union all
select g.os_id, 'Cronograma',
       g.descricao || case when g.responsavel_parte = 'Cliente' then ' (ação do cliente)' else '' end,
       g.data_termino
  from cronograma g
 where g.situacao <> 'Concluída' and g.data_termino is not null
   and not g.preliminar                -- preliminar (não validado) não conta
union all
select pr.os_id, 'Verificação',
       concat_ws(' — ', pr.natureza, pr.instituicao, pr.referencia), pr.proxima_verificacao
  from processo pr
 where pr.proxima_verificacao is not null
union all
select t.os_id, 'Tarefa', t.descricao, t.prazo
  from tarefa t
 where t.os_id is not null and t.prazo is not null and t.situacao not in ('Concluída','Respondida','Cancelada')
union all
select pa.os_id, 'Parcela',
       concat_ws(' ', 'Parcela', pa.numero::text || coalesce('/' || pa.total_parcelas::text, ''), nullif(pa.referencia, '')),
       pa.data_prevista
  from parcela pa
 where pa.situacao not in ('Pago','Cancelada') and pa.data_prevista < current_date
union all
-- ART não baixada depois que o serviço terminou (técnico e comercial).
-- A data mostrada é a do encerramento do contrato (ou hoje, se não houver registro).
select pr.os_id, 'ART',
       concat_ws(' ', 'ART', nullif(pr.referencia, ''), 'ainda não baixada'),
       coalesce((select max(hi.em)::date from os_historico hi
                  where hi.os_id = o.id and hi.campo = 'Situação do contrato' and hi.para = 'Encerrado'), current_date)
  from processo pr
  join os o on o.id = pr.os_id
 where pr.natureza = 'ART' and not pr.art_baixada and o.sit_contrato = 'Encerrado';

-- 2. cronograma: preliminar não fica "Atrasada" -------------------------
create or replace view v_cronograma with (security_invoker = true) as
select g.*,
       o.numero  as os_numero,
       o.titulo  as os_titulo,
       o.responsavel_id as os_responsavel_id,
       coalesce(c.nome_reduzido, c.nome) as cliente_curto,
       e.nome    as responsavel_nome,
       e.iniciais as responsavel_iniciais,
       pe.descricao as periodo,
       (g.situacao <> 'Concluída' and g.data_termino < current_date and not g.preliminar) as atrasada
  from cronograma g
  join os o on o.id = g.os_id
  join cliente c on c.id = o.cliente_id
  left join equipe e on e.id = g.responsavel_id
  left join periodo pe on pe.id = g.periodo_id;
