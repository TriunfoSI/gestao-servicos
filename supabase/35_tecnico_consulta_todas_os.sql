-- =====================================================================
-- 35. Técnico consulta todas as OS (16/12/2026, pedido da Loretha)
--
-- Antes: o técnico só via as OS em que era responsável ou tinha prazo,
-- atividade de cronograma ou tarefa atribuída.
-- Agora: o técnico CONSULTA (só leitura) todas as OS: dados, escopo,
-- cronograma, prazos, andamentos, documentos/processos, documentos Triunfo
-- (inclusive os arquivos) e histórico. Pode também pedir apoio técnico
-- ligado a qualquer OS.
--
-- Continua igual:
--   * editar a OS e suas partes: só coordenação ou técnico responsável;
--   * senhas de portais (processo_acesso): só nas OS ligadas ao técnico;
--   * tarefas de outras pessoas, financeiro, contrato e medições: sem mudança.
--
-- Rodar inteiro no SQL Editor do Supabase. Pode rodar mais de uma vez.
-- =====================================================================

-- Pode CONSULTAR a OS: qualquer pessoa da equipe com perfil (coordenação,
-- financeiro ou técnico).
create or replace function pode_consultar_os(p_os bigint) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(meu_perfil() in ('coordenacao','financeiro','tecnico'), false)
$$;
revoke all on function pode_consultar_os(bigint) from public, anon;
grant execute on function pode_consultar_os(bigint) to authenticated;

-- OS e histórico
drop policy if exists ler on os;
create policy ler on os for select to authenticated using (pode_consultar_os(id));

drop policy if exists ler on os_historico;
create policy ler on os_historico for select to authenticated using (pode_consultar_os(os_id));

-- Partes técnicas da OS (leitura)
do $$
declare t text;
begin
  foreach t in array array['os_escopo','prazo','movimentacao','processo','produto_final']
  loop
    execute format('drop policy if exists ler on %I', t);
    execute format('create policy ler on %I for select to authenticated using (pode_consultar_os(os_id) or (os_id is null and e_gestor()))', t);
  end loop;
end $$;

drop policy if exists ler on cronograma;
create policy ler on cronograma for select to authenticated using (pode_consultar_os(os_id));

-- Arquivos dos documentos Triunfo (pasta = id da OS)
drop policy if exists "produtos: ler" on storage.objects;
create policy "produtos: ler" on storage.objects for select to authenticated
  using (bucket_id = 'produtos-finais' and public.pode_consultar_os(((storage.foldername(name))[1])::bigint));

-- Pedido de apoio técnico pode ser ligado a qualquer OS que a pessoa consulta
drop policy if exists criar on tarefa;
create policy criar on tarefa for insert to authenticated
  with check (
    e_gestor()
    or (os_id is not null and pode_editar_os(os_id))
    -- pedido de apoio técnico, feito em nome próprio
    or (tem_acesso() and situacao = 'Apoio técnico' and solicitante_id = meu_equipe_id()
        and (os_id is null or pode_consultar_os(os_id)))
    -- desdobramento de um pedido que a pessoa fez
    or (tarefa_pai_id is not null and e_solicitante_da_tarefa(tarefa_pai_id)
        and (os_id is null or pode_consultar_os(os_id))));
