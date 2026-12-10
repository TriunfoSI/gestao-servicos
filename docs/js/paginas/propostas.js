// Cadastro de propostas comerciais.
// Os pedidos do formulário público (proposta.html) já chegam como proposta "Solicitada".
import { sb, st, h, limpar, q, aviso, tabela, etiqueta, fmtData, fmtDataHora, fmtReais, abrirJanela, confirmar, botao, secao,
  cartao, formulario, opcoesLista, opcoesEquipe, eGestor, hoje } from '../base.js';
import { propostaDoDocx, sugerirSubcategoria } from '../proposta-word.js';

const BALDE = 'solicitacoes-proposta';
export const SIT_PROPOSTA = ['Solicitada', 'Em elaboração', 'Valoração', 'Em revisão', 'Enviada', 'Aprovada', 'Não aprovada', 'Cancelada'];
const JA_ENVIADA = ['Em revisão', 'Enviada', 'Aprovada', 'Não aprovada'];   // sem revisão cadastrada, já conta como REV00
const A_ENVIAR = ['Solicitada', 'Em elaboração', 'Valoração', 'Em revisão'];
const SIT_REVISAO = ['Em elaboração', 'Enviada', 'Aprovada', 'Solicitação de revisão', 'Não aprovada'];
const MOTIVOS = ['Proposta Inicial', 'Alteração do valor', 'Alteração do escopo técnico', 'Alteração do dados contratante',
  'Alteração do valor │ Alteração do escopo técnico', 'Alteração do valor │ Alteração do dados contratante',
  'Alteração do valor │ Alteração do escopo técnico │ Alteração do dados contratante',
  'Alteração do escopo técnico │ Alteração do dados contratante', 'Outros'];
