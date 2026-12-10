// Lê o arquivo Word (.docx) de uma proposta da Triunfo e tira os dados para o cadastro de Propostas.
//
// Como as propostas são montadas (modelo de 2026):
//   - nº e revisão: "Nº 601126 Rev00" no topo (o nome do arquivo também traz: "Proposta 601126_..._REV01.docx")
//   - quadro do cabeçalho (tabela): 1ª célula = contratante; "SERVIÇO" + título; CPF/CNPJ, Endereço,
//     Representante, E-mail, Tel., LOCAL DOS SERVIÇOS, data e Rev. (cada rótulo seguido da célula com o valor)
//   - "Validade da Proposta: 30 dias..."
//   - seções numeradas: Objetivo, Pré-requisitos, Escopo técnico, Produtos, Cronograma, Dos valores, De acordo
// Valor (regra aprovada pela Loretha): pagamento mensal = valor do mês × meses do período;
// serviço opcional e valores pagos à parte (ex.: na instrução do processo) ficam fora.
//
// Não depende do navegador (só de DecompressionStream), para poder ser testado com os arquivos de 2026.
import { lerArquivoDoZip, desentidade, paragrafos, escopoDoXml, ajustarCaixa, semAcento } from './escopo-word.js';

const UFS = new Set('AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' '));
const ESTADOS = { 'sao paulo': 'SP', 'rio de janeiro': 'RJ', 'minas gerais': 'MG', 'parana': 'PR', 'santa catarina': 'SC', 'distrito federal': 'DF' };

// ------------------------------------------------------------------ quadro do cabeçalho
const textoXml = (x) => desentidade([...x.matchAll(/<w:t(?: [^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\/>|<w:br\/>/g)]
  .map((m) => m[1] ?? ' ').join('')).replace(/\s+/g, ' ').trim();

// células das tabelas, em ordem de leitura; cada célula = lista de linhas (parágrafos)
function celulas(xml) {
  const limpo = xml.replace(/<w:del\b[\s\S]*?<\/w:del>/g, '');
  const linhas = [...limpo.matchAll(/<w:tr\b(?:(?!<w:tr\b)[\s\S])*?<\/w:tr>/g)].map(([tr]) =>
    [...tr.matchAll(/<w:tc\b[\s\S]*?<\/w:tc>/g)].map(([tc]) =>
      [...tc.matchAll(/<w:p[ >][\s\S]*?<\/w:p>/g)].map(([p]) => textoXml(p)).filter(Boolean)));
  return linhas;
}

const vazio = (t) => !t || /^[\s\-–—().]*$/.test(t) || /^a informar$/i.test(t.trim());
const ROTULOS = [
  ['cpf', /^(cpf\s*\/\s*cnpj|cnpj\s*\/\s*cpf|cpf|cnpj)$/],
  ['endereco', /^endereco$/],
  ['representante', /^representante$/],
  ['email', /^e-?mail$/],
  ['telefone', /^(tel\.?|telefone|celular)$/],
  ['local', /^local dos? servicos?$/],
  ['data', /^data$/],
  ['rev', /^rev\.?$/],
];

function cabecalho(xml) {
  const linhas = celulas(xml).slice(0, 15);
  const r = {};
  linhas.forEach((cels, i) => {
    cels.forEach((cel, j) => {
      const txt = semAcento(cel.join(' ')).replace(/[:]\s*$/, '').trim();
      if (i === 0 && j === 0 && cel.length && !ROTULOS.some(([, re]) => re.test(txt))) { r.contratante ??= cel.join(' '); return; }
      if (/^servicos?$/.test(semAcento(cel[0] || '').trim())) { r.servico ??= cel.slice(1); return; }
      const rot = ROTULOS.find(([, re]) => re.test(txt));
      if (rot && r[rot[0]] === undefined) r[rot[0]] = cels[j + 1] || [];
    });
  });
  return r;
}

// "Consultoria e assessoria ¦ técnica ambiental ¦ Autorização de..." -> uma linha só
function montarTitulo(partes) {
  partes = (partes || []).map((p) => p.trim()).filter(Boolean);
  if (!partes.length) return '';
  if (partes.every((p) => !/[a-zà-ú]/.test(p))) return ajustarCaixa(partes.join(' ')).replace(/ - (\p{L}{2,5})$/u, (m, s) => ' - ' + s.toUpperCase());
  partes = partes.map(ajustarCaixa);
  return partes.reduce((acc, p) => {
    const liga = /(^|\s)(de|da|do|das|dos|e|em|para|a|o|ao|à|no|na|&)$/i.test(acc) || /^[a-zà-ú&]/.test(p);
    return acc + (liga ? ' ' : ' - ') + p;
  });
}

// última linha do local: "Guarujá/SP", "Santos - SP", "Cubatão/São Paulo.", "BAIRRO ALEMOA - SANTOS/SP"
function municipioUf(linha) {
  const t = (linha || '').trim().replace(/\.$/, '');
  let m = t.match(/^(.*?)\s*(?:\/|\s-\s|–|-)\s*([A-Za-z]{2})$/);
  let mun, uf;
  if (m && UFS.has(m[2].toUpperCase())) { mun = m[1]; uf = m[2].toUpperCase(); }
  else {
    m = t.match(/^(.*?)\s*\/\s*([^/]+)$/);
    if (m && ESTADOS[semAcento(m[2]).trim()]) { mun = m[1]; uf = ESTADOS[semAcento(m[2]).trim()]; }
  }
  if (!mun) return null;
  mun = mun.split(/\s[-–]\s|,/).pop().replace(/^munic[ií]pio de\s+/i, '').trim();
  if (!/[a-zà-ú]/.test(mun)) mun = ajustarCaixa(mun).replace(/^./, (c) => c.toUpperCase()).replace(/ (\p{Ll})(?=\p{L}{3,})/gu, (x, c) => ' ' + c.toUpperCase());
  return { mun, uf };
}

const primeiroEmail = (t) => (t || '').match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g) || [];
const dataIso = (t) => { const m = (t || '').match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/); return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : null; };

// ------------------------------------------------------------------ valor
const numero = (s) => Number(s.replace(/\./g, '').replace(',', '.'));
const fmt = (v) => 'R$ ' + v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
function valores(t) {
  const comRs = [...t.matchAll(/R\$\s*(\d{1,3}(?:\.\d{3})*(?:,\d{2})?|\d+(?:,\d{2})?)/g)].map((m) => numero(m[1]));
  if (comRs.length) return comRs;
  return [...t.matchAll(/(?:^|[\s–-])(\d{1,3}(?:\.\d{3})+,\d{2})\b/g)].map((m) => numero(m[1]));
}

export function valorDaProposta(ps) {
  const textos = ps.map((p) => p.texto);
  const sa = textos.map(semAcento);
  let ini = sa.findIndex((t, i) => t.length < 45 && !/\d,\d{2}/.test(t) && /^(\d+\.?\s*)?(dos |do )?valor(es)?\b/.test(t) && i > 5);
  let fim = sa.findIndex((t, i) => i > Math.max(ini, 5) && /^(\d+\.?\s*)?de acordo\b/.test(t));
  if (fim < 0) fim = sa.length;
  if (ini < 0) { // sem o título "Dos valores": usa a última seção antes do "De acordo"
    for (let i = fim - 1; i > 5 && ini < 0; i--) if (ps[i].num && ps[i].nivel === 0 && ps[i].texto.length < 45) ini = i;
  }
  if (ini < 0) return { valor: null, explicacao: 'Não encontrei a seção "Dos valores".' };

  // linhas da seção, sem as partes opcionais
  const linhas = [];
  let blocoOpcional = false;
  for (let i = ini + 1; i < fim; i++) {
    const t = sa[i];
    if (/^bloco\b/.test(t)) blocoOpcional = /opcion/.test(t);
    if (blocoOpcional || /opcion/.test(t)) continue;
    linhas.push({ t, txt: textos[i], prox: textos[i + 1] || '' });
  }
  const valorDe = (l) => { const v = valores(l.txt); if (v.length) return v; return /(:|\bde)\s*$/.test(l.txt.trim()) ? valores(l.prox) : []; };
  const meses = (textos.join(' ').match(/per[ií]odo de (\d+)\s*(?:\([^)]*\)\s*)?meses/i) || [])[1];
  const aParte = linhas.filter((l) => /instrucao do processo/.test(l.t)).map((l) => valores(l.txt)[0]).filter(Boolean);
  const notaParte = aParte.length ? ` Ficou fora (pago à parte, na instrução do processo): ${aParte.map(fmt).join(' + ')}.` : '';

  // 1. contrato mensal: valor do mês × meses do período
  const mensal = linhas.find((l) => /valor (a ser pago )?mensal(mente)?|valor a ser pago mensalmente/.test(l.t));
  if (mensal && valorDe(mensal).length) {
    const m = valorDe(mensal)[0];
    if (meses) return { valor: m * Number(meses), explicacao: `Contrato mensal: ${fmt(m)} por mês × ${meses} meses (total do período).` };
    return { valor: m, explicacao: `Valor mensal (${fmt(m)}). Não achei o período em meses: confira o total.` };
  }
  // 2. "VALOR FINAL DESTA PROPOSTA"
  const final = linhas.find((l) => /^valor final/.test(l.t) && valores(l.txt).length);
  if (final) return { valor: valores(final.txt).at(-1), explicacao: 'Valor final informado na proposta.' + notaParte };
  // 3. "O valor (total|global) a ser pago é de R$ ..." (um por item: soma)
  const frases = linhas.filter((l) => /valor (total |global )?(a ser pago|dos servicos|global|total)/.test(l.t)
    && !/instrucao do processo|preco original|reduzido|nao (esta|estao) inclus|faturad[oa] diretamente/.test(l.t));
  const acrescido = frases.find((l) => /acrescid/.test(l.t));
  if (acrescido) {
    const total = linhas.find((l) => /^total (estimado|em|geral)/.test(l.t) && valores(l.txt).length);
    if (total) return { valor: valores(total.txt).at(-1), explicacao: `${total.txt.replace(/\s*–\s*R\$.*$/, '')} (valor fixo + parte variável).` + notaParte };
  }
  const achados = frases.map((l) => valorDe(l)[0]).filter((v) => v != null);
  if (achados.length) {
    const soma = achados.reduce((a, v) => a + v, 0);
    const diaria = frases.some((l) => /diaria/.test(l.t)) ? ' É valor por diária: confira.' : '';
    return { valor: soma, explicacao: (achados.length > 1 ? `Soma dos itens: ${achados.map(fmt).join(' + ')}.` : 'Valor informado na seção "Dos valores".') + diaria + notaParte };
  }
  // 4. linha "TOTAL" de tabela
  const total = linhas.find((l) => /^total\b/.test(l.t) && !/geral/.test(l.t) && valores(l.txt).length);
  if (total) return { valor: valores(total.txt).at(-1), explicacao: 'Total da tabela de valores.' + notaParte };
  // 5. soma das parcelas (50% no aceite – R$ ...)
  const parcelas = linhas.filter((l) => /^(\d+\s*%|\d\/\d|no aceite|\d+ dias)/.test(l.t)).map((l) => valores(l.txt)[0]).filter((v) => v != null);
  if (parcelas.length) return { valor: parcelas.reduce((a, v) => a + v, 0), explicacao: `Soma das parcelas: ${parcelas.map(fmt).join(' + ')}.` + notaParte };
  return { valor: null, explicacao: 'Não consegui ler o valor: preencha à mão.' };
}

