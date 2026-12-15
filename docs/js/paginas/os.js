import {
  sb, st, h, limpar, q, aviso, tabela, etiqueta, fmtData, fmtDataHora, fmtReais, botao, secao, cartao,
  abrirJanela, formulario, editarRegistro, confirmar, opcoesEquipe, opcoesCliente, opcoesLista, nomeEquipe,
  eGestor, eFinanceiro, perfil, carregarListas,
  chaveOS,
} from '../base.js';
import { editarPrazo, colunasPrazo, ordenarPrazos, podeAbrirPrazo } from './prazos.js';
import { editarAtividade, colunasCronograma, editarCronogramaEmTabela, atividadesDaOS, ordenarCronogramaOS } from './cronograma.js';
import { editarTarefa, abrirTarefa, etiquetaTarefa, textoTarefa, pedirApoio, arvoreTarefas } from './tarefas.js';
import { abaFinanceiro } from './financeiro.js';
import { dadosOsDaProposta } from './propostas.js';
import { escopoDoDocx, chaveServico } from '../escopo-word.js';
import { sugerirPalavras, listaPalavras, textoPalavras, unir, chavePalavra } from '../palavras-chave.js';

export const SIT_TECNICA = ['Não iniciado', 'Em andamento', 'Paralisado', 'Finalizado', 'Cancelado'];
export const SIT_COMERCIAL = ['Em aberto', 'Paralisado', 'Encerrado', 'Cancelado'];
const UFS = 'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ');

// ================================================================== lista
export async function paginaListaOS(el) {
  const todas = await q(sb.from('v_os').select('id,numero,titulo,cliente_curto,cliente_nome,local,municipio,responsavel_id,responsavel_iniciais,sit_tecnica,sit_comercial,sit_contrato,sit_tecnica_detalhe,data_aceite,revisar_migracao,categoria_id,subcategoria_id,categoria,subcategoria,palavras_chave').order('id', { ascending: false }));
  const params = new URLSearchParams((location.hash.split('?')[1]) || '');
  const busca = h('input', { type: 'search', placeholder: 'Buscar por nº, título, cliente, local ou palavra-chave' });
  // filtro por palavra-chave: todas as palavras das OS, sem repetir, em ordem alfabética
  const todasPalavras = unir(...todas.map((o) => listaPalavras(o.palavras_chave))).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const palavra = h('select', {}, h('option', { value: '' }, 'Todas as palavras-chave'), todasPalavras.map((p) => h('option', { value: chavePalavra(p) }, p)));

  const contrato = h('select', {}, ['Ativo', 'Paralisado', 'Encerrado', 'Cancelado', 'Todos'].map((s) => h('option', {}, s)));
  const resp = h('select', {}, h('option', { value: '' }, 'Todos os responsáveis'), opcoesEquipe().map(([v, t]) => h('option', { value: v }, t)));
  const revisar = h('input', { type: 'checkbox', checked: params.has('revisar') });
  const cat = h('select', {}, h('option', { value: '' }, 'Todas as categorias'), opcoesLista('os_categoria', 'descricao', false).map(([v, t]) => h('option', { value: v }, t)));
  const subcat = h('select', {}, h('option', { value: '' }, 'Todas as subcategorias'));
  cat.addEventListener('change', () => {
    limpar(subcat, h('option', { value: '' }, 'Todas as subcategorias'),
      (st.listas.os_subcategoria || []).filter((x) => String(x.categoria_id) === cat.value).map((x) => h('option', { value: x.id }, x.descricao)));
  });
  if (params.has('revisar')) contrato.value = 'Todos';
  // vindo de uma etiqueta de palavra-chave: mostra todas as OS com ela, de qualquer situação
  if (params.get('palavra')) { palavra.value = chavePalavra(params.get('palavra')); contrato.value = 'Todos'; }
  if (perfil() === 'tecnico') resp.value = st.eu.id;
  const area = h('div');

  function filtrar() {
    const b = busca.value.trim().toLowerCase();
    const linhas = todas.filter((o) =>
      (contrato.value === 'Todos' || o.sit_contrato === contrato.value) &&
      (!resp.value || String(o.responsavel_id) === resp.value) &&
      (!revisar.checked || o.revisar_migracao) &&
      (!cat.value || String(o.categoria_id) === cat.value) &&
      (!subcat.value || String(o.subcategoria_id) === subcat.value) &&
      (!palavra.value || listaPalavras(o.palavras_chave).some((p) => chavePalavra(p) === palavra.value)) &&
      (!b || [o.numero, o.titulo, o.cliente_curto, o.cliente_nome, o.local, o.municipio, o.categoria, o.subcategoria, o.palavras_chave].some((x) => x && x.toLowerCase().includes(b))));
    limpar(area, h('p', { class: 'contagem' }, `${linhas.length} OS`), tabela([
      { rotulo: 'Nº', k: 'numero', ord: (o) => chaveOS(o.numero) },
      { rotulo: 'Cliente', k: 'cliente_curto' },
      { rotulo: 'Título', k: 'titulo', f: (o) => [o.titulo, o.revisar_migracao ? h('span', { class: 'etq roxo', title: o.revisar_migracao }, 'revisar') : null], classe: 'texto titulo-os' },
      { rotulo: 'Categoria', classe: 'col-categoria', ord: (o) => [o.categoria, o.subcategoria].join(' '), f: (o) => o.categoria ? [o.categoria, o.subcategoria ? h('small', { class: 'bloco' }, o.subcategoria) : null] : '' },
      { rotulo: 'Resp.', k: 'responsavel_iniciais' },
      { rotulo: 'Técnica', f: (o) => etiqueta(o.sit_tecnica) },
      { rotulo: 'Comercial', f: (o) => etiqueta(o.sit_comercial) },
      { rotulo: 'Contrato', f: (o) => etiqueta(o.sit_contrato) },
    ], linhas, { aoClicar: (o) => { location.hash = `#/os/${o.id}`; } }));
  }
  [busca, contrato, resp, revisar, cat, subcat, palavra].forEach((c) => c.addEventListener('input', filtrar));
  cat.addEventListener('change', filtrar);

  limpar(el,
    h('div', { class: 'titulo-pagina' }, h('h1', {}, 'Ordens de serviço'), eGestor() ? botao('Nova OS', () => novaOS(), 'primario') : null),
    h('div', { class: 'filtros' }, busca, h('label', {}, 'Contrato ', contrato), resp, cat, subcat, palavra,
      eGestor() ? h('label', { class: 'marcar' }, revisar, ' Só as que precisam de revisão') : null),
    area);
  filtrar();
  // vindo da proposta: "Criar OS com estes dados"
  if (params.has('nova') && eGestor()) {
    history.replaceState(null, '', '#/os');
    const pid = Number(params.get('proposta')) || null;
    if (pid) { const r = await dadosOsDaProposta(pid); if (r.novoCliente) await carregarListas(); novaOS(r.valores, pid); } else novaOS();
  }
}

// ================================================================== formulários da OS
async function contatosDoCliente(clienteId) {
  if (!clienteId) return [];
  return q(sb.from('contato').select('id,nome').eq('cliente_id', clienteId).order('nome'));
}

function camposDados(contatos, { tecnico = false } = {}) {
  return [
    { k: 'numero', rotulo: 'Nº da OS' },
    { k: 'proposta', rotulo: 'Nº da proposta' },
    { k: 'titulo', rotulo: 'Título', largura: 2, obrig: true },
    { k: 'categoria_id', rotulo: 'Categoria', tipo: 'opcoes', opcoes: () => opcoesLista('os_categoria'),
      ajuda: eGestor() ? 'Lista editável em Cadastros > Categorias e subcategorias de OS.' : null },
    { k: 'subcategoria_id', rotulo: 'Subcategoria', tipo: 'opcoes', opcoes: () => opcoesLista('os_subcategoria') },
    { k: 'cliente_id', rotulo: 'Cliente', tipo: 'opcoes', opcoes: opcoesCliente, obrig: true, largura: 2, desativado: tecnico },
    { k: 'contato_id', rotulo: 'Contato (representante)', tipo: 'opcoes', opcoes: contatos.map((c) => [c.id, c.nome]) },
    { k: 'responsavel_id', rotulo: 'Responsável técnico', tipo: 'opcoes', opcoes: opcoesEquipe, desativado: tecnico },
    { k: 'data_aceite', rotulo: 'Data do aceite', tipo: 'data' },
    { k: 'tipo_aceite', rotulo: 'Tipo de aceite', sugestoes: ['Contrato assinado', 'Pagamento aceite', 'Acordo diretoria'] },
    { k: 'data_termino', rotulo: 'Data de término', tipo: 'data' },
    { k: 'prazo_contratual', rotulo: 'Prazo contratual', ajuda: 'Ex.: 30 dias úteis' },
    { k: 'local', rotulo: 'Local / empreendimento', largura: 2 },
    { k: 'local_endereco', rotulo: 'Endereço do local', tipo: 'area', linhas: 2 },
    { k: 'municipio', rotulo: 'Município' },
    { k: 'uf', rotulo: 'UF', tipo: 'opcoes', opcoes: UFS, numerico: false, padrao: 'SP' },
    { k: 'dropbox_url', rotulo: 'Link da pasta no Dropbox', tipo: 'url', largura: 2 },
  ];
}

// link do contrato: só coordenação/diretoria e financeiro veem (tabela os_contrato, protegida no banco)
const CAMPO_CONTRATO = { k: 'contrato_url', rotulo: 'Link do contrato no Dropbox', tipo: 'url', largura: 2,
  ajuda: 'Só a coordenação/diretoria e o financeiro veem este link.' };

