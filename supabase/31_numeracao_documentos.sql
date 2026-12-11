-- =====================================================================
-- 11/12/2026 — NÚMERO E NOME DO ARQUIVO DOS DOCUMENTOS TÉCNICOS
-- Aba Documentos|Processos da OS, Tipo = "Documento":
--   - novo campo "Tipo do material" (CE, IT, NT, ET, PT, RV, RT, MC, PLT);
--   - o sistema dá o número (sequência única da empresa, por tipo,
--     recomeça a cada ano) e monta o nome do arquivo
--     DD_NNAA_COD_ASSUNTO_RX  (ex.: IT_1926_ENNIO_LAUDO-COMPLEMENTAR_R0);
--   - "Nova revisão" mantém o número e passa para R1, R2... com a data.
-- Código do cliente passa a ficar no CLIENTE (cliente.codigo). Os códigos
-- que já estavam nas OS são copiados para o cliente (o da OS mais nova).
-- A numeração de 2026 continua de onde as planilhas pararam:
--   CE 37, IT 18, ET 12, RV 1, RT 22, MC 27 (NT, PT e PLT começam em 1).
-- Rodar depois do 30. Pode rodar mais de uma vez.
-- Cole o arquivo inteiro no SQL Editor do Supabase e clique em Run.
-- =====================================================================

-- 1. Código do cliente no cadastro do cliente ---------------------------
alter table cliente add column if not exists codigo text;
comment on column cliente.codigo is 'Código curto do cliente usado no nome dos arquivos (ex.: HIPERCON).';

update cliente c set codigo = x.cod
  from (select distinct on (cliente_id) cliente_id, upper(trim(codigo_cliente)) as cod
          from os where nullif(trim(codigo_cliente), '') is not null
         order by cliente_id, id desc) x
 where x.cliente_id = c.id and nullif(trim(c.codigo), '') is null;

-- quem edita a OS pode preencher o código de um cliente que ainda não tem
-- (alterar um código já existente continua só pelo cadastro do cliente)
create or replace function definir_codigo_cliente(p_os bigint, p_codigo text) returns text
language plpgsql security definer set search_path = public as $$
declare v_cli bigint; v_atual text;
begin
  if not pode_editar_os(p_os) then raise exception 'Sem permissão para editar esta OS.'; end if;
  select o.cliente_id, c.codigo into v_cli, v_atual from os o join cliente c on c.id = o.cliente_id where o.id = p_os;
  if nullif(trim(v_atual), '') is null and nullif(trim(p_codigo), '') is not null then
    update cliente set codigo = upper(trim(p_codigo)) where id = v_cli;
    return upper(trim(p_codigo));
  end if;
  return v_atual;
end $$;
revoke all on function definir_codigo_cliente(bigint, text) from public;
grant execute on function definir_codigo_cliente(bigint, text) to authenticated;

-- 2. Campos do documento ------------------------------------------------
alter table processo add column if not exists doc_tipo text;
alter table processo add column if not exists doc_seq int;
alter table processo add column if not exists doc_ano int;
alter table processo add column if not exists doc_cod text;
alter table processo add column if not exists doc_assunto text;
alter table processo add column if not exists doc_revisao int;
alter table processo add column if not exists doc_revisao_data date;
alter table processo add column if not exists nome_arquivo text;

alter table processo drop constraint if exists processo_doc_tipo_check;
alter table processo add constraint processo_doc_tipo_check
  check (doc_tipo in ('CE','IT','NT','ET','PT','RV','RT','MC','PLT'));

create unique index if not exists processo_doc_numero_un
  on processo (doc_tipo, doc_ano, doc_seq, doc_revisao) where doc_tipo is not null;

comment on column processo.doc_tipo is 'Tipo do material técnico: CE Correspondência Externa, IT Informação Técnica, NT Nota Técnica, ET Estudo Técnico, PT Parecer Técnico, RV Relatório de Vistoria, RT Relatório Técnico, MC Material Cartográfico, PLT Plano de Trabalho.';
comment on column processo.nome_arquivo is 'Nome do arquivo montado pelo sistema: DD_NNAA_COD_ASSUNTO_RX.';

