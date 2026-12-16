-- =====================================================================
-- 35. Acesso às OS por perfil (16/12/2026, pedido da Loretha)
--
-- * Técnico: vê e edita todas as OS (a lista abre filtrada nas dele).
--   Não vê o Financeiro da OS (parcelas, ajustes, custos, medições) nem o
--   contrato. Continua sem poder mudar responsável, cliente ou situação
--   comercial.
-- * Estagiário (perfil novo): as restrições de antes do técnico. Vê só as
--   OS em que é o Suporte técnico, em que a coordenação o liberou, ou em que
--   tem prazo, atividade ou tarefa atribuída. Edita a parte técnica das OS
--   em que é Suporte técnico ou foi liberado. Sem financeiro nem contrato.
-- * Novo campo da OS: Suporte técnico (pessoa da equipe).
-- * Coordenação libera o acesso de pessoas a cada OS (tabela os_acesso);
--   cada perfil mantém as suas restrições.
-- * Medições passam a ser só da coordenação e do financeiro.
--
-- Rodar inteiro no SQL Editor do Supabase. Pode rodar mais de uma vez.
-- =====================================================================

-- 1. Perfil Estagiário ------------------------------------------------
alter table equipe drop constraint if exists equipe_perfil_check;
alter table equipe add constraint equipe_perfil_check
  check (perfil in ('tecnico','financeiro','coordenacao','estagiario'));

-- 2. Suporte técnico da OS ----------------------------------------------
alter table os add column if not exists suporte_id bigint references equipe(id) on delete set null;
create index if not exists os_suporte_idx on os(suporte_id);

-- 3. Pessoas liberadas pela coordenação em cada OS -----------------------
create table if not exists os_acesso (
  os_id      bigint not null references os(id) on delete cascade,
  equipe_id  bigint not null references equipe(id) on delete cascade,
  criado_em  timestamptz not null default now(),
  criado_por bigint references equipe(id) on delete set null default meu_equipe_id(),
  primary key (os_id, equipe_id)
);
alter table os_acesso enable row level security;
grant select, insert, update, delete on os_acesso to authenticated;
drop policy if exists ler on os_acesso;
create policy ler on os_acesso for select to authenticated using (tem_acesso());
drop policy if exists gerir on os_acesso;
create policy gerir on os_acesso for all to authenticated using (e_gestor()) with check (e_gestor());

-- 4. Regras de ver e editar ------------------------------------------------
-- Ver: coordenação, financeiro e técnico veem todas; estagiário vê as OS em
-- que é suporte, foi liberado ou tem prazo/atividade/tarefa atribuída.
create or replace function pode_ver_os(p_os bigint) returns boolean
language sql stable security definer set search_path = public as $$
  select case
    when meu_perfil() in ('coordenacao','financeiro','tecnico') then true
    when meu_perfil() = 'estagiario' then
      exists (select 1 from os where id = p_os and (responsavel_id = meu_equipe_id() or suporte_id = meu_equipe_id()))
      or exists (select 1 from os_acesso  where os_id = p_os and equipe_id = meu_equipe_id())
      or exists (select 1 from prazo      where os_id = p_os and responsavel_id = meu_equipe_id())
      or exists (select 1 from cronograma where os_id = p_os and responsavel_id = meu_equipe_id())
      or exists (select 1 from tarefa     where os_id = p_os and responsavel_id = meu_equipe_id())
    else false end
$$;

-- Editar a parte técnica: coordenação, qualquer técnico, o responsável, e o
-- estagiário que é suporte ou foi liberado na OS.
create or replace function pode_editar_os(p_os bigint) returns boolean
language sql stable security definer set search_path = public as $$
  select e_gestor()
      or coalesce(meu_perfil() = 'tecnico', false)
      or exists (select 1 from os where id = p_os and responsavel_id = meu_equipe_id())
      or (coalesce(meu_perfil() = 'estagiario', false) and (
            exists (select 1 from os where id = p_os and suporte_id = meu_equipe_id())
         or exists (select 1 from os_acesso where os_id = p_os and equipe_id = meu_equipe_id())))
