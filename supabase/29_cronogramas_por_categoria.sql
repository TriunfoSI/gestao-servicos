-- =====================================================================
-- 10/12/2026 — CRONOGRAMAS PADRÃO POR CATEGORIA/SUBCATEGORIA DA OS
-- 1. Atividade "junto com a anterior": começa no mesmo dia da atividade
--    de cima (ex.: drone + visita de campo).
-- 2. Cronograma preliminar passa a respeitar essa opção.
-- 3. Atividades Gerais novas (análise da documentação, legislação,
--    revisão interna) e entrega final com 1 dia.
-- 4. Modelos específicos: EVA, EIV/RIV/RIT, Avaliação Preliminar,
--    Manutenção e Monitoramento de Plantio, Autorização de Supressão de
--    Vegetação e CETESB | CONDEPHAAT.
-- 5. OS 04/2026 passa para "Manutenção e Monitoramento de Plantio".
-- Só INCLUI atividades no cadastro: nenhuma OS existente ganha ou perde
-- atividade de cronograma. Pode rodar mais de uma vez sem duplicar.
-- Cole o arquivo inteiro no SQL Editor do Supabase e clique em Run.
-- =====================================================================

-- 1. nova opção na atividade do cadastro --------------------------------
alter table atividade_padrao add column if not exists junto_anterior boolean not null default false;

-- 2. cronograma preliminar com atividades em paralelo --------------------
create or replace function gerar_cronograma_preliminar(p_os bigint) returns int
language plpgsql security invoker set search_path = public as $$
declare o record; a record; inicio date; termino date; proximo date; anterior date; qtd int := 0;
begin
  select * into o from os where id = p_os;
  if o.id is null then return 0; end if;
  proximo := greatest(coalesce(o.data_aceite, current_date), current_date);
  while extract(isodow from proximo) > 5 loop proximo := proximo + 1; end loop;   -- começa num dia útil

  for a in
    select * from atividade_padrao ap
     where ap.ativo
       and (ap.categoria_id is null
            or (ap.categoria_id = o.categoria_id and (ap.subcategoria_id is null or ap.subcategoria_id = o.subcategoria_id)))
       and not exists (select 1 from cronograma g where g.os_id = p_os
                        and (g.atividade_id = ap.id or lower(g.descricao) = lower(ap.descricao)))
     order by ap.ordem, ap.id
  loop
    -- "junto com a anterior": mesmo início da atividade de cima
    inicio := case when a.junto_anterior and anterior is not null then anterior else proximo end;
    termino := somar_dias_uteis(inicio, a.duracao_dias - 1);
    insert into cronograma (os_id, descricao, data_inicio, data_termino, situacao, responsavel_parte, responsavel_id, atividade_id, preliminar)
    values (p_os, a.descricao, inicio, termino, 'Não iniciada', a.responsavel,
            case when a.responsavel = 'Triunfo' then o.responsavel_id end, a.id, true);
    anterior := inicio;
    proximo := greatest(proximo, somar_dias_uteis(termino, 1));
    qtd := qtd + 1;
  end loop;
  return qtd;
end $$;
revoke all on function gerar_cronograma_preliminar(bigint) from public, anon;
grant execute on function gerar_cronograma_preliminar(bigint) to authenticated;

