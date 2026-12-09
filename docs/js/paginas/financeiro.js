import { sb, st, h, limpar, q, aviso, tabela, etiqueta, fmtData, fmtReais, editarRegistro, opcoesLista, cartao, botao, enterAvancaCampo,
  secao, abrirJanela, formulario, hoje, chaveOS, eFinanceiro } from '../base.js';
import { secaoMedicoes } from './medicoes.js';
import { esc, novaAbaDocumento, escreverDocumento } from '../impressao.js';

export const SIT_PARCELA = ['Em aberto', 'Nota fiscal emitida', 'Pendência', 'Pago', 'Cancelada'];
const BANCOS = ['Santander', 'Bradesco', 'Itaú', 'Banco do Brasil', 'Caixa', 'Inter', 'Nubank'];
const TIPOS_CUSTO = ['Terceiros', 'Deslocamento', 'Taxa de órgão', 'Material', 'Laboratório', 'Outro'];

export function editarParcela(registro, osId, depois) {
  editarRegistro({ titulo: 'parcela', tabela: 'parcela', registro, extras: registro?.id ? {} : { os_id: osId }, depois,
    antesDeSalvar: (d) => { if (d.situacao === 'Pago' && !d.data_pagamento) d.data_pagamento = hoje(); if (registro?.revisar_migracao) d.revisar_migracao = null; return d; },
    campos: [
      { k: 'numero', rotulo: 'Parcela nº', tipo: 'numero' },
      { k: 'total_parcelas', rotulo: 'de (total)', tipo: 'numero' },
      { k: 'referencia', rotulo: 'Referência', largura: 2, ajuda: 'Ex.: 50% no aceite da proposta' },
      { k: 'valor', rotulo: 'Valor (R$)', tipo: 'dinheiro', obrig: true },
      { k: 'situacao', rotulo: 'Situação', tipo: 'opcoes', opcoes: SIT_PARCELA, obrig: true, numerico: false, padrao: 'Em aberto' },
      { k: 'data_prevista', rotulo: 'Data prevista / vencimento', tipo: 'data' },
      { k: 'periodo_previsto_id', rotulo: 'Ou período previsto', tipo: 'opcoes', opcoes: () => opcoesLista('periodo') },
      { k: 'data_pagamento', rotulo: 'Data do pagamento', tipo: 'data' },
      { k: 'nota_fiscal', rotulo: 'Nota fiscal' },
      { k: 'banco', rotulo: 'Banco', sugestoes: BANCOS },
      { k: 'observacao', rotulo: 'Observação', tipo: 'area', linhas: 2 },
    ] });
}

async function marcarPago(p, depois) {
  let fechar;
  const form = formulario([
    { k: 'data_pagamento', rotulo: 'Data do pagamento', tipo: 'data', obrig: true, padrao: hoje() },
    { k: 'banco', rotulo: 'Banco', sugestoes: BANCOS },
    { k: 'nota_fiscal', rotulo: 'Nota fiscal' },
  ], p, { rotuloSalvar: 'Confirmar pagamento', aoSalvar: async (d) => {
    await q(sb.from('parcela').update({ ...d, situacao: 'Pago' }).eq('id', p.id));
    aviso('Pagamento registrado.'); fechar(); depois();
  } });
  enterAvancaCampo(form);
  fechar = abrirJanela(`Registrar pagamento — ${fmtReais(p.valor)}`, form);
}

// ------------------------------------------------------------------ incluir parcelas: valor fixo, variável (%) ou manual
const TIPOS_PAGAMENTO = [
  ['fixo', 'Valor fixo', 'O valor total é dividido igualmente pela quantidade de parcelas.'],
  ['variavel', 'Variável (%)', 'Você define quantos % do valor total cada parcela representa.'],
  ['manual', 'Manual', 'Inclui uma parcela por vez, digitando o valor (como era antes).'],
];
const fmtPct = (v) => Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + '%';
const numeroBR = (v) => Number(String(v ?? '').replace(',', '.'));
// mesma data n meses depois (31/01 + 1 mês = 28 ou 29/02)
function maisMeses(data, n) {
  if (!data) return '';
  const [a, m, d] = data.split('-').map(Number);
  const ultimo = new Date(a, m + n, 0).getDate();
  return new Date(a, m - 1 + n, Math.min(d, ultimo)).toLocaleDateString('sv-SE');
}

// Acerta o "de N" (total de parcelas) de todas as parcelas numeradas da OS
async function acertarTotalParcelas(osId) {
  const ls = await q(sb.from('parcela').select('numero').eq('os_id', osId).not('numero', 'is', null));
  const total = Math.max(0, ...ls.map((p) => p.numero));
  if (total) await q(sb.from('parcela').update({ total_parcelas: total }).eq('os_id', osId).not('numero', 'is', null));
}

