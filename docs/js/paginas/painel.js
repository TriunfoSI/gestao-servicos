import { sb, st, h, limpar, q, tabela, etiqueta, fmtData, fmtReais, fmtDataHora, perfil, cartao, chaveOS, eGestor, eFinanceiro } from '../base.js';
import { abrirTarefa, etiquetaTarefa, retornoParaMim, arvoreTarefas, classeAlerta } from './tarefas.js';

// Situação automática da OS (calculada no banco pela visão v_os_situacao):
//   Pendência (vermelho)       -> algo técnico vencido (prazo, cronograma, verificação, tarefa, ART)
//   Pendência Comercial (laranja) -> só parcela de pagamento vencida
//   Prazos a vencer (amarelo)  -> algo vence em até 10 dias
//   Em conformidade (verde)    -> nada vencido nem vencendo em 10 dias
//   Paralisado (cinza)         -> contrato paralisado (fica no fim da lista)
// OS encerrada com ART ainda não baixada aparece como Pendência.
// OS cancelada não aparece (nem os prazos, parcelas e tarefas dela).
const SITUACOES = [
  ['Pendência', 'vermelho'],
  ['Pendência Comercial', 'laranja'],
  ['Prazos a vencer', 'amarelo'],
  ['Em conformidade', 'verde'],
  ['Paralisado', 'cinza'],
];
const COR_SITUACAO = Object.fromEntries(SITUACOES);
const ORDEM_SITUACAO = Object.fromEntries(SITUACOES.map(([s], i) => [s, i]));
const etqSituacao = (s) => h('span', { class: `etq ${COR_SITUACAO[s] || 'cinza'}` }, s);

// lista curta dos itens que explicam a situação (vencidos primeiro)
function motivos(o) {
  const itens = [...(o.itens || [])].sort((a, b) => (a.estado === b.estado ? 0 : a.estado === 'Vencido' ? -1 : 1));
  const aviso = o.situacao === 'Paralisado' ? h('div', { class: 'txt-cinza' }, 'Contrato paralisado.') : null;
  if (!itens.length) return aviso || h('span', { class: 'txt-cinza' }, 'Nenhuma data vencida ou vencendo em 10 dias');
  const mostrar = itens.slice(0, 3);
  return h('div', { class: 'motivos' }, aviso,
    mostrar.map((i) => h('div', {},
      h('span', { class: i.estado === 'Vencido' ? 'txt-vermelho' : 'txt-amarelo' }, fmtData(i.data)), ' · ',
      h('b', {}, i.origem), ': ', i.descricao || '')),
    itens.length > mostrar.length ? h('div', { class: 'txt-cinza' }, `+ ${itens.length - mostrar.length} outros`) : null);
}

// Tabela das OS com linhas retráteis: clicar na linha mostra/esconde "O que vence"
function tabelaOs(oss, soMeu, vazio) {
  if (!oss.length) return h('p', { class: 'vazio' }, vazio);
  const ncol = soMeu ? 3 : 4;
  const corpo = h('tbody');
  for (const o of oss) {
    const detalhe = h('tr', { class: 'detalhe-os', hidden: true },
      h('td', { colSpan: ncol }, h('div', { class: 'rotulo-detalhe' }, 'O que vence'), motivos(o),
        h('a', { href: `#/os/${o.os_id}`, class: 'abrir-os' }, 'Abrir a OS →')));
    const seta = h('span', { class: 'seta-retratil' }, '▸');
    const alternar = () => { detalhe.hidden = !detalhe.hidden; seta.textContent = detalhe.hidden ? '▸' : '▾'; };
    corpo.append(h('tr', { tabIndex: 0, title: 'Clique para ver o que vence', onclick: alternar,
      onkeydown: (e) => { if (e.key === 'Enter') alternar(); } },
      h('td', { 'data-rotulo': 'OS', class: 'nowrap' }, seta, ' ', o.os_numero || '—'),
      h('td', { 'data-rotulo': 'Cliente', class: 'texto' }, h('div', { class: 'resumo-3' }, o.cliente_curto || '')),
      soMeu ? null : h('td', { 'data-rotulo': 'Resp.' }, o.responsavel_iniciais || ''),
      h('td', { 'data-rotulo': 'Situação' }, etqSituacao(o.situacao))), detalhe);
  }
  return h('div', { class: 'tabela-rolagem' }, h('table', { class: 'tabela clicavel tabela-os' },
    h('thead', {}, h('tr', {}, h('th', {}, 'OS'), h('th', {}, 'Cliente'), soMeu ? null : h('th', { class: 'col-resp' }, 'Resp.'), h('th', { class: 'col-sit' }, 'Situação'))),
    corpo));
}

