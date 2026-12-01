-- =====================================================================
-- Ajuste 01/12/2026: mensagens das medições com o termo "serviço/atividade"
-- no lugar de "demanda". Só troca o texto das mensagens de erro; nada muda
-- nos dados. Rodar depois do 24_medicoes. Pode ser rodado mais de uma vez.
-- =====================================================================

create or replace function demanda_regras() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_num int;
begin
  if tg_op = 'UPDATE' and old.medicao_id is not null and new.medicao_id is not distinct from old.medicao_id
     and (new.data, new.hora_inicio, new.hora_fim, new.base_id, new.descricao, new.os_id)
         is distinct from (old.data, old.hora_inicio, old.hora_fim, old.base_id, old.descricao, old.os_id) then
    select numero into v_num from medicao where id = old.medicao_id;
    raise exception 'Este serviço/atividade já está na medição nº %. Para alterá-lo, cancele a medição primeiro.', v_num;
  end if;
  if new.medicao_id is null or tg_op = 'INSERT' or old.medicao_id is null then
    new.valor_hora := valor_hora_na_data(new.base_id, new.data);
    if new.valor_hora is null then
      raise exception 'Não há valor de referência para % em %. Cadastre o valor/hora em Cadastros > Valores de referência das medições.',
        (select descricao from base_calculo where id = new.base_id), to_char(new.data, 'DD/MM/YYYY');
    end if;
  end if;
  return new;
end $$;

create or replace function demanda_excluir_regras() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.medicao_id is not null and exists (select 1 from medicao where id = old.medicao_id)
     and exists (select 1 from os where id = old.os_id) then   -- excluindo a OS inteira: pode
    raise exception 'Este serviço/atividade já está na medição nº %. Para excluí-lo, cancele a medição primeiro.',
      (select numero from medicao where id = old.medicao_id);
  end if;
  return old;
end $$;

create or replace function demanda_custo_regras() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_dem bigint := coalesce(new.demanda_id, old.demanda_id); v_num int;
begin
  select m.numero into v_num from demanda d join medicao m on m.id = d.medicao_id join os o on o.id = d.os_id where d.id = v_dem;
  if v_num is not null then
    raise exception 'Este serviço/atividade já está na medição nº %. Para alterar os custos, cancele a medição primeiro.', v_num;
  end if;
  return coalesce(new, old);
end $$;

create or replace function gerar_medicao(p_os bigint, p_de date, p_ate date, p_data_pagamento date, p_observacao text default null)
returns bigint
language plpgsql security definer set search_path = public as $$
declare v_id bigint; v_num int; v_horas numeric; v_custos numeric; v_parc bigint;
begin
  if not pode_medir(p_os) then raise exception 'Você não tem permissão para gerar medição nesta OS.'; end if;
  if p_de is null or p_ate is null or p_ate < p_de then raise exception 'Informe um período válido (de / até).'; end if;
  if not exists (select 1 from demanda where os_id = p_os and medicao_id is null and data between p_de and p_ate) then
    raise exception 'Não há serviços/atividades a medir entre % e %.', to_char(p_de, 'DD/MM/YYYY'), to_char(p_ate, 'DD/MM/YYYY');
  end if;
  perform 1 from os where id = p_os for update;   -- evita dois números iguais ao mesmo tempo
  select coalesce(max(numero), 0) + 1 into v_num from medicao where os_id = p_os;
  insert into medicao (os_id, numero, periodo_inicio, periodo_fim, data_pagamento_prevista, observacao)
  values (p_os, v_num, p_de, p_ate, p_data_pagamento, nullif(trim(p_observacao), ''))
  returning id into v_id;
  update demanda set medicao_id = v_id where os_id = p_os and medicao_id is null and data between p_de and p_ate;
  select coalesce(sum(valor_horas), 0), coalesce(sum(valor_custos), 0) into v_horas, v_custos
    from v_demanda where medicao_id = v_id;
  insert into parcela (os_id, referencia, valor, situacao, data_prevista, observacao)
  values (p_os, format('Medição nº %s (%s a %s)', v_num, to_char(p_de, 'DD/MM/YYYY'), to_char(p_ate, 'DD/MM/YYYY')),
          v_horas + v_custos, 'Em aberto', p_data_pagamento, 'Gerada pela medição. Para dar baixa ou cancelar, use a medição.')
  returning id into v_parc;
  update medicao set valor_horas = v_horas, valor_custos = v_custos, valor_total = v_horas + v_custos, parcela_id = v_parc
   where id = v_id;
  return v_id;
end $$;
