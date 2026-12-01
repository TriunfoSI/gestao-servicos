// Medições: demandas lançadas pelo técnico (horas × valor de referência + custos),
// agrupadas por período numa medição que fica em aberto até a baixa do pagamento.
import { sb, h, limpar, q, aviso, tabela, etiqueta, fmtData, fmtReais, botao, secao, abrirJanela, formulario,
  confirmar, hoje, cartao, eFinanceiro } from '../base.js';

export const TIPOS_CUSTO_DEMANDA = ['Combustível', 'Pedágio', 'Alimentação', 'Hospedagem', 'Estacionamento', 'Material', 'Outro'];
const BANCOS = ['Santander', 'Bradesco', 'Itaú', 'Banco do Brasil', 'Caixa', 'Inter', 'Nubank'];

export const fmtHoras = (min) => {
  if (min == null) return '';
  const hh = Math.floor(min / 60), mm = Math.round(min % 60);
  return `${hh}h${String(mm).padStart(2, '0')}`;
};
const hora = (t) => (t || '').slice(0, 5);
const minutosEntre = (ini, fim) => {
  if (!ini || !fim) return null;
  const [a, b] = [ini, fim].map((t) => { const [x, y] = t.split(':').map(Number); return x * 60 + y; });
  return b - a + (b < a ? 1440 : 0);
};
const soma = (ls, f) => ls.reduce((s, x) => s + Number(f(x) || 0), 0);

async function bases() {
  const [bs, vals] = await Promise.all([
    q(sb.from('base_calculo').select('*').order('descricao')),
    q(sb.from('valor_referencia').select('*').order('vigente_desde', { ascending: false })),
  ]);
  return bs.map((b) => ({ ...b, valores: vals.filter((v) => v.base_id === b.id) }));
}
const valorNaData = (base, data) => base?.valores.find((v) => !data || v.vigente_desde <= data)?.valor_hora ?? null;

