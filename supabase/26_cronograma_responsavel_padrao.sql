-- =====================================================================
-- Ajuste 03/12/2026: toda atividade nova do cronograma já nasce com o
-- técnico responsável pela OS. Vale para qualquer caminho: "Incluir uma
-- atividade", "Editar em tabela" e o cronograma preliminar automático.
-- Se a pessoa escolher outro técnico, a escolha dela é mantida; depois
-- dá para trocar normalmente na atividade.
-- Não mexe nas atividades que já existem. Pode ser rodado mais de uma vez.
-- =====================================================================

create or replace function cronograma_responsavel_padrao() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.responsavel_id is null then
    select responsavel_id into new.responsavel_id from os where id = new.os_id;
  end if;
  return new;
end $$;

drop trigger if exists cronograma_responsavel_padrao on cronograma;
create trigger cronograma_responsavel_padrao before insert on cronograma
  for each row execute function cronograma_responsavel_padrao();