function editarContrato(os, atual, depois) {
  let fechar;
  const form = formulario([CAMPO_CONTRATO], { contrato_url: atual }, {
    aoSalvar: async (d) => {
      await q(sb.from('os_contrato').upsert({ os_id: os.id, contrato_url: d.contrato_url, atualizado_em: new Date().toISOString() }));
      aviso('Link do contrato salvo.'); fechar(); depois();
    },
  });
  fechar = abrirJanela('Link do contrato', form);
}

// a subcategoria mostra só as opções da categoria escolhida
function ligarCategoria(form) {
  const cat = form.ctrls.categoria_id, sub = form.ctrls.subcategoria_id;
  const atualizar = () => {
    const atual = sub.value;
    const ops = (st.listas.os_subcategoria || []).filter((x) => String(x.categoria_id) === cat.value && (x.ativo !== false || String(x.id) === atual));
    limpar(sub, h('option', { value: '' }, cat.value ? (ops.length ? '—' : 'Nenhuma subcategoria cadastrada') : 'Escolha a categoria primeiro'),
      ops.map((x) => h('option', { value: x.id }, x.descricao)));
    sub.value = ops.some((x) => String(x.id) === atual) ? atual : '';
  };
  cat.addEventListener('change', atualizar);
  atualizar();
}

function ligarClienteContato(form) {
  ligarCategoria(form);
  const cli = form.ctrls.cliente_id, con = form.ctrls.contato_id;
  cli.addEventListener('change', async () => {
    const lista = await contatosDoCliente(Number(cli.value));
    limpar(con, h('option', { value: '' }, '—'), lista.map((c) => h('option', { value: c.id }, c.nome)));
  });
}

// Nova OS. Pode importar os dados de uma proposta (cliente, contato, título, categoria, local...).
async function novaOS(valores = {}, propostaId = null) {
  let fechar;
  const propostas = await q(sb.from('proposta').select('id,numero,titulo,contratante_nome,situacao').is('os_id', null)
    .not('situacao', 'in', '("Não aprovada","Cancelada")').order('ano', { ascending: false }).order('sequencial', { ascending: false }).limit(300));
  const escolha = h('select', {}, h('option', { value: '' }, '— não importar —'),
    propostas.map((p) => h('option', { value: p.id, selected: p.id === propostaId }, `${p.numero} · ${p.contratante_nome || ''} · ${p.titulo}${p.situacao === 'Aprovada' ? ' (aprovada)' : ''}`)));
  escolha.addEventListener('change', async () => {
    if (!escolha.value) return;
    escolha.disabled = true;
    try {
      const r = await dadosOsDaProposta(Number(escolha.value));
      if (r.novoCliente) { await carregarListas(); aviso('Cliente cadastrado com os dados da proposta.'); }
      fechar(); novaOS({ ...valores, ...Object.fromEntries(Object.entries(r.valores).filter(([, v]) => v != null)) }, Number(escolha.value));
    } finally { escolha.disabled = false; }
  });
  const importar = h('div', { class: 'importar-proposta' },
    h('label', { class: 'campo' }, h('span', {}, 'Importar dados de uma proposta'), escolha,
      h('small', {}, propostaId ? 'Dados importados. Confira e complete antes de salvar.' : 'Preenche cliente, contato, título, categoria e local. Se o cliente não existir, ele é cadastrado.')));
  const form = formulario([
    ...camposDados([]),
    { k: 'sit_tecnica', rotulo: 'Situação técnica', tipo: 'opcoes', opcoes: SIT_TECNICA, obrig: true, numerico: false, padrao: 'Não iniciado' },
    { k: 'sit_comercial', rotulo: 'Situação comercial', tipo: 'opcoes', opcoes: SIT_COMERCIAL, obrig: true, numerico: false, padrao: 'Em aberto' },
    eFinanceiro() ? CAMPO_CONTRATO : null,
  ].filter(Boolean), valores, {
    aoSalvar: async (dados) => {
      const contrato = dados.contrato_url; delete dados.contrato_url;
      const nova = await q(sb.from('os').insert(dados).select('id').single());
      if (propostaId) await q(sb.from('proposta').update({ os_id: nova.id, cliente_id: dados.cliente_id, situacao: 'Aprovada' }).eq('id', propostaId));
      if (contrato) await q(sb.from('os_contrato').upsert({ os_id: nova.id, contrato_url: contrato }));
      const { count } = await sb.from('cronograma').select('id', { count: 'exact', head: true }).eq('os_id', nova.id);
      aviso(count ? `OS criada com um cronograma preliminar de ${count} atividades. Confira na aba Cronograma.` : 'OS criada.');
      fechar(); location.hash = count ? `#/os/${nova.id}/cronograma` : `#/os/${nova.id}`;
    },
  });
  ligarClienteContato(form);
  // contatos do cliente importado
  if (valores.cliente_id) {
    const lista = await contatosDoCliente(valores.cliente_id);
    limpar(form.ctrls.contato_id, h('option', { value: '' }, '—'), lista.map((c) => h('option', { value: c.id, selected: c.id === valores.contato_id }, c.nome)));
  }
  fechar = abrirJanela('Nova ordem de serviço', h('div', {}, importar, form), { largo: true });
}

// ================================================================== detalhe da OS
const ABAS = [
  ['dados', 'Dados'], ['escopo', 'Escopo'], ['cronograma', 'Cronograma'], ['prazos', 'Prazos'], ['andamento', 'Andamento'], ['tarefas', 'Tarefas'],
  ['financeiro', 'Financeiro'], ['processos', 'Documentos|Processos'], ['produtos', 'Produtos técnicos'],
  ['link', 'Link do cliente'], ['historico', 'Histórico'],
];

export async function paginaOS(el, id, aba = 'dados') {
  id = Number(id);
  const os = await q(sb.from('v_os').select('*').eq('id', id).maybeSingle());
  if (!os) { limpar(el, h('div', { class: 'alerta erro' }, 'OS não encontrada ou sem permissão de acesso.')); return; }
  os.cliente_codigo = (await q(sb.from('cliente').select('codigo').eq('id', os.cliente_id).maybeSingle()))?.codigo || null;
  const podeEditar = eGestor() || os.responsavel_id === st.eu.id;
  // serviço terminado (técnico e comercial) com ART não baixada = pendência
  const artsPendentes = os.sit_contrato === 'Encerrado'
    ? await q(sb.from('processo').select('referencia').eq('os_id', id).eq('natureza', 'ART').eq('art_baixada', false)) : [];
  const ctx = { os, podeEditar, recarregar: () => paginaOS(el, id, aba) };
  const corpo = h('div', { class: 'aba-corpo' });

  limpar(el,
    h('div', { class: 'migalha' }, h('a', { href: '#/os' }, 'Ordens de serviço'), ' / ', os.numero || `#${os.id}`),
    h('div', { class: 'cabecalho-os' },
      h('div', {}, h('h1', {}, `OS ${os.numero || '#' + os.id}`), h('p', { class: 'subtitulo' }, os.titulo),
        h('p', { class: 'cliente-linha' }, h('a', { href: `#/clientes/${os.cliente_id}` }, os.cliente_nome),
          os.responsavel_nome ? ` · Responsável: ${os.responsavel_nome}` : '')),
      h('div', { class: 'situacoes' },
        h('div', {}, h('small', {}, 'Técnica'), etiqueta(os.sit_tecnica)),
        h('div', {}, h('small', {}, 'Comercial'), etiqueta(os.sit_comercial)),
        h('div', {}, h('small', {}, 'Contrato'), etiqueta(os.sit_contrato, 'forte')),
        (podeEditar || eFinanceiro()) ? botao('Alterar situação', () => alterarSituacao(os, ctx.recarregar), 'pequeno') : null)),
    artsPendentes.length ? h('div', { class: 'alerta erro' }, h('strong', {}, 'Pendência: '),
      `serviço terminado, mas ${artsPendentes.length > 1 ? 'há ARTs ainda não baixadas' : 'a ART ainda não foi baixada'}`,
      artsPendentes.some((a) => a.referencia) ? ` (${artsPendentes.map((a) => a.referencia).filter(Boolean).join(', ')})` : '', '. ',
      h('a', { href: `#/os/${id}/processos` }, 'Ver em Documentos|Processos')) : null,
    os.revisar_migracao ? h('div', { class: 'alerta roxo' }, h('strong', {}, 'Revisar: '), os.revisar_migracao) : null,
    h('nav', { class: 'abas' }, ABAS.filter(([, , p]) => !p || p()).map(([k, t]) =>
      h('a', { href: `#/os/${id}/${k}`, class: k === aba ? 'ativa' : '' }, t))),
    corpo);

  const funcoes = { dados: abaDados, escopo: abaEscopo, cronograma: abaCronograma, prazos: abaPrazos, andamento: abaAndamento, tarefas: abaTarefas,
    financeiro: abaFinanceiro, processos: abaProcessos, produtos: abaProdutos, link: abaLink, historico: abaHistorico };
  await (funcoes[aba] || abaDados)(corpo, ctx);
}

