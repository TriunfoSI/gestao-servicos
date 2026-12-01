-- =====================================================================
-- Correção 01/12/2026: formulário dava erro depois de excluir uma proposta
--   Ao excluir uma proposta, o número dela volta a ficar livre, mas o pedido
--   do formulário (solicitacao_proposta) continuava com esse número como
--   protocolo. O pedido seguinte recebia o mesmo número e o banco recusava
--   (protocolo repetido), então o cliente via "Não foi possível enviar agora".
--   Agora, ao excluir uma proposta, o protocolo do pedido dela é liberado.
--   Também libera os números de propostas que já foram excluídas.
-- Pode ser rodado mais de uma vez.
-- =====================================================================

create or replace function proposta_excluida_libera_protocolo() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update solicitacao_proposta set protocolo = null where protocolo = old.numero;
  return null;
end $$;
drop trigger if exists proposta_excluida_libera_protocolo on proposta;
create trigger proposta_excluida_libera_protocolo after delete on proposta
  for each row execute function proposta_excluida_libera_protocolo();

-- pedidos cuja proposta já foi excluída: libera o número
update solicitacao_proposta s set protocolo = null
 where s.protocolo is not null
   and not exists (select 1 from proposta p where p.numero = s.protocolo)
   and s.protocolo ~ '^\d{6}$';

-- Conferência: deve dar 0
select count(*) as protocolos_presos
  from solicitacao_proposta s
 where s.protocolo ~ '^\d{6}$' and not exists (select 1 from proposta p where p.numero = s.protocolo);