// Tabela das tarefas com linhas retráteis: só Tarefa e Situação; clicar mostra OS, prioridade e prazo
function tabelaTarefas(tarefas, soMeu, recarregar) {
  if (!tarefas.length) return h('p', { class: 'vazio' }, 'Nenhuma tarefa aberta ou concluída nos últimos 15 dias.');
  const corpo = h('tbody');
  const item = (rotulo, valor) => h('div', { class: 'item-detalhe' }, h('span', { class: 'rotulo-detalhe' }, rotulo), valor);
  // subtarefas ficam dentro da tarefa de origem: aparecem quando ela é aberta
  const arv = arvoreTarefas(tarefas);
  const linhasDe = (t, nivel) => {
    const detalhe = h('tr', { class: 'detalhe-os', hidden: true },
      h('td', { colSpan: 2 },
        h('div', { class: 'itens-detalhe' },
          item('OS', t.os_id ? h('a', { href: `#/os/${t.os_id}/tarefas` }, t.os_numero || '—') : 'sem OS'),
          item('Cliente', t.cliente_curto || '—'),
          item('Prioridade', etiqueta(t.prioridade) || '—'),
          item('Prazo', t.prazo ? fmtData(t.prazo) : '—'),
          item('Atendida em', t.data_atendimento ? fmtData(t.data_atendimento) : '—'),
          soMeu ? null : item('Resp.', t.responsavel_iniciais || '—')),
        h('a', { href: '#/', class: 'abrir-os', onclick: (e) => { e.preventDefault(); abrirTarefa(t.id, recarregar); } }, 'Abrir a tarefa →')));
    const seta = h('span', { class: 'seta-retratil' }, '▸');
    const subs = arv.filhos(t);
    const subLinhas = subs.flatMap((s) => linhasDe(s, nivel + 1));
    subLinhas.forEach((x) => { x.hidden = true; });
    const qtd = subs.length ? h('small', { class: 'vinculo' }, `${subs.length} subtarefa${subs.length > 1 ? 's' : ''} · clique para ver`) : null;
    const texto = h('div', { class: 'resumo-3', title: t.descricao || '' }, t.descricao || '');
    // aberta: mostra o texto inteiro da tarefa e as subtarefas (fechar a tarefa fecha também as subtarefas abertas)
    const alternar = () => {
      const abrir = detalhe.hidden;
      detalhe.hidden = !abrir; seta.textContent = abrir ? '▾' : '▸'; texto.classList.toggle('resumo-3', !abrir);
      subLinhas.forEach((x) => { if (x.dataset.nivel === String(nivel + 1) && !x.classList.contains('detalhe-os')) x.hidden = !abrir; else if (!abrir) x.hidden = true; });
      if (!abrir) subLinhas.forEach((x) => x.fecharSub?.());
    };
    const linha = h('tr', { class: [t.situacao === 'Concluída' ? 'concluida' : retornoParaMim(t) ? 'retorno' : classeAlerta(t), nivel ? 'linha-filha' : null].filter(Boolean).join(' ') || null,
      tabIndex: 0, title: 'Clique para ver OS, cliente e prioridade', onclick: alternar, 'data-nivel': nivel,
      onkeydown: (e) => { if (e.key === 'Enter') alternar(); } },
      h('td', { 'data-rotulo': 'Tarefa', class: 'texto' }, h('div', { class: 'com-seta', style: nivel ? `padding-left: ${nivel * 1.2}rem` : null }, seta, h('div', {}, texto, qtd))),
      h('td', { 'data-rotulo': 'Situação' }, etiquetaTarefa(t)));
    linha.fecharSub = () => { detalhe.hidden = true; seta.textContent = '▸'; texto.classList.add('resumo-3'); };
    detalhe.dataset.nivel = nivel;
    return [linha, detalhe, ...subLinhas];
  };
  for (const t of arv.raiz) corpo.append(...linhasDe(t, 0));
  return h('div', { class: 'tabela-rolagem' }, h('table', { class: 'tabela clicavel tabela-os tabela-tarefas' },
    h('thead', {}, h('tr', {}, h('th', {}, 'Tarefa'), h('th', { class: 'col-sit' }, 'Situação'))),
    corpo));
}