// ------------------------------------------------------------------ demanda (incluir / alterar)
async function editarDemanda(d, os, depois) {
  const bs = await bases();
  if (d?.medicao_id) {   // já medida: só leitura
    abrirJanela(`Serviço | Atividade de ${fmtData(d.data)}`, h('div', {},
      h('div', { class: 'alerta' }, `Este serviço/atividade está na medição nº ${d.medicao_numero} (${d.situacao.toLowerCase()}). Para alterá-lo, ${d.situacao === 'Paga' ? 'desfaça a baixa e ' : ''}cancele a medição.`),
      h('dl', { class: 'detalhes' },
        h('dt', {}, 'Data'), h('dd', {}, fmtData(d.data)),
        h('dt', {}, 'Horário'), h('dd', {}, `${hora(d.hora_inicio)} às ${hora(d.hora_fim)} (${fmtHoras(d.minutos)})`),
        h('dt', {}, 'Base de cálculo'), h('dd', {}, `${d.base} — ${fmtReais(d.valor_hora)}/hora`),
        h('dt', {}, 'Descrição'), h('dd', {}, d.descricao),
        h('dt', {}, 'Valor das horas'), h('dd', {}, fmtReais(d.valor_horas)),
        d.custos.length ? [h('dt', {}, 'Outros custos'), h('dd', {}, d.custos.map((c) => h('div', {}, `${c.tipo}${c.descricao ? ' — ' + c.descricao : ''}: ${fmtReais(c.valor)}`)))] : null,
        h('dt', {}, 'Total'), h('dd', {}, h('strong', {}, fmtReais(d.valor_total))))), { largo: true });
    return;
  }
  const ativas = bs.filter((b) => b.ativo || b.id === d?.base_id);
  let fechar;
  const linhasCusto = h('div', { class: 'custos-demanda' });
  const novaLinhaCusto = (c = {}) => {
    const dl = 'dl-custo-' + Math.random().toString(36).slice(2, 7);
    const tipo = h('input', { type: 'text', value: c.tipo || '', placeholder: 'Ex.: Combustível', list: dl, required: true });
    tipo.setAttribute('list', dl);
    const desc = h('input', { type: 'text', value: c.descricao || '', placeholder: 'Detalhe (opcional)' });
    const valor = h('input', { type: 'number', step: '0.01', min: '0', value: c.valor ?? '', placeholder: '0,00', required: true });
    const linha = h('div', { class: 'linha-custo' }, h('datalist', { id: dl }, TIPOS_CUSTO_DEMANDA.map((t) => h('option', { value: t }))),
      tipo, desc, valor, h('button', { type: 'button', class: 'btn-icone', title: 'Tirar este custo', 'aria-label': 'Tirar este custo',
        onclick: () => { linha.remove(); atualizarPrevia(); } }, '×'));
    linha.ler = () => ({ tipo: tipo.value.trim(), descricao: desc.value.trim() || null, valor: Number(String(valor.value).replace(',', '.')) || 0 });
    valor.addEventListener('input', atualizarPrevia);
    linhasCusto.append(linha);
  };
  const previa = h('div', { class: 'previa-medicao' });
  const form = formulario([
    { k: 'data', rotulo: 'Data', tipo: 'data', obrig: true, padrao: hoje() },
    { k: 'base_id', rotulo: 'Base de cálculo', tipo: 'opcoes', obrig: true, opcoes: ativas.map((b) => [b.id, b.descricao]) },
    { k: 'hora_inicio', rotulo: 'Início (hora)', tipo: 'hora', obrig: true },
    { k: 'hora_fim', rotulo: 'Término (hora)', tipo: 'hora', obrig: true },
    { k: 'descricao', rotulo: 'Descrição', tipo: 'area', obrig: true, linhas: 2 },
  ], d ? { ...d, hora_inicio: hora(d.hora_inicio), hora_fim: hora(d.hora_fim) } : {}, {
    rotuloSalvar: d ? 'Salvar' : 'Incluir Serviço | Atividade',
    aoSalvar: async (dados) => {
      const custos = [...linhasCusto.children].map((l) => l.ler()).filter((c) => c.tipo || c.valor);
      let id = d?.id;
      if (id) await q(sb.from('demanda').update(dados).eq('id', id));
      else id = (await q(sb.from('demanda').insert({ ...dados, os_id: os.id }).select('id').single())).id;
      if (d) await q(sb.from('demanda_custo').delete().eq('demanda_id', id));
      if (custos.length) await q(sb.from('demanda_custo').insert(custos.map((c) => ({ ...c, demanda_id: id }))));
      aviso(d ? 'Serviço/atividade alterado.' : 'Serviço/atividade incluído.'); fechar(); depois();
    },
    aoExcluir: d ? async () => {
      if (!(await confirmar('Excluir este serviço/atividade? Isso não pode ser desfeito.'))) return;
      await q(sb.from('demanda').delete().eq('id', d.id));
      aviso('Serviço/atividade excluído.'); fechar(); depois();
    } : null,
  });
  const c = form.ctrls;
  function atualizarPrevia() {
    const min = minutosEntre(c.hora_inicio.value, c.hora_fim.value);
    const base = bs.find((b) => String(b.id) === c.base_id.value);
    const vh = valorNaData(base, c.data.value);
    const custos = soma([...linhasCusto.children], (l) => l.ler().valor);
    const vHoras = min != null && vh ? Math.round(min / 60 * vh * 100) / 100 : 0;
    limpar(previa,
      min == null ? h('span', { class: 'txt-cinza' }, 'Preencha início e término para ver o valor.') : [
        h('span', {}, 'Horas: ', h('strong', {}, fmtHoras(min))),
        vh ? h('span', {}, ` × ${fmtReais(vh)}/h = `, h('strong', {}, fmtReais(vHoras)))
          : h('span', { class: 'txt-vermelho' }, ' · sem valor de referência para esta base nesta data (cadastre em Cadastros)'),
        custos ? h('span', {}, ' + custos ', h('strong', {}, fmtReais(custos))) : null,
        h('span', {}, ' · Total: ', h('strong', {}, fmtReais(vHoras + custos))),
        min > 12 * 60 ? h('div', { class: 'txt-cinza' }, 'Atenção: mais de 12 horas. Confira se o término está certo (término antes do início = passou da meia-noite).') : null,
      ]);
  }
  ['data', 'base_id', 'hora_inicio', 'hora_fim'].forEach((k) => { c[k].addEventListener('input', atualizarPrevia); c[k].addEventListener('change', atualizarPrevia); });
  (d?.custos || []).forEach(novaLinhaCusto);
  const blocoCustos = h('div', { class: 'campo largo' }, h('span', {}, 'Outros custos'),
    h('small', {}, 'Combustível, pedágio, alimentação etc. Entram somados no valor do serviço/atividade.'),
    linhasCusto,
    h('div', {}, h('button', { type: 'button', class: 'btn pequeno', onclick: () => { novaLinhaCusto(); linhasCusto.lastChild.querySelector('input').focus(); } }, '+ incluir custo')));
  form.querySelector('.grade-form').append(blocoCustos, h('div', { class: 'campo largo' }, previa));
  atualizarPrevia();
  fechar = abrirJanela(d ? 'Alterar Serviço | Atividade' : 'Incluir Serviço | Atividade', form, { largo: true });
}