async function incluirParcelas(os, parcelas, depois) {
  // parcelas de medição não têm número e não entram aqui
  const numeradas = parcelas.filter((p) => p.numero != null);
  const abertas = numeradas.filter((p) => p.situacao === 'Em aberto');
  const { data: prop } = await sb.from('proposta').select('numero,valor').eq('os_id', os.id).not('valor', 'is', null)
    .order('id', { ascending: false }).limit(1);
  const proposta = prop?.[0];

  let tipo = 'fixo', pcts = [], datas = [], fechar;
  const radios = h('div', { class: 'tipos-pagamento' }, TIPOS_PAGAMENTO.map(([v, t, d]) =>
    h('label', { class: 'tipo-pagamento' }, h('input', { type: 'radio', name: 'tipo_pagamento', value: v, checked: v === tipo,
      onchange: () => { tipo = v; pcts = []; desenhar(); } }), h('span', {}, h('b', {}, t), h('small', {}, d)))));

  const inTotal = h('input', { type: 'number', step: '0.01', min: '0', value: proposta?.valor ?? '' });
  const inQtd = h('input', { type: 'number', step: '1', min: '1', max: '120', value: '' });
  const inData = h('input', { type: 'date' });
  const substituir = h('input', { type: 'checkbox', checked: abertas.length > 0 });
  const previa = h('div', {});
  const msg = h('div', {});
  const btnGerar = h('button', { type: 'button', class: 'btn primario', onclick: () => gerar() }, 'Gerar parcelas');

  const campos = h('div', {},
    h('div', { class: 'grade-form' },
      h('label', { class: 'campo' }, h('span', {}, 'Valor total do contrato (R$) *'), inTotal,
        h('small', {}, proposta ? `Veio da proposta ${proposta.numero}. Confira.` : 'Se já houver parcelas pagas, informe só o valor que falta parcelar.')),
      h('label', { class: 'campo' }, h('span', {}, 'Quantidade de parcelas *'), inQtd),
      h('label', { class: 'campo' }, h('span', {}, 'Vencimento da 1ª parcela'), inData,
        h('small', {}, 'As demais vencem no mesmo dia dos meses seguintes. Dá para mudar cada data na tabela abaixo.')),
      abertas.length ? h('label', { class: 'campo marcar-campo' }, h('span', {}, 'Parcelas já cadastradas'),
        h('label', { class: 'marcar' }, substituir, ` Substituir as ${abertas.length} parcela(s) em aberto`),
        h('small', {}, 'Parcelas pagas, com nota fiscal emitida ou de medição nunca são apagadas.')) : null),
    previa, msg,
    h('div', { class: 'acoes' }, btnGerar));

  const manual = h('div', {},
    h('p', {}, 'O número da parcela e o total ("1 de 3") já vêm preenchidos. É só informar o valor e a data.'),
    h('div', { class: 'acoes' }, h('button', { type: 'button', class: 'btn primario', onclick: () => {
      const prox = Math.max(0, ...numeradas.map((p) => p.numero)) + 1;
      fechar();
      editarParcela({ numero: prox, total_parcelas: prox, situacao: 'Em aberto' }, os.id,
        async () => { await acertarTotalParcelas(os.id); depois(); });
    } }, 'Continuar')));

  const area = h('div', {});
  [inTotal, inQtd].forEach((el) => el.addEventListener('input', () => desenhar()));
  substituir.addEventListener('change', () => desenhar());
  inData.addEventListener('change', () => { datas = []; desenhar(); });

  // calcula valores (em centavos) para a prévia
  function calcular() {
    const totalC = Math.round(numeroBR(inTotal.value) * 100);
    const n = Math.floor(Number(inQtd.value));
    if (!(totalC > 0) || !(n >= 1) || n > 120) return null;
    if (pcts.length !== n) {   // ponto de partida: divisão igual
      const base = Math.floor(10000 / n) / 100;
      pcts = Array.from({ length: n }, (_, i) => (i < n - 1 ? base : Math.round((100 - base * (n - 1)) * 100) / 100));
    }
    if (datas.length !== n) datas = Array.from({ length: n }, (_, i) => maisMeses(inData.value, i));
    let centavos;
    if (tipo === 'fixo') {
      const base = Math.floor(totalC / n);
      centavos = Array.from({ length: n }, (_, i) => (i < n - 1 ? base : totalC - base * (n - 1)));
    } else {
      centavos = pcts.map((p) => Math.round(totalC * (Number(p) || 0) / 100));
      if (Math.abs(somaPct() - 100) < 0.001) centavos[n - 1] = totalC - centavos.slice(0, -1).reduce((a, b) => a + b, 0);
    }
    return { totalC, n, centavos };
  }
  const somaPct = () => Math.round(pcts.reduce((a, b) => a + (Number(b) || 0), 0) * 100) / 100;
  const inicio = () => {
    const ficam = substituir.checked ? numeradas.filter((p) => p.situacao !== 'Em aberto') : numeradas;
    return Math.max(0, ...ficam.map((p) => p.numero)) + 1;
  };

  function desenhar() {
    if (tipo === 'manual') { limpar(area, manual); return; }
    if (!campos.parentNode) limpar(area, campos);
    const c = calcular();
    limpar(msg); btnGerar.disabled = !c;
    if (!c) { limpar(previa, h('p', { class: 'ajuda' }, 'Informe o valor total e a quantidade de parcelas para ver a prévia.')); return; }
    const ini = inicio(), totalFinal = ini - 1 + c.n;
    const linhas = c.centavos.map((v, i) => h('tr', {},
      h('td', {}, `${ini + i}/${totalFinal}`),
      h('td', { class: 'num' }, tipo === 'variavel'
        ? h('input', { type: 'number', step: '0.01', min: '0', max: '100', value: pcts[i], style: 'max-width:6.5rem',
          onchange: (e) => { pcts[i] = numeroBR(e.target.value) || 0; desenhar(); } })
        : fmtPct(v / c.totalC * 100)),
      h('td', { class: 'num' }, fmtReais(v / 100)),
      h('td', {}, h('input', { type: 'date', value: datas[i] || '', onchange: (e) => { datas[i] = e.target.value; } }))));
    const soma = c.centavos.reduce((a, b) => a + b, 0);
    limpar(previa, h('h3', {}, 'Prévia'),
      h('div', { class: 'tabela-rolagem' }, h('table', { class: 'tabela tabela-edicao' },
        h('thead', {}, h('tr', {}, h('th', {}, 'Parcela'), h('th', { class: 'num' }, '% do total'), h('th', { class: 'num' }, 'Valor'), h('th', {}, 'Vencimento'))),
        h('tbody', {}, linhas),
        h('tfoot', {}, h('tr', {}, h('th', {}, 'Total'), h('th', { class: 'num' }, tipo === 'variavel' ? fmtPct(somaPct()) : '100%'),
          h('th', { class: 'num' }, fmtReais(soma / 100)), h('th', {}))))));
    if (tipo === 'variavel' && Math.abs(somaPct() - 100) >= 0.001) {
      btnGerar.disabled = true;
      limpar(msg, h('div', { class: 'alerta erro' }, `A soma dos percentuais está em ${fmtPct(somaPct())}. Ela precisa dar 100%.`));
    } else if (tipo === 'fixo' && c.centavos[0] !== c.centavos[c.n - 1]) {
      limpar(msg, h('p', { class: 'ajuda' }, 'A diferença de centavos da divisão fica na última parcela.'));
    }
  }

  async function gerar() {
    const c = calcular();
    if (!c) return;
    btnGerar.disabled = true;
    try {
      if (substituir.checked && abertas.length) await q(sb.from('parcela').delete().in('id', abertas.map((p) => p.id)));
      const ini = inicio();
      await q(sb.from('parcela').insert(c.centavos.map((v, i) => ({
        os_id: os.id, numero: ini + i, total_parcelas: ini - 1 + c.n, valor: v / 100, situacao: 'Em aberto',
        data_prevista: datas[i] || null,
        referencia: tipo === 'fixo' ? 'Valor fixo' : `${fmtPct(pcts[i])} do valor total`,
      }))));
      await acertarTotalParcelas(os.id);
      aviso(`${c.n} parcela(s) incluída(s).`);
      fechar(); depois();
    } catch { btnGerar.disabled = false; }
  }

  desenhar();
  fechar = abrirJanela('Incluir parcelas', h('div', {},
    h('p', { class: 'rotulo-tipo' }, 'Tipo de pagamento'), radios, area), { largo: true });
}

