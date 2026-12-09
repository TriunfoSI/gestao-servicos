-- =====================================================================
-- 09/12/2026 — PASSO 1 de 2: CATEGORIA SEM CRONOGRAMA AUTOMÁTICO NAS OS ANTIGAS
-- Ajusta o gatilho do cronograma preliminar para poder ser desligado
-- durante o preenchimento das categorias das OS que já existem (passo 2).
-- No uso normal do sistema nada muda: OS nova que recebe categoria
-- continua ganhando o cronograma preliminar.
-- É um comando só: cole o arquivo inteiro no SQL Editor e clique em Run.
-- =====================================================================
create or replace function os_cronograma_preliminar() returns trigger
language plpgsql security invoker set search_path = public as $$
begin
  if new.categoria_id is not null
     and (tg_op = 'INSERT' or new.categoria_id is distinct from old.categoria_id
          or new.subcategoria_id is distinct from old.subcategoria_id)
     and new.sit_contrato not in ('Encerrado','Cancelado')
     and coalesce(current_setting('triunfo.sem_cronograma', true), '') <> 'sim'
     and not exists (select 1 from cronograma where os_id = new.id) then
    perform gerar_cronograma_preliminar(new.id);
  end if;
  return null;
end $$;
