// Gera os scripts SQL que preenchem o escopo das OS a partir dos arquivos Word (.docx) das propostas.
// Uso: node migracao/gerar_escopo_word.mjs "$PWD/docs/js/escopo-word.js" <pasta com os .docx> <pasta de saída>
// Os scripts gerados têm dados de clientes: ficam fora do repositório (pasta ajustes do projeto).
import { readFileSync, readdirSync, writeFileSync } from 'fs';
const [modulo, pasta, saida] = process.argv.slice(2);
const { escopoDoDocx } = await import(modulo);
const porNumero = new Map();
for (const f of readdirSync(pasta).sort()) {
  if (/anexo/i.test(f)) continue;
  const numero = f.match(/^Proposta (\d{6})/)?.[1]; if (!numero) continue;
  const rev = Number(f.match(/rev\s*0*(\d+)/i)?.[1] || 0);
  const atual = porNumero.get(numero);
  if (!atual || rev > atual.rev) porNumero.set(numero, { arquivo: f, rev });
}
const esc = (s) => "'" + String(s).replace(/'/g, "''") + "'";
const linhas = []; const resumo = [];
for (const [numero, { arquivo, rev }] of [...porNumero].sort()) {
  const r = await escopoDoDocx(new Uint8Array(readFileSync(pasta + '/' + arquivo)));
  resumo.push({ numero, arquivo, rev, n: r.itens.length, titulos: r.itens.map((i) => i.titulo), aviso: r.aviso });
  r.itens.forEach((it, k) => linhas.push(`  (${esc(numero)}, ${k + 1}, ${esc(it.titulo)}, ${esc(it.descricao)})`));
}
const chave = (x) => `trim(regexp_replace(sem_acento(${x}), '[^a-z0-9]+', ' ', 'g'))`;
const tmp = `create temp table escopo_word (numero text, ordem int, servico text, descricao text) on commit drop;
insert into escopo_word values
${linhas.join(',\n')};

-- OS que recebem: as ligadas à proposta (nº da proposta na OS ou proposta com essa OS) e ainda sem nenhum item de escopo
create temp table escopo_alvo on commit drop as
select distinct o.id as os_id, o.numero as os, w.numero as proposta
from (select distinct numero from escopo_word) w
join os o on o.proposta = w.numero or o.id in (select p.os_id from proposta p where p.numero = w.numero)
where not exists (select 1 from os_escopo x where x.os_id = o.id);
`;
const conferir = `-- =====================================================================
-- 09/12/2026 — PASSO 1 de 2: CONFERIR (não altera nada)
-- Mostra quais OS vão receber o escopo lido dos arquivos Word das propostas
-- de 2026 (zip 2026.zip) e quantos itens cada uma recebe. Só entram OS que
-- ainda NÃO têm nenhum item de escopo; as que já têm ficam como estão.
-- =====================================================================
begin;
${tmp}
select a.os, a.proposta, count(*) as itens, string_agg(w.servico, ' | ' order by w.ordem) as servicos
from escopo_alvo a join escopo_word w on w.numero = a.proposta
group by a.os, a.proposta order by a.proposta;
rollback;
`;
const preencher = `-- =====================================================================
-- 09/12/2026 — PASSO 2 de 2: PREENCHER O ESCOPO DAS OS DE 2026
-- Lê o escopo dos arquivos Word das propostas de 2026 (versão mais recente
-- de cada uma) e grava nas OS ligadas a elas que ainda estão SEM escopo.
-- Cada OS recebe: Objetivo da Proposta, Pré-requisitos, um item por serviço
-- do escopo técnico e Produtos Técnicos. Serviços que não existem no
-- catálogo são incluídos nele. OS que já têm escopo não são alteradas.
-- Rode o passo 1 antes para conferir. Rodar de novo não duplica nada.
-- =====================================================================
begin;
${tmp}
insert into servico (descricao)
select distinct on (${chave('w.servico')}) w.servico
from escopo_word w join escopo_alvo a on a.proposta = w.numero
where not exists (select 1 from servico s where ${chave('s.descricao')} = ${chave('w.servico')})
order by ${chave('w.servico')}, w.servico;

insert into os_escopo (os_id, servico_id, descricao, ordem)
select a.os_id,
       (select s.id from servico s where ${chave('s.descricao')} = ${chave('w.servico')} order by s.ativo desc, s.id limit 1),
       nullif(w.descricao, ''), w.ordem
from escopo_alvo a join escopo_word w on w.numero = a.proposta
order by a.os_id, w.ordem;

select a.os, a.proposta, count(*) as itens_gravados
from escopo_alvo a join os_escopo x on x.os_id = a.os_id group by 1, 2 order by 2;
commit;
`;
writeFileSync(saida + '/2026-12-09_1_conferir_escopo_word.sql', conferir);
writeFileSync(saida + '/2026-12-09_2_preencher_escopo_word.sql', preencher);
writeFileSync(saida + '/resumo.json', JSON.stringify(resumo, null, 1));
console.log(porNumero.size, 'propostas,', linhas.length, 'itens');