-- 3 e 4. atividades do cadastro -----------------------------------------
-- categoria/subcategoria pelo nome (se algum nome foi mudado no cadastro,
-- a atividade daquele modelo não entra: veja a conferência no final)
insert into atividade_padrao (descricao, categoria_id, subcategoria_id, responsavel, duracao_dias, ordem, junto_anterior)
select v.descricao, c.id, s.id, v.resp, v.dias, v.ordem, v.junto
  from (values
    -- Gerais (todas as OS)
    (null, null, 30, 'Análise da documentação entregue pelo cliente', 'Triunfo', 5, false),
    (null, null, 40, 'Levantamento da legislação/normas/bibliografia referente ao serviço', 'Triunfo', 5, true),
    (null, null, 850, 'Revisão interna Triunfo', 'Triunfo', 3, false),
    -- Estudo de Viabilidade Ambiental (EVA)
    ('Estudos e Laudos Ambientais', 'Estudo de Viabilidade Ambiental (EVA)', 100, 'Planejamento da vistoria técnica', 'Triunfo', 5, false),
    ('Estudos e Laudos Ambientais', 'Estudo de Viabilidade Ambiental (EVA)', 110, 'Visita de campo para caracterização ambiental', 'Triunfo', 1, false),
    ('Estudos e Laudos Ambientais', 'Estudo de Viabilidade Ambiental (EVA)', 120, 'Imageamento aéreo com drone para elaboração de ortofoto', 'Triunfo', 1, true),
    ('Estudos e Laudos Ambientais', 'Estudo de Viabilidade Ambiental (EVA)', 200, 'Elaboração do estudo técnico', 'Triunfo', 8, false),
    -- Estudo de Impacto de Vizinhança (EIV/RIV/RIT)
    ('Estudos e Laudos Ambientais', 'Estudo de Impacto de Vizinhança (EIV/RIV/RIT)', 100, 'Elaboração do plano de trabalho', 'Triunfo', 4, false),
    ('Estudos e Laudos Ambientais', 'Estudo de Impacto de Vizinhança (EIV/RIV/RIT)', 110, 'Protocolo do plano de trabalho', 'Triunfo', 1, false),
    ('Estudos e Laudos Ambientais', 'Estudo de Impacto de Vizinhança (EIV/RIV/RIT)', 120, 'Visita técnica de campo para caracterização ambiental', 'Triunfo', 4, false),
    ('Estudos e Laudos Ambientais', 'Estudo de Impacto de Vizinhança (EIV/RIV/RIT)', 130, 'Imageamento aéreo com drone para elaboração de ortofoto', 'Triunfo', 4, true),
    ('Estudos e Laudos Ambientais', 'Estudo de Impacto de Vizinhança (EIV/RIV/RIT)', 200, 'Elaboração do estudo de impacto de vizinhança (EIV)', 'Triunfo', 13, false),
    ('Estudos e Laudos Ambientais', 'Estudo de Impacto de Vizinhança (EIV/RIV/RIT)', 210, 'Elaboração do relatório de impacto no trânsito (RIT)', 'Triunfo', 15, false),
    ('Estudos e Laudos Ambientais', 'Estudo de Impacto de Vizinhança (EIV/RIV/RIT)', 995, 'Protocolo do EIV/RIT final', 'Triunfo', 1, false),
    -- Avaliação Preliminar
    ('Áreas Contaminadas', 'Avaliação Preliminar', 110, 'Levantamento do histórico de ocupação da área e identificação das potenciais fontes de contaminação', 'Triunfo', 4, false),
    ('Áreas Contaminadas', 'Avaliação Preliminar', 120, 'Vistoria técnica de reconhecimento da área e registro fotográfico', 'Triunfo', 2, false),
    ('Áreas Contaminadas', 'Avaliação Preliminar', 200, 'Consolidação das informações e elaboração do Relatório de Avaliação Preliminar', 'Triunfo', 10, false),
    -- Manutenção e Monitoramento de Plantio
    ('Recuperação Ambiental', 'Manutenção e Monitoramento de Plantio', 100, 'Planejamento da vistoria técnica', 'Triunfo', 2, false),
    ('Recuperação Ambiental', 'Manutenção e Monitoramento de Plantio', 110, 'Vistoria de campo para coleta de dados', 'Triunfo', 4, false),
    ('Recuperação Ambiental', 'Manutenção e Monitoramento de Plantio', 120, 'Imageamento aéreo com drone para elaboração de ortofoto', 'Triunfo', 4, true),
    ('Recuperação Ambiental', 'Manutenção e Monitoramento de Plantio', 200, 'Elaboração do relatório de monitoramento do plantio', 'Triunfo', 3, false),
    ('Recuperação Ambiental', 'Manutenção e Monitoramento de Plantio', 995, 'Inserção das informações na plataforma SARE', 'Triunfo', 3, false),
    ('Recuperação Ambiental', 'Manutenção e Monitoramento de Plantio', 996, 'Envio ao cliente do extrato atualizado - plataforma SARE', 'Triunfo', 1, false),
    -- Autorização de Supressão de Vegetação
    ('Licenciamento Ambiental', 'Autorização de Supressão de Vegetação', 100, 'Planejamento da vistoria técnica', 'Triunfo', 5, false),
    ('Licenciamento Ambiental', 'Autorização de Supressão de Vegetação', 110, 'Solicitação da Certidão de Uso e Ocupação do Solo e da manifestação do órgão ambiental municipal (SEMAM) junto à prefeitura', 'Triunfo', 1, false),
    ('Licenciamento Ambiental', 'Autorização de Supressão de Vegetação', 120, 'Recebimento do Levantamento Planialtimétrico', 'Cliente', 1, false),
    ('Licenciamento Ambiental', 'Autorização de Supressão de Vegetação', 130, 'Visita de campo para caracterização ambiental', 'Triunfo', 5, false),
    ('Licenciamento Ambiental', 'Autorização de Supressão de Vegetação', 140, 'Imageamento aéreo com drone para elaboração de ortofoto', 'Triunfo', 5, true),
    ('Licenciamento Ambiental', 'Autorização de Supressão de Vegetação', 200, 'Elaboração do material técnico para abertura de processo', 'Triunfo', 10, false),
    ('Licenciamento Ambiental', 'Autorização de Supressão de Vegetação', 995, 'Protocolo do processo no órgão ambiental', 'Triunfo', 1, false),
    ('Licenciamento Ambiental', 'Autorização de Supressão de Vegetação', 996, 'Acompanhamento do processo até a emissão da autorização', 'Triunfo', 20, false),
    -- CETESB | CONDEPHAAT (mesmo modelo)
    ('Licenciamento Ambiental', 'CETESB | CONDEPHAAT', 100, 'Planejamento da vistoria técnica', 'Triunfo', 5, false),
    ('Licenciamento Ambiental', 'CETESB | CONDEPHAAT', 110, 'Solicitação da Certidão de Uso e Ocupação do Solo e da manifestação do órgão ambiental municipal (SEMAM) junto à prefeitura', 'Triunfo', 1, false),
    ('Licenciamento Ambiental', 'CETESB | CONDEPHAAT', 120, 'Recebimento do Levantamento Planialtimétrico', 'Cliente', 1, false),
    ('Licenciamento Ambiental', 'CETESB | CONDEPHAAT', 130, 'Visita de campo para caracterização ambiental', 'Triunfo', 5, false),
    ('Licenciamento Ambiental', 'CETESB | CONDEPHAAT', 140, 'Imageamento aéreo com drone para elaboração de ortofoto', 'Triunfo', 5, true),
    ('Licenciamento Ambiental', 'CETESB | CONDEPHAAT', 200, 'Elaboração do material técnico para abertura de processo', 'Triunfo', 10, false),
    ('Licenciamento Ambiental', 'CETESB | CONDEPHAAT', 995, 'Protocolo do processo no órgão ambiental', 'Triunfo', 1, false),
    ('Licenciamento Ambiental', 'CETESB | CONDEPHAAT', 996, 'Acompanhamento do processo até a emissão da autorização', 'Triunfo', 20, false)
  ) as v(cat, sub, ordem, descricao, resp, dias, junto)
  left join os_categoria c on lower(c.descricao) = lower(v.cat)
  left join os_subcategoria s on s.categoria_id = c.id and lower(s.descricao) = lower(v.sub)
 where v.cat is null or s.id is not null