// ------------------------------------------------------------------ gerar medição
async function gerarMedicao(os, aMedir, depois) {
  let fechar;
  const datas = aMedir.map((d) => d.data).sort();
  const lista = h('div');
  const form = formulario([
    { k: 'de', rotulo: 'Período: de', tipo: 'data', obrig: true, padrao: datas[0] },
    { k: 'ate', rotulo: 'até', tipo: 'data', obrig: true, padrao: datas[datas.length - 1] > hoje() ? datas[datas.length - 1] : hoje() },
    { k: 'data_pagamento', rotulo: 'Data de pagamento', tipo: 'data', obrig: true, ajuda: 'Data prevista para o cliente pagar.' },
    { k: 'observacao', rotulo: 'Observação (sai no PDF)', tipo: 'area', linhas: 2 },
  ], {}, { rotuloSalvar: 'Gerar medição', aoSalvar: async (x) => {
    const id = await q(sb.rpc('gerar_medicao', { p_os: os.id, p_de: x.de, p_ate: x.ate, p_data_pagamento: x.data_pagamento, p_observacao: x.observacao }));
    fechar(); aviso('Medição gerada. O pagamento fica em aberto até a baixa.');
    await depois();
    abrirPdfMedicao(id);
  } });
  const c = form.ctrls;
  const atualizar = () => {
    const ds = aMedir.filter((d) => (!c.de.value || d.data >= c.de.value) && (!c.ate.value || d.data <= c.ate.value));
    limpar(lista, ds.length
      ? [h('p', {}, `Entram ${ds.length} serviço(s)/atividade(s): ${fmtHoras(soma(ds, (d) => d.minutos))} de trabalho, `,
          `${fmtReais(soma(ds, (d) => d.valor_horas))} em horas + ${fmtReais(soma(ds, (d) => d.valor_custos))} em custos = `,
          h('strong', {}, fmtReais(soma(ds, (d) => d.valor_total)))),
        tabela([
          { rotulo: 'Data', f: (d) => fmtData(d.data) }, { rotulo: 'Horas', f: (d) => fmtHoras(d.minutos) },
          { rotulo: 'Base', k: 'base' }, { rotulo: 'Descrição', k: 'descricao', classe: 'texto' },
          { rotulo: 'Total', f: (d) => fmtReais(d.valor_total), classe: 'num' },
        ], ds)]
      : h('p', { class: 'alerta' }, 'Nenhum serviço/atividade a medir neste período.'));
    form.querySelector('button[type=submit]').disabled = !ds.length;
  };
  [c.de, c.ate].forEach((x) => x.addEventListener('change', atualizar));
  form.querySelector('.grade-form').append(h('div', { class: 'campo largo' }, lista));
  atualizar();
  fechar = abrirJanela(`Gerar medição — OS ${os.numero || ''}`, h('div', {},
    h('p', { class: 'ajuda' }, 'Escolha o período: entram todos os serviços/atividades ainda não medidos com data dentro dele. A medição gera uma parcela em aberto no Financeiro, que fica aguardando a baixa do pagamento.'),
    form), { largo: true });
}

