import { sb, st, h, limpar, q, aviso, tabela, etiqueta, fmtData, fmtDataHora, editarRegistro, abrirJanela, formulario,
  opcoesEquipe, eGestor, perfil, botao, chaveOS, podeEditarItemOS, confirmar } from '../base.js';

export const SIT_TAREFA = ['A fazer', 'Em andamento', 'Apoio técnico', 'Respondida', 'Aguardando terceiros', 'Subtarefas', 'Subtarefas concluídas', 'Concluída', 'Cancelada'];
// "Subtarefas" e "Subtarefas concluídas" são automáticas (o banco coloca conforme as subtarefas),
// e "Respondida" também (apoio técnico com retorno, aguardando quem pediu):
// só aparecem na lista de escolha quando a tarefa já está nessa situação
const AUTOMATICAS = ['Respondida', 'Subtarefas', 'Subtarefas concluídas'];
const situacoesEscolha = (atual) => SIT_TAREFA.filter((s) => !AUTOMATICAS.includes(s) || s === atual);
// no pedido de apoio técnico a situação muda pela conversa; só quem pediu finaliza
const situacoesApoio = (t) => [t.situacao === 'Respondida' ? ['Respondida', 'Apoio técnico (com quem pediu)'] : ['Apoio técnico', 'Apoio técnico (com quem responde)'],
  t.situacao === 'Concluída' || t.solicitante_id === st.eu?.id ? 'Concluída' : null, 'Cancelada'].filter(Boolean);
export const PRIORIDADES = ['Alta', 'Média', 'Baixa'];

// Situação da tarefa comparada ao prazo (mesma lógica dos prazos):
// concluída mostra "Concluída" ou "Concluída fora do prazo"; aberta com prazo passado ganha "Vencida"
// Pedido de apoio técnico: a situação diz com quem ele está ("Respondida" = com quem pediu;
// "Apoio técnico" = com quem responde). Cada mensagem da conversa passa o pedido para o outro.
const encerrada = (t) => ['Concluída', 'Cancelada'].includes(t.situacao);
const comQuemPediu = (t) => t.situacao === 'Respondida';
const vezDe = (t) => (comQuemPediu(t) ? t.solicitante_id : t.responsavel_id);
export const nomeVez = (t) => (encerrada(t) ? '—' : vezDe(t) === st.eu?.id ? 'Você' : (comQuemPediu(t) ? t.solicitante_nome : t.responsavel_nome) || '—');
const houveRetorno = (t) => t.solicitante_id != null && !encerrada(t) && !!t.respondido_em;
export const retornoParaMim = (t) => houveRetorno(t) && vezDe(t) === st.eu?.id;

// Situação das subtarefas do pedido de apoio técnico: vencidas, em aberto ou concluídas
function etiquetaSubtarefas(t) {
  if (!t.subtarefas_total) return null;
  const abertas = t.subtarefas_total - t.subtarefas_concluidas;
  if (t.subtarefas_vencidas) return h('span', { class: 'etq vermelho' }, `${t.subtarefas_vencidas > 1 ? 'Subtarefas vencidas' : 'Subtarefa vencida'} (${t.subtarefas_vencidas})`);
  if (abertas) return h('span', { class: 'etq azul' }, `${abertas > 1 ? 'Subtarefas' : 'Subtarefa'} em aberto (${abertas})`);
  return h('span', { class: 'etq verde' }, 'Subtarefas concluídas');
}