// Tipos de prazo considerados do financeiro (o perfil Financeiro vê só estes no Início)
export const TIPOS_PRAZO_FINANCEIRO = ['Pagamento', 'Nota fiscal', 'Vencimento de contrato'];

export async function paginaPainel(el) {
  const meuId = st.eu.id;
  const soMeu = perfil() === 'tecnico';
  // Financeiro: OS só com Pendência Comercial, prazos do financeiro (parcelas e
  // prazos de tipo financeiro) e só as tarefas atribuídas a ele
  const fin = perfil() === 'financeiro';

  let osQ = sb.from('v_os_situacao').select('*');
  if (soMeu) osQ = osQ.eq('responsavel_id', meuId);
  let prazosQ = sb.from('v_prazo').select('*').order('data_termino', { nullsFirst: false });
  if (soMeu) prazosQ = prazosQ.eq('responsavel_id', meuId);
  if (fin) prazosQ = prazosQ.in('tipo', TIPOS_PRAZO_FINANCEIRO);
  // parcelas não pagas vencidas ou com previsão nos próximos 30 dias (só para o Financeiro)
  const em30dias = new Date(Date.now() + 30 * 864e5).toLocaleDateString('sv-SE');
  const parcelasQ = fin ? sb.from('v_parcela').select('*').not('situacao', 'in', '("Pago","Cancelada")')
    .lte('data_prevista', em30dias).order('data_prevista') : null;
  // tarefas abertas + concluídas nos últimos 15 dias (para a reunião semanal)
  const ha15dias = new Date(Date.now() - 15 * 864e5).toLocaleDateString('sv-SE');
  let tarefasQ = sb.from('v_tarefa').select('*').neq('situacao', 'Cancelada')
    .or(`situacao.neq.Concluída,data_atendimento.gte.${ha15dias}`)
    .order('prioridade_ordem').order('prazo', { nullsFirst: false });
  if (soMeu || fin) tarefasQ = tarefasQ.eq('responsavel_id', meuId);
  // pedidos de apoio técnico que eu fiz e já foram respondidos ("Retorno recebido")
  const retornosQ = sb.from('v_tarefa').select('*').eq('solicitante_id', meuId).eq('situacao', 'Respondida').order('respondido_em');

  const canceladasQ = sb.from('os').select('id').eq('sit_contrato', 'Cancelado');
  // pedidos de proposta novos (formulário público): aviso para a coordenação
  const novasPropostas = eGestor() ? (await sb.from('v_proposta').select('id,numero,titulo,contratante_nome,data_solicitacao,prazo_envio,situacao_prazo')
    .eq('situacao', 'Solicitada').order('prazo_envio')).data || [] : [];
  // propostas enviadas cuja validade vence nos próximos 7 dias
  const validadeVencendo = eFinanceiro() ? (await sb.from('v_proposta').select('id,numero,titulo,contratante_nome,validade_ate')
    .eq('situacao_validade', 'Vence em breve').order('validade_ate')).data || [] : [];

  const [todasOs, prazosTodos, tarefasResp, parcelasTodas, canceladas, retornos] = await Promise.all(
    [q(osQ), q(prazosQ), q(tarefasQ), parcelasQ ? q(parcelasQ) : [], q(canceladasQ), q(retornosQ)]);
  // os retornos vão para o topo do quadro de tarefas (sem repetir)
  const idsRetorno = new Set(retornos.map((t) => t.id));
  const tarefasTodas = [...retornos, ...tarefasResp.filter((t) => !idsRetorno.has(t.id))];
  const idsCanceladas = new Set(canceladas.map((o) => o.id));
  const semCanceladas = (lista) => lista.filter((x) => !idsCanceladas.has(x.os_id));
  const prazosBase = semCanceladas(prazosTodos);
  const todasTarefas = semCanceladas(tarefasTodas);
  const parcelas = semCanceladas(parcelasTodas);
  // Financeiro: toda OS com parcela vencida, mesmo que também tenha pendência técnica
  const oss = fin ? todasOs.filter((o) => (o.itens || []).some((i) => i.origem === 'Parcela' && i.estado === 'Vencido'))
    .map((o) => ({ ...o, situacao: 'Pendência Comercial', itens: o.itens.filter((i) => i.origem === 'Parcela') })) : todasOs;
  // parcela vira uma linha no quadro Prazos (mesmo formato de v_prazo)
  const hojeTxt = new Date().toLocaleDateString('sv-SE');
  const prazos = [...prazosBase, ...parcelas.map((pa) => ({
    data_termino: pa.data_prevista, os_id: pa.os_id, os_numero: pa.os_numero, cliente_curto: pa.cliente_curto, aba: 'financeiro',
    descricao: [`Parcela ${pa.numero ?? ''}${pa.total_parcelas ? '/' + pa.total_parcelas : ''}`, fmtReais(pa.valor)].filter(Boolean).join(' · '),
    situacao: pa.data_prevista < hojeTxt ? 'Vencido' : 'A vencer',
    dias_restantes: Math.round((new Date(pa.data_prevista + 'T00:00') - new Date(hojeTxt + 'T00:00')) / 864e5),
  }))].sort((a, b) => String(a.data_termino || '9999').localeCompare(String(b.data_termino || '9999')));
  const tarefas = todasTarefas.filter((t) => t.situacao !== 'Concluída');
  const concluidas = todasTarefas.filter((t) => t.situacao === 'Concluída')
    .sort((a, b) => String(b.data_atendimento).localeCompare(String(a.data_atendimento)));

  oss.sort((a, b) => (ORDEM_SITUACAO[a.situacao] - ORDEM_SITUACAO[b.situacao])
    || String(a.data_mais_proxima || '9999').localeCompare(String(b.data_mais_proxima || '9999'))
    || chaveOS(a.os_numero).localeCompare(chaveOS(b.os_numero)));
  const comPendencia = oss.filter((o) => o.situacao === 'Pendência' || o.situacao === 'Pendência Comercial');
  const pendComercial = comPendencia.filter((o) => o.situacao === 'Pendência Comercial').length;
  const ativas = oss.filter((o) => o.sit_contrato !== 'Encerrado');   // encerradas só aparecem se a ART não foi baixada
  const paralisadas = oss.filter((o) => o.situacao === 'Paralisado');
  const aVencer = prazos.filter((p) => p.situacao === 'A vencer');
  const vencidos = prazos.filter((p) => p.situacao === 'Vencido').reverse();
  const em10dias = aVencer.filter((p) => p.dias_restantes <= 10);
  const altas = tarefas.filter((t) => t.prioridade === 'Alta');

  // ------------------------------------------------ quadro OS (com filtro pelo cartão "Pendências")
  let soPendencia = false;
  const caixaOs = h('div', { class: 'caixa-rolagem' });
  const tituloOs = h('small');
  const desenharOs = () => {
    tituloOs.textContent = soPendencia ? ' · só com pendência' : ` · ${oss.length}`;
    limpar(caixaOs, tabelaOs(soPendencia ? comPendencia : oss, soMeu, soPendencia ? 'Nenhuma OS com pendência.' : fin ? 'Nenhuma OS com pendência comercial.' : 'Nenhuma OS em andamento.'));
  };
  desenharOs();

  const cartaoPendencias = cartao('Pendências', comPendencia.length, `${comPendencia.length - pendComercial} técnicas · ${pendComercial} comerciais · clique para filtrar`, comPendencia.length ? 'vermelho' : 'verde');
  cartaoPendencias.classList.add('clicavel');
  cartaoPendencias.title = 'Mostrar só as OS com pendência';
  cartaoPendencias.addEventListener('click', () => {
    soPendencia = !soPendencia; cartaoPendencias.classList.toggle('ativo', soPendencia); desenharOs();
  });

  const parcelasVencidas = parcelas.filter((pa) => pa.data_prevista < hojeTxt);
  const cartoes = fin ? h('div', { class: 'cartoes quatro' },
    cartao('Pendência comercial', oss.length, 'OS com parcela vencida', oss.length ? 'laranja' : 'verde'),
    cartao('Prazos a vencer', em10dias.length, `nos próximos 10 dias · ${vencidos.length} vencidos`, em10dias.length ? 'amarelo' : '', '#/prazos'),
    cartao('Parcelas vencidas', parcelasVencidas.length, fmtReais(parcelasVencidas.reduce((s, pa) => s + Number(pa.valor || 0), 0)) + ' em atraso', parcelasVencidas.length ? 'vermelho' : 'verde', '#/financeiro'),
    cartao('Minhas tarefas', tarefas.length, `${altas.length} de prioridade alta`, '', '#/tarefas'),
  ) : h('div', { class: 'cartoes quatro' },
    cartao(soMeu ? 'Minhas OS ativas' : 'OS ativas', ativas.length, `contrato não encerrado · ${paralisadas.length} paralisadas`, 'azul', '#/os'),
    cartao('Prazos a vencer', em10dias.length, `nos próximos 10 dias · ${vencidos.length} vencidos`, em10dias.length ? 'amarelo' : '', '#/prazos'),
    cartaoPendencias,
    cartao(soMeu ? 'Minhas tarefas' : 'Tarefas abertas', tarefas.length, `${altas.length} de prioridade alta`, '', '#/tarefas'),
  );

  // ------------------------------------------------ quadros Prazos e Tarefas
  // quadro estreito (1/3 da tela): situação vai embaixo da data e o cliente embaixo da OS, sem barra de rolagem
  const colPrazo = [
    { rotulo: 'Data', ord: (p) => p.data_termino, f: (p) => [h('span', { class: p.situacao === 'Vencido' ? 'txt-vermelho nowrap' : 'nowrap' }, fmtData(p.data_termino)),
      h('div', {}, etiqueta(p.situacao))] },
    { rotulo: 'OS', ord: (p) => chaveOS(p.os_numero), f: (p) => [h('a', { href: `#/os/${p.os_id}/${p.aba || 'prazos'}`, class: 'nowrap' }, p.os_numero || '—'),
      p.cliente_curto ? h('small', { class: 'bloco cliente-prazo' }, p.cliente_curto) : null] },
    { rotulo: 'Descrição', k: 'descricao', classe: 'texto', f: (p) => h('div', { class: 'resumo-3', title: p.descricao || '' }, p.descricao || '') },
  ];
  const quadro = (titulo, detalhe, href, conteudo) => h('section', { class: 'secao quadro-inicio' },
    h('div', { class: 'secao-topo' }, h('h3', {}, titulo, detalhe), h('a', { href }, 'Ver tudo')),
    conteudo);

  // aviso de retorno do apoio técnico
  const avisoRetorno = retornos.length ? h('div', { class: 'alerta roxo retorno-aviso' },
    h('strong', {}, retornos.length === 1 ? 'Retorno recebido:' : `${retornos.length} retornos recebidos:`),
    retornos.length === 1 ? 'seu pedido de apoio técnico foi respondido.' : 'seus pedidos de apoio técnico foram respondidos.',
    h('ul', {}, retornos.map((t) => h('li', {}, h('a', { href: '#/', onclick: (e) => { e.preventDefault(); abrirTarefa(t.id, () => paginaPainel(el)); } },
      (t.descricao || '').replace(/\s+/g, ' ').slice(0, 90)), t.respondido_por_nome ? ` · respondido por ${t.respondido_por_nome}` : ''))),
    h('small', {}, 'Abra para ler a resposta e concluir o pedido.')) : null;

  // aviso de pedidos de proposta novos
  const avisoPropostas = novasPropostas.length ? h('div', { class: 'alerta laranja proposta-aviso' },
    h('strong', {}, novasPropostas.length === 1 ? 'Nova proposta solicitada:' : `${novasPropostas.length} propostas solicitadas:`),
    h('ul', {}, novasPropostas.slice(0, 5).map((s) => h('li', {}, h('a', { href: `#/propostas/${s.id}` }, `${s.numero} · ${s.contratante_nome || ''}`),
      ` · ${s.titulo}`, h('small', { class: s.situacao_prazo === 'Atrasada' ? 'txt-vermelho' : '' }, ` · enviar até ${fmtData(s.prazo_envio)}${s.situacao_prazo === 'Atrasada' ? ' (atrasada)' : ''}`)))),
    novasPropostas.length > 5 ? h('small', {}, `+ ${novasPropostas.length - 5} outras`) : null,
    h('a', { href: '#/propostas', class: 'btn pequeno' }, 'Ver propostas →')) : null;

  const avisoValidade = validadeVencendo.length ? h('div', { class: 'alerta laranja proposta-aviso' },
    h('strong', {}, validadeVencendo.length === 1 ? 'Proposta com validade vencendo:' : `${validadeVencendo.length} propostas com validade vencendo:`),
    h('ul', {}, validadeVencendo.slice(0, 5).map((s) => h('li', {}, h('a', { href: `#/propostas/${s.id}` }, `${s.numero} · ${s.contratante_nome || ''}`),
      ` · ${s.titulo}`, h('small', {}, ` · válida até ${fmtData(s.validade_ate)}`)))),
    validadeVencendo.length > 5 ? h('small', {}, `+ ${validadeVencendo.length - 5} outras`) : null,
    h('small', {}, 'Vale um contato com o cliente antes de vencer.')) : null;

  limpar(el,
    h('h1', {}, `Olá, ${st.eu.nome.split(' ')[0]}`),
    avisoPropostas,
    avisoValidade,
    avisoRetorno,
    cartoes,
    h('div', { class: 'tres-quadros' },
      quadro(soMeu ? 'Minhas OS' : fin ? 'OS com pendência comercial' : 'Ordens de serviço', tituloOs, '#/os', caixaOs),
      quadro('Prazos', h('small', {}, ` · ${aVencer.length} a vencer, ${vencidos.length} vencidos`), '#/prazos',
        h('div', { class: 'caixa-rolagem prazos-inicio' }, tabela(colPrazo, [...aVencer, ...vencidos, ...prazos.filter((p) => p.situacao === 'Sem data')], { vazio: fin ? 'Nenhuma parcela ou prazo do financeiro em aberto.' : 'Nenhum prazo em aberto.' }))),
      quadro(soMeu || fin ? 'Minhas tarefas' : 'Tarefas', h('small', {}, ` · ${tarefas.length} abertas, ${concluidas.length} concluídas (15 dias)`), '#/tarefas',
        h('div', { class: 'caixa-rolagem' }, tabelaTarefas([...tarefas, ...concluidas], soMeu || fin, () => paginaPainel(el))))),
  );
}
