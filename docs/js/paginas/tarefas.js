import { sb, st, h, limpar, q, aviso, tabela, etiqueta, fmtData, fmtDataHora, editarRegistro, abrirJanela, formulario,
  opcoesEquipe, eGestor, perfil, botao, chaveOS } from '../base.js';

export const SIT_TAREFA = ['A fazer', 'Em andamento', 'Apoio técnico', 'Respondida', 'Aguardando terceiros', 'Subtarefas', 'Subtarefas concluídas', 'Concluída', 'Cancelada'];
// "Subtarefas" e "Subtarefas concluídas" são automáticas (o banco coloca conforme as subtarefas),
// e "Respondida" também (quando o apoio técnico recebe a resposta):
// só aparecem na lista de escolha quando a tarefa já está nessa situação
const AUTOMATICAS = ['Respondida', 'Subtarefas', 'Subtarefas concluídas'];
const situacoesEscolha = (atual) => SIT_TAREFA.filter((s) => !AUTOMATICAS.includes(s) || s === atual);
export const PRIORIDADES = ['Alta', 'Média', 'Baixa'];

// Situação da tarefa comparada ao prazo (mesma lógica dos prazos):
// concluída mostra "Concluída" ou "Concluída fora do prazo"; aberta com prazo passado ganha "Vencida"
// Pedido de apoio técnico respondido aparece como "Retorno recebido" para quem pediu
export const retornoParaMim = (t) => t.situacao === 'Respondida' && t.solicitante_id != null && t.solicitante_id === st.eu?.id;

export function etiquetaTarefa(t) {
  if (t.situacao === 'Concluída') return etiqueta(t.situacao_prazo || 'Concluída');
  if (retornoParaMim(t)) return etiqueta('Retorno recebido');
  if (t.situacao === 'Respondida') return etiqueta(t.situacao_prazo || 'Respondida');
  const al = alertaPrazo(t);
  return h('span', { class: 'etiquetas' }, etiqueta(t.situacao), al ? h('span', { class: `etq ${al.cor}` }, al.txt) : null);
}

// Alerta de prazo da tarefa aberta: vencida, vence hoje, vence amanhã ou vence em 2 ou 3 dias
// (devolve null quando não há alerta). "grupo" junta os de 2 e 3 dias em "em até 3 dias".
const diasAte = (data) => Math.round((new Date(data + 'T12:00:00') - new Date(new Date().toLocaleDateString('sv-SE') + 'T12:00:00')) / 864e5);
export function alertaPrazo(t) {
  if (!t.prazo || ['Concluída', 'Cancelada', 'Respondida'].includes(t.situacao)) return null;
  const d = diasAte(t.prazo);
  if (d < 0) return { grupo: 'vencida', txt: 'Vencida', cor: 'vermelho' };
  if (d === 0) return { grupo: 'hoje', txt: 'Vence hoje', cor: 'vermelho' };
  if (d === 1) return { grupo: 'amanha', txt: 'Vence amanhã', cor: 'laranja' };
  if (d <= 3) return { grupo: '3dias', txt: `Vence em ${d} dias`, cor: 'amarelo' };
  return null;
}
export const ALERTAS = [['vencida', 'Vencidas', 'vermelho'], ['hoje', 'Vencem hoje', 'vermelho'], ['amanha', 'Vencem amanhã', 'laranja'], ['3dias', 'Vencem em até 3 dias', 'amarelo']];
export const classeAlerta = (t) => { const a = alertaPrazo(t); return a ? `alerta-${a.grupo}` : null; };

// Ordem padrão das tarefas: prazo (mais próximo primeiro, sem prazo no fim) e depois prioridade (Alta, Média, Baixa).
// Antes de tudo: retorno de apoio técnico para mim no topo e concluídas/canceladas no fim.
const ORDEM_PRIO = { Alta: 1, 'Média': 2, Baixa: 3 };
const faixa = (t) => (retornoParaMim(t) ? 0 : ['Concluída', 'Cancelada'].includes(t.situacao) ? 2 : 1);
export function compararTarefas(a, b) {
  const pa = a._prazoOrdem ?? a.prazo, pb = b._prazoOrdem ?? b.prazo;
  return faixa(a) - faixa(b)
    || String(pa || '9999').localeCompare(String(pb || '9999'))
    || (ORDEM_PRIO[a.prioridade] || 4) - (ORDEM_PRIO[b.prioridade] || 4)
    || String(b.data_reuniao || '').localeCompare(String(a.data_reuniao || ''));
}