export function etiquetaTarefa(t) {
  if (t.solicitante_id) {
    const al = alertaPrazo(t);
    return h('span', { class: 'etiquetas' }, etiqueta('Apoio técnico'),
      encerrada(t) ? etiqueta(t.situacao_prazo || t.situacao) : null,
      houveRetorno(t) ? etiqueta(retornoParaMim(t) ? 'Retorno recebido' : 'Retorno enviado') : null,
      al ? h('span', { class: `etq ${al.cor}` }, al.txt) : null,
      encerrada(t) ? null : etiquetaSubtarefas(t));
  }
  if (t.situacao === 'Concluída') return etiqueta(t.situacao_prazo || 'Concluída');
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
  const cont = t.subtarefas_total && !t.solicitante_id ? h('small', { class: 'vinculo' }, `${t.subtarefas_concluidas} de ${t.subtarefas_total} subtarefas concluídas`) : null;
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
      { k: 'situacao', rotulo: 'Situação', tipo: 'opcoes', opcoes: registro?.solicitante_id ? situacoesApoio(registro) : situacoesEscolha(registro?.situacao), obrig: true, numerico: false, padrao: 'A fazer',
        ajuda: registro?.solicitante_id ? 'No apoio técnico a situação muda pela conversa, e só quem pediu finaliza.' : registro?.situacao === 'Subtarefas' ? 'Fica em "Subtarefas" até que todas as subtarefas sejam concluídas ou canceladas.' : null },
      { k: 'data_atendimento', rotulo: 'Data de atendimento', tipo: 'data', ajuda: 'Preenchida sozinha quando a tarefa é concluída. Pode ser corrigida aqui.' },
      { k: 'solicitante_id', rotulo: 'Solicitante (apoio técnico)', tipo: 'opcoes', opcoes: opcoesEquipe,
        ajuda: 'Quem pediu o apoio técnico, recebe os retornos e finaliza o pedido. Em branco, numa tarefa em "Apoio técnico", fica quem está cadastrando.' },
      { k: 'orientacao_tecnica', rotulo: 'Orientação técnica', tipo: 'area', linhas: 4, ajuda: 'Orientação da coordenação para o técnico executar a tarefa.' },
      { k: 'observacao', rotulo: 'Observação', tipo: 'area', linhas: 2 },
    ].filter(Boolean) });
}

