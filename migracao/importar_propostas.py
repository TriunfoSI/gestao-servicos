#!/usr/bin/env python3
"""Gera o SQL de importação das propostas da planilha CAD_PROPOSTAS.xlsx.

Uso: python3 migracao/importar_propostas.py CAD_PROPOSTAS.xlsx saida.sql

O SQL gerado tem dados de clientes: NÃO guardar no repositório.
Abas lidas: 2023-2024, 2025, 2026 (propostas), REVISOES, PALAVRAS-CHAVES, PRODUTOS.
"""
import collections, datetime, re, sys
import openpyxl

ABAS = ['2023-2024', '2025', '2026']


def txt(v):
    if v is None:
        return None
    s = re.sub(r'[ \t]+', ' ', str(v)).strip()
    return None if s in ('', '-') else s


def lit(v):
    if v is None:
        return 'null'
    if isinstance(v, (int, float)):
        return str(v)
    return "'" + str(v).replace("'", "''") + "'"


def data_excel(v):
    if v is None:
        return None
    if isinstance(v, (datetime.date, datetime.datetime)):
        return v.strftime('%Y-%m-%d')
    if isinstance(v, (int, float)):
        return (datetime.date(1899, 12, 30) + datetime.timedelta(days=int(v))).isoformat()
    return None


def main(arq, saida):
    wb = openpyxl.load_workbook(arq, data_only=True)
    props = {}
    for aba in ABAS:
        for r in wb[aba].iter_rows(min_row=2, values_only=True):
            if r[0] is None:
                continue
            props[r[0]] = r
    revs = collections.defaultdict(list)
    for r in wb['REVISOES'].iter_rows(min_row=2, values_only=True):
        if r[0] is not None:
            revs[r[0]].append(r)
    chaves, produtos = collections.defaultdict(list), collections.defaultdict(list)
    for r in wb['PALAVRAS-CHAVES'].iter_rows(min_row=2, values_only=True):
        if r[0] is not None and txt(r[1]):
            chaves[r[0]].append(txt(r[1]))
    for r in wb['PRODUTOS'].iter_rows(min_row=2, values_only=True):
        if r[0] is not None and txt(r[1]):
            produtos[r[0]].append(txt(r[1]))

    linhas = []
    for cad in sorted(props):
        r = props[cad]
        bruto = str(r[1] or '').strip()
        dig = re.match(r'\d+', re.sub(r'^\D+', '', bruto))
        numero = dig.group(0).zfill(6) if dig else None
        seq, mes, ano = (int(numero[:-4]), int(numero[-4:-2]), 2000 + int(numero[-2:])) if numero else (None, None, None)
        obs = f'Na planilha o número aparece como "{bruto}".' if bruto and bruto != numero and not bruto.isdigit() else None
        rs = sorted(revs.get(cad, []), key=lambda x: int(re.sub(r'\D', '', x[1] or '0') or 0))
        ultima = rs[-1] if rs else None
        situacao = {'Aprovada': 'Aprovada', 'Não aprovada': 'Não aprovada', 'Solicitação de revisão': 'Em revisão'}.get(ultima[5] if ultima else None, 'Enviada')
        envios = [data_excel(x[4]) for x in rs if x[4]]
        aceite = next((data_excel(x[6]) for x in reversed(rs) if x[6]), None)
        linhas.append('(' + ', '.join(lit(v) for v in [
            cad, numero, seq, ano, mes, txt(r[2]) or '(sem título)', situacao,
            envios[-1] if envios else None, aceite,
            txt(r[3]), txt(r[4]), txt(r[5]), txt(r[6]), txt(r[7]), (txt(r[8]) or '')[:2].upper() or None,
            txt(r[9]), txt(r[10]), txt(r[11]),
            '\n'.join(chaves.get(cad, [])) or None, '\n'.join(produtos.get(cad, [])) or None, obs]) + ')')

    revl = []
    for cad, rs in revs.items():
        for x in rs:
            n = int(re.sub(r'\D', '', x[1] or '0') or 0)
            motivo = txt(x[2])
            if motivo and motivo.lower() == 'proposta inicial':
                motivo = 'Proposta Inicial'
            revl.append('(' + ', '.join(lit(v) for v in [cad, n, motivo, txt(x[3]), data_excel(x[4]),
                                                          txt(x[5]) or 'Enviada', data_excel(x[6])]) + ')')

    with open(saida, 'w') as f:
        f.write(f'''-- =====================================================================
-- Importação das propostas da planilha CAD_PROPOSTAS.xlsx ({len(linhas)} propostas,
-- {len(revl)} revisões). ARQUIVO PRIVADO: tem dados de clientes.
-- Rodar DEPOIS do 20_propostas e ANTES do 21_propostas_formulario.
-- Pode ser rodado mais de uma vez (apaga e refaz só as importadas).
-- =====================================================================
delete from proposta where cad_planilha is not null;

insert into proposta (cad_planilha, numero, sequencial, ano, mes, titulo, situacao, data_envio, data_aceite,
  contratante_nome, contratante_cpf_cnpj, contratante_endereco, local_endereco, local_municipio, local_uf,
  contato_nome, contato_email, contato_telefone, palavras_chave, produtos, observacao)
values
{(','+chr(10)).join(linhas)};

insert into proposta_revisao (proposta_id, numero, motivo, elaborada_por, data_envio, situacao, data_aceite)
select p.id, v.numero, v.motivo, v.elaborada_por, v.data_envio::date, v.situacao, v.data_aceite::date
  from (values
{(','+chr(10)).join(revl)}
  ) as v(cad, numero, motivo, elaborada_por, data_envio, situacao, data_aceite)
  join proposta p on p.cad_planilha = v.cad;

-- quem elaborou: liga ao cadastro da equipe pelo primeiro nome
update proposta_revisao r set elaborada_por_id = e.id
  from equipe e
 where r.elaborada_por is not null and r.elaborada_por_id is null
   and lower(split_part(e.nome, ' ', 1)) = lower(split_part(r.elaborada_por, ' ', 1));

-- proposta que virou OS (mesmo número no campo "Nº da proposta" da OS) = Aprovada
update proposta p set os_id = o.id, situacao = 'Aprovada'
  from os o
 where p.cad_planilha is not null and p.os_id is null and p.situacao <> 'Não aprovada'
   and lpad(substring(regexp_replace(coalesce(o.proposta, ''), '^\\D+', '') from '^\\d+'), 6, '0') = p.numero;

-- responsável padrão nas importadas: Loretha
update proposta set responsavel_id = (select id from equipe where nome ilike 'Loretha%' and ativo order by id limit 1)
 where cad_planilha is not null and responsavel_id is null;

-- Conferência
select ano, count(*) as propostas, max(sequencial) as ultimo_sequencial,
       count(*) filter (where os_id is not null) as viraram_os
  from proposta where cad_planilha is not null group by ano order by ano;
''')
    print(len(linhas), 'propostas,', len(revl), 'revisões ->', saida)


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