// Texto da tarefa nas listas, com o vínculo: "↳ subtarefa de ..." e/ou "2 de 3 subtarefas concluídas"
// e, no apoio técnico, quem pediu
export function textoTarefa(t) {
  const sub = t.tarefa_pai_id && !t._aninhada ? h('small', { class: 'vinculo' }, '↳ Subtarefa de: ', resumo(t.tarefa_pai_descricao, 60)) : null;
  const cont = t.subtarefas_total ? h('small', { class: 'vinculo' }, `${t.subtarefas_concluidas} de ${t.subtarefas_total} subtarefas concluídas`) : null;
  const solic = t.solicitante_id ? h('small', { class: 'vinculo' }, 'Apoio técnico pedido por ', t.solicitante_nome || '—') : null;
  return sub || cont || solic ? h('div', {}, t.descricao, solic, sub, cont) : t.descricao;
}

// Agrupa as subtarefas debaixo da tarefa de origem (quando a origem também está na lista).
// Devolve as tarefas do primeiro nível e a função que dá as subtarefas de cada uma (para tabela(..., { filhos })).
export function arvoreTarefas(linhas) {
  const ids = new Set(linhas.map((t) => t.id));
  const porPai = new Map();
  const raiz = [];
  for (const t of linhas) {
    t._aninhada = !!(t.tarefa_pai_id && ids.has(t.tarefa_pai_id));
    if (t._aninhada) { if (!porPai.has(t.tarefa_pai_id)) porPai.set(t.tarefa_pai_id, []); porPai.get(t.tarefa_pai_id).push(t); }
    else raiz.push(t);
  }
  // subtarefas na mesma ordem (prazo e prioridade); a tarefa de origem entra na ordem pelo prazo
  // mais próximo entre ela e as subtarefas abertas, para a subtarefa urgente não ficar escondida no fim da lista
  for (const l of porPai.values()) l.sort(compararTarefas);
  const aberta = (t) => !['Concluída', 'Cancelada'].includes(t.situacao);
  const maisProximo = (t) => [aberta(t) && !t._contexto ? t.prazo : null, ...(porPai.get(t.id) || []).map(maisProximo)]
    .filter(Boolean).sort()[0] || null;
  for (const t of raiz) t._prazoOrdem = (porPai.get(t.id) ? maisProximo(t) : null) || t.prazo;
  raiz.sort(compararTarefas);
  return { raiz, filhos: (t) => porPai.get(t.id) || [] };
}

// Grupo da tarefa na lista: pedido de apoio técnico, tarefa com subtarefas (a origem e as subtarefas juntas) ou tarefa simples
export const GRUPOS_TAREFA = ['Tarefas', 'Subtarefas', 'Apoio Técnico'];
export function grupoTarefa(t, filhos) {
  if (t.solicitante_id) return 'Apoio Técnico';
  if (t.tarefa_pai_id || t.subtarefas_total || (filhos && filhos(t).length)) return 'Subtarefas';
  return 'Tarefas';
}

async function opcoesOS() {
  const lista = await q(sb.from('v_os').select('id,numero,cliente_curto,titulo').not('sit_contrato', 'in', '("Encerrado","Cancelado")').order('id', { ascending: false }));
  return lista.map((o) => [o.id, `${o.numero || '#' + o.id} — ${o.cliente_curto} — ${(o.titulo || '').slice(0, 50)}`]);
}

// Opções de "Tarefa de origem": outras tarefas da mesma OS (ou tarefas gerais, se não tiver OS)
async function opcoesTarefaOrigem(t) {
  let c = sb.from('tarefa').select('id,descricao,situacao').neq('id', t.id).neq('situacao', 'Cancelada').order('id', { ascending: false });
  c = t.os_id ? c.eq('os_id', t.os_id) : c.is('os_id', null);
  const lista = await q(c);
  return lista.map((x) => [x.id, `${resumo(x.descricao, 90)}${x.situacao === 'Concluída' ? ' (concluída)' : ''}`]);
}