// Pedido de apoio técnico: qualquer pessoa da equipe pode pedir. Quem pede fica como
// solicitante, recebe os retornos ("Retorno recebido" no Início) e finaliza o pedido.
export async function pedirApoio(depois, osId) {
  const listaOS = osId ? [] : await opcoesOS();
  return editarRegistro({ titulo: 'pedido de apoio técnico', tabela: 'tarefa', depois, podeExcluir: false,
    extras: { situacao: 'Apoio técnico', ...(osId ? { os_id: osId } : {}) },
    campos: [
      { tipo: 'info', rotulo: 'Descreva a situação e o que precisa ser definido, orientado ou decidido. A troca de informações fica na conversa do pedido. Quando houver retorno, ele aparece para você no Início ("Retorno recebido"). Só você finaliza o pedido.' },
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
  if (t.solicitante_id) { janelaApoio(t, hist, subs, depois); return; }
  const subsAbertas = subs.filter((s) => !encerrada(s));
  // quem pode criar tarefa vinculada: coordenação ou quem edita a OS (mesma regra da "Nova tarefa")
  const podeVincular = !encerrada(t) && (eGestor() || (t.os_id && podeEditarItemOS(t.os_id, t.os_responsavel_id)));
  const reabrir = () => { fechar(); abrirTarefa(id, depois); };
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
  fechar = abrirJanela('Tarefa', h('div', {},
    h('p', { class: 'pre tarefa-desc' }, t.descricao),
    h('dl', { class: 'detalhes compacto' },
      h('dt', {}, 'OS'), h('dd', {}, t.os_id ? h('a', { href: `#/os/${t.os_id}/tarefas`, onclick: () => fechar() }, `${t.os_numero} — ${t.cliente_curto}`) : 'Tarefa geral'),
      t.tarefa_pai_id ? [h('dt', {}, 'Tarefa de origem'), h('dd', {}, h('a', { href: '#', onclick: (e) => { e.preventDefault(); fechar(); abrirTarefa(t.tarefa_pai_id, depois); } }, resumo(t.tarefa_pai_descricao, 120) || 'Abrir'))] : null,
      h('dt', {}, 'Responsável'), h('dd', {}, t.responsavel_nome || '—'),
      h('dt', {}, 'Prioridade'), h('dd', {}, etiqueta(t.prioridade)),
      h('dt', {}, 'Data de criação'), h('dd', {}, fmtData(t.data_reuniao) || '—'),
      h('dt', {}, 'Prazo'), h('dd', {}, fmtData(t.prazo) || '—'),
      h('dt', {}, 'Situação'), h('dd', {}, etiquetaTarefa(t)),
      t.data_atendimento ? [h('dt', {}, 'Data de atendimento'), h('dd', {}, fmtData(t.data_atendimento))] : null,
      t.orientacao_tecnica ? [h('dt', {}, 'Orientação técnica'), h('dd', { class: 'pre' }, t.orientacao_tecnica)] : null,
      t.observacao ? [h('dt', {}, 'Observação'), h('dd', { class: 'pre' }, t.observacao)] : null),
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
    h('h3', {}, 'Atualizar'), atualizar,
    hist.length ? [h('h3', {}, 'Histórico'), h('ul', { class: 'historico' }, hist.map((a) => h('li', {},
      h('small', {}, fmtDataHora(a.em), ' · ', quem(a.usuario_id) || 'sistema'), a.situacao ? [' ', etiqueta(a.situacao)] : null,
      a.comentario ? h('p', { class: 'pre' }, a.comentario) : null)))] : null), { largo: true });
}

const quem = (uid) => st.listas.equipe.find((e) => e.user_id === uid)?.nome || '';

// Janela do apoio técnico em forma de conversa: a demanda inicial fica sempre à vista no topo;
// embaixo vêm com quem está o pedido, as subtarefas, as mensagens em ordem de data e o campo para escrever.
const rascunhos = new Map();   // texto ainda não enviado de cada pedido (não se perde ao criar uma subtarefa)
function janelaApoio(t, hist, subs, depois) {
  const eu = st.eu.id;
  const souSolicitante = t.solicitante_id === eu, souResponsavel = t.responsavel_id === eu;
  const aberto = !encerrada(t);
  const subsAbertas = subs.filter((s) => !encerrada(s));
  const podeVincular = aberto && (eGestor() || souSolicitante || souResponsavel || (t.os_id && podeEditarItemOS(t.os_id, t.os_responsavel_id)));
  let fechar;
  const atualizarTudo = () => { depois && depois(); };
  const reabrir = () => { fechar(); abrirTarefa(t.id, depois); atualizarTudo(); };
  const abrirOutra = (id) => { fechar(); abrirTarefa(id, depois); };

  // com quem está o pedido
  const outro = souSolicitante ? t.responsavel_nome : t.solicitante_nome;
  const minhaVez = aberto && vezDe(t) === eu;
  const vez = !aberto ? null : h('div', { class: `apoio-vez${minhaVez ? ' minha' : ''}` },
    h('strong', {}, minhaVez ? 'Está com você. ' : `Está com ${nomeVez(t)}. `),
    !minhaVez ? null
      : souSolicitante && comQuemPediu(t) ? 'Leia o retorno. Se resolveu, finalize o apoio técnico. Se não, responda na conversa.'
        : houveRetorno(t) ? `${outro || 'Quem pediu'} respondeu na conversa.` : `${outro || 'Quem pediu'} aguarda o seu retorno.`);

  const blocoSubs = subs.length ? h('details', { class: 'apoio-subs', open: subsAbertas.length > 0 },
    h('summary', {}, 'Subtarefas ', h('small', {}, `${t.subtarefas_concluidas} de ${t.subtarefas_total} concluídas`)),
    tabela([
      { rotulo: 'Subtarefa', k: 'descricao', classe: 'texto' },
      { rotulo: 'Responsável', k: 'responsavel_nome' },
      { rotulo: 'Prazo', f: (s) => fmtData(s.prazo), ord: (s) => s.prazo },
      { rotulo: 'Situação', f: etiquetaTarefa, k: 'situacao' },
    ], subs, { aoClicar: (s) => abrirOutra(s.id) })) : null;

  // conversa: mensagens (à direita as minhas) e, no meio, as subtarefas criadas/encerradas e a finalização
  const eventoVisivel = (a) => !/^Situação alterada/.test(a.comentario || '') || ['Concluída', 'Cancelada'].includes(a.situacao) || /^Situação alterada de "(Concluída|Cancelada)"/.test(a.comentario);
  const textoEvento = (a) => (!/^Situação alterada/.test(a.comentario) ? a.comentario
    : a.situacao === 'Concluída' ? 'Apoio técnico finalizado' : a.situacao === 'Cancelada' ? 'Pedido cancelado' : 'Pedido reaberto');
  const itens = [...hist].reverse().filter((a) => a.comentario && (a.tipo !== 'evento' || eventoVisivel(a))).map((a) => (a.tipo === 'evento'
    ? h('div', { class: 'apoio-evento' }, [textoEvento(a), quem(a.usuario_id), fmtDataHora(a.em)].filter(Boolean).join(' · '))
    : h('div', { class: `apoio-msg${a.usuario_id && a.usuario_id === st.eu.user_id ? ' minha' : ''}` },
      h('small', {}, h('strong', {}, quem(a.usuario_id) || 'Sistema'), ' · ', fmtDataHora(a.em)), h('p', { class: 'pre' }, a.comentario))));

  const texto = h('textarea', { rows: 3, placeholder: 'Escreva o retorno ou a dúvida...', 'aria-label': 'Retorno ou dúvida' }, rascunhos.get(t.id) || '');
  texto.addEventListener('input', () => rascunhos.set(t.id, texto.value));
  const enviar = async (e) => {
    const comentario = texto.value.trim();
    if (!comentario) { aviso('Escreva o retorno ou a dúvida antes de enviar.', 'erro'); texto.focus(); return; }
    const b = e.currentTarget; b.disabled = true;
    try {
      await q(sb.from('tarefa_atualizacao').insert({ tarefa_id: t.id, situacao: t.situacao, comentario }));
      rascunhos.delete(t.id);
      aviso((souSolicitante || souResponsavel) && t.solicitante_id !== t.responsavel_id ? `Enviado. O pedido está com ${outro || 'a outra pessoa'}.` : 'Mensagem adicionada à conversa.');
      reabrir();
    } finally { b.disabled = false; }
  };
  const finalizar = async () => {
    if (subsAbertas.length) { aviso(`Este apoio técnico tem ${subsAbertas.length} subtarefa(s) em aberto. Ele só pode ser finalizado depois que todas forem concluídas ou canceladas.`, 'erro'); return; }
    if (texto.value.trim() && !(await confirmar('Há um texto escrito que ainda não foi enviado. Finalizar mesmo assim?'))) return;
    if (!t.respondido_em && !(await confirmar('Este pedido ainda não teve retorno. Finalizar mesmo assim?'))) return;
    await q(sb.from('tarefa').update({ situacao: 'Concluída' }).eq('id', t.id));
    rascunhos.delete(t.id);
    aviso('Apoio técnico finalizado.'); fechar(); atualizarTudo();
  };
  const escrever = aberto ? h('div', { class: 'apoio-escrever' }, texto,
    souSolicitante || souResponsavel ? null : h('p', { class: 'ajuda' }, 'Você não é quem pediu nem quem responde: a sua mensagem entra na conversa, mas não muda com quem está o pedido.'),
    h('div', { class: 'acoes' },
      podeVincular ? h('span', { class: 'esquerda' }, botao('+ Criar subtarefa', () => editarTarefa(null, reabrir, null, t))) : null,
      souSolicitante ? botao('Finalizar apoio técnico', finalizar) : null,
      botao('Adicionar Retorno/Dúvida', enviar, 'primario'))) : null;

  const dado = (rotulo, valor) => (valor ? h('span', {}, `${rotulo} `, h('strong', {}, valor)) : null);
  fechar = abrirJanela('Apoio técnico', h('div', {},
    h('div', { class: 'apoio-demanda' },
      h('div', { class: 'rotulo-detalhe' }, 'Demanda inicial'),
      h('p', { class: 'pre' }, t.descricao),
      etiquetaTarefa(t),
      h('div', { class: 'apoio-dados' },
        t.os_id ? h('a', { href: `#/os/${t.os_id}/tarefas`, onclick: () => fechar() }, `OS ${t.os_numero} · ${t.cliente_curto}`) : h('span', {}, 'Tarefa geral'),
        dado('Pedido por', t.solicitante_nome), dado('Quem responde:', t.responsavel_nome), dado('Criado em', fmtData(t.data_reuniao)),
        dado('Prazo', fmtData(t.prazo)), dado('Prioridade', t.prioridade), encerrada(t) ? dado('Atendido em', fmtData(t.data_atendimento)) : null)),
    vez,
    t.tarefa_pai_id ? h('p', {}, 'Tarefa de origem: ', h('a', { href: '#', onclick: (e) => { e.preventDefault(); abrirOutra(t.tarefa_pai_id); } }, resumo(t.tarefa_pai_descricao, 120) || 'Abrir')) : null,
    t.orientacao_tecnica ? [h('div', { class: 'rotulo-detalhe' }, 'Orientação técnica'), h('p', { class: 'pre' }, t.orientacao_tecnica)] : null,
    t.observacao ? [h('div', { class: 'rotulo-detalhe' }, 'Observação'), h('p', { class: 'pre' }, t.observacao)] : null,
    blocoSubs,
    h('div', { class: 'apoio-titulo' }, h('h3', {}, 'Conversa'), eGestor() ? botao('Editar pedido', () => { fechar(); editarTarefa(t, depois); }) : null),
    itens.length ? itens : h('p', { class: 'vazio' }, 'Nenhuma mensagem ainda.'),
    escrever), { largo: true, semFoco: true });
}

export async function paginaTarefas(el) {
  const tecnico = perfil() === 'tecnico';
  const resp = h('select', {}, h('option', { value: '' }, 'Todos os responsáveis'), h('option', { value: 'pedi' }, 'Apoios técnicos que pedi'),
    opcoesEquipe().map(([v, t]) => h('option', { value: v }, t)));
  if (tecnico) resp.value = st.eu.id;
  const sit = h('select', {}, h('option', { value: 'abertas' }, 'Abertas'), h('option', { value: '' }, 'Todas'), SIT_TAREFA.filter((s) => s !== 'Respondida').map((s) => h('option', {}, s)));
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
    // apoio técnico em aberto: com quem responde ou com quem pediu
    else if (sit.value === 'Apoio técnico') c = c.in('situacao', ['Apoio técnico', 'Respondida']);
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
    // no Apoio Técnico, em vez do responsável, com quem está o pedido (nas subtarefas dele, o responsável)
    const colunasApoio = colunas.map((c) => (c.rotulo !== 'Resp.' ? c : { rotulo: 'Com quem está',
      f: (t) => (t.solicitante_id ? h('strong', { class: nomeVez(t) === 'Você' ? 'txt-amarelo' : '' }, nomeVez(t)) : t.responsavel_nome),
      ord: (t) => (t.solicitante_id ? nomeVez(t) : t.responsavel_nome) }));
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
        tabela(nome === 'Apoio Técnico' ? colunasApoio : colunas, raiz, { filhos: arv.filhos, abrir: (t) => t._contexto, classeLinha: (t) => [t._contexto ? 'contexto' : null, t._contexto ? null : classeAlerta(t)].filter(Boolean).join(' ') || null,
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
  h('div', { class: 'filtros' }, resp, sit, prio, periodo('Criada de', criadoDe, criadoAte), periodo('Atualizada de', atualDe, atualAte), limparFiltros), caixaAlertas, area);
  await carregar();
}