on conflict do nothing;

-- entrega final com 1 dia (como nos cronogramas de referência)
update atividade_padrao set duracao_dias = 1
 where categoria_id is null and lower(descricao) = lower('Entrega de Produto Técnico versão final');

-- 5. OS 04/2026 (Pactum) para Manutenção e Monitoramento de Plantio --------
-- (sem mexer no cronograma que ela já tem)
select set_config('triunfo.sem_cronograma', 'sim', false);
update os o set subcategoria_id = s.id
  from os_subcategoria s join os_categoria c on c.id = s.categoria_id
 where o.numero = '04/2026'
   and lower(c.descricao) = lower('Recuperação Ambiental')
   and lower(s.descricao) = lower('Manutenção e Monitoramento de Plantio')
   and o.categoria_id = c.id;
select set_config('triunfo.sem_cronograma', '', false);

-- Conferência: quantas atividades cada grupo tem agora
select coalesce(c.descricao, 'Geral (todas as OS)') as categoria,
       coalesce(s.descricao, case when c.id is null then '' else 'Toda a categoria' end) as subcategoria,
       count(*) as atividades
  from atividade_padrao a
  left join os_categoria c on c.id = a.categoria_id
  left join os_subcategoria s on s.id = a.subcategoria_id
 where a.ativo
 group by 1, 2 order by 1, 2;