-- 3. Último número usado por tipo e ano ---------------------------------
create table if not exists doc_numeracao (
  tipo   text not null,
  ano    int  not null,
  ultimo int  not null default 0,
  primary key (tipo, ano)
);
alter table doc_numeracao enable row level security;
grant select, insert, update, delete on doc_numeracao to authenticated;
drop policy if exists ler on doc_numeracao;
create policy ler on doc_numeracao for select to authenticated using (tem_acesso());
drop policy if exists gerir on doc_numeracao;
create policy gerir on doc_numeracao for all to authenticated using (e_gestor()) with check (e_gestor());

insert into doc_numeracao (tipo, ano, ultimo) values
  ('CE', 2026, 37), ('IT', 2026, 18), ('ET', 2026, 12), ('RV', 2026, 1), ('RT', 2026, 22), ('MC', 2026, 27)
on conflict (tipo, ano) do update set ultimo = greatest(doc_numeracao.ultimo, excluded.ultimo);

-- 4. Normaliza texto para nome de arquivo: maiúsculas, sem acento, hífen
create or replace function texto_arquivo(p text) returns text language sql immutable as $$
  select nullif(trim(both '-' from regexp_replace(
    translate(upper(coalesce(p, '')), 'ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑ', 'AAAAAEEEEIIIIOOOOOUUUUCN'),
    '[^A-Z0-9]+', '-', 'g')), '')
$$;

-- 5. Numera e monta o nome ----------------------------------------------
create or replace function processo_numerar() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_orig processo%rowtype;
begin
  -- número dado não muda mais
  if tg_op = 'UPDATE' and old.doc_seq is not null then
    new.doc_tipo := old.doc_tipo; new.doc_seq := old.doc_seq; new.doc_ano := old.doc_ano;
    new.doc_revisao := old.doc_revisao; new.doc_cod := coalesce(new.doc_cod, old.doc_cod);
  end if;
  if new.doc_tipo is null then
    new.doc_seq := null; new.doc_ano := null; new.doc_revisao := null; new.nome_arquivo := null;
    return new;
  end if;

  if new.doc_seq is null then
    -- documento novo: próximo número do tipo no ano
    new.doc_ano := extract(year from current_date)::int;
    insert into doc_numeracao as n (tipo, ano, ultimo)
    values (new.doc_tipo, new.doc_ano, 1 + coalesce((select max(doc_seq) from processo where doc_tipo = new.doc_tipo and doc_ano = new.doc_ano), 0))
    on conflict (tipo, ano) do update
      set ultimo = 1 + greatest(n.ultimo, coalesce((select max(doc_seq) from processo where doc_tipo = new.doc_tipo and doc_ano = new.doc_ano), 0))
    returning ultimo into new.doc_seq;
    new.doc_revisao := 0;
  elsif tg_op = 'INSERT' then
    -- nova revisão de um documento que já existe: mesmo número, revisão seguinte
    select * into v_orig from processo
     where doc_tipo = new.doc_tipo and doc_ano = new.doc_ano and doc_seq = new.doc_seq
     order by doc_revisao desc limit 1;
    if not found then raise exception 'Documento % %/% não encontrado para a nova revisão.', new.doc_tipo, new.doc_seq, new.doc_ano; end if;
    new.doc_revisao := v_orig.doc_revisao + 1;
    new.doc_cod := coalesce(new.doc_cod, v_orig.doc_cod);
  end if;

  if tg_op = 'INSERT' or new.doc_revisao_data is null then
    new.doc_revisao_data := coalesce(new.doc_revisao_data, current_date);
  end if;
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

drop trigger if exists processo_numerar on processo;
create trigger processo_numerar before insert or update on processo
  for each row execute function processo_numerar();

-- 6. Próximo número previsto (só para mostrar na tela) -------------------
create or replace function doc_proximo_numero(p_tipo text) returns int
language sql stable security definer set search_path = public as $$
  select 1 + greatest(
    coalesce((select ultimo from doc_numeracao where tipo = p_tipo and ano = extract(year from current_date)::int), 0),
    coalesce((select max(doc_seq) from processo where doc_tipo = p_tipo and doc_ano = extract(year from current_date)::int), 0))
$$;
revoke all on function doc_proximo_numero(text) from public;
grant execute on function doc_proximo_numero(text) to authenticated;

-- Conferência: clientes com código (os que tinham códigos diferentes em
-- OS diferentes ficaram com o da OS mais nova; confira e ajuste no cadastro
-- do cliente se precisar).
select c.id, c.nome, c.codigo,
       (select string_agg(distinct o.codigo_cliente, ', ') from os o where o.cliente_id = c.id) as codigos_nas_os
  from cliente c where c.codigo is not null order by c.nome;