// ------------------------------------------------------------------ categoria sugerida
// [regra no texto do título/objetivo, trecho do nome da subcategoria]
const REGRAS_CATEGORIA = [
  [/assistente tecnico|assistencia tecnica|pericia|judicial|acao civil/, 'assistente tecnico'],
  [/viabilidade ambiental|\beva\b/, 'viabilidade ambiental'],
  [/vizinhanca|\beiv\b/, 'vizinhanca'],
  [/fauna/, 'fauna'],
  [/residuos|pgrs/, 'residuos'],
  [/avaliacao preliminar/, 'avaliacao preliminar'],
  [/remediacao|reabilitacao|intervencao/, 'intervencao'],
  [/investigacao|passivo ambiental|area contaminada/, 'investigacao'],
  [/cetesb.*condephaat|condephaat.*cetesb/, 'cetesb | condephaat'],
  [/condephaat/, 'condephaat'],
  [/supervisao|gerenciamento|acompanhamento (tecnico )?(de |da |do )?obra|controle ambiental de obras|pcao/, 'gerenciamento e supervisao'],
  [/supressao/, 'supressao'],
  [/arvores? isoladas?|corte de arvore|poda/, 'corte e poda'],
  [/cadastro ambiental rural|\bcar\b|\bctf\b|\bdof\b|dispensa/, 'cadastros'],
  [/licenca de operacao|\blo\b/, 'licenca de operacao'],
  [/consulta previa|licenca previa|licenca de instalacao|eia|rima|\brap\b|graprohab/, 'licenca previa'],
  [/manutencao|monitoramento (de |do )?plantio/, 'manutencao e monitoramento'],
  [/plantio compensatorio|compensacao|fornecimento de mudas|mudas/, 'plantio compensatorio'],
  [/execucao (de |do |das )?(plantio|prad|atividades)|complementacao do prad|plantio/, 'execucao de prad'],
  [/prad|recuperacao de areas|recomposicao|restauracao/, 'elaboracao de prad'],
  [/reurb|fundiaria|regularizacao imobiliaria/, 'fundiaria'],
  [/auto de infracao|\btac\b|sentenca|notificacao/, 'auto de infracao'],
  [/regularizacao ambiental/, 'regularizacao ambiental'],
  [/planialtimetric|topografic/, 'planialtimetrico'],
  [/drone|ortofoto/, 'imageamento'],
  [/inventario florestal|caracterizacao|\bapp\b|laudo de vegetacao/, 'caracterizacao'],
  [/parecer|relatorio tecnico|laudo|diagnostico|vistoria/, 'parecer'],
  [/representacao/, 'representacao'],
  [/gestao ambiental|programas? ambienta|condicionantes/, 'programas ambientais'],
  [/assessoria|consultoria/, 'assessoria geral'],
];

