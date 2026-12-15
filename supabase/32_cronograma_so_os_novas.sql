-- =====================================================================
-- 15/12/2026 — PASSO 1 de 2: CRONOGRAMA AUTOMÁTICO SÓ NAS OS NOVAS
-- O cronograma preliminar (montado sozinho quando a OS recebe categoria
-- ou subcategoria) passa a valer só para as OS da 30/2026 em diante
-- (e as de 2027 em diante). As OS anteriores não ganham mais cronograma
-- automático, mesmo que a categoria seja trocada.
-- OS sem número no padrão "NN/AAAA": só ganha se foi cadastrada no
-- sistema (não veio do Access).
-- Não apaga nada. No fim mostra, por OS, o que o PASSO 2 vai remover.
-- Cole o arquivo inteiro no SQL Editor do Supabase e clique em Run.
-- =====================================================================

-- OS nova = número 30/2026 em diante (aceita 30/26, 030/2026 etc.)
create or replace function os_recebe_cronograma_auto(p_numero text, p_criado_em timestamptz)
returns boolean language plpgsql stable set search_path = public as $$
declare m text[]; seq int; ano int;
begin
  m := regexp_match(coalesce(p_numero, ''), '^\s*(\d+)\s*/\s*(\d+)');
  if m is null then
    return p_criado_em >= timestamptz '2026-11-18';   -- sem número: só as cadastradas no sistema
  end if;
  seq := m[1]::int; ano := m[2]::int;
  if ano < 100 then ano := ano + 2000; end if;
  return ano > 2026 or (ano = 2026 and seq >= 30);
end $$;

create or replace function os_cronograma_preliminar() returns trigger
language plpgsql security invoker set search_path = public as $$
begin
  if new.categoria_id is not null
     and (tg_op = 'INSERT' or new.categoria_id is distinct from old.categoria_id
          or new.subcategoria_id is distinct from old.subcategoria_id)
     and new.sit_contrato not in ('Encerrado','Cancelado')
     and os_recebe_cronograma_auto(new.numero, new.criado_em)
     and coalesce(current_setting('triunfo.sem_cronograma', true), '') <> 'sim'
     and not exists (select 1 from cronograma where os_id = new.id) then
    perform gerar_cronograma_preliminar(new.id);
  end if;
  return null;
end $$;

-- Conferência: atividades automáticas (vindas do cadastro e ainda
-- preliminares) nas OS anteriores à 30/2026 = o que o PASSO 2 remove.
-- "validadas_ou_iniciadas" são atividades do cadastro que alguém já
-- validou ou iniciou: o PASSO 2 NÃO mexe nelas.
select o.numero as os,
       count(*) filter (where g.preliminar) as sera_removida,
       count(*) filter (where not g.preliminar) as validadas_ou_iniciadas_ficam,
       min(g.criado_em)::date as criada_em
  from cronograma g
  join os o on o.id = g.os_id
 where g.atividade_id is not null
   and not os_recebe_cronograma_auto(o.numero, o.criado_em)
 group by o.id, o.numero
 order by min(g.criado_em), o.numero;
