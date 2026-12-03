-- =====================================================================
-- Ajuste 03/12/2026 (opcional): preenche o técnico nas atividades do
-- cronograma que JÁ EXISTEM e estão sem técnico, com o técnico responsável
-- pela OS. Atividades que já têm técnico não mudam.
-- Mostra no fim quantas atividades foram preenchidas.
-- =====================================================================

with preenchidas as (
  update cronograma c
     set responsavel_id = o.responsavel_id
    from os o
   where o.id = c.os_id
     and c.responsavel_id is null
     and o.responsavel_id is not null
  returning c.id
)
select count(*) as atividades_preenchidas from preenchidas;
