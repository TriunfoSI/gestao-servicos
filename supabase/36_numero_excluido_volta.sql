-- =====================================================================
-- 16/12/2026 — NÚMERO DE DOCUMENTO EXCLUÍDO VOLTA A FICAR DISPONÍVEL
-- Documentos Triunfo: o próximo número de cada tipo passa a ser
-- "maior número que existe hoje + 1".
--   - Excluiu o último (ex.: CE 39/26 e não há CE 40/26)? O próximo CE
--     volta a ser 39/26.
--   - Excluiu um do meio (ex.: CE 39/26, mas já existe CE 40/26)? O
--     próximo continua 41/26 (buracos no meio não são preenchidos).
-- A tabela doc_numeracao passa a guardar só o ponto de partida vindo das
-- planilhas antigas (2026: CE 37, IT 18, ET 12, RV 1, RT 22, MC 27);
-- ela não sobe mais a cada documento.
-- Não muda nenhum número já dado. Pode rodar mais de uma vez.
-- Cole o arquivo inteiro no SQL Editor do Supabase e clique em Run.
-- =====================================================================

-- 1. Ponto de partida das planilhas (desfaz o que a reserva antiga somou)
delete from doc_numeracao;
insert into doc_numeracao (tipo, ano, ultimo) values
  ('CE', 2026, 37), ('IT', 2026, 18), ('ET', 2026, 12), ('RV', 2026, 1), ('RT', 2026, 22), ('MC', 2026, 27);
comment on table doc_numeracao is 'Último número de cada tipo/ano usado nas planilhas antigas (ponto de partida). O próximo número é o maior entre este e o maior documento cadastrado, mais 1.';

-- 2. Próximo número = maior entre (planilha, maior cadastrado) + 1
create or replace function doc_reservar_numero(p_tipo text, p_ano int) returns int
language plpgsql security definer set search_path = public as $$
begin
  -- um cadastro de cada vez por tipo/ano, para dois não pegarem o mesmo número
  perform pg_advisory_xact_lock(hashtext('doc_numero:' || p_tipo || ':' || p_ano));
  return 1 + greatest(
    coalesce((select ultimo from doc_numeracao where tipo = p_tipo and ano = p_ano), 0),
    doc_maior_numero(p_tipo, p_ano));
end $$;
revoke all on function doc_reservar_numero(text, int) from public;

-- Conferência: próximo número de cada tipo hoje
select t.sigla, doc_proximo_numero(t.sigla) as proximo
  from tipo_produto_tecnico t where t.sigla is not null order by t.sigla;