const resumo = (txt, n = 70) => { const s = (txt || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };

// Nova tarefa, edição de tarefa ou, com `pai`, nova subtarefa (tarefa vinculada) da tarefa `pai`
export async function editarTarefa(registro, depois, osId, pai) {
  if (pai) osId = pai.os_id || null;
  const listaOS = osId || pai ? [] : await opcoesOS();
  const listaOrigem = registro?.id ? await opcoesTarefaOrigem(registro) : [];
  const extras = pai ? { tarefa_pai_id: pai.id, os_id: pai.os_id || null } : osId && !registro ? { os_id: osId } : {};
  return editarRegistro({ titulo: pai ? 'tarefa vinculada' : 'tarefa', tabela: 'tarefa', registro, depois, podeExcluir: eGestor(),
    extras,
    campos: [
      pai ? { tipo: 'info', rotulo: h('span', {}, 'Tarefa de origem: ', h('strong', {}, resumo(pai.descricao, 120)), pai.os_numero ? ` · OS ${pai.os_numero}` : ' · Tarefa geral') } : null,
      osId || pai ? null : { k: 'os_id', rotulo: 'OS (deixe em branco para tarefa geral)', tipo: 'opcoes', opcoes: listaOS, largura: 2 },
      registro?.id ? { k: 'tarefa_pai_id', rotulo: 'Tarefa de origem (deixe em branco se não for subtarefa)', tipo: 'opcoes', opcoes: listaOrigem, largura: 2 } : null,
      { k: 'descricao', rotulo: 'Tarefa', tipo: 'area', obrig: true, linhas: 3 },
      { k: 'responsavel_id', rotulo: 'Responsável', tipo: 'opcoes', opcoes: opcoesEquipe, obrig: true },
      { k: 'prioridade', rotulo: 'Prioridade', tipo: 'opcoes', opcoes: PRIORIDADES, obrig: true, numerico: false, padrao: 'Média' },
      { k: 'data_reuniao', rotulo: 'Data de criação', tipo: 'data', padrao: new Date().toLocaleDateString('sv-SE') },
      { k: 'prazo', rotulo: 'Prazo', tipo: 'data' },
      { k: 'situacao', rotulo: 'Situação', tipo: 'opcoes', opcoes: situacoesEscolha(registro?.situacao), obrig: true, numerico: false, padrao: 'A fazer',
        ajuda: registro?.situacao === 'Subtarefas' ? 'Fica em "Subtarefas" até que todas as subtarefas sejam concluídas ou canceladas.' : null },
      { k: 'data_atendimento', rotulo: 'Data de atendimento', tipo: 'data', ajuda: 'Preenchida sozinha quando a tarefa é concluída. Pode ser corrigida aqui.' },
      { k: 'solicitante_id', rotulo: 'Solicitante (apoio técnico)', tipo: 'opcoes', opcoes: opcoesEquipe,
        ajuda: 'Quem pediu o apoio técnico e recebe a resposta. Em branco, numa tarefa em "Apoio técnico", fica quem está cadastrando.' },
      { k: 'orientacao_tecnica', rotulo: 'Orientação técnica', tipo: 'area', linhas: 4, ajuda: 'Orientação da coordenação para o técnico executar a tarefa.' },
      { k: 'observacao', rotulo: 'Observação', tipo: 'area', linhas: 2 },
    ].filter(Boolean) });
}

// Pedido de apoio técnico: qualquer pessoa da equipe pode pedir. Quem pede fica como
// solicitante e recebe a resposta de volta ("Retorno recebido" no Início).
export async function pedirApoio(depois, osId) {
  const listaOS = osId ? [] : await opcoesOS();
  return editarRegistro({ titulo: 'pedido de apoio técnico', tabela: 'tarefa', depois, podeExcluir: false,
    extras: { situacao: 'Apoio técnico', ...(osId ? { os_id: osId } : {}) },
    campos: [
      { tipo: 'info', rotulo: 'Descreva a situação e o que precisa ser definido, orientado ou decidido. Quando a pessoa responder, a resposta volta para você no Início ("Retorno recebido"), e você conclui o pedido depois de ler.' },
      osId ? null : { k: 'os_id', rotulo: 'OS (deixe em branco se não for de uma OS)', tipo: 'opcoes', opcoes: listaOS, largura: 2 },
      { k: 'descricao', rotulo: 'O que precisa ser definido', tipo: 'area', obrig: true, linhas: 4 },
      { k: 'responsavel_id', rotulo: 'Quem vai responder', tipo: 'opcoes', opcoes: opcoesEquipe, obrig: true },
      { k: 'prioridade', rotulo: 'Prioridade', tipo: 'opcoes', opcoes: PRIORIDADES, obrig: true, numerico: false, padrao: 'Média' },
      { k: 'prazo', rotulo: 'Prazo para a resposta', tipo: 'data' },
      eGestor() ? { k: 'solicitante_id', rotulo: 'Solicitante', tipo: 'opcoes', opcoes: opcoesEquipe, obrig: true, padrao: st.eu.id,
        ajuda: 'Troque se estiver registrando o pedido de outra pessoa.' } : null,
    ].filter(Boolean) });
}

// Janela da tarefa: detalhes, histórico e atualização de situação pelo técnico
export async function abrirTarefa(id, depois) {
  const [t, hist, subs] = await Promise.all([
    q(sb.from('v_tarefa').select('*').eq('id', id).single()),
    q(sb.from('tarefa_atualizacao').select('*').eq('tarefa_id', id).order('em', { ascending: false })),
    q(sb.from('v_tarefa').select('*').eq('tarefa_pai_id', id).order('data_reuniao').order('id')),
  ]);
  const subsAbertas = subs.filter((s) => !['Concluída', 'Cancelada'].includes(s.situacao));
  // quem pode criar tarefa vinculada: coordenação ou o responsável pela OS (mesma regra da "Nova tarefa")
  // e quem pediu um apoio técnico (para os desdobramentos da decisão)
  const souSolicitante = t.solicitante_id != null && t.solicitante_id === st.eu.id;
  const podeVincular = !['Concluída', 'Cancelada'].includes(t.situacao) && (eGestor() || (t.os_id && t.os_responsavel_id === st.eu.id) || souSolicitante);
  const podeResponder = t.situacao === 'Apoio técnico' && (eGestor() || t.responsavel_id === st.eu.id);
  const reabrir = () => { fechar(); abrirTarefa(id, depois); };
  const quem = (uid) => st.listas.equipe.find((e) => e.user_id === uid)?.nome || '';
  let fechar;
  const atualizar = formulario([
    { k: 'situacao', rotulo: 'Nova situação', tipo: 'opcoes', opcoes: situacoesEscolha(t.situacao), obrig: true, numerico: false },
    { k: 'comentario', rotulo: 'Comentário do técnico', tipo: 'area', linhas: 3 },
  ], { situacao: t.situacao }, {
    rotuloSalvar: 'Atualizar',
    aoSalvar: async (d) => {
      if (!['Subtarefas', 'Cancelada'].includes(d.situacao) && t.situacao !== d.situacao && subsAbertas.length) {
        aviso(`Esta tarefa tem ${subsAbertas.length} subtarefa(s) em aberto. Ela fica em "Subtarefas" até que todas sejam concluídas ou canceladas.`, 'erro');
        return;
      }
      if (d.situacao !== t.situacao) await q(sb.from('tarefa').update({ situacao: d.situacao }).eq('id', id));
      if (d.comentario) await q(sb.from('tarefa_atualizacao').insert({ tarefa_id: id, situacao: d.situacao, comentario: d.comentario }));
      aviso('Tarefa atualizada.'); fechar(); depois && depois();
    },
  });
  // Responder o apoio técnico (responsável ou coordenação)
  const responder = podeResponder ? formulario([
    { k: 'resposta', rotulo: 'Resposta/Decisão', tipo: 'area', linhas: 4, obrig: true,
      ajuda: t.solicitante_nome ? `A resposta volta para ${t.solicitante_nome}, que conclui o pedido depois de ler.` : 'A resposta fica registrada na tarefa.' },
  ], {}, {
    rotuloSalvar: 'Enviar resposta',
    aoSalvar: async (d) => {
      await q(sb.from('tarefa').update({ resposta: d.resposta }).eq('id', id));
      aviso(t.solicitante_nome ? `Resposta enviada para ${t.solicitante_nome}.` : 'Resposta registrada.'); fechar(); depois && depois();
    },
  }) : null;
  // Quem pediu: ler a resposta e concluir, ou pedir mais esclarecimento
  const esclarecer = formulario([
    { k: 'comentario', rotulo: 'O que ainda precisa ser esclarecido', tipo: 'area', linhas: 3, obrig: true },
  ], {}, {
    rotuloSalvar: 'Devolver para resposta',
    aoSalvar: async (d) => {
      await q(sb.from('tarefa').update({ situacao: 'Apoio técnico' }).eq('id', id));
      await q(sb.from('tarefa_atualizacao').insert({ tarefa_id: id, situacao: 'Apoio técnico', comentario: d.comentario }));
      aviso('Pedido devolvido para nova resposta.'); fechar(); depois && depois();
    },
  });
  esclarecer.hidden = true;
  const concluirPedido = async () => {
    await q(sb.from('tarefa').update({ situacao: 'Concluída' }).eq('id', id));
    aviso('Pedido de apoio técnico concluído.'); fechar(); depois && depois();
  };
  const retorno = t.situacao === 'Respondida' && (souSolicitante || eGestor()) ? h('div', { class: 'retorno-apoio' },
    h('p', {}, h('strong', {}, souSolicitante ? 'Retorno recebido. ' : 'Pedido respondido. '),
      souSolicitante ? 'Leia a resposta acima. Se resolveu, conclua o pedido. Se gerou algo a fazer, crie uma tarefa vinculada.'
        : `Aguardando ${t.solicitante_nome || 'quem pediu'} ler a resposta e concluir.`),
    h('div', { class: 'acoes esquerda' },
      botao('Li a resposta, concluir', concluirPedido, 'primario'),
      souSolicitante ? botao('Pedir mais esclarecimento', () => { esclarecer.hidden = false; esclarecer.querySelector('textarea')?.focus(); }) : null),
    esclarecer) : null;
  const blocoResposta = t.resposta ? h('div', { class: 'resposta-apoio' },
    h('div', { class: 'rotulo-detalhe' }, 'Resposta/Decisão'),
    h('p', { class: 'pre' }, t.resposta),
    h('small', {}, [t.respondido_por_nome, t.respondido_em ? fmtDataHora(t.respondido_em) : null].filter(Boolean).join(' · '))) : null;

  fechar = abrirJanela(t.solicitante_id ? 'Apoio técnico' : 'Tarefa', h('div', {},
    h('p', { class: 'pre tarefa-desc' }, t.descricao),
    h('dl', { class: 'detalhes compacto' },
      h('dt', {}, 'OS'), h('dd', {}, t.os_id ? h('a', { href: `#/os/${t.os_id}/tarefas`, onclick: () => fechar() }, `${t.os_numero} — ${t.cliente_curto}`) : 'Tarefa geral'),
      t.tarefa_pai_id ? [h('dt', {}, 'Tarefa de origem'), h('dd', {}, h('a', { href: '#', onclick: (e) => { e.preventDefault(); fechar(); abrirTarefa(t.tarefa_pai_id, depois); } }, resumo(t.tarefa_pai_descricao, 120) || 'Abrir'))] : null,
      t.solicitante_id ? [h('dt', {}, 'Pedido por'), h('dd', {}, t.solicitante_nome || '—')] : null,
      h('dt', {}, t.solicitante_id ? 'Quem responde' : 'Responsável'), h('dd', {}, t.responsavel_nome || '—'),
      h('dt', {}, 'Prioridade'), h('dd', {}, etiqueta(t.prioridade)),
      h('dt', {}, 'Data de criação'), h('dd', {}, fmtData(t.data_reuniao) || '—'),
      h('dt', {}, 'Prazo'), h('dd', {}, fmtData(t.prazo) || '—'),
      h('dt', {}, 'Situação'), h('dd', {}, etiquetaTarefa(t)),
      t.data_atendimento ? [h('dt', {}, 'Data de atendimento'), h('dd', {}, fmtData(t.data_atendimento))] : null,
      t.orientacao_tecnica ? [h('dt', {}, 'Orientação técnica'), h('dd', { class: 'pre' }, t.orientacao_tecnica)] : null,
      t.observacao ? [h('dt', {}, 'Observação'), h('dd', { class: 'pre' }, t.observacao)] : null),
    blocoResposta, retorno,
    responder ? [h('h3', {}, 'Responder'), responder] : null,
    eGestor() || podeVincular ? h('div', { class: 'acoes esquerda' },
      eGestor() ? botao('Editar tarefa', () => { fechar(); editarTarefa(t, depois); }) : null,
      podeVincular ? botao('Criar tarefa vinculada', () => { fechar(); editarTarefa(null, () => { reabrir(); depois && depois(); }, null, t); }) : null) : null,
    subs.length ? [
      h('h3', {}, 'Subtarefas ', h('small', {}, `· ${t.subtarefas_concluidas} de ${t.subtarefas_total} concluídas`)),
      subsAbertas.length && t.situacao !== 'Concluída'
        ? h('p', { class: 'ajuda' }, 'A situação desta tarefa fica em "Subtarefas" até que todas as subtarefas sejam concluídas ou canceladas. Depois ela passa sozinha para "Subtarefas concluídas" e pode ser concluída.') : null,
      tabela([
        { rotulo: 'Subtarefa', k: 'descricao', classe: 'texto' },
        { rotulo: 'Responsável', k: 'responsavel_nome' },
        { rotulo: 'Prazo', f: (s) => fmtData(s.prazo), ord: (s) => s.prazo },
        { rotulo: 'Situação', f: etiquetaTarefa, k: 'situacao' },
      ], subs, { aoClicar: (s) => { fechar(); abrirTarefa(s.id, depois); } }),
    ] : null,
    retorno ? null : [h('h3', {}, 'Atualizar'), atualizar],
    hist.length ? [h('h3', {}, 'Histórico'), h('ul', { class: 'historico' }, hist.map((a) => h('li', {},
      h('small', {}, fmtDataHora(a.em), ' · ', quem(a.usuario_id) || 'sistema'), a.situacao ? [' ', etiqueta(a.situacao)] : null,
      a.comentario ? h('p', { class: 'pre' }, a.comentario) : null)))] : null), { largo: true });
}

export async function paginaTarefas(el) {
  const tecnico = perfil() === 'tecnico';
  const resp = h('select', {}, h('option', { value: '' }, 'Todos os responsáveis'), h('option', { value: 'pedi' }, 'Apoios técnicos que pedi'),
    opcoesEquipe().map(([v, t]) => h('option', { value: v }, t)));
  if (tecnico) resp.value = st.eu.id;
  const sit = h('select', {}, h('option', { value: 'abertas' }, 'Abertas'), h('option', { value: '' }, 'Todas'), SIT_TAREFA.map((s) => h('option', {}, s)));
  const prio = h('select', {}, h('option', { value: '' }, 'Todas as prioridades'), PRIORIDADES.map((p) => h('option', {}, p)));
  const data = () => h('input', { type: 'date' });
  const criadoDe = data(), criadoAte = data(), atualDe = data(), atualAte = data();
  const periodo = (rotulo, de, ate) => h('span', { class: 'periodo' }, h('span', {}, rotulo), de, h('span', {}, 'a'), ate);
  const diaSeguinte = (d) => { const x = new Date(d + 'T12:00:00'); x.setDate(x.getDate() + 1); return x.toLocaleDateString('sv-SE'); };
  const area = h('div');

  async function carregar() {
    let c = sb.from('v_tarefa').select('*').order('prazo', { nullsFirst: false }).order('data_reuniao', { ascending: false });
    if (resp.value === 'pedi') c = c.eq('solicitante_id', st.eu.id);
    // as minhas: também os apoios técnicos que pedi
    else if (resp.value && String(resp.value) === String(st.eu.id)) c = c.or(`responsavel_id.eq.${st.eu.id},solicitante_id.eq.${st.eu.id}`);
    else if (resp.value) c = c.eq('responsavel_id', resp.value);
    if (sit.value === 'abertas') c = c.not('situacao', 'in', '("Concluída","Cancelada")');
    else if (sit.value) c = c.eq('situacao', sit.value);
    if (prio.value) c = c.eq('prioridade', prio.value);
    if (criadoDe.value) c = c.gte('data_reuniao', criadoDe.value);
    if (criadoAte.value) c = c.lte('data_reuniao', criadoAte.value);
    if (atualDe.value) c = c.gte('ultima_atualizacao', atualDe.value);
    if (atualAte.value) c = c.lt('ultima_atualizacao', diaSeguinte(atualAte.value));
    const achadas = await q(c);
    // Tarefas de origem que não passaram no filtro, mas têm subtarefa que passou: entram na lista
    // (marcadas como "pelo vínculo", sem contar no total), para não perder o vínculo de vista.
    const linhas = [...achadas];
    const ids = new Set(linhas.map((t) => t.id));
    let faltam = [...new Set(linhas.map((t) => t.tarefa_pai_id).filter((p) => p && !ids.has(p)))];
    for (let volta = 0; faltam.length && volta < 5; volta++) {
      const origens = await q(sb.from('v_tarefa').select('*').in('id', faltam));
      origens.forEach((o) => { o._contexto = true; ids.add(o.id); linhas.push(o); });
      faltam = [...new Set(origens.map((t) => t.tarefa_pai_id).filter((p) => p && !ids.has(p)))];
    }
    todas = { achadas, linhas };
    desenhar();
  }

  // Alertas de prazo: contagem clicável (filtra a lista pelo alerta; clicar de novo tira o filtro)
  let todas = { achadas: [], linhas: [] };
  let filtroAlerta = null;
  const caixaAlertas = h('div', { class: 'alertas-prazo' });
  const abertosGrupo = {};   // grupos começam fechados; o que a pessoa abrir continua aberto ao mudar os filtros
  function desenhar() {
    const { achadas, linhas } = todas;
    const conta = {};
    achadas.forEach((t) => { const a = alertaPrazo(t); if (a) conta[a.grupo] = (conta[a.grupo] || 0) + 1; });
    if (filtroAlerta && !conta[filtroAlerta]) filtroAlerta = null;
    limpar(caixaAlertas, ALERTAS.map(([g, rotulo, cor]) => h('button', { type: 'button',
      class: `alerta-chip ${cor}${conta[g] ? '' : ' zero'}${filtroAlerta === g ? ' ativo' : ''}`, disabled: !conta[g],
      title: conta[g] ? (filtroAlerta === g ? 'Clique para mostrar todas' : 'Clique para ver só estas') : 'Nenhuma',
      onclick: () => { filtroAlerta = filtroAlerta === g ? null : g; desenhar(); } }, h('strong', {}, String(conta[g] || 0)), ' ', rotulo)));
    // com alerta escolhido: só as tarefas desse alerta (+ as de origem delas, em cinza, para não perder o vínculo)
    const porId = new Map(linhas.map((t) => [t.id, t]));
    const passa = new Set(filtroAlerta ? achadas.filter((t) => alertaPrazo(t)?.grupo === filtroAlerta).map((t) => t.id) : achadas.map((t) => t.id));
    const mostrar = new Set();
    for (const id of passa) { let t = porId.get(id); while (t && !mostrar.has(t.id)) { mostrar.add(t.id); t = porId.get(t.tarefa_pai_id); } }
    const visiveis = linhas.filter((t) => mostrar.has(t.id));
    visiveis.forEach((t) => { t._contexto = !passa.has(t.id); });
    const extras = visiveis.length - passa.size;
    const hojeStr = new Date().toLocaleDateString('sv-SE');
    const arv = arvoreTarefas(visiveis);
    const colunas = [
      { rotulo: 'Tarefa', f: textoTarefa, k: 'descricao', classe: 'texto' },
      { rotulo: 'OS', f: (t) => t.os_numero ? `${t.os_numero} · ${t.cliente_curto}` : 'Geral', ord: (t) => chaveOS(t.os_numero) },
      { rotulo: 'Resp.', k: 'responsavel_iniciais' },
      { rotulo: 'Prioridade', f: (t) => etiqueta(t.prioridade), ord: (t) => t.prioridade_ordem },
      { rotulo: 'Data de criação', f: (t) => fmtData(t.data_reuniao), ord: (t) => t.data_reuniao },
      { rotulo: 'Prazo', f: (t) => h('span', { class: t.prazo && t.prazo < hojeStr && !['Concluída', 'Cancelada'].includes(t.situacao) ? 'txt-vermelho' : '' }, fmtData(t.prazo)), ord: (t) => t.prazo },
      { rotulo: 'Situação', f: etiquetaTarefa, k: 'situacao' },
      { rotulo: 'Atualizada', f: (t) => fmtData(t.ultima_atualizacao || t.atualizado_em), ord: (t) => t.ultima_atualizacao || t.atualizado_em },
    ];
    // três grupos retráteis (fechados ao carregar, com a quantidade e os alertas no cabeçalho): Tarefas, Subtarefas e Apoio Técnico
    const grupos = GRUPOS_TAREFA.map((nome) => {
      const raiz = arv.raiz.filter((t) => grupoTarefa(t, arv.filhos) === nome);
      const contar = (t) => (t._contexto ? 0 : 1) + arv.filhos(t).reduce((n, f) => n + contar(f), 0);
      const qtd = raiz.reduce((n, t) => n + contar(t), 0);
      // alertas do grupo, no cabeçalho (o grupo pode estar fechado)
      const doGrupo = {};
      const somar = (t) => { const a = t._contexto ? null : alertaPrazo(t); if (a) doGrupo[a.grupo] = (doGrupo[a.grupo] || 0) + 1; arv.filhos(t).forEach(somar); };
      raiz.forEach(somar);
      const resumo = ALERTAS.filter(([g]) => doGrupo[g]).map(([g, rotulo, cor]) => h('span', { class: `etq ${cor}` }, `${doGrupo[g]} ${doGrupo[g] === 1 ? rotulo.replace('Vencidas', 'Vencida').replace('Vencem', 'Vence') : rotulo}`));
      // fechado ao carregar; abre sozinho quando um alerta é escolhido
      const det = h('details', { class: 'grupo-tarefas', open: filtroAlerta ? qtd > 0 : abertosGrupo[nome] === true,
        ontoggle: () => { if (!filtroAlerta) abertosGrupo[nome] = det.open; } },
        h('summary', {}, h('span', { class: 'grupo-nome' }, `${nome} (${qtd})`), resumo.length ? h('span', { class: 'grupo-alertas' }, resumo) : null),
        tabela(colunas, raiz, { filhos: arv.filhos, abrir: (t) => t._contexto, classeLinha: (t) => [t._contexto ? 'contexto' : null, t._contexto ? null : classeAlerta(t)].filter(Boolean).join(' ') || null,
          aoClicar: (t) => abrirTarefa(t.id, carregar), vazio: 'Nenhuma tarefa neste grupo com estes filtros.' }));
      return det;
    });
    limpar(area, h('p', { class: 'contagem' }, `${passa.size} tarefas`,
      filtroAlerta ? h('small', {}, ` · só "${ALERTAS.find((x) => x[0] === filtroAlerta)[1].toLowerCase()}"`) : null,
      extras ? h('small', {}, ` · mais ${extras} tarefa${extras > 1 ? 's' : ''} de origem mostrada${extras > 1 ? 's' : ''} pelo vínculo (em cinza)`) : null),
    passa.size ? grupos : h('p', { class: 'vazio' }, 'Nenhuma tarefa com estes filtros.'));
  }
  [resp, sit, prio, criadoDe, criadoAte, atualDe, atualAte].forEach((x) => x.addEventListener('change', carregar));
  const limparFiltros = botao('Limpar filtros', () => { [criadoDe, criadoAte, atualDe, atualAte].forEach((x) => { x.value = ''; }); prio.value = ''; filtroAlerta = null; carregar(); });
  limpar(el, h('div', { class: 'titulo-pagina' }, h('h1', {}, 'Tarefas'),
    h('div', { class: 'acoes-topo' },
      botao('Pedir apoio técnico', () => pedirApoio(carregar)),
      eGestor() ? botao('Nova tarefa', () => editarTarefa(null, carregar), 'primario') : null)),
  h('p', { class: 'ajuda' }, 'Tarefas definidas nas reuniões técnicas. Clique numa tarefa para ver a orientação técnica, atualizar a situação e deixar o comentário do técnico. Em "Pedir apoio técnico", qualquer pessoa pede uma definição ou decisão a alguém; a resposta volta para quem pediu. A lista vem em três grupos (Tarefas, Subtarefas e Apoio Técnico), em ordem de prazo e depois de prioridade. Os grupos começam fechados, com a quantidade de tarefas e os alertas de vencimento no cabeçalho: clique no nome do grupo para abrir ou fechar. No grupo Subtarefas, as subtarefas ficam dentro da tarefa de origem: clique na seta ▸ para mostrá-las. Os alertas acima da lista mostram as tarefas vencidas e as que vencem hoje, amanhã ou em até 3 dias; clique num alerta para ver só essas. Clique no título de uma coluna para ordenar (clique de novo para inverter).'),
  h('div', { class: 'filtros' }, resp, sit, prio, periodo('Criada de', criadoDe, criadoAte), periodo('Atualizada de', atualDe, atualAte), limparFiltros), caixaAlertas, area);
  await carregar();
}