// Ordem das parcelas na OS: primeiro as pagas (pela data de pagamento), depois as em aberto
// (pela data de previsão) e por último as canceladas. Sem data vai para o fim do grupo.
function ordenarParcelas(parcelas) {
  const grupo = (p) => (p.situacao === 'Pago' ? 0 : p.situacao === 'Cancelada' ? 2 : 1);
  const data = (p) => (p.situacao === 'Pago' ? p.data_pagamento : p.data_prevista) || '9999-12-31';
  return [...parcelas].sort((a, b) => grupo(a) - grupo(b) || data(a).localeCompare(data(b))
    || (a.numero ?? 1e9) - (b.numero ?? 1e9) || a.id - b.id);
}

// ------------------------------------------------------------------ impressão no layout padrão (o mesmo da medição)
const CLASSE_SIT = { 'Pago': 'paga', 'Paga': 'paga', 'Em aberto': 'aberta', 'Nota fiscal emitida': 'roxo', 'Pendência': 'laranja', 'Cancelada': 'cinza', 'Atrasada': 'atrasada', 'Previsto': 'aberta' };
const sitDoc = (t) => t ? `<span class="situacao ${CLASSE_SIT[t] || 'cinza'}">${esc(t)}</span>` : '';
const numParcela = (p) => p.numero ? `${p.numero}/${p.total_parcelas || '?'}` : '—';
const tabelaDoc = (cols, linhas, vazio, rodape) => !linhas.length ? `<p class="vazio">${vazio}</p>` :
  `<table><thead><tr>${cols.map(([r, , c]) => `<th${c ? ` class="${c}"` : ''}>${r}</th>`).join('')}</tr></thead>
<tbody>${linhas.map((l) => `<tr>${cols.map(([, f, c]) => `<td${c ? ` class="${c}"` : ''}>${f(l) ?? ''}</td>`).join('')}</tr>`).join('')}</tbody>${rodape || ''}</table>`;

function escolherImpressaoFinanceiro(os, dados) {
  const fechar = abrirJanela('Imprimir financeiro da OS', h('div', {},
    h('p', {}, 'Escolha o que vai no documento:'),
    h('div', { class: 'acoes' },
      h('button', { class: 'btn', onclick: () => { fechar(); imprimirFinanceiroOS(os, dados, false); } }, 'Para o cliente (parcelas e ajustes)'),
      h('button', { class: 'btn primario', onclick: () => { fechar(); imprimirFinanceiroOS(os, dados, true); } }, 'Completo (com custos e resultado)'))));
}

async function imprimirFinanceiroOS(os, { resumo: r, parcelas, ajustes, custos }, interno) {
  const janela = novaAbaDocumento(aviso);
  if (!janela) return;
  const medicoes = await q(sb.from('v_medicao').select('*').eq('os_id', os.id).order('numero'));
  const ativas = parcelas.filter((p) => p.situacao !== 'Cancelada');
  const somaP = (ls) => ls.reduce((s, p) => s + Number(p.valor || 0), 0);
  const corpo = `<dl class="dados">
  <dt>Cliente</dt><dd>${esc(os.cliente_nome)}</dd><dt>Proposta</dt><dd>${esc(os.proposta)}</dd>
  <dt>Serviço</dt><dd>${esc(os.titulo)}</dd><dt>Data do aceite</dt><dd>${fmtData(os.data_aceite)}</dd>
  <dt>Responsável</dt><dd>${esc(os.responsavel_nome)}</dd><dt>Situação financeira</dt><dd>${esc(os.sit_comercial)}</dd>
</dl>
<h2>Parcelas</h2>
${tabelaDoc([
    ['Parcela', numParcela, 'nw'], ['Referência', (p) => esc(p.referencia)], ['Valor', (p) => fmtReais(p.valor), 'num'],
    ['Previsão', (p) => fmtData(p.data_prevista) || esc(p.periodo_previsto), 'nw'], ['Pagamento', (p) => fmtData(p.data_pagamento), 'nw'],
    ['NF', (p) => esc(p.nota_fiscal)],
    ['Situação', (p) => sitDoc(p.situacao) + (p.alerta === 'Atrasada' ? ' ' + sitDoc('Atrasada') : '')],
  ], ordenarParcelas(parcelas), 'Nenhuma parcela cadastrada.',
  `<tfoot><tr><td colspan="2">Total (sem canceladas)</td><td class="num">${fmtReais(somaP(ativas))}</td><td colspan="4"></td></tr></tfoot>`)}
${ajustes.length ? `<h2>Ajustes comerciais</h2>
${tabelaDoc([['Data', (a) => fmtData(a.data), 'nw'], ['Tipo', (a) => esc(a.tipo)], ['Valor', (a) => fmtReais(a.valor), 'num'],
    ['Motivo', (a) => esc(a.motivo)], ['Aprovado por', (a) => esc(a.aprovado_por)]], ajustes, '')}` : ''}
${medicoes.length ? `<h2>Medições</h2>
${tabelaDoc([['Nº', (m) => m.numero], ['Período', (m) => `${fmtData(m.periodo_inicio)} a ${fmtData(m.periodo_fim)}`, 'nw'],
    ['Valor', (m) => fmtReais(m.valor_total), 'num'], ['Pagamento', (m) => fmtData(m.data_pagamento || m.data_pagamento_prevista), 'nw'],
    ['Situação', (m) => sitDoc(m.situacao === 'Paga' ? 'Paga' : 'Em aberto')]], medicoes, '')}` : ''}
${interno ? `<h2>Custos</h2>
${tabelaDoc([['Data', (c) => fmtData(c.data), 'nw'], ['Tipo', (c) => esc(c.tipo)], ['Fornecedor', (c) => esc(c.fornecedor_nome)],
    ['Serviço executado', (c) => esc(c.tipo_servico)], ['Descrição', (c) => esc(c.descricao)], ['Valor', (c) => fmtReais(c.valor), 'num'],
    ['Situação', (c) => sitDoc(c.situacao)]], custos, 'Nenhum custo registrado.',
  custos.length ? `<tfoot><tr><td colspan="5">Total de custos</td><td class="num">${fmtReais(r.custos || 0)}</td><td></td></tr></tfoot>` : '')}` : ''}
<div class="total">
  <div><span>Parcelas</span><span>${fmtReais(r.valor_parcelas || 0)}</span></div>
  <div><span>Ajustes</span><span>${fmtReais(r.ajustes || 0)}</span></div>
  <div class="grande"><span>Valor final</span><span>${fmtReais(r.valor_final || 0)}</span></div>
  <div><span>Recebido</span><span>${fmtReais(r.recebido || 0)}</span></div>
  <div><span>A receber</span><span>${fmtReais(r.a_receber || 0)}</span></div>
  ${interno ? `<div><span>Custos</span><span>${fmtReais(r.custos || 0)}</span></div>
  <div class="grande"><span>Resultado previsto</span><span>${fmtReais(r.resultado_previsto || 0)}</span></div>` : ''}
</div>`;
  escreverDocumento(janela, { titulo: 'Financeiro da OS', subtitulo: `OS ${os.numero || ''}`, corpo,
    rodape: `Financeiro da OS ${os.numero || ''}${interno ? ' · uso interno' : ''}`, titulo_aba: `Financeiro — OS ${os.numero || ''}` });
}

