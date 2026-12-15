-- =====================================================================
-- 15/12/2026 — NÚMERO E NOME DO ARQUIVO PASSAM PARA "PRODUTOS TÉCNICOS"
-- A numeração automática (DD_NNAA_COD_ASSUNTO_RX) criada no script 31
-- sai de Documentos|Processos e passa para a aba Produtos técnicos da OS.
-- A sequência continua a mesma (os números já dados em Documentos|
-- Processos continuam valendo e não se repetem).
--   - Cada tipo de produto técnico ganha uma sigla (ET, IT, PT, MC, NT...)
--     e entram os tipos que faltavam: Correspondência Externa, Relatório
--     de Vistoria, Relatório Técnico e Plano de Trabalho.
--   - Tipos sem sigla continuam sem número automático.
-- Rodar depois do 33. Pode rodar mais de uma vez.
-- Cole o arquivo inteiro no SQL Editor do Supabase e clique em Run.
-- =====================================================================

-- 1. Sigla dos tipos ------------------------------------------------------
alter table tipo_produto_tecnico add column if not exists sigla text;
alter table tipo_produto_tecnico drop constraint if exists tipo_produto_tecnico_sigla_check;
alter table tipo_produto_tecnico add constraint tipo_produto_tecnico_sigla_check
  check (sigla in ('CE','IT','NT','ET','PT','RV','RT','MC','PLT'));

insert into tipo_produto_tecnico (descricao) values
  ('Correspondência Externa'), ('Relatório de Vistoria'), ('Relatório Técnico'), ('Plano de Trabalho')
on conflict (descricao) do nothing;

update tipo_produto_tecnico t set sigla = v.sigla
  from (values ('CORRESPONDENCIA-EXTERNA','CE'), ('INFORMACAO-TECNICA','IT'), ('NOTA-TECNICA','NT'),
               ('ESTUDO-TECNICO','ET'), ('PARECER-TECNICO','PT'), ('RELATORIO-DE-VISTORIA','RV'),
               ('RELATORIO-TECNICO','RT'), ('MATERIAL-CARTOGRAFICO','MC'), ('PLANO-DE-TRABALHO','PLT')) v(nome, sigla)
 where texto_arquivo(t.descricao) = v.nome and t.sigla is null;

-- 2. Reserva do próximo número (vale para as duas abas) --------------------
create or replace function doc_maior_numero(p_tipo text, p_ano int) returns int
language sql stable security definer set search_path = public as $$
  select greatest(
    coalesce((select max(doc_seq) from processo where doc_tipo = p_tipo and doc_ano = p_ano), 0),
    coalesce((select max(doc_seq) from produto_final where doc_tipo = p_tipo and doc_ano = p_ano), 0))
$$;

create or replace function doc_reservar_numero(p_tipo text, p_ano int) returns int
language plpgsql security definer set search_path = public as $$
declare v int;
begin
  insert into doc_numeracao as n (tipo, ano, ultimo)
  values (p_tipo, p_ano, 1 + doc_maior_numero(p_tipo, p_ano))
  on conflict (tipo, ano) do update set ultimo = 1 + greatest(n.ultimo, doc_maior_numero(p_tipo, p_ano))
  returning ultimo into v;
  return v;
end $$;
revoke all on function doc_reservar_numero(text, int) from public;

create or replace function doc_proximo_numero(p_tipo text) returns int
language sql stable security definer set search_path = public as $$
  select 1 + greatest(
    coalesce((select ultimo from doc_numeracao where tipo = p_tipo and ano = extract(year from current_date)::int), 0),
    doc_maior_numero(p_tipo, extract(year from current_date)::int))
$$;
grant execute on function doc_proximo_numero(text) to authenticated;

-- 3. Campos do produto técnico ------------------------------------------
alter table produto_final add column if not exists doc_tipo text;
alter table produto_final add column if not exists doc_seq int;
alter table produto_final add column if not exists doc_ano int;
alter table produto_final add column if not exists doc_cod text;
alter table produto_final add column if not exists doc_assunto text;
alter table produto_final add column if not exists doc_revisao int;
alter table produto_final add column if not exists doc_revisao_data date;
alter table produto_final add column if not exists nome_arquivo text;
alter table produto_final drop constraint if exists produto_final_doc_tipo_check;
alter table produto_final add constraint produto_final_doc_tipo_check
  check (doc_tipo in ('CE','IT','NT','ET','PT','RV','RT','MC','PLT'));
create unique index if not exists produto_final_doc_numero_un
  on produto_final (doc_tipo, doc_ano, doc_seq, doc_revisao) where doc_tipo is not null;