function alterarSituacao(os, depois) {
  const tec = eGestor() || (perfil() === 'tecnico' && os.responsavel_id === st.eu.id);
  const com = eFinanceiro();
  let fechar;
  const form = formulario([
    { k: 'sit_tecnica', rotulo: 'Situação técnica', tipo: 'opcoes', opcoes: SIT_TECNICA, obrig: true, numerico: false, desativado: !tec },
    { k: 'sit_tecnica_detalhe_id', rotulo: 'Detalhe da situação técnica', tipo: 'opcoes', opcoes: () => opcoesLista('os_situacao_detalhe'), desativado: !tec },
    { k: 'sit_comercial', rotulo: 'Situação comercial', tipo: 'opcoes', opcoes: SIT_COMERCIAL, obrig: true, numerico: false, desativado: !com },
    { tipo: 'info', rotulo: 'A situação do contrato é calculada: "Cancelado" quando técnica, detalhe técnico e comercial estiverem cancelados; "Encerrado" quando a técnica estiver Finalizada (ou Cancelada) e a comercial Encerrada; "Paralisado" quando a técnica, o detalhe técnico ou a comercial estiver paralisado.' },
    eGestor() && os.revisar_migracao ? { k: 'revisada', rotulo: 'Marcar como revisada (some o aviso da importação)', tipo: 'marcar' } : null,
  ].filter(Boolean), os, {
    aoSalvar: async (d) => {
      if (d.revisada) d.revisar_migracao = null;
      delete d.revisada;
      await q(sb.from('os').update(d).eq('id', os.id));
      aviso('Situação atualizada.'); fechar(); depois();
    },
  });
  fechar = abrirJanela('Alterar situação', form);
}

// ------------------------------------------------------------------ Dados
async function abaDados(el, { os, podeEditar, recarregar }) {
  const item = (rot, val) => val ? [h('dt', {}, rot), h('dd', {}, val)] : null;
  const contrato = eFinanceiro() ? (await q(sb.from('os_contrato').select('contrato_url').eq('os_id', os.id).maybeSingle()))?.contrato_url : null;
  const abrirLink = (u, txt) => /^https?:\/\//.test(u) ? h('a', { href: u, target: '_blank', rel: 'noopener' }, txt) : u;
  limpar(el, secao('Dados da OS',
    podeEditar ? botao('Editar dados', async () => {
      const contatos = await contatosDoCliente(os.cliente_id);
      const form = editarRegistro({ titulo: 'dados da OS', tabela: 'os', registro: os, podeExcluir: eGestor(),
        campos: camposDados(contatos, { tecnico: !eGestor() }), depois: recarregar });
      ligarClienteContato(form);
    }) : null,
    h('dl', { class: 'detalhes' },
      item('Nº da OS', os.numero), item('Proposta', os.proposta), item('Cliente', os.cliente_nome),
      item('Categoria', os.categoria), item('Subcategoria', os.subcategoria),
      item('Contato', os.contato_nome), item('Responsável técnico', os.responsavel_nome),
      item('Data do aceite', fmtData(os.data_aceite)), item('Tipo de aceite', os.tipo_aceite),
      item('Término', fmtData(os.data_termino)), item('Prazo contratual', os.prazo_contratual),
      item('Local', os.local), item('Endereço do local', os.local_endereco),
      item('Município/UF', [os.municipio, os.uf].filter(Boolean).join(' / ')), item('Código do cliente', os.cliente_codigo),
      item('Palavras-chave', listaPalavras(os.palavras_chave).length ? chipsPalavras(os.palavras_chave) : null),
      item('Detalhe da situação técnica', os.sit_tecnica_detalhe),
      item('Situação atualizada em', fmtData(os.situacao_atualizada_em)),
      item('Pasta no Dropbox', os.dropbox_url ? h('a', { href: os.dropbox_url, target: '_blank', rel: 'noopener' }, 'Abrir pasta') : null),
      eFinanceiro() ? [h('dt', {}, 'Contrato (Dropbox)'), h('dd', {},
        contrato ? abrirLink(contrato, 'Abrir contrato') : h('span', { class: 'txt-cinza' }, 'não informado'), ' ',
        h('button', { class: 'btn-link', onclick: () => editarContrato(os, contrato, recarregar) }, contrato ? 'alterar' : 'incluir link'),
        h('small', { class: 'bloco txt-cinza' }, 'Visível só para coordenação/diretoria e financeiro.'))] : null)));
}