function imprimirContasReceber(ls, { titulo, explicacao, pagas }) {
  const janela = novaAbaDocumento(aviso);
  if (!janela) return;
  const porMes = {};
  ls.forEach((p) => {
    const d = p.data_pagamento || p.data_prevista;   // agrupa pelo mês do pagamento; sem pagamento, pela previsão
    const k = d ? d.slice(0, 7) : (p.periodo_previsto || 'Sem previsão');
    porMes[k] = (porMes[k] || 0) + Number(p.valor);
  });
  const nomeMes = (k) => /^\d{4}-\d{2}$/.test(k) ? new Date(k + '-15').toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }) : k;
  const total = ls.reduce((s, p) => s + Number(p.valor), 0);
  const corpo = `${explicacao ? `<p>${esc(explicacao)}</p>` : ''}
${tabelaDoc([
    ['OS', (p) => esc(p.os_numero || '#' + p.os_id), 'nw'], ['Cliente', (p) => esc(p.cliente_curto)], ['Parcela', numParcela, 'nw'],
    ['Referência', (p) => esc(p.referencia)], ['Valor', (p) => fmtReais(p.valor), 'num'],
    ['Previsão', (p) => fmtData(p.data_prevista) || esc(p.periodo_previsto), 'nw'], ['Pagamento', (p) => fmtData(p.data_pagamento), 'nw'],
    ['Situação', (p) => sitDoc(p.situacao) + (p.alerta === 'Atrasada' ? ' ' + sitDoc('Atrasada') : '')],
  ], ls, 'Nenhuma parcela com estes filtros.',
  `<tfoot><tr><td colspan="4">Total (${ls.length} parcelas)</td><td class="num">${fmtReais(total)}</td><td colspan="3"></td></tr></tfoot>`)}
<div class="total">
  ${Object.entries(porMes).sort().map(([k, v]) => `<div><span>${esc(nomeMes(k))}</span><span>${fmtReais(v)}</span></div>`).join('')}
  <div class="grande"><span>${pagas ? 'Total recebido' : 'Total'}</span><span>${fmtReais(total)}</span></div>
</div>`;
  escreverDocumento(janela, { titulo: 'Contas a receber', subtitulo: titulo, corpo, rodape: `Contas a receber · ${titulo}` });
}

function imprimirValoresOS(ls, titulo, explicacao) {
  const janela = novaAbaDocumento(aviso);
  if (!janela) return;
  const vals = ls.map((o) => o.valor_contrato ?? o.valor_proposta).filter((v) => v != null);
  const corpo = `${explicacao ? `<p>${esc(explicacao)}</p>` : ''}
${tabelaDoc([
    ['OS', (o) => esc(o.numero || '#' + o.id), 'nw'], ['Cliente', (o) => esc(o.cliente_curto)], ['Título', (o) => esc(o.titulo)],
    ['Categoria', (o) => esc([o.categoria, o.subcategoria].filter(Boolean).join(' › '))], ['Aceite', (o) => fmtData(o.data_aceite), 'nw'],
    ['Proposta', (o) => esc(o.proposta), 'nw'],
    ['Valor da proposta', (o) => (o.valor_proposta != null ? fmtReais(o.valor_proposta) : ''), 'num'],
    ['Valor do contrato', (o) => (o.valor_contrato != null ? fmtReais(o.valor_contrato) : ''), 'num'],
  ], ls, 'Nenhuma OS com valor nestes filtros.')}
${vals.length ? `<div class="total">
  <div><span>Menor valor</span><span>${fmtReais(Math.min(...vals))}</span></div>
  <div><span>Maior valor</span><span>${fmtReais(Math.max(...vals))}</span></div>
  <div class="grande"><span>Valor médio (${vals.length} OS)</span><span>${fmtReais(vals.reduce((a, v) => a + v, 0) / vals.length)}</span></div>
</div>` : ''}`;
  escreverDocumento(janela, { titulo: 'Valores por OS', subtitulo: titulo, corpo, rodape: `Valores por OS · ${titulo}` });
}