function darBaixa(m, depois) {
  let fechar;
  const form = formulario([
    { k: 'data', rotulo: 'Data do pagamento', tipo: 'data', obrig: true, padrao: hoje() },
    { k: 'banco', rotulo: 'Banco', sugestoes: BANCOS },
    { k: 'nota_fiscal', rotulo: 'Nota fiscal' },
  ], m, { rotuloSalvar: 'Confirmar pagamento', aoSalvar: async (x) => {
    await q(sb.rpc('baixar_medicao', { p_id: m.id, p_paga: true, p_data: x.data, p_banco: x.banco, p_nota_fiscal: x.nota_fiscal }));
    aviso('Pagamento registrado. A medição e os serviços/atividades dela estão pagos.'); fechar(); depois();
  } });
  fechar = abrirJanela(`Dar baixa — medição nº ${m.numero} (${fmtReais(m.valor_total)})`, form);
}

// ------------------------------------------------------------------ seção dentro da aba Financeiro
export async function secaoMedicoes(os, podeMedir, recarregar) {
  const [demandas, medicoes] = await Promise.all([
    q(sb.from('v_demanda').select('*').eq('os_id', os.id).order('data', { ascending: false }).order('hora_inicio', { ascending: false })),
    q(sb.from('v_medicao').select('*').eq('os_id', os.id).order('numero', { ascending: false })),
  ]);
  const aMedir = demandas.filter((d) => !d.medicao_id);
  const abertas = medicoes.filter((m) => m.situacao === 'Em aberto'), pagas = medicoes.filter((m) => m.situacao === 'Paga');

  const filtro = h('select', { title: 'Mostrar' }, [['', 'Todos os serviços/atividades'], ['A medir', 'A medir'], ['Aguardando pagamento', 'Aguardando pagamento'], ['Paga', 'Pagas']]
    .map(([v, t]) => h('option', { value: v }, t)));
  const areaDemandas = h('div');
  const mostrarDemandas = () => limpar(areaDemandas, tabela([
    { rotulo: 'Data', f: (d) => fmtData(d.data), ord: (d) => d.data + d.hora_inicio },
    { rotulo: 'Início', f: (d) => hora(d.hora_inicio) }, { rotulo: 'Término', f: (d) => hora(d.hora_fim) },
    { rotulo: 'Horas', f: (d) => fmtHoras(d.minutos), ord: (d) => d.minutos },
    { rotulo: 'Base de cálculo', k: 'base' },
    { rotulo: 'Descrição', k: 'descricao', classe: 'texto' },
    { rotulo: 'Valor/h', f: (d) => fmtReais(d.valor_hora), classe: 'num' },
    { rotulo: 'Custos', f: (d) => d.valor_custos ? h('span', { title: d.custos.map((c) => `${c.tipo}: ${fmtReais(c.valor)}`).join('\n') }, fmtReais(d.valor_custos)) : '', classe: 'num', ord: (d) => Number(d.valor_custos) },
    { rotulo: 'Total', f: (d) => fmtReais(d.valor_total), classe: 'num', ord: (d) => Number(d.valor_total) },
    { rotulo: 'Medição', f: (d) => d.medicao_numero ? `nº ${d.medicao_numero}` : '—', ord: (d) => d.medicao_numero },
    { rotulo: 'Situação', f: (d) => etiqueta(d.situacao), k: 'situacao' },
  ], demandas.filter((d) => !filtro.value || d.situacao === filtro.value),
  { aoClicar: (d) => editarDemanda(d, os, recarregar), vazio: filtro.value ? 'Nenhum serviço/atividade nesta situação.' : 'Nenhum serviço/atividade lançado.' }));
  filtro.addEventListener('change', mostrarDemandas);
  mostrarDemandas();

  const acoesMedicao = (m) => h('span', { class: 'acoes-linha' },
    h('button', { class: 'btn pequeno', title: 'Abrir o PDF da medição', onclick: () => abrirPdfMedicao(m.id) }, 'PDF'),
    podeMedir && m.situacao === 'Em aberto' ? [
      h('button', { class: 'btn pequeno primario', onclick: () => darBaixa(m, recarregar) }, 'Dar baixa'),
      h('button', { class: 'btn pequeno', onclick: async () => {
        if (!(await confirmar(`Cancelar a medição nº ${m.numero}? Os ${m.qtd_demandas} serviços/atividades dela voltam para "A medir" e a parcela dela sai do Financeiro.`))) return;
        await q(sb.rpc('cancelar_medicao', { p_id: m.id })); aviso('Medição cancelada.'); recarregar();
      } }, 'Cancelar')] : null,
    podeMedir && m.situacao === 'Paga' ? h('button', { class: 'btn pequeno', onclick: async () => {
      if (!(await confirmar(`Desfazer a baixa da medição nº ${m.numero}? Ela e os serviços/atividades dela voltam a aguardar pagamento.`))) return;
      await q(sb.rpc('baixar_medicao', { p_id: m.id, p_paga: false })); aviso('Baixa desfeita.'); recarregar();
    } }, 'Desfazer baixa') : null);

  return h('div', { class: 'medicoes' },
    h('h2', { class: 'titulo-bloco' }, 'Medições'),
    h('p', { class: 'ajuda' }, 'Para OS pagas por medição: lance cada serviço/atividade (horas × valor de referência da base de cálculo + outros custos). Depois gere a medição de um período; ela fica em aberto até a baixa do pagamento.'),
    h('div', { class: 'cartoes' },
      cartao('A medir', fmtReais(soma(aMedir, (d) => d.valor_total)), `${aMedir.length} serviço(s)/atividade(s) · ${fmtHoras(soma(aMedir, (d) => d.minutos))}`, aMedir.length ? 'amarelo' : ''),
      cartao('Aguardando pagamento', fmtReais(soma(abertas, (m) => m.valor_total)), `${abertas.length} medição(ões)`, abertas.length ? 'laranja' : ''),
      cartao('Pago', fmtReais(soma(pagas, (m) => m.valor_total)), `${pagas.length} medição(ões)`, 'verde')),
    secao('Serviços | Atividades',
      botao('Incluir Serviço | Atividade', () => editarDemanda(null, os, recarregar), 'primario'),
      h('div', { class: 'filtros' }, filtro),
      areaDemandas),
    secao('Medições geradas',
      podeMedir ? botao('Gerar medição', () => aMedir.length ? gerarMedicao(os, aMedir, recarregar) : aviso('Não há serviços/atividades a medir.', 'erro'), 'primario') : null,
      tabela([
        { rotulo: 'Nº', k: 'numero' },
        { rotulo: 'Período', f: (m) => `${fmtData(m.periodo_inicio)} a ${fmtData(m.periodo_fim)}`, ord: (m) => m.periodo_inicio },
        { rotulo: 'Serviços | Atividades', k: 'qtd_demandas' },
        { rotulo: 'Horas', f: (m) => fmtHoras(m.minutos), ord: (m) => m.minutos },
        { rotulo: 'Valor', f: (m) => fmtReais(m.valor_total), classe: 'num', ord: (m) => Number(m.valor_total) },
        { rotulo: 'Pagamento previsto', f: (m) => fmtData(m.data_pagamento_prevista), ord: (m) => m.data_pagamento_prevista },
        { rotulo: 'Pago em', f: (m) => fmtData(m.data_pagamento), ord: (m) => m.data_pagamento },
        { rotulo: 'Situação', f: (m) => [etiqueta(m.situacao),
          m.situacao === 'Em aberto' && m.data_pagamento_prevista && m.data_pagamento_prevista < hoje() ? [' ', etiqueta('Atrasada')] : null], k: 'situacao' },
        { rotulo: '', f: acoesMedicao },
      ], medicoes, { vazio: 'Nenhuma medição gerada.' })));
}