$$;

drop policy if exists alterar on os;
create policy alterar on os for update to authenticated
  using (e_gestor() or meu_perfil() = 'financeiro' or pode_editar_os(id));

-- Técnico e estagiário não mudam responsável, cliente nem situação comercial;
-- estagiário também não muda o suporte técnico.
create or replace function os_antes_de_alterar() returns trigger
language plpgsql as $$
declare p text := meu_perfil();
begin
  if auth.uid() is not null and p is distinct from 'coordenacao' then
    if p in ('tecnico','estagiario') and (new.sit_comercial is distinct from old.sit_comercial
                          or new.responsavel_id is distinct from old.responsavel_id
                          or new.cliente_id is distinct from old.cliente_id) then
      raise exception 'Somente coordenação/diretoria ou financeiro podem alterar a situação comercial, o cliente ou o responsável da OS.';
    end if;
    if p = 'estagiario' and new.suporte_id is distinct from old.suporte_id then
      raise exception 'Somente a coordenação ou um técnico podem alterar o suporte técnico da OS.';
    end if;
    if p = 'financeiro' and (new.sit_tecnica is distinct from old.sit_tecnica
                             or new.sit_tecnica_detalhe_id is distinct from old.sit_tecnica_detalhe_id
                             or new.responsavel_id is distinct from old.responsavel_id) then
      raise exception 'O financeiro não pode alterar a situação técnica nem o responsável da OS.';
    end if;
  end if;
  new.atualizado_em := now();
  if new.sit_tecnica is distinct from old.sit_tecnica
     or new.sit_comercial is distinct from old.sit_comercial
     or new.sit_tecnica_detalhe_id is distinct from old.sit_tecnica_detalhe_id then
    new.situacao_atualizada_em := current_date;
  end if;
  return new;
end $$;

-- 5. Medições: só coordenação e financeiro ----------------------------------
create or replace function pode_medir(p_os bigint) returns boolean
language sql stable security definer set search_path = public as $$
  select e_financeiro()
$$;
drop policy if exists ler on medicao;
create policy ler on medicao for select to authenticated using (e_financeiro());
drop policy if exists ler on demanda;
create policy ler on demanda for select to authenticated using (e_financeiro());
drop policy if exists gerir on demanda;
create policy gerir on demanda for all to authenticated using (e_financeiro()) with check (e_financeiro());

-- 6. Visão da OS com o suporte técnico (colunas novas no fim) -------------
create or replace view v_os with (security_invoker = true) as
select o.id, o.numero, o.proposta, o.titulo, o.cliente_id, o.contato_id, o.responsavel_id,
       o.data_aceite, o.tipo_aceite, o.data_termino, o.prazo_contratual, o.local, o.local_endereco,
       o.municipio, o.uf, o.codigo_cliente, o.dropbox_url, o.sit_tecnica, o.sit_tecnica_detalhe_id,
       o.sit_comercial, o.sit_contrato, o.situacao_atualizada_em, o.revisar_migracao, o.criado_em,
       o.criado_por, o.atualizado_em, o.categoria_id, o.subcategoria_id, o.palavras_chave,
       c.nome as cliente_nome, coalesce(c.nome_reduzido, c.nome) as cliente_curto,
       ct.nome as contato_nome, e.nome as responsavel_nome, e.iniciais as responsavel_iniciais,
       d.descricao as sit_tecnica_detalhe, ca.descricao as categoria, sc.descricao as subcategoria,
       o.suporte_id, su.nome as suporte_nome, su.iniciais as suporte_iniciais
  from os o
  join cliente c on c.id = o.cliente_id
  left join contato ct on ct.id = o.contato_id
  left join equipe e on e.id = o.responsavel_id
  left join os_situacao_detalhe d on d.id = o.sit_tecnica_detalhe_id
  left join os_categoria ca on ca.id = o.categoria_id
  left join os_subcategoria sc on sc.id = o.subcategoria_id
  left join equipe su on su.id = o.suporte_id;