// textos: em ordem de preferência (título, depois objetivo); subcategorias: [{id, categoria_id, descricao}]
export function sugerirSubcategoria(textos, subcategorias) {
  for (const texto of [].concat(textos)) {
    const t = semAcento(texto);
    for (const [re, chave] of REGRAS_CATEGORIA) {
      if (!re.test(t)) continue;
      const sub = (subcategorias || []).find((s) => s.ativo !== false && semAcento(s.descricao).includes(chave));
      if (sub) return sub;
    }
  }
  return null;
}

// ------------------------------------------------------------------ tudo junto
// bytes: Uint8Array do .docx; nomeArquivo: para o nº e a revisão (o arquivo costuma ter "REV01" no nome)
export async function propostaDoDocx(bytes, nomeArquivo = '') {
  const xml = await lerArquivoDoZip(bytes, 'word/document.xml');
  const ps = paragrafos(xml);
  const cab = cabecalho(xml);
  const avisos = [];
  const d = {};
  const so = (cel) => (cel || []).join(' ').trim();

  // nº e revisão
  const textoTopo = ps.slice(0, 12).map((p) => p.texto).join(' ');
  const noDoc = textoTopo.match(/N[º°o]\.?\s*(\d{6})(?:[\s_-]*rev\.?\s*(\d+))?/i);
  const noNome = nomeArquivo.match(/(?:^|\D)(\d{6})(?:\D|$)/);
  d.numero = noNome?.[1] || noDoc?.[1] || '';
  if (noNome && noDoc && noNome[1] !== noDoc[1]) avisos.push(`O nome do arquivo diz ${noNome[1]} e o texto do Word diz ${noDoc[1]}. Usei ${noNome[1]}: confira.`);
  const revs = [...nomeArquivo.matchAll(/rev\s*0*(\d+)/gi)].map((m) => Number(m[1]));
  if (noDoc?.[2]) revs.push(Number(noDoc[2]));
  if (so(cab.rev).match(/^\d+$/)) revs.push(Number(so(cab.rev)));
  d.revisao = revs.length ? Math.max(...revs) : 0;

  // título, contratante, contato
  d.titulo = montarTitulo(cab.servico);
  if (!d.titulo) avisos.push('Não encontrei o título do serviço (quadro "SERVIÇO").');
  d.contratante_nome = (cab.contratante || '').trim();
  const cpf = so(cab.cpf).replace(/^(cpf|cnpj)\s*:?\s*/i, '');
  if (!vazio(cpf)) d.contratante_cpf_cnpj = cpf;
  if (!vazio(so(cab.endereco))) d.contratante_endereco = (cab.endereco || []).join(', ');
  const emails = primeiroEmail(so(cab.email));
  if (emails.length) { d.contratante_email = emails[0]; d.contato_email = emails[0]; }
  const tel = so(cab.telefone);
  if (!vazio(tel) && (tel.match(/\d/g) || []).length >= 8) { d.contratante_telefone = tel; d.contato_telefone = tel; }
  if (!vazio(so(cab.representante))) d.contato_nome = so(cab.representante);
  const extras = [];
  if (emails.length > 1) extras.push(`Outros e-mails: ${emails.slice(1).join(', ')}`);

  // local
  const local = (cab.local || []).flatMap((l) => l.split(/\s*¦\s*/)).filter((l) => !vazio(l));
  if (local.length) {
    let mu = municipioUf(local.at(-1));
    let resto = local;
    if (mu) {
      const ultima = local.at(-1).replace(/\.$/, '');
      const antes = ultima.slice(0, ultima.toLowerCase().lastIndexOf(mu.mun.toLowerCase())).replace(/[\s,–-]+$/, '');
      resto = [...local.slice(0, -1), ...(antes && !/^munic[ií]pio de$/i.test(antes) ? [antes] : [])];
      d.local_municipio = mu.mun; d.local_uf = mu.uf;
    }
    if (!resto.length) resto = local;
    d.local_denominacao = resto.join(' - ');
    d.local_endereco = resto.join(', ');
  }

  // data, validade
  d.data_envio = dataIso(so(cab.data)) || dataIso(textoTopo);
  if (d.data_envio) d.data_solicitacao = d.data_envio;
  const val = ps.map((p) => p.texto).join(' ').match(/validade da proposta:?\s*(\d+)\s*(?:\([^)]*\)\s*)?dias/i);
  if (val) d.validade_dias = Number(val[1]);

  // descrição: objetivo + serviços do escopo
  const esc = escopoDoXml(xml);
  const objetivo = esc.itens.find((x) => x.parte === 'objetivo')?.descricao || '';
  const servicos = esc.itens.filter((x) => x.parte === 'escopo').map((x) => x.titulo);
  d.descricao = [objetivo, servicos.length ? 'Escopo técnico:\n' + servicos.map((s) => '• ' + s).join('\n') : ''].filter(Boolean).join('\n\n');

  // valor
  const v = valorDaProposta(ps);
  d.valor = v.valor != null ? Math.round(v.valor * 100) / 100 : null;
  if (extras.length) d.observacao = extras.join('\n');

  return { dados: d, valorExplicacao: v.explicacao, avisos, textoCategoria: [d.titulo, objetivo] };
}