// ------------------------------------------------------------------ aba Financeiro dentro da OS
export async function abaFinanceiro(el, ctx) {
  const { os } = ctx;
  const recarregar = () => abaFinanceiro(el, ctx);
  const medicoes = await secaoMedicoes(os, eFinanceiro() || ctx.podeEditar, recarregar);
  // técnico: só as medições (parcelas, ajustes e custos são do financeiro/coordenação)
  if (!eFinanceiro()) { limpar(el, medicoes); return; }
  const [resumo, parcelas, ajustes, custos] = await Promise.all([
    q(sb.from('v_os_financeiro').select('*').eq('os_id', os.id).maybeSingle()),
    q(sb.from('v_parcela').select('*').eq('os_id', os.id).order('numero', { nullsFirst: false }).order('id')),
    q(sb.from('ajuste_comercial').select('*').eq('os_id', os.id).order('data')),
    q(sb.from('v_custo').select('*').eq('os_id', os.id).order('data', { nullsFirst: false })),
  ]);
  const r = resumo || {};
  const tudoPago = parcelas.length > 0 && parcelas.every((p) => ['Pago', 'Cancelada'].includes(p.situacao));

  const editarAjuste = (a) => editarRegistro({ titulo: 'ajuste comercial', tabela: 'ajuste_comercial', registro: a, extras: a ? {} : { os_id: os.id }, depois: recarregar,
    campos: [
      { k: 'tipo', rotulo: 'Tipo', tipo: 'opcoes', opcoes: ['Desconto', 'Acréscimo', 'Cancelamento de parcela', 'Renegociação', 'Outro'], obrig: true, numerico: false },
      { k: 'valor', rotulo: 'Valor (R$)', tipo: 'dinheiro', obrig: true, ajuda: 'Desconto: valor negativo (ex.: -500). Acréscimo: positivo.' },
      { k: 'data', rotulo: 'Data', tipo: 'data', obrig: true, padrao: hoje() },
      { k: 'aprovado_por', rotulo: 'Aprovado por' },
      { k: 'motivo', rotulo: 'Motivo / tratativa', tipo: 'area', obrig: true },
    ] });
  const editarCusto = (c) => {
    const form = editarRegistro({ titulo: 'custo', tabela: 'custo', registro: c, extras: c ? {} : { os_id: os.id }, depois: recarregar,
      antesDeSalvar: (d) => {
        if (d.fornecedor_id) d.fornecedor = null;   // o nome vem do cadastro de fornecedores
        return d;
      },
      campos: [
        { k: 'tipo', rotulo: 'Tipo de custo', sugestoes: TIPOS_CUSTO, obrig: true },
        { k: 'valor', rotulo: 'Valor (R$)', tipo: 'dinheiro', obrig: true },
        { k: 'fornecedor_id', rotulo: 'Fornecedor', tipo: 'opcoes', largura: 2,
          opcoes: () => (st.listas.fornecedor || []).filter((f) => f.ativo !== false || f.id === c?.fornecedor_id)
            .map((f) => [f.id, f.nome_fantasia ? `${f.nome_fantasia} (${f.nome})` : f.nome]),
          ajuda: c?.fornecedor && !c?.fornecedor_id ? `Escrito antes: "${c.fornecedor}". Escolha o fornecedor cadastrado.` : 'Não está na lista? Cadastre em Fornecedores.' },
        { k: 'tipo_servico_id', rotulo: 'Tipo de serviço executado', tipo: 'opcoes', opcoes: () => opcoesLista('tipo_servico_fornecedor'), largura: 2 },
        { k: 'descricao', rotulo: 'Descrição', largura: 2 },
        { k: 'data', rotulo: 'Data', tipo: 'data' },
        { k: 'situacao', rotulo: 'Situação', tipo: 'opcoes', opcoes: ['Previsto', 'Pago'], obrig: true, numerico: false, padrao: 'Previsto' },
      ] });
    // tipos de serviço: primeiro os do fornecedor escolhido
    const fc = form.ctrls.fornecedor_id, tc = form.ctrls.tipo_servico_id;
    const filtrarTipos = () => {
      const f = (st.listas.fornecedor || []).find((x) => String(x.id) === fc.value);
      const dele = new Set((f?.tipos_servico_ids || []).map(String));
      const atual = tc.value;
      const todos = opcoesLista('tipo_servico_fornecedor');
      const prim = todos.filter(([id]) => dele.has(String(id))), resto = todos.filter(([id]) => !dele.has(String(id)));
      limpar(tc, h('option', { value: '' }, '—'),
        prim.length ? h('optgroup', { label: 'Serviços deste fornecedor' }, prim.map(([v, t]) => h('option', { value: v }, t))) : null,
        h('optgroup', { label: prim.length ? 'Outros' : 'Tipos de serviço' }, resto.map(([v, t]) => h('option', { value: v }, t))));
      tc.value = atual;
      if (!tc.value && prim.length === 1) tc.value = prim[0][0];
    };
    fc.addEventListener('change', filtrarTipos);
    filtrarTipos();
  };

  limpar(el,
    h('div', { class: 'secao-topo' }, h('span'), botao('🖨 Imprimir financeiro', () => escolherImpressaoFinanceiro(os, { resumo: r, parcelas, ajustes, custos }))),
    h('div', { class: 'cartoes' },
      cartao('Parcelas', fmtReais(r.valor_parcelas || 0), `${r.qtd_parcelas || 0} parcelas`),
      cartao('Ajustes', fmtReais(r.ajustes || 0), 'descontos e acréscimos'),
      cartao('Valor final', fmtReais(r.valor_final || 0)),
      cartao('Recebido', fmtReais(r.recebido || 0), null, 'verde'),
      cartao('A receber', fmtReais(r.a_receber || 0), `${r.qtd_abertas || 0} parcelas abertas`, r.a_receber ? 'amarelo' : ''),
      cartao('Custos', fmtReais(r.custos || 0)),
      cartao('Resultado previsto', fmtReais(r.resultado_previsto || 0), 'valor final − custos', (r.resultado_previsto || 0) < 0 ? 'vermelho' : 'azul')),
    tudoPago && !['Encerrado', 'Cancelado'].includes(os.sit_comercial) ? h('div', { class: 'alerta verde' },
      'Todas as parcelas estão pagas. ', h('button', { class: 'btn pequeno', onclick: async () => {
        await q(sb.from('os').update({ sit_comercial: 'Encerrado' }).eq('id', os.id));
        aviso('Parte comercial encerrada.'); ctx.recarregar();
      } }, 'Encerrar a parte comercial')) : null,
    secao('Parcelas', botao('Incluir parcelas', () => incluirParcelas(os, parcelas, recarregar), 'primario'),
      tabela([
        { rotulo: 'Parcela', f: (p) => p.numero ? `${p.numero}/${p.total_parcelas || '?'}` : '—' },
        { rotulo: 'Referência', k: 'referencia', classe: 'texto' },
        { rotulo: 'Valor', f: (p) => fmtReais(p.valor), classe: 'num' },
        { rotulo: 'Previsão', f: (p) => fmtData(p.data_prevista) || p.periodo_previsto || '' },
        { rotulo: 'Pagamento', f: (p) => fmtData(p.data_pagamento) },
        { rotulo: 'NF', k: 'nota_fiscal' },
        { rotulo: 'Situação', f: (p) => [etiqueta(p.situacao), p.revisar_migracao ? h('span', { class: 'etq roxo', title: p.revisar_migracao }, 'conferir') : null] },
        { rotulo: '', f: (p) => !['Pago', 'Cancelada'].includes(p.situacao) ? h('button', { class: 'btn pequeno', onclick: (e) => { e.stopPropagation(); marcarPago(p, recarregar); } }, 'Pago') : '' },
      ], ordenarParcelas(parcelas), { aoClicar: (p) => editarParcela(p, os.id, recarregar), vazio: 'Nenhuma parcela cadastrada.' })),
    secao('Ajustes comerciais', botao('Incluir ajuste', () => editarAjuste(null), 'primario'),
      h('p', { class: 'ajuda' }, 'Registre descontos e mudanças negociadas com o cliente, com o motivo, para explicar o valor final do contrato.'),
      tabela([
        { rotulo: 'Data', f: (a) => fmtData(a.data) }, { rotulo: 'Tipo', k: 'tipo' },
        { rotulo: 'Valor', f: (a) => fmtReais(a.valor), classe: 'num' }, { rotulo: 'Motivo', k: 'motivo', classe: 'texto' },
        { rotulo: 'Aprovado por', k: 'aprovado_por' },
      ], ajustes, { aoClicar: editarAjuste, vazio: 'Nenhum ajuste registrado.' })),
    secao('Custos', botao('Incluir custo', () => editarCusto(null), 'primario'),
      tabela([
        { rotulo: 'Data', f: (c) => fmtData(c.data), ord: (c) => c.data }, { rotulo: 'Tipo', k: 'tipo' },
        { rotulo: 'Fornecedor', ord: (c) => c.fornecedor_nome, f: (c) => c.fornecedor_id
          ? h('a', { href: `#/fornecedores/${c.fornecedor_id}`, onclick: (e) => e.stopPropagation() }, c.fornecedor_nome) : (c.fornecedor_nome || '') },
        { rotulo: 'Serviço executado', k: 'tipo_servico' },
        { rotulo: 'Descrição', k: 'descricao', classe: 'texto' }, { rotulo: 'Valor', f: (c) => fmtReais(c.valor), classe: 'num', ord: (c) => Number(c.valor) },
        { rotulo: 'Situação', f: (c) => etiqueta(c.situacao) },
      ], custos, { aoClicar: editarCusto, vazio: 'Nenhum custo registrado.' })),
    medicoes);
}