-- 4. Numera e monta o nome do produto técnico -----------------------------
create or replace function produto_numerar() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_orig produto_final%rowtype;
begin
  if tg_op = 'UPDATE' and old.doc_seq is not null then
    new.doc_tipo := old.doc_tipo; new.doc_seq := old.doc_seq; new.doc_ano := old.doc_ano;
    new.doc_revisao := old.doc_revisao; new.doc_cod := coalesce(new.doc_cod, old.doc_cod);
  end if;
  if new.doc_tipo is null then
    new.doc_seq := null; new.doc_ano := null; new.doc_revisao := null; new.nome_arquivo := null;
    return new;
  end if;

  if new.doc_seq is null then
    new.doc_ano := extract(year from current_date)::int;
    new.doc_seq := doc_reservar_numero(new.doc_tipo, new.doc_ano);
    new.doc_revisao := 0;
  elsif tg_op = 'INSERT' then
    select * into v_orig from produto_final
     where doc_tipo = new.doc_tipo and doc_ano = new.doc_ano and doc_seq = new.doc_seq
     order by doc_revisao desc limit 1;
    if not found then raise exception 'Produto % %/% não encontrado para a nova revisão.', new.doc_tipo, new.doc_seq, new.doc_ano; end if;
    new.doc_revisao := v_orig.doc_revisao + 1;
    new.doc_cod := coalesce(new.doc_cod, v_orig.doc_cod);
  end if;

  new.doc_revisao_data := coalesce(new.doc_revisao_data, current_date);
  if new.doc_cod is null then
    select c.codigo into new.doc_cod from os o join cliente c on c.id = o.cliente_id where o.id = new.os_id;
  end if;
  new.doc_cod := texto_arquivo(new.doc_cod);
  new.doc_assunto := texto_arquivo(new.doc_assunto);
  new.numero := new.doc_tipo || ' ' || lpad(new.doc_seq::text, 2, '0') || '/' || lpad((new.doc_ano % 100)::text, 2, '0');
  new.nome_arquivo := concat_ws('_', new.doc_tipo,
    lpad(new.doc_seq::text, 2, '0') || lpad((new.doc_ano % 100)::text, 2, '0'),
    new.doc_cod, new.doc_assunto, 'R' || new.doc_revisao);
  return new;
end $$;
revoke all on function produto_numerar() from public;

drop trigger if exists produto_numerar on produto_final;
create trigger produto_numerar before insert or update on produto_final
  for each row execute function produto_numerar();

-- 5. Documentos|Processos passa a usar a mesma reserva de número ----------
create or replace function processo_numerar() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_orig processo%rowtype;
begin
  if tg_op = 'UPDATE' and old.doc_seq is not null then
    new.doc_tipo := old.doc_tipo; new.doc_seq := old.doc_seq; new.doc_ano := old.doc_ano;
    new.doc_revisao := old.doc_revisao; new.doc_cod := coalesce(new.doc_cod, old.doc_cod);
  end if;
  if new.doc_tipo is null then
    new.doc_seq := null; new.doc_ano := null; new.doc_revisao := null; new.nome_arquivo := null;
    return new;
  end if;

  if new.doc_seq is null then
    new.doc_ano := extract(year from current_date)::int;
    new.doc_seq := doc_reservar_numero(new.doc_tipo, new.doc_ano);
    new.doc_revisao := 0;
  elsif tg_op = 'INSERT' then
    select * into v_orig from processo
     where doc_tipo = new.doc_tipo and doc_ano = new.doc_ano and doc_seq = new.doc_seq
     order by doc_revisao desc limit 1;
    if not found then raise exception 'Documento % %/% não encontrado para a nova revisão.', new.doc_tipo, new.doc_seq, new.doc_ano; end if;
    new.doc_revisao := v_orig.doc_revisao + 1;
    new.doc_cod := coalesce(new.doc_cod, v_orig.doc_cod);
  end if;

  new.doc_revisao_data := coalesce(new.doc_revisao_data, current_date);
  if new.doc_cod is null then
    select c.codigo into new.doc_cod from os o join cliente c on c.id = o.cliente_id where o.id = new.os_id;
  end if;
  new.doc_cod := texto_arquivo(new.doc_cod);
  new.doc_assunto := texto_arquivo(new.doc_assunto);
  new.referencia := new.doc_tipo || ' ' || lpad(new.doc_seq::text, 2, '0') || '/' || lpad((new.doc_ano % 100)::text, 2, '0');
  new.nome_arquivo := concat_ws('_', new.doc_tipo,
    lpad(new.doc_seq::text, 2, '0') || lpad((new.doc_ano % 100)::text, 2, '0'),
    new.doc_cod, new.doc_assunto, 'R' || new.doc_revisao);
  return new;
end $$;
revoke all on function processo_numerar() from public;

-- 6. Visão da aba (recriada para trazer os campos novos e a sigla) ---------
drop view if exists v_produto_tecnico;
create view v_produto_tecnico with (security_invoker = true) as
select p.*, t.descricao as tipo, t.sigla as tipo_sigla, e.nome as responsavel_nome, e.iniciais as responsavel_iniciais,
       o.numero as os_numero, coalesce(c.nome_reduzido, c.nome) as cliente_curto
  from produto_final p
  join os o on o.id = p.os_id
  join cliente c on c.id = o.cliente_id
  left join tipo_produto_tecnico t on t.id = p.tipo_id
  left join equipe e on e.id = p.responsavel_id;
grant select on v_produto_tecnico to authenticated;

-- Conferência 1: documentos que já foram numerados em Documentos|Processos
-- (continuam lá, com o número e o nome do arquivo).
select o.numero as os, p.referencia, p.nome_arquivo from processo p join os o on o.id = p.os_id
 where p.doc_tipo is not null order by p.doc_tipo, p.doc_seq, p.doc_revisao;

-- Conferência 2: tipos de produto técnico e a sigla de cada um
-- (os que ficarem sem sigla não recebem número automático).
select id, descricao, sigla, ativo from tipo_produto_tecnico order by descricao;