// ------------------------------------------------------------------ Escopo
// Importa o escopo técnico do arquivo Word (.docx) da proposta: cada serviço da seção
// "Escopo técnico" vira um item (serviço + descrição). Mostra a prévia para conferir antes de gravar.
function importarEscopoWord(os, linhasAtuais, depois) {
  const arquivo = h('input', { type: 'file', accept: '.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
  const previa = h('div');
  const fechar = abrirJanela('Importar escopo do Word da proposta', h('div', {},
    h('p', { class: 'ajuda' }, 'Escolha o arquivo Word (.docx) da proposta. O sistema lê a seção "Escopo técnico": cada serviço vira um item e os tópicos abaixo dele viram a descrição. Confira antes de gravar. O PDF não serve, só o Word.'),
    h('label', { class: 'campo' }, h('span', {}, 'Arquivo da proposta (.docx)'), arquivo), previa), { extraLargo: true });

  arquivo.addEventListener('change', async () => {
    const f = arquivo.files[0];
    if (!f) return;
    limpar(previa, h('p', { class: 'ajuda' }, 'Lendo o arquivo...'));
    let r;
    try { r = await escopoDoDocx(new Uint8Array(await f.arrayBuffer())); }
    catch (e) { console.error(e); limpar(previa, h('div', { class: 'alerta erro' }, e.message || 'Não consegui ler este arquivo.')); return; }
    if (!r.itens.length) { limpar(previa, h('div', { class: 'alerta erro' }, r.aviso)); return; }
    montarPrevia(f.name, r.itens);
  });

  function montarPrevia(nomeArquivo, itens) {
    const catalogo = new Map((st.listas.servico || []).map((s) => [chaveServico(s.descricao), s]));
    const idLista = 'dl-servicos-' + Math.random().toString(36).slice(2, 7);
    const numeroProposta = String(os.proposta || '').replace(/\D/g, '');
    const outraProposta = numeroProposta && !nomeArquivo.replace(/\D/g, ' ').split(' ').includes(numeroProposta);
    const situacao = (titulo) => {
      if (catalogo.has(chaveServico(titulo))) return ['já está no catálogo de serviços', 'verde'];
      return eGestor() ? ['serviço novo: será incluído no catálogo', 'laranja'] : ['não está no catálogo: o nome vai no início da descrição', 'laranja'];
    };
    const linhas = itens.map((it) => {
      const usar = h('input', { type: 'checkbox', checked: true });
      const titulo = h('input', { type: 'text', value: it.titulo, list: idLista, required: true });
      const descricao = h('textarea', { rows: Math.min(10, Math.max(3, it.descricao.split('\n').length + 1)) }, it.descricao);
      const marca = h('small');
      // palavras-chave: as do catálogo; se o serviço é novo (ou está sem), o sistema sugere pelo nome
      const palavras = h('textarea', { rows: 2, placeholder: 'Uma por linha. Em branco = não entra nas palavras-chave da OS.' });
      let sugerido = null;
      const sugerir = () => {
        if (sugerido !== null && palavras.value !== sugerido) return; // a pessoa já mexeu: não troca mais
        const doCatalogo = listaPalavras(catalogo.get(chaveServico(titulo.value))?.palavras_chave);
        sugerido = textoPalavras(doCatalogo.length ? doCatalogo : sugerirPalavras(titulo.value));
        palavras.value = sugerido;
      };
      const atualizar = () => { const [t, c] = situacao(titulo.value); marca.textContent = t; marca.className = 'etq ' + c; sugerir(); };
      titulo.addEventListener('input', atualizar); atualizar();
      const bloco = h('div', { class: 'item-importar' },
        h('label', { class: 'marcar' }, usar, ' Importar este item'),
        h('label', { class: 'campo' }, h('span', {}, 'Serviço'), titulo, marca),
        h('label', { class: 'campo' }, h('span', {}, 'Palavras-chave (vão para a OS)'), palavras),
        h('label', { class: 'campo' }, h('span', {}, 'Descrição'), descricao));
      usar.addEventListener('change', () => bloco.classList.toggle('desligado', !usar.checked));
      return { usar, titulo, descricao, palavras, bloco };
    });
    const modo = linhasAtuais.length ? h('select', {},
      h('option', { value: 'acrescentar' }, `Acrescentar depois dos ${linhasAtuais.length} itens atuais`),
      h('option', { value: 'substituir' }, `Substituir os ${linhasAtuais.length} itens atuais`)) : null;
    const gravar = botao('Gravar escopo', async () => {
      const escolhidos = linhas.filter((l) => l.usar.checked && l.titulo.value.trim());
      if (!escolhidos.length) { aviso('Marque pelo menos um item.', 'erro'); return; }
      const substituir = modo?.value === 'substituir';
      if (substituir && !(await confirmar(`Apagar os ${linhasAtuais.length} itens atuais do escopo e gravar os ${escolhidos.length} do arquivo?`))) return;
      gravar.disabled = true;
      try {
        const registros = [], palavrasOS = [];
        let ordem = substituir ? 0 : Math.max(0, ...linhasAtuais.map((l) => l.ordem || 0));
        for (const l of escolhidos) {
          const nome = l.titulo.value.trim().replace(/\s+/g, ' ');
          const palavras = listaPalavras(l.palavras.value);
          palavrasOS.push(palavras);
          let servico = catalogo.get(chaveServico(nome));
          if (!servico && eGestor()) {
            servico = await q(sb.from('servico').insert({ descricao: nome, palavras_chave: textoPalavras(palavras) || null }).select('*').single());
            catalogo.set(chaveServico(nome), servico);
            st.listas.servico = [...(st.listas.servico || []), servico].sort((a, b) => a.descricao.localeCompare(b.descricao, 'pt-BR'));
          } else if (servico && eGestor() && palavras.length && !listaPalavras(servico.palavras_chave).length) {
            // serviço do catálogo ainda sem palavras-chave: guarda as desta importação
            await q(sb.from('servico').update({ palavras_chave: textoPalavras(palavras) }).eq('id', servico.id));
            servico.palavras_chave = textoPalavras(palavras);
          }
          const texto = l.descricao.value.trim();
          registros.push({ os_id: os.id, servico_id: servico?.id ?? null, ordem: ++ordem,
            descricao: servico ? (texto || null) : [nome.toLocaleUpperCase('pt-BR'), texto].filter(Boolean).join('\n') });
        }
        if (substituir) await q(sb.from('os_escopo').delete().eq('os_id', os.id));
        await q(sb.from('os_escopo').insert(registros));
        const novas = await somarPalavrasNaOS(os.id, palavrasOS.flat());
        aviso(`Escopo importado: ${registros.length} ${registros.length === 1 ? 'item' : 'itens'}` + (novas ? `, ${novas} palavra(s)-chave nova(s) na OS.` : '.'));
        fechar(); depois();
      } finally { gravar.disabled = false; }
    }, 'primario');
    limpar(previa,
      outraProposta ? h('div', { class: 'alerta laranja' }, `Atenção: esta OS é da proposta ${os.proposta}, e o nome do arquivo não tem esse número. Confira se é o arquivo certo.`) : null,
      h('p', { class: 'ajuda' }, `${itens.length} ${itens.length === 1 ? 'item encontrado' : 'itens encontrados'} em "${nomeArquivo}". Você pode mudar o nome do serviço (a lista sugere os do catálogo), as palavras-chave, a descrição ou desmarcar o que não entra. As palavras-chave de cada serviço são somadas às da OS; as de um serviço novo também ficam guardadas no catálogo.`),
      h('datalist', { id: idLista }, (st.listas.servico || []).filter((s) => s.ativo !== false).map((s) => h('option', { value: s.descricao }))),
      linhas.map((l) => l.bloco),
      h('div', { class: 'acoes' }, modo ? h('label', { class: 'campo esquerda' }, modo) : null, gravar));
  }
}

// palavras-chave da OS como etiquetas; clicar leva para a lista de OS com a mesma palavra
function chipsPalavras(txt) {
  return h('span', { class: 'palavras-chave' }, listaPalavras(txt).map((p) =>
    h('a', { class: 'etq azul', href: `#/os?palavra=${encodeURIComponent(p)}`, title: 'Ver as OS com esta palavra-chave' }, p)));
}

// Soma palavras às da OS (sem repetir) e grava. Devolve quantas entraram.
async function somarPalavrasNaOS(osId, palavras) {
  if (!palavras.length) return 0;
  const atual = listaPalavras((await q(sb.from('os').select('palavras_chave').eq('id', osId).single())).palavras_chave);
  const juntas = unir(atual, palavras);
  if (juntas.length === atual.length) return 0;
  await q(sb.from('os').update({ palavras_chave: textoPalavras(juntas) }).eq('id', osId));
  return juntas.length - atual.length;
}

function editarPalavrasOS(os, linhas, depois) {
  let fechar;
  const doEscopo = unir(...linhas.map((l) => listaPalavras(l.servico?.palavras_chave)));
  const form = formulario([
    { k: 'palavras_chave', rotulo: 'Palavras-chave (uma por linha)', tipo: 'area', linhas: 8,
      ajuda: 'O sistema soma sozinho as palavras-chave dos serviços quando o escopo é gravado ou importado. Aqui você pode acrescentar, tirar ou corrigir.' },
  ], { palavras_chave: os.palavras_chave || '' }, {
    aoSalvar: async (d) => {
      await q(sb.from('os').update({ palavras_chave: textoPalavras(unir(listaPalavras(d.palavras_chave))) || null }).eq('id', os.id));
      aviso('Palavras-chave salvas.'); fechar(); depois();
    },
  });
  const campo = form.ctrls.palavras_chave;
  fechar = abrirJanela('Palavras-chave da OS', h('div', {}, form,
    doEscopo.length ? h('p', { class: 'ajuda' }, 'Dos serviços do escopo: ', doEscopo.join(', '), ' ',
      h('button', { class: 'btn-link', type: 'button', onclick: () => { campo.value = textoPalavras(unir(listaPalavras(campo.value), doEscopo)); } }, 'somar estas')) : null));
}

async function abaEscopo(el, { os, podeEditar, recarregar }) {
  const linhas = await q(sb.from('os_escopo').select('*, servico(descricao,area,palavras_chave)').eq('os_id', os.id).order('ordem').order('id'));
  let servicoEscolhido = null;
  const editar = (r) => editarRegistro({ titulo: 'item do escopo', tabela: 'os_escopo', registro: r, extras: { os_id: os.id },
    campos: [
      { k: 'servico_id', rotulo: 'Serviço', tipo: 'opcoes', opcoes: () => opcoesLista('servico', (s) => `${s.descricao} (${s.area || '—'})`), obrig: true, largura: 2 },
      { k: 'ordem', rotulo: 'Ordem', tipo: 'numero', padrao: linhas.length + 1 },
      { k: 'descricao', rotulo: 'Descrição', tipo: 'area', linhas: 8 },
    ],
    antesDeSalvar: (d) => { servicoEscolhido = d.servico_id; return d; },
    // as palavras-chave do serviço escolhido entram na OS
    depois: async () => {
      const s = servicoEscolhido && await q(sb.from('servico').select('palavras_chave').eq('id', servicoEscolhido).single());
      const novas = s ? await somarPalavrasNaOS(os.id, listaPalavras(s.palavras_chave)) : 0;
      if (novas) aviso(`${novas} palavra(s)-chave nova(s) na OS.`);
      recarregar();
    } });
  limpar(el,
    secao('Palavras-chave da OS',
      podeEditar ? botao('Editar palavras-chave', () => editarPalavrasOS(os, linhas, recarregar)) : null,
      listaPalavras(os.palavras_chave).length ? chipsPalavras(os.palavras_chave)
        : h('p', { class: 'vazio' }, 'Nenhuma palavra-chave. Elas vêm sozinhas dos serviços do escopo (Cadastros > Serviços).')),
    secao('Escopo técnico',
    podeEditar ? h('div', { class: 'acoes-topo' }, botao('Incluir item', () => editar(null), 'primario'),
      botao('Importar do Word da proposta', () => importarEscopoWord(os, linhas, recarregar))) : null,
    linhas.length ? h('ol', { class: 'escopo' }, linhas.map((l) => h('li', { onclick: podeEditar ? () => editar(l) : null, class: podeEditar ? 'clicavel' : '' },
      h('strong', {}, l.servico?.descricao || 'Serviço'), l.servico?.area ? h('small', {}, ' · ' + l.servico.area) : '',
      l.descricao ? h('p', { class: 'pre' }, l.descricao) : null))) : h('p', { class: 'vazio' }, 'Nenhum item de escopo cadastrado.')));
}

// ------------------------------------------------------------------ Cronograma
async function abaCronograma(el, ctx) {
  const { os, podeEditar } = ctx;
  const linhas = ordenarCronogramaOS(await q(sb.from('v_cronograma').select('*').eq('os_id', os.id)));
  const recarregar = () => abaCronograma(el, ctx);
  const preliminares = linhas.filter((a) => a.preliminar).length;
  // gerar = abrir a edição em tabela, onde se informa a data inicial e o prazo do contrato
  const gerar = () => editarCronogramaEmTabela(os, linhas, recarregar);
  const validarTudo = async () => {
    await q(sb.from('cronograma').update({ preliminar: false }).eq('os_id', os.id).eq('preliminar', true));
    aviso('Cronograma validado. As atividades já aparecem no link do cliente.'); recarregar();
  };
  limpar(el, secao('Cronograma',
    podeEditar ? botao('Editar em tabela', () => editarCronogramaEmTabela(os, linhas, recarregar), 'primario') : null,
    podeEditar ? botao('Incluir uma atividade', () => editarAtividade(null, os.id, recarregar, os.responsavel_id)) : null,
    podeEditar && !linhas.length && atividadesDaOS(os).length ? botao('Gerar cronograma preliminar', gerar) : null,
    h('p', { class: 'ajuda' }, 'Atividades com período (início e término) para cumprir o escopo técnico desta OS: primeiro as concluídas, depois as em andamento e por último as não iniciadas (cada grupo em ordem de início). ',
      'Cada atividade nova já vem com o técnico responsável pela OS; troque na atividade se for de outra pessoa. ',
      '"Resp." mostra se a ação é da Triunfo ou do Cliente (o cliente vê isso no link dele). ',
      'Use "Editar em tabela" para incluir várias atividades do cadastro de uma vez e ajustar as datas.'),
    preliminares ? h('div', { class: 'alerta roxo' },
      h('span', {}, `${preliminares} atividade(s) preliminar(es), montada(s) automaticamente pela categoria da OS. Confira as datas e valide; enquanto forem preliminares, não aparecem no link do cliente.`),
      podeEditar ? h('button', { class: 'btn pequeno', onclick: validarTudo }, 'Validar cronograma') : null) : null,
    tabela(colunasCronograma({ comOS: false }), linhas, {
      aoClicar: (a) => (podeEditar || a.responsavel_id === st.eu.id) && editarAtividade(a, os.id, recarregar),
      vazio: 'Nenhuma atividade no cronograma.' })));
}

// ------------------------------------------------------------------ Prazos
async function abaPrazos(el, ctx) {
  const { os, podeEditar } = ctx;
  const linhas = ordenarPrazos(await q(sb.from('v_prazo').select('*').eq('os_id', os.id)));
  const recarregar = () => abaPrazos(el, ctx);
  limpar(el, secao('Prazos',
    podeEditar ? botao('Incluir prazo', () => editarPrazo(null, os.id, recarregar), 'primario') : null,
    h('p', { class: 'ajuda' }, 'Datas únicas: prazos de órgãos, comunique-se, entrega de produtos, vencimento do contrato. Os prazos atendidos ficam no final.'),
    tabela(colunasPrazo({ comOS: false }), linhas, {
      aoClicar: (p) => podeAbrirPrazo(p) && editarPrazo(p, os.id, recarregar),
      vazio: 'Nenhum prazo cadastrado.' })));
}

// ------------------------------------------------------------------ Andamento
async function abaAndamento(el, ctx) {
  const { os, podeEditar } = ctx;
  const linhas = await q(sb.from('v_movimentacao').select('*').eq('os_id', os.id).order('data_inicio', { ascending: false }).order('id', { ascending: false }));
  const recarregar = () => abaAndamento(el, ctx);
  const editar = (r) => editarRegistro({ titulo: 'registro de andamento', tabela: 'movimentacao', registro: r, extras: { os_id: os.id },
    campos: [
      { k: 'data_inicio', rotulo: 'Data', tipo: 'data', obrig: true, padrao: new Date().toLocaleDateString('sv-SE') },
      { k: 'data_termino', rotulo: 'Data de término', tipo: 'data' },
      { k: 'detalhe_id', rotulo: 'Tipo de registro', tipo: 'opcoes', opcoes: () => opcoesLista('mov_detalhe') },
      { k: 'tipo_id', rotulo: 'Categoria', tipo: 'opcoes', opcoes: () => opcoesLista('mov_tipo') },
      { k: 'descricao', rotulo: 'Descrição', tipo: 'area', obrig: true, linhas: 5 },
      { k: 'observacao', rotulo: 'Observação interna', tipo: 'area', linhas: 3 },
      { k: 'situacao_id', rotulo: 'Situação', tipo: 'opcoes', opcoes: () => opcoesLista('mov_situacao') },
      { k: 'responsavel_id', rotulo: 'Responsável', tipo: 'opcoes', opcoes: opcoesEquipe, padrao: st.eu.id },
      { k: 'visibilidade', rotulo: 'Quem vê', tipo: 'opcoes', opcoes: [['Interna', 'Interna (só a empresa)'], ['Geral', 'Geral (aparece no link do cliente)']], obrig: true, numerico: false, padrao: 'Interna' },
      { k: 'executor', rotulo: 'Executor', padrao: 'Triunfo Ambiental' },
    ], depois: recarregar });
  limpar(el, secao('Andamento',
    podeEditar ? botao('Registrar andamento', () => editar(null), 'primario') : null,
    linhas.length ? h('ul', { class: 'linha-tempo' }, linhas.map((m) => h('li', { class: podeEditar ? 'clicavel' : '', onclick: podeEditar ? () => editar(m) : null },
      h('div', { class: 'lt-data' }, fmtData(m.data_inicio)),
      h('div', { class: 'lt-corpo' },
        h('div', { class: 'lt-topo' }, h('strong', {}, m.detalhe || m.tipo || 'Registro'), etiqueta(m.visibilidade), m.situacao ? h('span', { class: 'etq cinza' }, m.situacao) : null,
          m.responsavel_iniciais ? h('small', {}, ' · ' + m.responsavel_iniciais) : null),
        h('p', { class: 'pre' }, m.descricao), m.observacao ? h('p', { class: 'pre obs' }, m.observacao) : null))))
      : h('p', { class: 'vazio' }, 'Nenhum andamento registrado.')));
}

// ------------------------------------------------------------------ Tarefas
async function abaTarefas(el, ctx) {
  const { os, podeEditar } = ctx;
  const linhas = await q(sb.from('v_tarefa').select('*').eq('os_id', os.id).order('situacao').order('prazo', { nullsFirst: false }));
  const recarregar = () => abaTarefas(el, ctx);
  const arv = arvoreTarefas(linhas);
  limpar(el, secao('Tarefas',
    botao('Pedir apoio técnico', () => pedirApoio(recarregar, os.id)),
    podeEditar ? botao('Nova tarefa', () => editarTarefa(null, recarregar, os.id), 'primario') : null,
    tabela([
      { rotulo: 'Tarefa', f: textoTarefa, k: 'descricao', classe: 'texto' },
      { rotulo: 'Responsável', k: 'responsavel_nome' },
      { rotulo: 'Prioridade', f: (t) => etiqueta(t.prioridade), ord: (t) => t.prioridade_ordem },
      { rotulo: 'Data de criação', f: (t) => fmtData(t.data_reuniao), ord: (t) => t.data_reuniao },
      { rotulo: 'Prazo', f: (t) => fmtData(t.prazo), ord: (t) => t.prazo },
      { rotulo: 'Situação', f: etiquetaTarefa, k: 'situacao' },
    ], arv.raiz, { filhos: arv.filhos, aoClicar: (t) => abrirTarefa(t.id, recarregar), vazio: 'Nenhuma tarefa para esta OS.' })));
}

// ------------------------------------------------------------------ Documentos | Processos
const TIPOS_DOC = ['Docs. Contratuais', 'Documento', 'Processo', 'ART'];
const SITUACOES_DOC = ['Em andamento', 'Encerrado', 'Pendente', 'Ativa', 'Baixada', 'Emitida'];
const ORIGENS = ['Cliente', 'CETESB', 'CREA-SP', 'CONDEPHAAT', 'Prefeitura Municipal de Guarujá', 'Prefeitura Municipal de Santos', 'DVTR-3', 'Ministério Público'];
// material técnico produzido pela Triunfo: número e nome do arquivo automáticos (DD_NNAA_COD_ASSUNTO_RX)
const TIPOS_MATERIAL = [['CE', 'Correspondência Externa'], ['IT', 'Informação Técnica'], ['NT', 'Nota Técnica'],
  ['ET', 'Estudo Técnico'], ['PT', 'Parecer Técnico'], ['RV', 'Relatório de Vistoria'], ['RT', 'Relatório Técnico'],
  ['MC', 'Material Cartográfico'], ['PLT', 'Plano de Trabalho']];
// mesma regra da função texto_arquivo do banco
const textoArquivo = (t) => (t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()
  .replace(/[^A-Z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const dois = (n) => String(n).padStart(2, '0');
function nomeArquivo({ tipo, seq, ano, cod, assunto, rev }) {
  return [tipo, dois(seq) + dois(ano % 100), textoArquivo(cod), textoArquivo(assunto), 'R' + (rev || 0)].filter(Boolean).join('_');
}
const copiar = (txt) => { navigator.clipboard?.writeText(txt); aviso('Copiado: ' + txt); };
const PERIODICIDADES = ['Semanal', 'Quinzenal', 'Mensal', 'Bimestral', 'Semestral', 'Nenhuma'];

// mesma regra da função calcula_proxima_verificacao do banco (só para mostrar enquanto edita)
function proximaVerificacao(verificado, periodicidade) {
  if (!verificado) return null;
  const [a, m, d] = verificado.split('-').map(Number);
  const somaMeses = (n) => {
    const fim = new Date(a, m - 1 + n + 1, 0).getDate();          // último dia do mês de destino
    return new Date(a, m - 1 + n, Math.min(d, fim));
  };
  const dt = { Semanal: new Date(a, m - 1, d + 7), Quinzenal: new Date(a, m - 1, d + 15),
    Mensal: somaMeses(1), Bimestral: somaMeses(2), Semestral: somaMeses(6) }[periodicidade];
  return dt ? dt.toLocaleDateString('sv-SE') : null;
}

async function abaProcessos(el, ctx) {
  const { os, podeEditar } = ctx;
  const linhas = await q(sb.from('processo').select('*, processo_acesso(*)').eq('os_id', os.id).order('data_abertura', { nullsFirst: false }));
  const recarregar = ctx.recarregar;   // recarrega a OS toda (o aviso de ART pendente fica no topo)

  // exclui com confirmação (usado no cadastro e no botão da linha)
  async function excluir(p) {
    const nome = [p.natureza, p.referencia].filter(Boolean).join(' ') || 'este registro';
    if (!(await confirmar(`Excluir ${nome} e seus dados de acesso?`))) return false;
    await q(sb.from('processo').delete().eq('id', p.id));
    aviso('Excluído.'); recarregar();
    return true;
  }

  // nova revisão: mesmo número, revisão seguinte (o banco calcula), data de hoje
  async function novaRevisao(p, fechar) {
    if (!(await confirmar(`Criar uma nova revisão de ${p.referencia}? O número continua o mesmo e a revisão sobe (R${p.doc_revisao + 1}).`))) return;
    const copia = { ...p };
    ['id', 'criado_em', 'processo_acesso', 'referencia', 'nome_arquivo', 'doc_revisao', 'proxima_verificacao'].forEach((k) => delete copia[k]);
    copia.doc_revisao_data = new Date().toLocaleDateString('sv-SE');
    const nova = await q(sb.from('processo').insert(copia).select('id, nome_arquivo').single());
    const a = p.processo_acesso;
    if (a && (a.plataforma || a.login || a.senha)) await q(sb.from('processo_acesso').upsert({ processo_id: nova.id, plataforma: a.plataforma, login: a.login, senha: a.senha }));
    aviso('Nova revisão criada: ' + nova.nome_arquivo); fechar(); recarregar();
  }

  function editar(p) {
    const a = p?.processo_acesso || {};
    const numerado = p?.doc_seq != null;
    let fechar;
    const form = formulario([
      { k: 'natureza', rotulo: 'Tipo', tipo: 'opcoes', opcoes: TIPOS_DOC, obrig: true, numerico: false, padrao: 'Documento' },
      { k: 'doc_tipo', rotulo: 'Tipo do material', tipo: 'opcoes', numerico: false, opcoes: TIPOS_MATERIAL.map(([c, n]) => [c, `${c} - ${n}`]),
        ajuda: numerado ? 'O número já foi dado e não muda. Para outra versão, use "Nova revisão".' : 'Para material técnico da Triunfo: o sistema dá o número e o nome do arquivo ao salvar.' },
      { k: 'doc_assunto', rotulo: 'Assunto no nome do arquivo', ajuda: 'Palavras-chave curtas. Ex.: "laudo complementar" vira LAUDO-COMPLEMENTAR.' },
      { k: 'doc_cod', rotulo: 'Código do cliente', desativado: numerado || !!os.cliente_codigo,
        ajuda: os.cliente_codigo ? 'Vem do cadastro do cliente.' : 'O cliente ainda não tem código. Digite (ex.: HIPERCON) e ele fica salvo no cadastro do cliente.' },
      { k: 'doc_revisao_data', rotulo: 'Data da revisão', tipo: 'data', padrao: new Date().toLocaleDateString('sv-SE') },
      { k: 'nome_arquivo', rotulo: 'Nome do arquivo', desativado: true, largura: 2 },
      { k: 'art_baixada', rotulo: 'ART baixada', tipo: 'marcar', padrao: false,
        ajuda: 'Enquanto não for marcada, a OS fica com pendência quando o serviço terminar (técnico e comercial).' },
      { k: 'instituicao', rotulo: 'Origem', obrig: true, sugestoes: ORIGENS, ajuda: 'Escolha na lista (ex.: Cliente, CETESB) ou digite outra.' },
      { k: 'referencia', rotulo: 'Número', ajuda: 'Nº do processo, do documento, da licença, do ofício...' },
      { k: 'data_abertura', rotulo: 'Data (abertura ou emissão)', tipo: 'data' },
      { k: 'objetivo', rotulo: 'Assunto / objetivo', largura: 2 },
      { k: 'tipo', rotulo: 'Meio', tipo: 'opcoes', opcoes: ['Digital', 'Físico'], numerico: false },
      { k: 'verificado_em', rotulo: 'Verificado em', tipo: 'data', ajuda: 'Última vez que a situação foi conferida.' },
      { k: 'periodicidade', rotulo: 'Verificar com que regularidade?', tipo: 'opcoes', opcoes: PERIODICIDADES, obrig: true, numerico: false, padrao: 'Nenhuma' },
      { k: 'proxima_verificacao', rotulo: 'Próxima verificação', tipo: 'data', desativado: true, ajuda: 'Calculada automaticamente: "Verificado em" + regularidade.' },
      { k: 'status', rotulo: 'Situação', tipo: 'opcoes', opcoes: SITUACOES_DOC, numerico: false },
      { k: 'situacao', rotulo: 'Detalhamento da situação', tipo: 'area', linhas: 3, largura: 2, ajuda: 'Descreva a situação atual. Aparece no link do cliente, junto com "Situação" e "Verificado em".' },
      { k: 'observacao', rotulo: 'Observação interna', tipo: 'area', linhas: 2 },
      { tipo: 'info', rotulo: 'Acesso ao portal (só a equipe vê; nunca aparece no link do cliente)' },
      { k: 'plataforma', rotulo: 'Plataforma / site', largura: 2 },
      { k: 'login', rotulo: 'Login' },
      { k: 'senha', rotulo: 'Senha', tipo: 'senha' },
    ], { ...p, ...a, doc_cod: p?.doc_cod || os.cliente_codigo || '' }, {
      aoSalvar: async (d) => {
        if (d.natureza !== 'ART') d.art_baixada = false;
        if (d.natureza !== 'Documento' && !numerado) { d.doc_tipo = null; d.doc_assunto = null; d.doc_revisao_data = null; }
        const cod = d.doc_cod; delete d.doc_cod;
        if (d.doc_tipo && !numerado) {
          if (!d.doc_assunto) return aviso('Preencha o assunto do nome do arquivo.', 'erro');
          if (!os.cliente_codigo) {
            if (!cod) return aviso('Preencha o código do cliente.', 'erro');
            os.cliente_codigo = await q(sb.rpc('definir_codigo_cliente', { p_os: os.id, p_codigo: cod }));
          }
        }
        const acesso = { plataforma: d.plataforma, login: d.login, senha: d.senha };
        delete d.plataforma; delete d.login; delete d.senha;
        let pid = p?.id;
        if (pid) await q(sb.from('processo').update(d).eq('id', pid));
        else pid = (await q(sb.from('processo').insert({ ...d, os_id: os.id }).select('id').single())).id;
        await q(sb.from('processo_acesso').upsert({ processo_id: pid, ...acesso }));
        const salvo = d.doc_tipo ? await q(sb.from('processo').select('referencia, nome_arquivo').eq('id', pid).single()) : null;
        aviso(salvo?.nome_arquivo ? `Salvo: ${salvo.referencia}. Nome do arquivo: ${salvo.nome_arquivo}` : 'Salvo.'); fechar(); recarregar();
      },
      aoExcluir: p ? async () => { if (await excluir(p)) fechar(); } : null,
    });
    // ao mudar a situação, sugere a data de hoje em "Verificado em"
    const atualizarProxima = () => { form.ctrls.proxima_verificacao.value = proximaVerificacao(form.ctrls.verificado_em.value, form.ctrls.periodicidade.value) || ''; };
    const hoje = () => { form.ctrls.verificado_em.value = new Date().toLocaleDateString('sv-SE'); atualizarProxima(); };
    form.ctrls.situacao.addEventListener('change', hoje);
    form.ctrls.status.addEventListener('change', hoje);
    form.ctrls.verificado_em.addEventListener('change', atualizarProxima);
    form.ctrls.periodicidade.addEventListener('change', atualizarProxima);
    // "ART baixada" só aparece quando o tipo é ART
    const campoArt = form.ctrls.art_baixada.closest('.campo');
    const mostrarArt = () => { campoArt.hidden = form.ctrls.natureza.value !== 'ART'; };
    form.ctrls.natureza.addEventListener('change', mostrarArt); mostrarArt();

    // material técnico: mostra os campos só para Tipo = Documento e monta a prévia do número/nome
    const c = form.ctrls;
    const camposDoc = ['doc_tipo', 'doc_assunto', 'doc_cod', 'doc_revisao_data', 'nome_arquivo'].map((k) => c[k].closest('.campo'));
    if (numerado) c.doc_tipo.disabled = true;
    const btnCopiar = h('button', { type: 'button', class: 'btn pequeno', onclick: () => c.nome_arquivo.value && copiar(c.nome_arquivo.value) }, 'Copiar nome');
    const caixaNome = h('div', { style: 'display:flex;gap:.5rem;align-items:center' });
    c.nome_arquivo.replaceWith(caixaNome); caixaNome.append(c.nome_arquivo, btnCopiar);
    c.nome_arquivo.style.flex = '1';
    let previsto = null, mostrandoPrevisto = false;
    const ajudaRef = c.referencia.closest('.campo').querySelector('small');
    const ajudaOriginal = ajudaRef.textContent;
    const ano = numerado ? p.doc_ano : new Date().getFullYear();
    const montar = () => {
      const tipo = c.doc_tipo.value;
      const seq = numerado ? p.doc_seq : previsto;
      c.nome_arquivo.value = tipo && seq ? nomeArquivo({ tipo, seq, ano, cod: c.doc_cod.value, assunto: c.doc_assunto.value, rev: numerado ? p.doc_revisao : 0 }) : '';
      if (tipo && !numerado) {
        c.referencia.value = seq ? `${tipo} ${dois(seq)}/${dois(ano % 100)}` : '';
        c.referencia.disabled = true; mostrandoPrevisto = true;
        ajudaRef.textContent = 'Número previsto; fica definido ao salvar.';
      } else if (!numerado && mostrandoPrevisto) {
        c.referencia.value = ''; c.referencia.disabled = false; mostrandoPrevisto = false; ajudaRef.textContent = ajudaOriginal;
      }
    };
    const mostrarDoc = () => {
      const doc = numerado;   // número novo agora só em Produtos técnicos; aqui só mostra os já numerados
      if (!doc && c.doc_tipo.value) { c.doc_tipo.value = ''; previsto = null; montar(); }
      camposDoc.forEach((x, i) => { x.hidden = !doc || (i > 0 && !c.doc_tipo.value); });
      if (numerado) c.referencia.disabled = true;
    };
    c.doc_tipo.addEventListener('change', async () => {
      previsto = c.doc_tipo.value ? await q(sb.rpc('doc_proximo_numero', { p_tipo: c.doc_tipo.value })) : null;
      if (c.doc_tipo.value && !c.instituicao.value) c.instituicao.value = 'Triunfo';
      mostrarDoc(); montar();
    });
    c.natureza.addEventListener('change', mostrarDoc);
    c.doc_assunto.addEventListener('input', montar);
    c.doc_cod.addEventListener('input', montar);
    mostrarDoc(); montar();
    if (numerado) {
      form.querySelector('.acoes').prepend(h('button', { type: 'button', class: 'btn', onclick: () => novaRevisao(p, fechar) }, `Nova revisão (R${p.doc_revisao + 1})`));
    }
    fechar = abrirJanela(p ? 'Alterar documento/processo' : 'Incluir documento/processo', form, { largo: true });
  }

  const senhaOculta = (s) => {
    if (!s) return '';
    const span = h('span', { class: 'senha' }, '••••••');
    return h('span', {}, span, h('button', { class: 'btn-link', onclick: (e) => {
      e.stopPropagation(); span.textContent = span.textContent === s ? '••••••' : s;
    } }, 'mostrar'), h('button', { class: 'btn-link', onclick: (e) => { e.stopPropagation(); navigator.clipboard?.writeText(s); aviso('Senha copiada.'); } }, 'copiar'));
  };
  const link = (u) => u && /^https?:\/\//.test(u) ? h('a', { href: u, target: '_blank', rel: 'noopener', onclick: (e) => e.stopPropagation() }, 'abrir portal') : (u || '');

  // quem não edita a OS: abre só para consulta (inclui o acesso ao portal)
  function ver(p) {
    const a = p.processo_acesso || {};
    const item = (r, v) => v ? [h('dt', {}, r), h('dd', {}, v)] : null;
    abrirJanela(`${p.natureza || 'Processo'} ${p.referencia || ''}`, h('dl', { class: 'detalhes' },
      item('Origem', p.instituicao), item('Número', p.referencia),
      item('Nome do arquivo', p.nome_arquivo ? h('span', {}, p.nome_arquivo, ' ', h('button', { class: 'btn-link', onclick: () => copiar(p.nome_arquivo) }, 'copiar')) : null),
      item('Revisão', p.doc_tipo ? `R${p.doc_revisao} em ${fmtData(p.doc_revisao_data)}` : null), item('Data', fmtData(p.data_abertura)), item('Assunto', p.objetivo),
      item('ART baixada', p.natureza === 'ART' ? (p.art_baixada ? 'Sim' : 'Não') : null),
      item('Meio', p.tipo), item('Verificado em', fmtData(p.verificado_em)), item('Regularidade', p.periodicidade !== 'Nenhuma' ? p.periodicidade : null),
      item('Próxima verificação', fmtData(p.proxima_verificacao)), item('Situação', p.status), item('Detalhamento da situação', p.situacao ? h('span', { class: 'pre' }, p.situacao) : null),
      item('Observação interna', p.observacao), item('Portal', link(a.plataforma)), item('Login', a.login), item('Senha', senhaOculta(a.senha))), { largo: true });
  }

  limpar(el, secao('Documentos e processos',
    podeEditar ? botao('Incluir documento/processo', () => editar(null), 'primario') : null,
    h('p', { class: 'ajuda' }, 'Clique numa linha para ver tudo, inclusive próxima verificação e o acesso ao portal (login e senha). "Verificado em", "Situação" e "Detalhamento" aparecem no link do cliente; login e senha nunca aparecem.'),
    tabela([
      { rotulo: 'Tipo', k: 'natureza', f: (p) => p.natureza === 'ART'
        ? h('span', { class: 'nowrap' }, etiqueta('ART'), ' ', h('small', { class: p.art_baixada ? 'txt-cinza' : 'txt-vermelho' }, p.art_baixada ? 'baixada' : 'não baixada'))
        : etiqueta(p.natureza) },
      { rotulo: 'Origem', k: 'instituicao' },
      { rotulo: 'Número', k: 'referencia', f: (p) => p.nome_arquivo
        ? [h('span', { class: 'nowrap' }, p.referencia, ' ', h('small', {}, 'R' + p.doc_revisao)),
          h('small', { class: 'bloco' }, p.nome_arquivo, ' ', h('button', { type: 'button', class: 'btn-link', title: 'Copiar o nome do arquivo',
            onclick: (e) => { e.stopPropagation(); copiar(p.nome_arquivo); } }, 'copiar'))]
        : (p.referencia || '') },
      { rotulo: 'Data', f: (p) => fmtData(p.data_abertura), ord: (p) => p.data_abertura },
      { rotulo: 'Assunto', k: 'objetivo', classe: 'texto' },
      { rotulo: 'Verificado em', f: (p) => fmtData(p.verificado_em), ord: (p) => p.verificado_em },
      { rotulo: 'Situação', k: 'status', f: (p) => etiqueta(p.status) },
      { rotulo: 'Detalhamento da situação', k: 'situacao', classe: 'texto', f: (p) => h('span', { class: 'pre' }, p.situacao || '') },
      podeEditar ? { rotulo: '', f: (p) => h('button', { type: 'button', class: 'btn-link perigo', title: 'Excluir este documento/processo',
        onclick: (e) => { e.stopPropagation(); excluir(p); } }, 'Excluir') } : null,
    ].filter(Boolean), linhas, { aoClicar: podeEditar ? editar : ver, vazio: 'Nenhum documento ou processo cadastrado.' })));
}

// ------------------------------------------------------------------ Produtos técnicos (cadastro com link do Dropbox)
export function editarProdutoTecnico(registro, os, depois) {
  const numerado = registro?.doc_seq != null;
  const hoje = new Date().toLocaleDateString('sv-SE');
  const siglaDe = (id) => st.listas.tipo_produto_tecnico.find((t) => String(t.id) === String(id))?.sigla || null;
  const form = editarRegistro({ titulo: 'produto técnico', tabela: 'produto_final', registro: registro ? { ...registro, doc_cod: registro.doc_cod || os.cliente_codigo || '' } : { doc_cod: os.cliente_codigo || '' }, depois,
    extras: registro ? {} : { os_id: os.id },
    campos: [
      { k: 'tipo_id', rotulo: 'Tipo do produto técnico', tipo: 'opcoes', opcoes: () => opcoesLista('tipo_produto_tecnico', (t) => t.sigla ? `${t.sigla} - ${t.descricao}` : t.descricao), obrig: true },
      { k: 'numero', rotulo: 'Número', ajuda: 'Ex.: PT 012/2026 rev. 1' },
      { k: 'doc_assunto', rotulo: 'Assunto no nome do arquivo', ajuda: 'Palavras-chave curtas. Ex.: "laudo complementar" vira LAUDO-COMPLEMENTAR.' },
      { k: 'doc_cod', rotulo: 'Código do cliente', desativado: numerado || !!os.cliente_codigo,
        ajuda: os.cliente_codigo ? 'Vem do cadastro do cliente.' : 'O cliente ainda não tem código. Digite (ex.: HIPERCON) e ele fica salvo no cadastro do cliente.' },
      { k: 'nome_arquivo', rotulo: 'Nome do arquivo', desativado: true, largura: 2 },
      { k: 'nome', rotulo: 'Título do produto', obrig: true, largura: 2 },
      { k: 'data_elaboracao', rotulo: 'Data de elaboração / entrega', tipo: 'data', padrao: hoje },
      { k: 'doc_revisao_data', rotulo: 'Data da revisão', tipo: 'data', padrao: hoje },
      { k: 'responsavel_id', rotulo: 'Responsável técnico', tipo: 'opcoes', opcoes: opcoesEquipe, padrao: st.eu.id },
      { k: 'dropbox_url', rotulo: 'Link do arquivo no Dropbox', tipo: 'url', largura: 2, ajuda: 'No Dropbox: clique em Compartilhar > Copiar link, e cole aqui.' },
      { k: 'descricao', rotulo: 'Descrição / observação', tipo: 'area', linhas: 3 },
    ],
    antesDeSalvar: async (d) => {
      const cod = d.doc_cod; delete d.doc_cod;
      if (numerado) { delete d.tipo_id; delete d.numero; return d; }
      d.doc_tipo = siglaDe(d.tipo_id);
      if (!d.doc_tipo) { d.doc_assunto = null; d.doc_revisao_data = null; return d; }
      delete d.numero;
      if (!d.doc_assunto) { aviso('Preencha o assunto do nome do arquivo.', 'erro'); throw new Error('assunto'); }
      if (!os.cliente_codigo) {
        if (!cod) { aviso('Preencha o código do cliente.', 'erro'); throw new Error('codigo'); }
        os.cliente_codigo = await q(sb.rpc('definir_codigo_cliente', { p_os: os.id, p_codigo: cod }));
      }
      return d;
    } });
  const c = form.ctrls;
  // incluir um tipo novo sem sair da janela (coordenação)
  if (eGestor() && !numerado) {
    const sel = c.tipo_id;
    const novo = h('input', { type: 'text', placeholder: 'Novo tipo' });
    const incluir = async () => {
      const txt = novo.value.trim();
      if (!txt) return;
      const existe = st.listas.tipo_produto_tecnico.find((t) => t.descricao.toLowerCase() === txt.toLowerCase());
      const t = existe || await q(sb.from('tipo_produto_tecnico').insert({ descricao: txt }).select('*').single());
      if (!existe) { st.listas.tipo_produto_tecnico.push(t); sel.append(h('option', { value: t.id }, t.descricao)); }
      sel.value = t.id; novo.value = ''; sel.dispatchEvent(new Event('change'));
    };
    novo.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); incluir(); } });
    sel.closest('.campo').append(h('div', { class: 'novo-item' }, novo, h('button', { type: 'button', class: 'btn pequeno', onclick: incluir }, '+ Incluir tipo')));
  }

  // número e nome do arquivo: prévia enquanto preenche (o número fica definido ao salvar)
  const caixaNome = h('div', { style: 'display:flex;gap:.5rem;align-items:center' });
  c.nome_arquivo.replaceWith(caixaNome);
  caixaNome.append(c.nome_arquivo, h('button', { type: 'button', class: 'btn pequeno', onclick: () => c.nome_arquivo.value && copiar(c.nome_arquivo.value) }, 'Copiar nome'));
  c.nome_arquivo.style.flex = '1';
  const ajudaNum = c.numero.closest('.campo').querySelector('small');
  const camposDoc = ['doc_assunto', 'doc_cod', 'nome_arquivo', 'doc_revisao_data'].map((k) => c[k].closest('.campo'));
  const ano = numerado ? registro.doc_ano : new Date().getFullYear();
  let previsto = null;
  const montar = () => {
    const tipo = numerado ? registro.doc_tipo : siglaDe(c.tipo_id.value);
    camposDoc.forEach((x) => { x.hidden = !tipo; });
    const seq = numerado ? registro.doc_seq : previsto;
    c.nome_arquivo.value = tipo && seq ? nomeArquivo({ tipo, seq, ano, cod: c.doc_cod.value, assunto: c.doc_assunto.value, rev: numerado ? registro.doc_revisao : 0 }) : '';
    if (numerado) {
      c.numero.disabled = true; c.tipo_id.disabled = true;
      ajudaNum.textContent = `Revisão R${registro.doc_revisao}. O número não muda; para outra versão, use "Nova revisão".`;
    } else if (tipo) {
      c.numero.value = seq ? `${tipo} ${dois(seq)}/${dois(ano % 100)}` : '';
      c.numero.disabled = true;
      ajudaNum.textContent = 'Número previsto; fica definido ao salvar.';
    } else {
      if (c.numero.disabled) c.numero.value = '';
      c.numero.disabled = false;
      ajudaNum.textContent = 'Este tipo não tem numeração automática. Ex.: PT 012/2026 rev. 1';
    }
  };
  const atualizarPrevisto = async () => {
    const tipo = siglaDe(c.tipo_id.value);
    previsto = tipo && !numerado ? await q(sb.rpc('doc_proximo_numero', { p_tipo: tipo })) : null;
    montar();
  };
  c.tipo_id.addEventListener('change', atualizarPrevisto);
  c.doc_assunto.addEventListener('input', montar);
  c.doc_cod.addEventListener('input', montar);
  atualizarPrevisto();

  if (numerado) {
    form.querySelector('.acoes').prepend(h('button', { type: 'button', class: 'btn', onclick: async () => {
      if (!(await confirmar(`Criar uma nova revisão de ${registro.numero}? O número continua o mesmo e a revisão sobe (R${registro.doc_revisao + 1}).`))) return;
      const copia = {};
      ['os_id', 'tipo_id', 'nome', 'responsavel_id', 'descricao', 'doc_tipo', 'doc_seq', 'doc_ano', 'doc_cod', 'doc_assunto'].forEach((k) => { copia[k] = registro[k]; });
      copia.data_elaboracao = hoje; copia.doc_revisao_data = hoje;
      const nova = await q(sb.from('produto_final').insert(copia).select('nome_arquivo').single());
      aviso('Nova revisão criada: ' + nova.nome_arquivo + '. Cole o link do arquivo novo no Dropbox.');
      form.closest('.fundo-janela')?.querySelector('.janela-topo .btn-icone')?.click();
      depois && depois();
    } }, `Nova revisão (R${registro.doc_revisao + 1})`));
  }
  return form;
}

async function abaProdutos(el, ctx) {
  const { os, podeEditar } = ctx;
  const linhas = await q(sb.from('v_produto_tecnico').select('*').eq('os_id', os.id).order('data_elaboracao', { nullsFirst: false }).order('enviado_em'));
  const recarregar = () => abaProdutos(el, ctx);
  // arquivos anexados antes da mudança continuam acessíveis
  const baixar = async (p) => {
    const { data, error } = await sb.storage.from('produtos-finais').createSignedUrl(p.arquivo_path, 120);
    if (error) return aviso('Não foi possível abrir o arquivo: ' + error.message, 'erro');
    window.open(data.signedUrl, '_blank', 'noopener');
  };
  const abrir = (p) => {
    if (p.dropbox_url) return h('a', { href: p.dropbox_url, target: '_blank', rel: 'noopener', onclick: (e) => e.stopPropagation() }, 'abrir no Dropbox');
    if (p.arquivo_path) return h('a', { href: '#', onclick: (e) => { e.preventDefault(); e.stopPropagation(); baixar(p); } }, 'arquivo anexado');
    return '';
  };
  limpar(el, secao('Produtos técnicos',
    podeEditar ? botao('Incluir produto técnico', () => editarProdutoTecnico(null, os, recarregar), 'primario') : null,
    h('p', { class: 'ajuda' }, 'Cadastre os produtos técnicos elaborados nesta OS. O arquivo fica no Dropbox: aqui guardamos só o link',
      os.dropbox_url ? [' (', h('a', { href: os.dropbox_url, target: '_blank', rel: 'noopener' }, 'pasta da OS'), ').'] : '.'),
    tabela([
      { rotulo: 'Tipo', k: 'tipo' },
      { rotulo: 'Número', k: 'numero', f: (p) => p.nome_arquivo
        ? [h('span', { class: 'nowrap' }, p.numero, ' ', h('small', {}, 'R' + p.doc_revisao)),
          h('small', { class: 'bloco' }, p.nome_arquivo, ' ', h('button', { type: 'button', class: 'btn-link', title: 'Copiar o nome do arquivo',
            onclick: (e) => { e.stopPropagation(); copiar(p.nome_arquivo); } }, 'copiar'))]
        : (p.numero || '') },
      { rotulo: 'Título', k: 'nome', classe: 'texto' },
      { rotulo: 'Data', f: (p) => fmtData(p.data_elaboracao), ord: (p) => p.data_elaboracao },
      { rotulo: 'Responsável', k: 'responsavel_iniciais' },
      { rotulo: 'Arquivo', f: abrir },
    ], linhas, { aoClicar: podeEditar ? (p) => editarProdutoTecnico(p, os, recarregar) : null, vazio: 'Nenhum produto técnico cadastrado.' })));
}

// ------------------------------------------------------------------ Link do cliente
async function abaLink(el, ctx) {
  const { os, podeEditar } = ctx;
  const recarregar = () => abaLink(el, ctx);
  if (!podeEditar) { limpar(el, h('p', { class: 'vazio' }, 'Só a coordenação e o técnico responsável gerenciam o link do cliente.')); return; }
  const linhas = await q(sb.from('link_cliente').select('*').eq('os_id', os.id).order('criado_em', { ascending: false }));
  const base = new URL('cliente.html', location.href.split('#')[0]).href;
  const url = (l) => `${base}?t=${l.token}`;
  limpar(el, secao('Link de acompanhamento do cliente',
    botao('Gerar novo link', async () => {
      await q(sb.from('link_cliente').insert({ os_id: os.id }));
      aviso('Link gerado. Copie e envie ao cliente.'); recarregar();
    }, 'primario'),
    h('p', { class: 'ajuda' }, 'O cliente abre o link sem login e vê: dados da OS, escopo, cronograma, prazos, parcelas, documentos e processos (com "Verificado em", "Situação" e "Detalhamento"), produtos técnicos e os andamentos marcados como "Geral". Andamentos internos e senhas nunca aparecem. Você pode cancelar o link a qualquer momento.'),
    tabela([
      { rotulo: 'Link', f: (l) => l.revogado_em ? h('span', { class: 'riscado' }, 'cancelado') : h('span', { class: 'link-cliente' },
        h('a', { href: url(l), target: '_blank', rel: 'noopener' }, 'abrir'),
        h('button', { class: 'btn-link', onclick: () => { navigator.clipboard?.writeText(url(l)); aviso('Link copiado.'); } }, 'copiar')) },
      { rotulo: 'Criado em', f: (l) => fmtDataHora(l.criado_em) },
      { rotulo: 'Acessos', k: 'acessos' },
      { rotulo: 'Último acesso', f: (l) => fmtDataHora(l.ultimo_acesso) },
      { rotulo: '', f: (l) => l.revogado_em ? `cancelado em ${fmtData(l.revogado_em)}` : h('button', { class: 'btn pequeno perigo', onclick: async () => {
        if (!(await confirmar('Cancelar este link? O cliente não conseguirá mais abrir o relatório por ele.'))) return;
        await q(sb.from('link_cliente').update({ revogado_em: new Date().toISOString() }).eq('id', l.id)); recarregar();
      } }, 'Cancelar link') },
    ], linhas, { vazio: 'Nenhum link gerado ainda.' })));
}

// ------------------------------------------------------------------ Histórico
async function abaHistorico(el, { os }) {
  const linhas = await q(sb.from('os_historico').select('*').eq('os_id', os.id).order('em', { ascending: false }));
  const quem = (uid) => st.listas.equipe.find((e) => e.user_id === uid)?.nome || '';
  limpar(el, secao('Histórico de situações', tabela([
    { rotulo: 'Quando', f: (l) => fmtDataHora(l.em) },
    { rotulo: 'O que mudou', k: 'campo' },
    { rotulo: 'De', f: (l) => etiqueta(l.de) || l.de },
    { rotulo: 'Para', f: (l) => etiqueta(l.para) || l.para },
    { rotulo: 'Quem', f: (l) => quem(l.usuario_id) },
  ], linhas, { vazio: 'Nenhuma mudança de situação registrada desde a importação.' })));
}

export { fmtReais, cartao, nomeEquipe };