// ------------------------------------------------------------------ PDF padronizado da medição
export async function abrirPdfMedicao(id) {
  const janela = window.open('', '_blank');
  if (!janela) { aviso('O navegador bloqueou a nova aba. Permita pop-ups para este site e tente de novo.', 'erro'); return; }
  janela.document.write('<p style="font-family:sans-serif;padding:2rem">Preparando a medição…</p>');
  const m = await q(sb.from('v_medicao').select('*').eq('id', id).single());
  const [os, demandas] = await Promise.all([
    q(sb.from('v_os').select('numero,titulo,cliente_nome,responsavel_nome').eq('id', m.os_id).single()),
    q(sb.from('v_demanda').select('*').eq('medicao_id', id).order('data').order('hora_inicio')),
  ]);
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const porBase = {};
  demandas.forEach((d) => {
    const k = `${d.base}|${d.valor_hora}`;
    porBase[k] = porBase[k] || { base: d.base, valor_hora: d.valor_hora, minutos: 0, valor: 0 };
    porBase[k].minutos += d.minutos; porBase[k].valor += Number(d.valor_horas);
  });
  const custos = demandas.flatMap((d) => d.custos.map((c) => ({ ...c, data: d.data })));
  const logo = new URL('img/logo-triunfo-verde.png', location.href).href;
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<title>Medição nº ${m.numero} — OS ${esc(os.numero)}</title>
<style>
  @page { size: A4; margin: 14mm 12mm; }
  * { box-sizing: border-box; }
  body { font-family: "Segoe UI", Arial, sans-serif; color: #1d2724; font-size: 10.5pt; margin: 0; padding: 18px; }
  .topo { display: flex; justify-content: space-between; align-items: center; border-bottom: 3px solid #1f6f5c; padding-bottom: 8px; margin-bottom: 14px; }
  .topo img { height: 46px; }
  .topo .doc { text-align: right; }
  .topo .doc h1 { margin: 0; font-size: 16pt; color: #1f6f5c; }
  .topo .doc div { color: #5f6d68; font-size: 9.5pt; }
  .dados { display: grid; grid-template-columns: max-content 1fr max-content 1fr; gap: 3px 14px; margin-bottom: 14px; }
  .dados dt { color: #5f6d68; } .dados dd { margin: 0; font-weight: 600; }
  h2 { font-size: 11pt; color: #1f6f5c; margin: 16px 0 6px; border-bottom: 1px solid #dde3e0; padding-bottom: 3px; }
  table { width: 100%; border-collapse: collapse; }
  th { background: #e3f1ec; text-align: left; font-size: 9pt; padding: 5px 6px; }
  td { border-bottom: 1px solid #dde3e0; padding: 5px 6px; vertical-align: top; font-size: 9.5pt; }
  tr { break-inside: avoid; }
  .num { text-align: right; white-space: nowrap; } .nw { white-space: nowrap; }
  tfoot td { font-weight: 700; border-top: 2px solid #1f6f5c; border-bottom: 0; }
  .total { margin-top: 16px; margin-left: auto; width: 400px; border: 2px solid #1f6f5c; border-radius: 6px; padding: 8px 12px; }
  .total div { display: flex; justify-content: space-between; padding: 2px 0; }
  .total .grande { font-size: 13pt; font-weight: 700; color: #1f6f5c; border-top: 1px solid #dde3e0; margin-top: 4px; padding-top: 6px; }
  .obs { margin-top: 14px; white-space: pre-wrap; }
  .situacao { display: inline-block; padding: 1px 8px; border-radius: 10px; font-size: 9pt; font-weight: 600; }
  .situacao.paga { background: #dff3e6; color: #1b6b3a; } .situacao.aberta { background: #fff3d6; color: #8a5a00; }
  .rodape { margin-top: 24px; color: #5f6d68; font-size: 8.5pt; text-align: center; }
  .barra { position: sticky; top: 0; background: #fff; padding: 6px 0 10px; text-align: right; }
  .barra button { font: inherit; padding: 6px 14px; border-radius: 6px; border: 1px solid #1f6f5c; background: #1f6f5c; color: #fff; cursor: pointer; }
  @media print { .barra { display: none; } body { padding: 0; } }
</style></head><body>
<div class="barra"><button onclick="print()">Imprimir / salvar PDF</button></div>
<div class="topo"><img src="${logo}" alt="Triunfo Engenharia Ambiental">
  <div class="doc"><h1>Medição nº ${m.numero}</h1><div>OS ${esc(os.numero)}</div></div></div>
<dl class="dados">
  <dt>Cliente</dt><dd>${esc(os.cliente_nome)}</dd><dt>Período</dt><dd>${fmtData(m.periodo_inicio)} a ${fmtData(m.periodo_fim)}</dd>
  <dt>Serviço</dt><dd>${esc(os.titulo)}</dd><dt>Data de pagamento</dt><dd>${fmtData(m.data_pagamento_prevista)}</dd>
  <dt>Responsável</dt><dd>${esc(os.responsavel_nome)}</dd><dt>Situação</dt><dd>${m.situacao === 'Paga'
    ? `<span class="situacao paga">Paga em ${fmtData(m.data_pagamento)}</span>` : '<span class="situacao aberta">Pagamento em aberto</span>'}</dd>
</dl>
<h2>Serviços | Atividades</h2>
<table><thead><tr><th>Data</th><th>Início</th><th>Término</th><th class="num">Horas</th><th>Base de cálculo</th><th>Descrição</th><th class="num">Valor/h</th><th class="num">Valor</th></tr></thead>
<tbody>${demandas.map((d) => `<tr><td class="nw">${fmtData(d.data)}</td><td>${hora(d.hora_inicio)}</td><td>${hora(d.hora_fim)}</td><td class="num">${fmtHoras(d.minutos)}</td>
  <td>${esc(d.base)}</td><td>${esc(d.descricao)}</td><td class="num">${fmtReais(d.valor_hora)}</td><td class="num">${fmtReais(d.valor_horas)}</td></tr>`).join('')}</tbody>
<tfoot><tr><td colspan="3">Total de horas</td><td class="num">${fmtHoras(soma(demandas, (d) => d.minutos))}</td><td colspan="3"></td><td class="num">${fmtReais(m.valor_horas)}</td></tr></tfoot></table>
${custos.length ? `<h2>Outros custos</h2>
<table><thead><tr><th>Data</th><th>Tipo</th><th>Descrição</th><th class="num">Valor</th></tr></thead>
<tbody>${custos.map((c) => `<tr><td class="nw">${fmtData(c.data)}</td><td>${esc(c.tipo)}</td><td>${esc(c.descricao)}</td><td class="num">${fmtReais(c.valor)}</td></tr>`).join('')}</tbody>
<tfoot><tr><td colspan="3">Total de custos</td><td class="num">${fmtReais(m.valor_custos)}</td></tr></tfoot></table>` : ''}
<div class="total">
  ${Object.values(porBase).map((b) => `<div><span>${esc(b.base)}: ${fmtHoras(b.minutos)} × ${fmtReais(b.valor_hora)}</span><span>${fmtReais(b.valor)}</span></div>`).join('')}
  <div><span>Outros custos</span><span>${fmtReais(m.valor_custos)}</span></div>
  <div class="grande"><span>Total da medição</span><span>${fmtReais(m.valor_total)}</span></div>
</div>
${m.observacao ? `<div class="obs"><strong>Observação:</strong> ${esc(m.observacao)}</div>` : ''}
<div class="rodape">Triunfo Engenharia Ambiental · Medição nº ${m.numero} da OS ${esc(os.numero)} · emitida em ${new Date().toLocaleDateString('pt-BR')}</div>
<script>window.addEventListener('load', () => setTimeout(() => print(), 300));<\/script>
</body></html>`;
  janela.document.open(); janela.document.write(html); janela.document.close();
}

// ------------------------------------------------------------------ Cadastros: valores de referência
export async function secaoValoresReferencia(recarregar) {
  const bs = await bases();
  const pode = eFinanceiro();
  const editarValor = (v, base) => {
    let fechar;
    const form = formulario([
      { k: 'valor_hora', rotulo: 'Valor por hora (R$)', tipo: 'dinheiro', obrig: true },
      { k: 'vigente_desde', rotulo: 'Vale a partir de', tipo: 'data', obrig: true, padrao: hoje(),
        ajuda: 'Serviços/atividades com data a partir deste dia usam este valor. As anteriores continuam com o valor antigo.' },
      { k: 'observacao', rotulo: 'Observação', largura: 2 },
    ], v || {}, { aoSalvar: async (x) => {
      if (v) await q(sb.from('valor_referencia').update(x).eq('id', v.id));
      else await q(sb.from('valor_referencia').insert({ ...x, base_id: base.id }));
      aviso('Valor salvo. Serviços/atividades já medidos não mudam.'); fechar(); recarregar();
    }, aoExcluir: v ? async () => {
      if (!(await confirmar('Excluir este valor de referência?'))) return;
      await q(sb.from('valor_referencia').delete().eq('id', v.id)); aviso('Excluído.'); fechar(); recarregar();
    } : null });
    fechar = abrirJanela(`${v ? 'Alterar' : 'Novo'} valor — ${base.descricao}`, form);
  };
  const editarBase = (b) => {
    let fechar;
    const form = formulario([{ k: 'descricao', rotulo: 'Base de cálculo', obrig: true, largura: 2 }, { k: 'ativo', rotulo: 'Ativa', tipo: 'marcar', padrao: true }],
      b || {}, { aoSalvar: async (x) => {
        if (b) await q(sb.from('base_calculo').update(x).eq('id', b.id)); else await q(sb.from('base_calculo').insert(x));
        aviso('Salvo.'); fechar(); recarregar();
      } });
    fechar = abrirJanela(b ? 'Alterar base de cálculo' : 'Nova base de cálculo', form);
  };
  return h('details', { class: 'secao recolhivel', open: true },
    h('summary', {}, 'Valores de referência das medições ', h('span', { class: 'contador' }, bs.length)),
    h('p', { class: 'ajuda' }, 'Valor por hora de cada base de cálculo. Quando o valor mudar, inclua um valor novo com a data a partir da qual ele vale: os serviços/atividades anteriores continuam calculados pelo valor antigo, e as medições já geradas não mudam.'),
    pode ? h('div', { class: 'acoes esquerda' }, botao('Incluir base de cálculo', () => editarBase(null))) : null,
    bs.map((b) => h('div', { class: 'categoria-linha' },
      h('div', { class: 'secao-topo' },
        h('strong', {}, pode ? h('a', { href: '#', onclick: (e) => { e.preventDefault(); editarBase(b); } }, b.descricao) : b.descricao, b.ativo ? '' : [' ', etiqueta('Inativo')]),
        pode ? h('button', { class: 'btn pequeno', onclick: () => editarValor(null, b) }, '+ novo valor') : null),
      tabela([
        { rotulo: 'Vale a partir de', f: (v) => fmtData(v.vigente_desde), ord: (v) => v.vigente_desde },
        { rotulo: 'Valor por hora', f: (v) => fmtReais(v.valor_hora), classe: 'num' },
        { rotulo: 'Situação', f: (v) => v === b.valores.find((x) => x.vigente_desde <= hoje()) ? etiqueta('Vigente') : (v.vigente_desde > hoje() ? etiqueta('Futuro') : h('span', { class: 'txt-cinza' }, 'anterior')) },
        { rotulo: 'Observação', k: 'observacao', classe: 'texto' },
      ], b.valores, { aoClicar: pode ? (v) => editarValor(v, b) : null, vazio: 'Nenhum valor cadastrado: sem ele não dá para lançar serviços/atividades desta base.' }))));
}