// ------------------------------------------------------------------ períodos rápidos
const iso = (d) => d.toLocaleDateString('sv-SE');
const somarDias = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return iso(d); };
export const PERIODOS = [
  ['', 'Qualquer data'],
  ['mes', 'Mês vigente'],
  ['proximo_mes', 'Próximo mês'],
  ['60', 'Próximos 60 dias'],
  ['90', 'Próximos 90 dias'],
  ['semestre', 'Próximo semestre'],
  ['personalizado', 'Período escolhido (de / até)'],
];
export function datasDoPeriodo(chave) {
  const d = new Date(), a = d.getFullYear(), m = d.getMonth();
  switch (chave) {
    case 'mes': return [iso(new Date(a, m, 1)), iso(new Date(a, m + 1, 0))];
    case 'proximo_mes': return [iso(new Date(a, m + 1, 1)), iso(new Date(a, m + 2, 0))];
    case '60': return [hoje(), somarDias(60)];
    case '90': return [hoje(), somarDias(90)];
    case 'semestre': return m < 6 ? [iso(new Date(a, 6, 1)), iso(new Date(a, 11, 31))] : [iso(new Date(a + 1, 0, 1)), iso(new Date(a + 1, 5, 30))];
    default: return ['', ''];
  }
}

// ------------------------------------------------------------------ tela Financeiro (contas a receber)
export async function paginaFinanceiro(el) {
  const filtro = h('select', {}, h('option', { value: 'abertas' }, 'Parcelas em aberto'), h('option', { value: 'atrasadas' }, 'Só com previsão vencida'),
    h('option', { value: 'pagas' }, 'Pagas'), h('option', { value: 'todas' }, 'Todas (abertas e pagas)'), h('option', { value: 'conferir' }, 'A conferir (importação)'),
    h('option', { value: 'valores' }, 'Valores por OS (comparar)'));
  const cat = h('select', { title: 'Categoria da OS' }, h('option', { value: '' }, 'Todas as categorias'), opcoesLista('os_categoria', 'descricao', false).map(([v, t]) => h('option', { value: v }, t)));
  const subcat = h('select', { title: 'Subcategoria da OS' }, h('option', { value: '' }, 'Todas as subcategorias'));
  cat.addEventListener('change', () => {
    limpar(subcat, h('option', { value: '' }, 'Todas as subcategorias'),
      (st.listas.os_subcategoria || []).filter((x) => String(x.categoria_id) === cat.value).map((x) => h('option', { value: x.id }, x.descricao)));
  });
  // categoria de cada OS (a parcela não tem categoria: vem da OS)
  const listaOS = await q(sb.from('v_os').select('id,numero,titulo,cliente_curto,categoria_id,subcategoria_id,categoria,subcategoria,data_aceite,sit_contrato'));
  const osPorId = new Map(listaOS.map((o) => [o.id, o]));
  const daCategoria = (osId) => {
    if (!cat.value) return true;
    const o = osPorId.get(osId);
    return !!o && String(o.categoria_id) === cat.value && (!subcat.value || String(o.subcategoria_id) === subcat.value);
  };
  const nomeCategoria = () => [cat.value ? cat.options[cat.selectedIndex].text : '', subcat.value ? subcat.options[subcat.selectedIndex].text : ''].filter(Boolean).join(' › ');
  const periodo = h('select', { title: 'Período' }, PERIODOS.map(([v, t]) => h('option', { value: v }, t)));
  const de = h('input', { type: 'date', title: 'De' }), ate = h('input', { type: 'date', title: 'Até' });
  const busca = h('input', { type: 'search', placeholder: 'Buscar por OS ou cliente' });
  const explica = h('p', { class: 'ajuda' });
  const area = h('div');
  let linhas = [];

  // em aberto: filtra pela data prevista; pagas: pela data do pagamento; todas: pela data do pagamento ou, se não pagou, a prevista
  const campoData = () => (filtro.value === 'pagas' ? 'data_pagamento' : 'data_prevista');

  // cada mudança de filtro dispara uma consulta; se uma consulta antiga (ex.: sem datas, mais lenta)
  // terminar depois da nova, a resposta dela é descartada para não mostrar dados fora do filtro
  let consulta = 0;
  async function carregar() {
    const minha = ++consulta;
    if (filtro.value === 'valores') return carregarValores(minha);
    let c = sb.from('v_parcela').select('*');
    if (filtro.value === 'pagas') c = c.eq('situacao', 'Pago').order('data_pagamento', { ascending: false });
    else if (filtro.value === 'conferir') c = c.not('revisar_migracao', 'is', null).order('os_id');
    else if (filtro.value === 'atrasadas') c = c.eq('alerta', 'Atrasada').order('data_prevista');
    else if (filtro.value === 'todas') c = c.neq('situacao', 'Cancelada').order('data_prevista', { nullsFirst: false });
    else c = c.neq('alerta', 'Encerrada').order('data_prevista', { nullsFirst: false });
    if (filtro.value !== 'todas') {
      if (de.value) c = c.gte(campoData(), de.value);
      if (ate.value) c = c.lte(campoData(), ate.value);
    }
    const resultado = await q(c);
    if (minha !== consulta) return;
    linhas = resultado;
    if (filtro.value === 'todas' && (de.value || ate.value)) {
      linhas = linhas.filter((p) => {
        const d = p.situacao === 'Pago' ? (p.data_pagamento || p.data_prevista) : p.data_prevista;
        return d && (!de.value || d >= de.value) && (!ate.value || d <= ate.value);
      });
    }
    const quais = { abertas: 'parcelas em aberto', atrasadas: 'parcelas com previsão vencida', pagas: 'parcelas pagas', todas: 'parcelas', conferir: 'parcelas a conferir' }[filtro.value];
    limpar(explica, de.value || ate.value
      ? `Mostrando ${quais} com ${filtro.value === 'pagas' ? 'pagamento' : filtro.value === 'todas' ? 'pagamento (ou previsão, se não pagas)' : 'previsão'} `
        + (de.value && ate.value ? `de ${fmtData(de.value)} a ${fmtData(ate.value)}.` : de.value ? `a partir de ${fmtData(de.value)}.` : `até ${fmtData(ate.value)}.`)
        + ' Parcelas sem data (só com período previsto) não entram no filtro de datas.'
      : '');
    mostrar();
  }
  let visiveis = [];
  function mostrar() {
    const b = busca.value.trim().toLowerCase();
    const ls = visiveis = linhas.filter((p) => daCategoria(p.os_id) && (!b || [p.os_numero, p.cliente_curto, p.os_titulo].some((x) => x && x.toLowerCase().includes(b))));
    const total = ls.reduce((s, p) => s + Number(p.valor), 0);
    const pagas = filtro.value === 'pagas';
    const porMes = {};
    ls.forEach((p) => {
      const d = p.data_pagamento || p.data_prevista;   // agrupa pelo mês do pagamento; sem pagamento, pela previsão
      const k = d ? d.slice(0, 7) : (p.periodo_previsto || 'Sem previsão');
      porMes[k] = (porMes[k] || 0) + Number(p.valor);
    });
    limpar(area,
      h('div', { class: 'cartoes' }, cartao(pagas ? 'Recebido' : 'Total', fmtReais(total), `${ls.length} parcelas`, pagas ? 'verde' : 'amarelo'),
        Object.entries(porMes).sort().slice(0, 6).map(([k, v]) => cartao(/^\d{4}-\d{2}$/.test(k) ? new Date(k + '-15').toLocaleDateString('pt-BR', { month: 'short', year: 'numeric' }) : k, fmtReais(v), pagas ? 'recebido' : 'previsto'))),
      tabela([
        { rotulo: 'OS', ord: (p) => chaveOS(p.os_numero), f: (p) => h('a', { href: `#/os/${p.os_id}/financeiro`, onclick: (e) => e.stopPropagation() }, p.os_numero || '#' + p.os_id) },
        { rotulo: 'Cliente', k: 'cliente_curto' },
        { rotulo: 'Parcela', f: (p) => p.numero ? `${p.numero}/${p.total_parcelas || '?'}` : '' },
        { rotulo: 'Referência', k: 'referencia', classe: 'texto' },
        { rotulo: 'Valor', f: (p) => fmtReais(p.valor), classe: 'num', ord: (p) => Number(p.valor) },
        { rotulo: 'Previsão', f: (p) => fmtData(p.data_prevista) || p.periodo_previsto || '', ord: (p) => p.data_prevista },
        { rotulo: 'Pagamento', f: (p) => fmtData(p.data_pagamento), ord: (p) => p.data_pagamento },
        { rotulo: 'Situação', f: (p) => [etiqueta(p.situacao), p.alerta === 'Atrasada' ? etiqueta('Atrasada') : null, p.revisar_migracao ? h('span', { class: 'etq roxo', title: p.revisar_migracao }, 'conferir') : null] },
        { rotulo: '', f: (p) => !['Pago', 'Cancelada'].includes(p.situacao) ? h('button', { class: 'btn pequeno', onclick: (e) => { e.stopPropagation(); marcarPago(p, carregar); } }, 'Pago') : '' },
      ], ls, { aoClicar: (p) => editarParcela(p, p.os_id, carregar), vazio: 'Nenhuma parcela com estes filtros.' }));
  }

  // ---------------- Valores por OS: uma linha por OS, para comparar valores de OS da mesma categoria
  let valores = [];
  async function carregarValores(minha) {
    const [fin, props] = await Promise.all([
      q(sb.from('v_os_financeiro').select('os_id,valor_final,recebido')),
      q(sb.from('proposta').select('os_id,numero,valor').not('os_id', 'is', null).order('id')),
    ]);
    if (minha !== consulta) return;
    const finPorOS = new Map(fin.map((x) => [x.os_id, x]));
    const propPorOS = new Map();
    props.forEach((p) => { if (p.valor != null || !propPorOS.has(p.os_id)) propPorOS.set(p.os_id, p); });   // a mais recente com valor
    valores = listaOS.map((o) => {
      const f = finPorOS.get(o.id), p = propPorOS.get(o.id);
      return { ...o, proposta: p?.numero || '', valor_proposta: p?.valor != null ? Number(p.valor) : null,
        valor_contrato: f && Number(f.valor_final) ? Number(f.valor_final) : null, recebido: f ? Number(f.recebido) : null };
    }).filter((o) => o.valor_proposta != null || o.valor_contrato != null);
    limpar(explica, 'Uma linha por OS, com o valor da proposta e o valor do contrato (soma das parcelas não canceladas + ajustes). '
      + 'Escolha a categoria para comparar os valores praticados na mesma área.'
      + (de.value || ate.value ? ' O período (de / até) filtra pela data de aceite da OS.' : ''));
    mostrarValores();
  }
  function mostrarValores() {
    const b = busca.value.trim().toLowerCase();
    const ls = visiveis = valores.filter((o) => daCategoria(o.id) &&
      (!de.value || (o.data_aceite && o.data_aceite >= de.value)) && (!ate.value || (o.data_aceite && o.data_aceite <= ate.value)) &&
      (!b || [o.numero, o.cliente_curto, o.titulo, o.proposta].some((x) => x && String(x).toLowerCase().includes(b))));
    const vals = ls.map((o) => o.valor_contrato ?? o.valor_proposta).filter((v) => v != null);
    const soma = vals.reduce((a, v) => a + v, 0);
    limpar(area,
      h('div', { class: 'cartoes' },
        cartao('OS com valor', String(ls.length), nomeCategoria() || 'todas as categorias', 'azul'),
        vals.length ? [cartao('Valor médio', fmtReais(soma / vals.length), 'contrato (ou proposta)', 'amarelo'),
          cartao('Menor valor', fmtReais(Math.min(...vals))), cartao('Maior valor', fmtReais(Math.max(...vals)))] : null),
      tabela([
        { rotulo: 'OS', ord: (o) => chaveOS(o.numero), f: (o) => h('a', { href: `#/os/${o.id}/financeiro`, onclick: (e) => e.stopPropagation() }, o.numero || '#' + o.id) },
        { rotulo: 'Cliente', k: 'cliente_curto' },
        { rotulo: 'Título', k: 'titulo', classe: 'texto' },
        { rotulo: 'Categoria', classe: 'col-categoria', ord: (o) => [o.categoria, o.subcategoria].join(' '), f: (o) => o.categoria ? [o.categoria, o.subcategoria ? h('small', { class: 'bloco' }, o.subcategoria) : null] : '' },
        { rotulo: 'Aceite', f: (o) => fmtData(o.data_aceite), ord: (o) => o.data_aceite },
        { rotulo: 'Proposta', k: 'proposta' },
        { rotulo: 'Valor da proposta', f: (o) => o.valor_proposta != null ? fmtReais(o.valor_proposta) : '', classe: 'num', ord: (o) => o.valor_proposta },
        { rotulo: 'Valor do contrato', f: (o) => o.valor_contrato != null ? fmtReais(o.valor_contrato) : '', classe: 'num', ord: (o) => o.valor_contrato },
        { rotulo: 'Recebido', f: (o) => o.recebido ? fmtReais(o.recebido) : '', classe: 'num', ord: (o) => o.recebido },
      ], ls, { aoClicar: (o) => { location.hash = `#/os/${o.id}/financeiro`; }, vazio: 'Nenhuma OS com valor nestes filtros.',
        ordem: { col: 7, dir: -1 } }));
  }
  const atualizar = () => (filtro.value === 'valores' ? mostrarValores() : mostrar());
  [cat, subcat].forEach((x) => x.addEventListener('change', atualizar));

  periodo.addEventListener('change', () => {
    if (periodo.value !== 'personalizado') [de.value, ate.value] = datasDoPeriodo(periodo.value);
    else de.focus();
    carregar();
  });
  [de, ate].forEach((x) => x.addEventListener('change', () => { periodo.value = de.value || ate.value ? 'personalizado' : ''; carregar(); }));
  filtro.addEventListener('change', carregar);
  busca.addEventListener('input', atualizar);
  const limparFiltros = botao('Limpar filtros', () => { filtro.value = 'abertas'; periodo.value = ''; de.value = ''; ate.value = ''; busca.value = '';
    cat.value = ''; cat.dispatchEvent(new Event('change')); carregar(); });
  const imprimir = botao('🖨 Imprimir lista', () => {
    if (filtro.value === 'valores') return imprimirValoresOS(visiveis, nomeCategoria() || 'Todas as categorias', explica.textContent);
    const quais = filtro.options[filtro.selectedIndex].text + (cat.value ? ' · ' + nomeCategoria() : '');
    const per = periodo.value && periodo.value !== 'personalizado' ? ' · ' + periodo.options[periodo.selectedIndex].text : '';
    imprimirContasReceber(visiveis, { titulo: quais + per, explicacao: [explica.textContent, busca.value.trim() ? `Busca: "${busca.value.trim()}".` : ''].filter(Boolean).join(' '),
      pagas: filtro.value === 'pagas' });
  });
  limpar(el, h('div', { class: 'titulo-pagina' }, h('h1', {}, 'Financeiro — contas a receber'), imprimir),
    h('div', { class: 'filtros' }, filtro, cat, subcat, periodo, h('span', { class: 'periodo' }, h('span', {}, 'De'), de, h('span', {}, 'até'), ate), busca, limparFiltros),
    explica, area);
  await carregar();
}
