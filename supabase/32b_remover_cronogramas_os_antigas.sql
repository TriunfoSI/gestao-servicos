-- =====================================================================
-- 15/12/2026 — PASSO 2 de 2: REMOVER CRONOGRAMAS AUTOMÁTICOS DAS OS
-- ANTERIORES À 30/2026
-- Apaga só as atividades montadas automaticamente (vindas do cadastro de
-- atividades e ainda "Preliminar") nas OS anteriores à 30/2026.
-- Não mexe em atividade incluída à mão, já validada ou em andamento.
-- Rode o PASSO 1 antes. Rodar de novo não apaga mais nada.
-- É um comando só: cole o arquivo inteiro no SQL Editor e clique em Run.
-- No fim mostra quantas atividades saíram de cada OS.
-- =====================================================================
with removidas as (
  delete from cronograma g
   using os o
   where o.id = g.os_id
     and g.atividade_id is not null
     and g.preliminar
     and not os_recebe_cronograma_auto(o.numero, o.criado_em)
  returning o.numero
)
select numero as os, count(*) as atividades_removidas
  from removidas
 group by numero
 order by numero;