export const MOTIVOS_PERDA = ['Preço', 'Prazo', 'Escolheu outra empresa', 'Cliente desistiu ou adiou o serviço', 'Sem retorno do cliente', 'Escopo não atende', 'Outro'];
const FORMAS_CONTATO = ['Telefone', 'WhatsApp', 'E-mail', 'Reunião', 'Visita', 'Outro'];
const GRUPOS = [['demanda', 'Documentação que gerou a demanda'], ['delimitacao', 'Delimitação da área (KMZ, mapa ou DWG)'], ['area', 'Matrícula ou outro documento da área']];
const UFS = 'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ');
const rev = (n) => 'REV' + String(n ?? 0).padStart(2, '0');
const linkFormulario = () => new URL('proposta.html', location.href.split('#')[0]).href;
const semAcento = (t) => (t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

async function copiarLink() {
  try { await navigator.clipboard.writeText(linkFormulario()); aviso('Link do formulário copiado. Cole na mensagem para o cliente.'); }
  catch { abrirJanela('Link do formulário', h('div', {}, h('p', {}, 'Copie o endereço abaixo e envie ao cliente:'), h('input', { value: linkFormulario(), readonly: true, onfocus: (e) => e.target.select() }))); }
}

// prazo de envio: vermelho se atrasado, laranja se vence hoje
function prazoEnvio(p) {
  if (!p.prazo_envio) return '';
  if (!A_ENVIAR.includes(p.situacao)) return h('span', { class: 'txt-cinza' }, fmtData(p.prazo_envio));
  const cls = p.situacao_prazo === 'Atrasada' ? 'txt-vermelho' : p.situacao_prazo === 'Vence hoje' ? 'txt-amarelo' : '';
  return h('span', { class: cls, title: p.situacao_prazo || '' }, fmtData(p.prazo_envio), p.situacao_prazo === 'Atrasada' ? ' (atrasada)' : p.situacao_prazo === 'Vence hoje' ? ' (hoje)' : '');
}

// validade das propostas enviadas: vermelho se vencida, laranja se vence em 7 dias
function validade(p, curto) {
  if (!p.validade_ate || p.situacao !== 'Enviada') return '';
  const cls = p.situacao_validade === 'Vencida' ? 'txt-vermelho' : p.situacao_validade === 'Vence em breve' ? 'txt-amarelo' : 'txt-cinza';
  const extra = p.situacao_validade === 'Vencida' ? ' (vencida)' : p.situacao_validade === 'Vence em breve' ? ' (vence em breve)' : '';
  return h('span', { class: cls }, curto ? `validade ${fmtData(p.validade_ate)}${extra}` : fmtData(p.validade_ate) + extra);
}

// ================================================================== formulário da proposta
const camposProposta = () => [
  { k: 'titulo', rotulo: 'Título da proposta', obrig: true, largura: 2 },
  { k: 'data_solicitacao', rotulo: 'Data da solicitação', tipo: 'data', obrig: true, padrao: hoje(), ajuda: 'O prazo de envio é calculado: 3 dias úteis.' },
  { k: 'situacao', rotulo: 'Situação', tipo: 'opcoes', opcoes: SIT_PROPOSTA, numerico: false, obrig: true, padrao: 'Solicitada' },
  { k: 'responsavel_id', rotulo: 'Responsável', tipo: 'opcoes', opcoes: opcoesEquipe, ajuda: 'Em branco = Loretha.' },
  { k: 'valor', rotulo: 'Valor da proposta (R$)', tipo: 'dinheiro' },
  { k: 'categoria_id', rotulo: 'Categoria', tipo: 'opcoes', opcoes: () => opcoesLista('os_categoria') },
  { k: 'subcategoria_id', rotulo: 'Subcategoria', tipo: 'opcoes', opcoes: () => opcoesLista('os_subcategoria') },
  { k: 'data_envio', rotulo: 'Data de envio', tipo: 'data', ajuda: 'Preenchida sozinha ao marcar "Enviada".' },
  { k: 'data_aceite', rotulo: 'Data do aceite', tipo: 'data' },
  { k: 'validade_dias', rotulo: 'Validade (dias)', tipo: 'numero', padrao: 15, ajuda: 'Contados a partir da data de envio.' },
  { k: 'motivo_perda', rotulo: 'Motivo da perda', tipo: 'opcoes', opcoes: MOTIVOS_PERDA, numerico: false, ajuda: 'Só quando a proposta não for aprovada.' },
  { k: 'motivo_perda_detalhe', rotulo: 'Detalhe da perda', largura: 2 },
  { tipo: 'info', rotulo: 'Contratante' },
  { k: 'contratante_nome', rotulo: 'Nome / Razão social', largura: 2 },
  { k: 'contratante_cpf_cnpj', rotulo: 'CPF / CNPJ' },
  { k: 'contratante_telefone', rotulo: 'Telefone' },
  { k: 'contratante_email', rotulo: 'E-mail', tipo: 'email' },
  { k: 'contratante_endereco', rotulo: 'Endereço', largura: 2 },
  { tipo: 'info', rotulo: 'Contato / representante' },
  { k: 'contato_nome', rotulo: 'Nome' },
  { k: 'contato_cargo', rotulo: 'Cargo' },
  { k: 'contato_email', rotulo: 'E-mail', tipo: 'email' },
  { k: 'contato_telefone', rotulo: 'Telefone / celular' },
  { tipo: 'info', rotulo: 'Local do serviço' },
  { k: 'local_denominacao', rotulo: 'Denominação / empreendimento', largura: 2 },
  { k: 'local_endereco', rotulo: 'Endereço', largura: 2 },
  { k: 'local_municipio', rotulo: 'Município' },
  { k: 'local_uf', rotulo: 'UF', tipo: 'opcoes', opcoes: UFS, numerico: false, padrao: 'SP' },
  { k: 'local_link_mapa', rotulo: 'Link do Google Maps', tipo: 'url', largura: 2 },
  { tipo: 'info', rotulo: 'Escopo' },
  { k: 'descricao', rotulo: 'Descrição da solicitação', tipo: 'area', linhas: 3 },
  { k: 'observacao', rotulo: 'Observação interna', tipo: 'area', linhas: 2 },
];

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

export function editarProposta(registro, depois, importado = null) {
  let fechar;
  const nova = !registro?.id;
  const campos = camposProposta();
  if (importado) campos.unshift(
    { tipo: 'info', rotulo: resumoImportacao(importado) },
    { k: 'numero', rotulo: 'Nº da proposta', obrig: true, ajuda: '6 dígitos: sequência, mês e ano (ex.: 661226).' },
    { k: 'rev_numero', rotulo: 'Revisão do arquivo', tipo: 'numero', obrig: true, ajuda: '0 = REV00, o primeiro envio ao cliente.' },
    { k: 'rev_motivo', rotulo: 'Motivo da revisão', tipo: 'opcoes', opcoes: MOTIVOS, numerico: false, ajuda: 'Para REV01 em diante.' });
  const form = formulario(campos, registro || {}, {
    rotuloSalvar: importado ? (importado.existente ? 'Atualizar proposta e gravar a revisão' : 'Cadastrar proposta') : nova ? 'Cadastrar proposta' : 'Salvar',
    aoSalvar: async (d) => {
      let id = registro?.id;
      if (importado) {
        id = await gravarImportada(d, importado);
        if (!id) return;
      } else if (nova) {
        const r = await q(sb.from('proposta').insert(d).select('id,numero').single());
        id = r.id; aviso(`Proposta ${r.numero} cadastrada.`);
      } else {
        await q(sb.from('proposta').update(d).eq('id', id)); aviso('Alterações salvas.');
      }
      fechar(); window.dispatchEvent(new Event('propostas-alteradas'));
      depois ? depois(id) : (location.hash = `#/propostas/${id}`);
    },
    aoExcluir: !nova && eGestor() ? async () => {
      if (!(await confirmar(`Excluir a proposta ${registro.numero}? As revisões também serão apagadas.`))) return;
      await q(sb.from('proposta').delete().eq('id', registro.id));
      aviso('Excluída.'); fechar(); location.hash = '#/propostas';
    } : null,
  });
  ligarCategoria(form);
  if (nova && !importado) form.prepend(botaoImportarWord(() => fechar(), depois));
  fechar = abrirJanela(importado ? 'Nova proposta pelo Word: confira antes de gravar' : nova ? 'Nova proposta' : `Alterar proposta ${registro.numero}`, form, { largo: true });
}

// ------------------------------------------------------------------ proposta a partir do Word
const soDigitos = (t) => (t || '').replace(/\D/g, '');
const primeiroDocumento = (t) => soDigitos((String(t || '').match(/\d[\d./-]{9,}\d/) || [''])[0]);
const SIT_REV_DA_PROPOSTA = { Enviada: 'Enviada', Aprovada: 'Aprovada', 'Não aprovada': 'Não aprovada', 'Em revisão': 'Solicitação de revisão' };

// caixa no alto da "Nova proposta": escolher o .docx e preencher o formulário com o que foi lido
function botaoImportarWord(fecharAtual, depois) {
  const arquivo = h('input', { type: 'file', accept: '.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document', style: 'display:none' });
  const estado = h('span', { class: 'txt-cinza' });
  arquivo.addEventListener('change', async () => {
    const f = arquivo.files[0];
    if (!f) return;
    estado.textContent = ' Lendo o arquivo...';
    try {
      const imp = await lerPropostaWord(f);
      fecharAtual();
      editarProposta(imp.registro, depois, imp);
    } catch (e) {
      console.error(e);
      estado.textContent = '';
      aviso(e.message || 'Não consegui ler este arquivo. Use o Word (.docx), não o PDF.', 'erro');
      arquivo.value = '';
    }
  });
  return h('div', { class: 'alerta cinza importar-word' },
    h('strong', {}, 'Tem o Word da proposta? '),
    'O sistema lê o arquivo (.docx) e preenche o cadastro: nº, revisão, contratante, contato, local, escopo, valor, validade e data de envio. Você confere antes de gravar. ',
    h('label', { class: 'btn pequeno primario' }, 'Preencher pelo Word (.docx)', arquivo), estado);
}

async function lerPropostaWord(f) {
  if (!/\.docx$/i.test(f.name)) throw new Error('Escolha o arquivo Word (.docx) da proposta. O PDF não serve.');
  const r = await propostaDoDocx(new Uint8Array(await f.arrayBuffer()), f.name);
  const d = r.dados;
  const [existente, clientes] = await Promise.all([
    d.numero ? q(sb.from('proposta').select('id,numero,titulo,situacao,data_solicitacao,data_envio,valor,responsavel_id').eq('numero', d.numero).maybeSingle()) : null,
    q(sb.from('cliente').select('id,nome,cpf_cnpj')),
  ]);
  const revisoes = existente ? await q(sb.from('proposta_revisao').select('id,numero').eq('proposta_id', existente.id)) : [];
  const doc = primeiroDocumento(d.contratante_cpf_cnpj);
  const cliente = doc ? clientes.find((c) => primeiroDocumento(c.cpf_cnpj) === doc) : null;
  const sub = sugerirSubcategoria(r.textoCategoria, st.listas.os_subcategoria);
  const registro = { ...d, situacao: 'Enviada', rev_numero: d.revisao, rev_motivo: d.revisao === 0 ? 'Proposta Inicial' : null,
    categoria_id: sub?.categoria_id ?? null, subcategoria_id: sub?.id ?? null };
  delete registro.revisao;
  if (existente) registro.data_solicitacao = existente.data_solicitacao;   // já cadastrada (ex.: veio do formulário): mantém a data
  return { registro, arquivo: f.name, valorExplicacao: r.valorExplicacao, avisos: r.avisos, existente, revisoes, clientes, cliente, sub };
}

function resumoImportacao(imp) {
  const r = imp.registro;
  const cat = imp.sub ? [(st.listas.os_categoria || []).find((c) => c.id === imp.sub.categoria_id)?.descricao, imp.sub.descricao].filter(Boolean).join(' › ') : null;
  const revJa = imp.revisoes.some((x) => x.numero === r.rev_numero);
  return h('div', { class: 'resumo-importacao' },
    h('p', {}, 'Dados lidos do arquivo ', h('strong', {}, imp.arquivo), '. Confira e corrija o que precisar antes de gravar.'),
    h('ul', {},
      imp.existente
        ? h('li', { class: 'txt-amarelo' }, `A proposta ${imp.existente.numero} já está cadastrada (${imp.existente.situacao}). Ao gravar, os dados dela são atualizados com os do Word e a revisão ${rev(r.rev_numero)} ${revJa ? 'que já existe recebe o valor e a data deste arquivo' : 'é registrada'}.${!imp.revisoes.length && r.rev_numero > 0 ? ' O envio original (valor e data atuais) fica guardado como REV00.' : ''}`)
        : h('li', {}, `Proposta nova: será cadastrada com o nº ${r.numero || '(informe)'} e a revisão ${rev(r.rev_numero)}.`),
      h('li', {}, h('strong', {}, 'Valor: '), r.valor != null ? fmtReais(r.valor) + '. ' : '', imp.valorExplicacao),
      h('li', {}, imp.cliente ? ['Cliente já cadastrado: ', h('strong', {}, imp.cliente.nome), ' (a proposta fica ligada a ele).']
        : 'CPF/CNPJ não encontrado no cadastro de clientes: o cliente é cadastrado quando a OS for criada.'),
      h('li', {}, cat ? ['Categoria sugerida pelo título: ', h('strong', {}, cat), '. Confira.'] : 'Não consegui sugerir a categoria: escolha abaixo.'),
      imp.avisos.map((a) => h('li', { class: 'txt-amarelo' }, a))));
}

// grava a proposta lida do Word + a revisão do arquivo; devolve o id (ou null se não gravou)
async function gravarImportada(d, imp) {
  const { numero, rev_numero: rv, rev_motivo: motivo, ...dados } = d;
  if (!/^\d{6}$/.test(numero || '')) { aviso('O nº da proposta precisa ter 6 dígitos (ex.: 661226).', 'erro'); return null; }
  const doc = primeiroDocumento(dados.contratante_cpf_cnpj);
  const cliente = doc ? imp.clientes.find((c) => primeiroDocumento(c.cpf_cnpj) === doc) : null;
  if (cliente) dados.cliente_id = cliente.id;
  const revisao = { numero: rv, motivo: motivo || (rv === 0 ? 'Proposta Inicial' : 'Outros'), situacao: SIT_REV_DA_PROPOSTA[dados.situacao] || 'Em elaboração',
    data_envio: dados.data_envio || null, valor: dados.valor, elaborada_por_id: st.eu.id };
  const existente = await q(sb.from('proposta').select('id,numero,situacao,data_envio,valor,responsavel_id').eq('numero', numero).maybeSingle());

  if (!existente) {
    const [, seq, mes, aa] = numero.match(/^(\d{2})(\d{2})(\d{2})$/);
    const p = await q(sb.from('proposta').insert({ ...dados, numero, sequencial: Number(seq), mes: Number(mes), ano: 2000 + Number(aa),
      data_solicitacao: dados.data_solicitacao || dados.data_envio || hoje() }).select('id,numero').single());
    await q(sb.from('proposta_revisao').insert({ ...revisao, proposta_id: p.id }));
    aviso(`Proposta ${p.numero} cadastrada com a revisão ${rev(rv)}.`);
    return p.id;
  }

  if (!(await confirmar(`A proposta ${numero} já está cadastrada. Atualizar os dados dela com os do Word e gravar a revisão ${rev(rv)}?`))) return null;
  // situação, valor e data de envio vêm da revisão mais recente (gatilho); a data da solicitação fica a original
  const { situacao, data_solicitacao, valor, data_envio, ...atualizar } = dados;
  await q(sb.from('proposta').update(atualizar).eq('id', existente.id));
  const revisoes = await q(sb.from('proposta_revisao').select('id,numero').eq('proposta_id', existente.id));
  const mesma = revisoes.find((x) => x.numero === rv);
  if (mesma) await q(sb.from('proposta_revisao').update({ data_envio: revisao.data_envio, valor: revisao.valor }).eq('id', mesma.id));
  else {
    // regra das revisões: proposta já enviada sem revisão cadastrada guarda o envio original como REV00
    const jaEnviada = !!existente.data_envio || JA_ENVIADA.includes(existente.situacao);
    const rev00 = !revisoes.length && rv > 0 && jaEnviada ? [{ proposta_id: existente.id, numero: 0, motivo: 'Proposta Inicial', situacao: 'Enviada',
      data_envio: existente.data_envio || null, valor: existente.valor ?? null, elaborada_por_id: existente.responsavel_id || null }] : [];
    await q(sb.from('proposta_revisao').insert([...rev00, { ...revisao, proposta_id: existente.id }]));
  }
  aviso(`Proposta ${numero} atualizada e revisão ${rev(rv)} gravada.`);
  return existente.id;
}

// exclui a revisão e faz a proposta voltar a seguir a revisão que ficou como mais recente (valor, situação, envio)
async function excluirRevisao(r, depois) {
  if (!(await confirmar(`Excluir a revisão ${rev(r.numero)}?`))) return;
  await q(sb.from('proposta_revisao').delete().eq('id', r.id));
  const [ultima] = await q(sb.from('proposta_revisao').select('id,observacao').eq('proposta_id', r.proposta_id).order('numero', { ascending: false }).order('id', { ascending: false }).limit(1));
  if (ultima) await q(sb.from('proposta_revisao').update({ observacao: ultima.observacao }).eq('id', ultima.id));   // o gatilho atualiza a proposta
  aviso(`Revisão ${rev(r.numero)} excluída.`); depois();
}

function editarRevisao(p, registro, depois) {
  let fechar;
  const nova = !registro?.id;
  // regra: o primeiro envio ao cliente é a REV00; se a proposta já foi enviada sem revisão cadastrada, a primeira nova é REV01
  const jaEnviada = !!p.data_envio || JA_ENVIADA.includes(p.situacao);
  const criarRev00 = nova && !p._revisoes.length && jaEnviada;   // guarda o envio original (valor inicial) como REV00
  const proximo = nova ? (p._revisoes.length ? Math.max(...p._revisoes.map((r) => r.numero)) + 1 : (jaEnviada ? 1 : 0)) : registro.numero;
  const form = formulario([
    { tipo: 'info', rotulo: `Revisão ${rev(proximo)}. A situação da revisão mais recente atualiza a proposta (Enviada, Aprovada, Não aprovada ou Em revisão).` },
    criarRev00 ? { tipo: 'info', rotulo: `O envio original também será registrado como REV00 (Proposta Inicial${p.data_envio ? ', enviada em ' + fmtData(p.data_envio) : ''}${p.valor != null ? ', valor ' + fmtReais(p.valor) : ''}), para ficar no histórico.` } : null,
    { k: 'motivo', rotulo: 'Motivo da revisão', tipo: 'opcoes', opcoes: MOTIVOS, numerico: false, padrao: proximo === 0 ? 'Proposta Inicial' : null, largura: 2 },
    { k: 'elaborada_por_id', rotulo: 'Elaborada por', tipo: 'opcoes', opcoes: opcoesEquipe, padrao: st.eu.id },
    { k: 'situacao', rotulo: 'Situação', tipo: 'opcoes', opcoes: SIT_REVISAO, numerico: false, obrig: true, padrao: 'Enviada' },
    { k: 'data_envio', rotulo: 'Data de envio', tipo: 'data', padrao: hoje() },
    { k: 'valor', rotulo: 'Valor (R$)', tipo: 'dinheiro', padrao: p.valor ?? '' },
    { k: 'data_aceite', rotulo: 'Data do aceite', tipo: 'data' },
    { k: 'observacao', rotulo: 'Observação', tipo: 'area', linhas: 2 },
  ], registro || {}, {
    aoSalvar: async (d) => {
      if (nova) await q(sb.from('proposta_revisao').insert([
        ...(criarRev00 ? [{ proposta_id: p.id, numero: 0, motivo: 'Proposta Inicial', situacao: 'Enviada', data_envio: p.data_envio || null,
          valor: p.valor ?? null, elaborada_por_id: p.responsavel_id || null }] : []),
        { ...d, proposta_id: p.id, numero: proximo }]));
      else await q(sb.from('proposta_revisao').update(d).eq('id', registro.id));
      aviso(nova ? `Revisão ${rev(proximo)} registrada.` : 'Revisão alterada.'); fechar(); depois();
    },
    aoExcluir: !nova && eGestor() ? () => excluirRevisao(registro, () => { fechar(); depois(); }) : null,
  });
  fechar = abrirJanela(nova ? 'Nova revisão' : `Alterar revisão ${rev(registro.numero)}`, form, { largo: true });
}

// proposta não aprovada: pede o motivo antes de gravar
function registrarPerda(p, depois) {
  let fechar;
  const form = formulario([
    { tipo: 'info', rotulo: `A proposta ${p.numero} será marcada como "Não aprovada". Qual foi o motivo?` },
    { k: 'motivo_perda', rotulo: 'Motivo da perda', tipo: 'opcoes', opcoes: MOTIVOS_PERDA, numerico: false, obrig: true, largura: 2 },
    { k: 'motivo_perda_detalhe', rotulo: 'Detalhe (opcional)', tipo: 'area', linhas: 2, ajuda: 'Ex.: valor da concorrente, o que o cliente disse.' },
  ], { motivo_perda: p.motivo_perda, motivo_perda_detalhe: p.motivo_perda_detalhe }, {
    rotuloSalvar: 'Marcar como Não aprovada',
    aoSalvar: async (d) => {
      await q(sb.from('proposta').update({ ...d, situacao: 'Não aprovada' }).eq('id', p.id));
      aviso('Proposta marcada como Não aprovada.'); fechar(); window.dispatchEvent(new Event('propostas-alteradas')); depois();
    },
  });
  fechar = abrirJanela('Proposta não aprovada', form);
}

// contato com o cliente (histórico)
function editarContato(p, registro, depois) {
  let fechar;
  const novo = !registro?.id;
  const form = formulario([
    { k: 'data', rotulo: 'Data do contato', tipo: 'data', obrig: true, padrao: hoje() },
    { k: 'forma', rotulo: 'Forma', tipo: 'opcoes', opcoes: FORMAS_CONTATO, numerico: false, obrig: true, padrao: 'Telefone' },
    { k: 'resumo', rotulo: 'O que foi conversado', tipo: 'area', linhas: 3, obrig: true },
    novo ? { k: 'proximo_contato', rotulo: 'Próximo contato em', tipo: 'data', ajuda: 'Se preencher, cria uma tarefa de contato para o Ivanilson nessa data.' } : null,
    novo ? { tipo: 'info', rotulo: 'Ao registrar, a tarefa de contato em aberto desta proposta é concluída.' } : null,
  ].filter(Boolean), registro || {}, {
    rotuloSalvar: novo ? 'Registrar contato' : 'Salvar',
    aoSalvar: async (d) => {
      if (novo) await q(sb.from('proposta_contato').insert({ ...d, proposta_id: p.id }));
      else await q(sb.from('proposta_contato').update(d).eq('id', registro.id));
      aviso(novo ? (d.proximo_contato ? `Contato registrado. Próximo contato agendado para ${fmtData(d.proximo_contato)}.` : 'Contato registrado.') : 'Contato alterado.');
      fechar(); depois();
    },
    aoExcluir: !novo && (eGestor() || registro.registrado_por_id === st.eu.id) ? async () => {
      if (!(await confirmar('Excluir este registro de contato?'))) return;
      await q(sb.from('proposta_contato').delete().eq('id', registro.id)); aviso('Excluído.'); fechar(); depois();
    } : null,
  });
  fechar = abrirJanela(novo ? 'Registrar contato com o cliente' : 'Alterar contato', form, { largo: true });
}

// arquivos que o cliente enviou pelo formulário
function arquivosDoPedido(token) {
  const caixa = h('div', {}, h('p', { class: 'carregando' }, 'Carregando arquivos…'));
  (async () => {
    const grupos = await Promise.all(GRUPOS.map(async ([g, rotulo]) => {
      const { data } = await sb.storage.from(BALDE).list(`${token}/${g}`, { limit: 100, sortBy: { column: 'name', order: 'asc' } });
      return [g, rotulo, (data || []).filter((a) => a.id)];
    }));
    if (!grupos.some(([, , ls]) => ls.length)) { limpar(caixa, h('p', { class: 'vazio' }, 'O cliente não enviou arquivos.')); return; }
    limpar(caixa, grupos.filter(([, , ls]) => ls.length).map(([g, rotulo, ls]) => h('div', { class: 'grupo-arquivos' },
      h('strong', {}, rotulo),
      h('ul', {}, ls.map((a) => h('li', {}, h('a', { href: '#', onclick: async (e) => {
        e.preventDefault();
        const { data, error } = await sb.storage.from(BALDE).createSignedUrl(`${token}/${g}/${a.name}`, 300, { download: a.name });
        if (error) { aviso('Não foi possível baixar o arquivo.', 'erro'); return; }
        location.href = data.signedUrl;
      } }, a.name), ' ', h('small', { class: 'txt-cinza' }, a.metadata?.size ? `(${(a.metadata.size / 1048576).toFixed(1).replace('.', ',')} MB)` : '')))))));
  })();
  return caixa;
}

// ================================================================== detalhe
export async function paginaProposta(el, id) {
  id = Number(id);
  const [p, revisoes, contatos] = await Promise.all([
    q(sb.from('v_proposta').select('*').eq('id', id).maybeSingle()),
    q(sb.from('proposta_revisao').select('*').eq('proposta_id', id).order('numero')),
    q(sb.from('proposta_contato').select('*').eq('proposta_id', id).order('data', { ascending: false }).order('id', { ascending: false })),
  ]);
  if (!p) { limpar(el, h('div', { class: 'alerta erro' }, 'Proposta não encontrada.')); return; }
  p._revisoes = revisoes;
  const solic = p.solicitacao_id ? await q(sb.from('solicitacao_proposta').select('*').eq('id', p.solicitacao_id).maybeSingle()) : null;
  const recarregar = () => paginaProposta(el, id);
  const linha = (rotulo, valor) => valor ? [h('dt', {}, rotulo), h('dd', {}, valor)] : null;
  const dl = (...itens) => { const l = itens.filter(Boolean); return l.length ? h('dl', { class: 'detalhes' }, l) : h('p', { class: 'vazio' }, 'Não informado.'); };
  const mudarSituacao = h('select', { onchange: async (e) => {
    if (e.target.value === 'Não aprovada') { e.target.value = p.situacao; registrarPerda(p, recarregar); return; }
    await q(sb.from('proposta').update({ situacao: e.target.value }).eq('id', id));
    aviso(e.target.value === 'Enviada' ? 'Proposta enviada. Criei a tarefa de contato com o cliente em 3 dias.' : 'Situação alterada.');
    window.dispatchEvent(new Event('propostas-alteradas')); recarregar();
  } }, SIT_PROPOSTA.map((s) => h('option', { selected: s === p.situacao }, s)));

  limpar(el,
    h('div', { class: 'migalha' }, h('a', { href: '#/propostas' }, 'Propostas'), ' / ', p.numero),
    h('div', { class: 'cabecalho-os' },
      h('div', {}, h('h1', {}, `Proposta ${p.numero}`), h('p', { class: 'subtitulo' }, p.titulo),
        h('p', { class: 'cliente-linha' }, p.contratante_nome || '', p.responsavel_nome ? ` · Responsável: ${p.responsavel_nome}` : '')),
      h('div', { class: 'situacoes' },
        h('div', {}, h('small', {}, 'Situação'), mudarSituacao),
        h('div', {}, h('small', {}, 'Valor'), h('strong', { class: 'valor-proposta' }, p.valor != null ? fmtReais(p.valor) : '—')),
        p.situacao === 'Enviada' && p.validade_ate ? h('div', {}, h('small', {}, 'Validade'), validade(p))
          : h('div', {}, h('small', {}, 'Prazo de envio'), prazoEnvio(p) || '—'),
        h('div', {}, h('small', {}, 'Revisão atual'), revisoes.length ? rev(revisoes[revisoes.length - 1].numero) : (p.data_envio || JA_ENVIADA.includes(p.situacao) ? rev(0) : '—')))),
    h('div', { class: 'acoes-topo', style: 'margin:.75rem 0' },
      botao('Alterar dados', () => editarProposta({ ...p }, recarregar), 'primario'),
      botao('Nova revisão', () => editarRevisao(p, null, recarregar)),
      p.os_id ? h('a', { class: 'btn', href: `#/os/${p.os_id}` }, `Abrir a OS ${p.os_numero || ''} →`)
        : eGestor() ? botao('Criar OS com estes dados', () => { location.hash = `#/os?nova=1&proposta=${id}`; }) : null),
    p.situacao === 'Não aprovada' ? h('div', { class: 'alerta ' + (p.motivo_perda ? 'cinza' : 'laranja') },
      p.motivo_perda ? [h('strong', {}, 'Motivo da perda: '), p.motivo_perda, p.motivo_perda_detalhe ? ` · ${p.motivo_perda_detalhe}` : '']
        : 'Proposta não aprovada sem motivo informado.',
      botao(p.motivo_perda ? 'Alterar motivo' : 'Informar motivo', () => registrarPerda(p, recarregar), 'pequeno')) : null,
    h('div', { class: 'grade-detalhe' },
      secao('Proposta', dl(linha('Nº', p.numero), linha('Data da solicitação', fmtData(p.data_solicitacao)),
        linha('Categoria', [p.categoria, p.subcategoria].filter(Boolean).join(' › ')), linha('Data de envio', fmtData(p.data_envio)),
        linha('Data do aceite', fmtData(p.data_aceite)),
        p.data_envio ? linha('Validade', [`${p.validade_dias || 15} dias · até `, validade({ ...p, situacao: 'Enviada' })]) : null,
        linha('Observação', p.observacao))),
      secao('Contratante', dl(linha('Nome / Razão social', p.contratante_nome), linha('CPF / CNPJ', p.contratante_cpf_cnpj),
        linha('Endereço', p.contratante_endereco), linha('E-mail', p.contratante_email), linha('Telefone', p.contratante_telefone))),
      secao('Contato / representante', dl(linha('Nome', p.contato_nome), linha('Cargo', p.contato_cargo), linha('E-mail', p.contato_email), linha('Telefone', p.contato_telefone))),
      secao('Local do serviço', dl(linha('Denominação', p.local_denominacao), linha('Endereço', p.local_endereco),
        linha('Município', [p.local_municipio, p.local_uf].filter(Boolean).join(' / ')),
        p.local_link_mapa ? linha('Localização', h('a', { href: p.local_link_mapa, target: '_blank', rel: 'noopener noreferrer' }, 'Abrir no mapa')) : null))),
    secao('Escopo', dl(linha('Descrição', h('span', { class: 'pre' }, p.descricao || '')))),
    secao('Revisões', botao('+ Nova revisão', () => editarRevisao(p, null, recarregar), 'pequeno'),
      tabela([
        { rotulo: 'Revisão', k: 'numero', f: (r) => rev(r.numero) },
        { rotulo: 'Motivo', k: 'motivo', classe: 'texto' },
        { rotulo: 'Elaborada por', f: (r) => st.listas.equipe?.find((e) => e.id === r.elaborada_por_id)?.nome || r.elaborada_por || '' },
        { rotulo: 'Envio', k: 'data_envio', f: (r) => fmtData(r.data_envio) },
        { rotulo: 'Valor', k: 'valor', f: (r) => r.valor != null ? fmtReais(r.valor) : '', classe: 'num' },
        { rotulo: 'Situação', k: 'situacao', f: (r) => etiqueta(r.situacao) },
        { rotulo: 'Aceite', k: 'data_aceite', f: (r) => fmtData(r.data_aceite) },
        eGestor() ? { rotulo: '', f: (r) => h('button', { class: 'btn pequeno perigo', title: `Excluir a revisão ${rev(r.numero)}`,
          onclick: (e) => { e.stopPropagation(); excluirRevisao(r, recarregar); } }, 'Excluir') } : null,
      ].filter(Boolean), revisoes, { aoClicar: (r) => editarRevisao(p, r, recarregar), vazio: 'Nenhuma revisão registrada. Ao enviar a proposta, registre a REV00.' }),
      revisoes.length ? h('p', { class: 'txt-cinza' }, h('small', {}, 'Clique numa revisão para alterar. Ao excluir, a proposta volta a mostrar o valor e a situação da revisão anterior.')) : null),
    secao('Contatos com o cliente', botao('+ Registrar contato', () => editarContato(p, null, recarregar), 'pequeno'),
      tabela([
        { rotulo: 'Data', k: 'data', f: (c) => fmtData(c.data) },
        { rotulo: 'Forma', k: 'forma' },
        { rotulo: 'O que foi conversado', k: 'resumo', classe: 'texto', f: (c) => h('span', { class: 'pre' }, c.resumo) },
        { rotulo: 'Registrado por', f: (c) => st.listas.equipe?.find((e) => e.id === c.registrado_por_id)?.nome || '' },
        { rotulo: 'Próximo contato', k: 'proximo_contato', f: (c) => fmtData(c.proximo_contato) },
      ], contatos, { aoClicar: (c) => editarContato(p, c, recarregar), vazio: 'Nenhum contato registrado. Registre aqui cada conversa com o cliente sobre esta proposta.' })),
    solic ? secao('Pedido recebido pelo formulário',
      h('p', { class: 'ajuda' }, `Enviado pelo cliente em ${fmtDataHora(solic.criado_em)}.`),
      solic.email_enviado_em
        ? h('div', { class: 'alerta verde' }, `Dados${solic.arquivos_enviados ? ` e ${solic.arquivos_enviados} arquivo(s)` : ''} enviados por e-mail para propostas@triunfoambiental.com.br em ${fmtDataHora(solic.email_enviado_em)}. Os arquivos ficam no e-mail, não no sistema.`)
        : [h('div', { class: 'alerta erro' }, 'O e-mail para propostas@ ainda não saiu. Os arquivos do cliente estão guardados aqui:'), arquivosDoPedido(solic.token)]) : null);
}

// ================================================================== lista
export async function paginaPropostas(el) {
  window.dispatchEvent(new Event('propostas-alteradas'));
  const todas = await q(sb.from('v_proposta').select('id,numero,ano,sequencial,titulo,situacao,data_solicitacao,prazo_envio,situacao_prazo,data_envio,validade_ate,situacao_validade,motivo_perda,ultimo_contato,valor,categoria,subcategoria,contratante_nome,contratante_cpf_cnpj,local_denominacao,local_municipio,responsavel_iniciais,os_numero')
    .order('ano', { ascending: false }).order('sequencial', { ascending: false }));
  // revisão mais recente de cada proposta (maior número; lido em páginas de 1000)
  const ultimaRev = {};
  for (let i = 0; ; i += 1000) {
    const rs = await q(sb.from('proposta_revisao').select('proposta_id,numero').order('id').range(i, i + 999));
    rs.forEach((r) => { if (ultimaRev[r.proposta_id] == null || r.numero > ultimaRev[r.proposta_id]) ultimaRev[r.proposta_id] = r.numero; });
    if (rs.length < 1000) break;
  }
  // regra: a primeira versão enviada ao cliente é sempre REV00; sem revisão cadastrada, proposta já enviada conta como REV00
  todas.forEach((p) => { p.revisao = ultimaRev[p.id] ?? (p.data_envio || JA_ENVIADA.includes(p.situacao) ? 0 : null); });
  const anoAtual = new Date().getFullYear();
  const anos = [...new Set(todas.map((p) => p.ano).filter(Boolean))].sort((a, b) => b - a);
  const filtroSit = h('select', {}, h('option', { value: '' }, 'Todas as situações'), h('option', { value: 'a_enviar' }, 'A enviar (Solicitada até Em revisão)'),
    h('option', { value: 'vencendo' }, 'Validade vencendo (7 dias)'), SIT_PROPOSTA.map((t) => h('option', { value: t }, t)));
  const filtroAno = h('select', {}, h('option', { value: '' }, 'Todos os anos'), anos.map((a) => h('option', { value: a, selected: a === anoAtual }, a)));
  const busca = h('input', { type: 'search', placeholder: 'Buscar por nº, título, contratante, CPF/CNPJ ou local' });
  // categoria / subcategoria (a lista de propostas traz o nome; o filtro compara pelo nome)
  const filtroCat = h('select', {}, h('option', { value: '' }, 'Todas as categorias'), opcoesLista('os_categoria', 'descricao', false).map(([v, t]) => h('option', { value: v }, t)));
  const filtroSub = h('select', {}, h('option', { value: '' }, 'Todas as subcategorias'));
  const nomeOpcao = (sel) => (sel.value ? sel.options[sel.selectedIndex].text : '');
  filtroCat.addEventListener('change', () => {
    limpar(filtroSub, h('option', { value: '' }, 'Todas as subcategorias'),
      (st.listas.os_subcategoria || []).filter((x) => String(x.categoria_id) === filtroCat.value).map((x) => h('option', { value: x.id }, x.descricao)));
    mostrar();
  });
  filtroSub.addEventListener('change', () => mostrar());
  const resumoValores = h('div');
  // proposta sem categoria (ex.: importadas da planilha) usa a categoria da OS que ela gerou
  const catOS = new Map((await q(sb.from('v_os').select('numero,categoria,subcategoria'))).map((o) => [o.numero, o]));
  const catDe = (p) => (p.categoria ? p : catOS.get(p.os_numero) || {});
  const area = h('div');
  const doAno = todas.filter((p) => p.ano === anoAtual);
  const aEnviar = todas.filter((p) => A_ENVIAR.includes(p.situacao));
  const atrasadas = aEnviar.filter((p) => p.situacao_prazo === 'Atrasada');
  const aprovadasAno = doAno.filter((p) => p.situacao === 'Aprovada');
  const vencendo = todas.filter((p) => p.situacao_validade === 'Vence em breve');
  // funil retrátil, fechado por padrão (o conteúdo muda com o filtro de ano; o aberto/fechado fica)
  const funilTitulo = h('span'), funilCorpo = h('div');
  const funil = h('details', { class: 'secao recolhivel funil-caixa' }, h('summary', {}, funilTitulo), funilCorpo);
  function mostrar() {
    const b = semAcento(busca.value.trim());
    const ls = todas.filter((p) => (!filtroAno.value || String(p.ano) === filtroAno.value) &&
      (!filtroSit.value || (filtroSit.value === 'a_enviar' ? A_ENVIAR.includes(p.situacao)
        : filtroSit.value === 'vencendo' ? p.situacao_validade === 'Vence em breve' : p.situacao === filtroSit.value)) &&
      (!filtroCat.value || catDe(p).categoria === nomeOpcao(filtroCat)) && (!filtroSub.value || catDe(p).subcategoria === nomeOpcao(filtroSub)) &&
      (!b || semAcento([p.numero, p.titulo, p.contratante_nome, p.contratante_cpf_cnpj, p.local_denominacao, p.local_municipio].join(' ')).includes(b)));

    // com categoria escolhida: resumo dos valores praticados (para comparar propostas da mesma área)
    const vals = filtroCat.value ? ls.map((p) => p.valor).filter((v) => v != null).map(Number) : [];
    limpar(resumoValores, vals.length ? h('div', { class: 'cartoes' },
      cartao('Propostas com valor', String(vals.length), [nomeOpcao(filtroCat), nomeOpcao(filtroSub)].filter(Boolean).join(' › '), 'azul'),
      cartao('Valor médio', fmtReais(vals.reduce((a, v) => a + v, 0) / vals.length), null, 'amarelo'),
      cartao('Menor valor', fmtReais(Math.min(...vals))), cartao('Maior valor', fmtReais(Math.max(...vals)))) : null);
    const f = funilDoAno(todas.filter((p) => !filtroAno.value || String(p.ano) === filtroAno.value));
    limpar(funilTitulo, `Funil de propostas · ${filtroAno.value || 'todos os anos'}`, h('small', { class: 'txt-cinza' }, ` · taxa de aprovação ${f.taxa == null ? '—' : f.taxa + '%'} · clique para ${funil.open ? 'fechar' : 'ver'}`));
    limpar(funilCorpo, f.conteudo);
    limpar(area, h('p', { class: 'contagem' }, `${ls.length} proposta(s)`),
      tabela([
        { k: 'numero', rotulo: 'Nº', ord: (p) => `${p.ano}-${String(p.sequencial).padStart(4, '0')}` },
        { k: 'revisao', rotulo: 'Rev.', f: (p) => p.revisao != null ? rev(p.revisao) : '—', ord: (p) => p.revisao ?? -1 },
        { k: 'data_solicitacao', rotulo: 'Solicitação', f: (p) => fmtData(p.data_solicitacao) },
        { k: 'titulo', rotulo: 'Título', classe: 'texto', f: (p) => [p.titulo, p.categoria ? h('small', { class: 'bloco' }, [p.categoria, p.subcategoria].filter(Boolean).join(' › ')) : null] },
        { k: 'contratante_nome', rotulo: 'Contratante', classe: 'texto' },
        { k: 'valor', rotulo: 'Valor', f: (p) => p.valor != null ? fmtReais(p.valor) : '', classe: 'num' },
        { k: 'prazo_envio', rotulo: 'Prazo de envio', f: prazoEnvio },
        { k: 'responsavel_iniciais', rotulo: 'Resp.' },
        { k: 'situacao', rotulo: 'Situação', f: (p) => [etiqueta(p.situacao), p.os_numero ? h('small', { class: 'bloco' }, `OS ${p.os_numero}`) : null,
          p.situacao_validade && p.situacao_validade !== 'Válida' ? h('small', { class: 'bloco' }, validade(p, true)) : null,
          p.situacao === 'Não aprovada' && p.motivo_perda ? h('small', { class: 'bloco txt-cinza' }, p.motivo_perda) : null] },
      ], ls, { aoClicar: (p) => { location.hash = `#/propostas/${p.id}`; }, vazio: 'Nenhuma proposta encontrada.' }));
  }
  [filtroSit, filtroAno].forEach((c) => { c.onchange = mostrar; }); busca.oninput = mostrar;
  funil.addEventListener('toggle', () => { const t = funilTitulo.querySelector('small'); if (t) t.textContent = t.textContent.replace(/clique para \w+$/, `clique para ${funil.open ? 'fechar' : 'ver'}`); });
  const filtrarPor = (sit) => () => { filtroSit.value = sit; filtroAno.value = sit === 'Aprovada' ? anoAtual : ''; mostrar(); };
  limpar(el,
    h('div', { class: 'titulo-pagina' }, h('h1', {}, 'Propostas'),
      h('div', { class: 'acoes-topo' }, botao('+ Nova proposta', () => editarProposta(null), 'primario'),
        botao('Copiar link do formulário', copiarLink), h('a', { class: 'btn', href: 'proposta.html', target: '_blank', rel: 'noopener' }, 'Ver formulário'))),
    h('div', { class: 'cartoes quatro' },
      Object.assign(cartao('A enviar', aEnviar.length, `${aEnviar.filter((p) => p.situacao === 'Solicitada').length} solicitadas · clique para filtrar`, aEnviar.length ? 'laranja' : 'verde'), { onclick: filtrarPor('a_enviar'), className: 'cartao clicavel ' + (aEnviar.length ? 'laranja' : 'verde') }),
      Object.assign(cartao('Envio atrasado', atrasadas.length, 'passaram dos 3 dias úteis', atrasadas.length ? 'vermelho' : 'verde'), { onclick: filtrarPor('a_enviar'), className: 'cartao clicavel ' + (atrasadas.length ? 'vermelho' : 'verde') }),
      Object.assign(cartao('Validade vencendo', vencendo.length, 'enviadas, vencem nos próximos 7 dias', vencendo.length ? 'laranja' : 'verde'), { onclick: filtrarPor('vencendo'), className: 'cartao clicavel ' + (vencendo.length ? 'laranja' : 'verde') }),
      Object.assign(cartao(`Aprovadas em ${anoAtual}`, aprovadasAno.length, fmtReais(aprovadasAno.reduce((s, p) => s + Number(p.valor || 0), 0)) + ' em propostas aprovadas', 'verde'), { onclick: filtrarPor('Aprovada'), className: 'cartao clicavel verde' })),
    funil,
    secao('Propostas', h('div', { class: 'filtros' }, busca, filtroSit, filtroAno, filtroCat, filtroSub), resumoValores, area));
  mostrar();
}

// funil: recebidas -> enviadas -> aprovadas / não aprovadas, com taxa e motivos da perda
function funilDoAno(ls) {
  const soma = (l) => fmtReais(l.reduce((s, p) => s + Number(p.valor || 0), 0));
  const enviadas = ls.filter((p) => p.data_envio || ['Enviada', 'Em revisão', 'Aprovada', 'Não aprovada'].includes(p.situacao));
  const aprovadas = ls.filter((p) => p.situacao === 'Aprovada');
  const perdidas = ls.filter((p) => p.situacao === 'Não aprovada');
  const aguardando = ls.filter((p) => p.situacao === 'Enviada' || p.situacao === 'Em revisão');
  const decididas = aprovadas.length + perdidas.length;
  const taxa = decididas ? Math.round((aprovadas.length / decididas) * 100) : null;
  const max = Math.max(ls.length, 1);
  const barra = (rotulo, l, cor, extra) => h('div', { class: 'funil-linha' },
    h('span', { class: 'funil-rotulo' }, rotulo),
    h('div', { class: 'funil-trilho' }, h('div', { class: `funil-barra ${cor}`, style: `width:${Math.max((l.length / max) * 100, l.length ? 2 : 0)}%` })),
    h('span', { class: 'funil-num' }, h('strong', {}, l.length), ` · ${soma(l)}`, extra ? h('small', { class: 'txt-cinza' }, ` ${extra}`) : null));
  const motivos = {};
  perdidas.forEach((p) => { const m = p.motivo_perda || 'Sem motivo informado'; motivos[m] = (motivos[m] || 0) + 1; });
  return { taxa, conteudo:
    h('div', { class: 'funil' },
      h('div', { class: 'funil-barras' },
        barra('Recebidas', ls, 'azul'),
        barra('Enviadas', enviadas, 'azul2'),
        barra('Aguardando resposta', aguardando, 'amarelo'),
        barra('Aprovadas', aprovadas, 'verde'),
        barra('Não aprovadas', perdidas, 'vermelho')),
      h('div', { class: 'funil-resumo' },
        h('div', { class: 'funil-taxa' }, h('small', {}, 'Taxa de aprovação'), h('strong', {}, taxa == null ? '—' : `${taxa}%`),
          h('small', {}, decididas ? `${aprovadas.length} de ${decididas} propostas com resposta` : 'nenhuma proposta com resposta')),
        h('div', {}, h('small', {}, 'Motivos da perda'), perdidas.length
          ? h('ul', { class: 'funil-motivos' }, Object.entries(motivos).sort((a, b) => b[1] - a[1]).map(([m, n]) => h('li', {}, m, h('strong', {}, n))))
          : h('p', { class: 'vazio' }, 'Nenhuma proposta perdida.')))) };
}

// ================================================================== importar para a OS
// Busca o cliente pelo CPF/CNPJ (ou nome) da proposta; se não existir, cadastra.
export async function dadosOsDaProposta(id) {
  const p = await q(sb.from('proposta').select('*').eq('id', id).single());
  const so = (t) => (t || '').replace(/\D/g, '');
  let clienteId = p.cliente_id, novoCliente = false;
  if (!clienteId && p.contratante_nome) {
    const clientes = await q(sb.from('cliente').select('id,nome,cpf_cnpj'));
    const doc = so(p.contratante_cpf_cnpj);
    const achado = (doc && clientes.find((c) => so(c.cpf_cnpj) === doc)) || clientes.find((c) => semAcento(c.nome).trim() === semAcento(p.contratante_nome).trim());
    if (achado) clienteId = achado.id;
    else {
      clienteId = (await q(sb.from('cliente').insert({ nome: p.contratante_nome, cpf_cnpj: p.contratante_cpf_cnpj, endereco: p.contratante_endereco,
        email: p.contratante_email, telefone: p.contratante_telefone }).select('id').single())).id;
      novoCliente = true;
    }
  }
  let contatoId = null;
  if (clienteId && p.contato_nome) {
    const contatos = await q(sb.from('contato').select('id,nome').eq('cliente_id', clienteId));
    const achado = contatos.find((c) => semAcento(c.nome).trim() === semAcento(p.contato_nome).trim());
    contatoId = achado ? achado.id : (await q(sb.from('contato').insert({ cliente_id: clienteId, nome: p.contato_nome, email: p.contato_email,
      telefone: p.contato_telefone, documentos: p.contato_cargo ? `Cargo: ${p.contato_cargo}` : null }).select('id').single())).id;
  }
  return {
    novoCliente, proposta: p,
    valores: { proposta: p.numero, titulo: p.titulo, categoria_id: p.categoria_id, subcategoria_id: p.subcategoria_id,
      cliente_id: clienteId, contato_id: contatoId, data_aceite: p.data_aceite, local: p.local_denominacao,
      local_endereco: p.local_endereco, municipio: p.local_municipio, uf: p.local_uf || 'SP' },
  };
}
