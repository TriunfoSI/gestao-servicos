// Lê o arquivo Word (.docx) de uma proposta e separa a seção "ESCOPO TÉCNICO" em itens.
//
// Como as propostas da Triunfo são montadas: as seções (Objetivo, Pré-requisitos, Escopo técnico,
// Produtos, Cronograma...) são uma lista numerada (1, 2, 3...). Dentro do escopo, cada serviço é um
// subitem dessa mesma lista (3.1, 3.2...) e os tópicos abaixo dele são marcadores.
//   - subitem da lista das seções  -> novo item do escopo (título = serviço)
//   - o resto até a próxima seção  -> descrição do item
// Se a proposta não tiver subitens, a seção inteira vira um item só.
//
// Não depende do navegador (só de DecompressionStream), para o mesmo código servir no script
// que preenche as OS antigas.

// ------------------------------------------------------------------ zip (.docx é um zip)
export async function lerArquivoDoZip(bytes, nome) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let fim = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { fim = i; break; }
  }
  if (fim < 0) throw new Error('O arquivo não é um Word (.docx) válido.');
  const total = dv.getUint16(fim + 10, true);
  let p = dv.getUint32(fim + 16, true);
  const dec = new TextDecoder();
  for (let n = 0; n < total; n++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const metodo = dv.getUint16(p + 10, true);
    const tamComp = dv.getUint32(p + 20, true);
    const lenNome = dv.getUint16(p + 28, true), lenExtra = dv.getUint16(p + 30, true), lenCom = dv.getUint16(p + 32, true);
    const local = dv.getUint32(p + 42, true);
    const nomeArq = dec.decode(bytes.subarray(p + 46, p + 46 + lenNome));
    if (nomeArq === nome) {
      const ini = local + 30 + dv.getUint16(local + 26, true) + dv.getUint16(local + 28, true);
      const dados = bytes.subarray(ini, ini + tamComp);
      if (metodo === 0) return dec.decode(dados);
      if (metodo !== 8) throw new Error('Formato de compactação não suportado.');
      const fluxo = new Blob([dados]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      return await new Response(fluxo).text();
    }
    p += 46 + lenNome + lenExtra + lenCom;
  }
  throw new Error('O arquivo não é um Word (.docx) válido.');
}

// ------------------------------------------------------------------ parágrafos
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
export const desentidade = (s) => s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) =>
  e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : (ENT[e] ?? m));

export function paragrafos(xml) {
  const textoDe = (x) => [...x.matchAll(/<w:t(?: [^>]*)?>([\s\S]*?)<\/w:t>/g)].map((m) => m[1]).join('').replace(/\s+/g, ' ').trim();
  const corpo = xml.replace(/<w:del\b[\s\S]*?<\/w:del>/g, '') // texto apagado com "controlar alterações"
    // cada linha de tabela vira um parágrafo só: "célula – célula"
    // (tabelas de uma coluna só, usadas para diagramar a página, ficam como estão)
    .replace(/<w:tr\b(?:(?!<w:tr\b)[\s\S])*?<\/w:tr>/g, (tr) => {
      if (/<w:tbl[ >]/.test(tr)) return tr;
      const celulas = [...tr.matchAll(/<w:tc\b[\s\S]*?<\/w:tc>/g)].map(([tc]) => textoDe(tc)).filter(Boolean);
      return celulas.length < 2 ? tr : `<w:p><w:r><w:t>${celulas.join(' – ')}</w:t></w:r></w:p>`;
    });
  return [...corpo.matchAll(/<w:p[ >][\s\S]*?<\/w:p>/g)].map(([p]) => {
    const texto = desentidade([...p.matchAll(/<w:t(?: [^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\/>|<w:br\/>/g)]
      .map((m) => m[1] ?? ' ').join('')).replace(/\s+/g, ' ').trim();
    const num = p.match(/<w:numId w:val="(\d+)"/)?.[1] || null;
    const nivel = Number(p.match(/<w:ilvl w:val="(\d+)"/)?.[1] || 0);
    const caixaAlta = /<w:caps\/>|<w:caps w:val="(?:1|true|on)"\/>/.test(p);
    return { texto: caixaAlta ? texto.toLocaleUpperCase('pt-BR') : texto, num: num === '0' ? null : num, nivel };
  }).filter((x) => x.texto);
}

export const semAcento = (s) => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
export const chaveServico = (s) => semAcento(s).replace(/[^a-z0-9]+/g, ' ').trim();
const limparTitulo = (s) => s.replace(/\s*[:;.\-–]+\s*$/, '').trim();

// títulos em CAIXA ALTA viram "Primeira letra maiúscula", mantendo as siglas
const SIGLAS = new Set('ADA APP AP ART ARTESP AUMPF CAR CETESB CNL CONDEPHAAT DAEE DRONE EIA EIV EVA GRAPROHAB IBAMA IC IT LI LO LP MP PGRCC PGRS PRAD PT REURB RIMA RIT RT SARE SICAR SIGAM SP TAC UD ZEE'.split(' '));
export function ajustarCaixa(t) {
  if (/[a-zà-ú]/.test(t)) return t;
  const min = t.toLocaleLowerCase('pt-BR');
  let parenteses = false; // o que vem entre parênteses em caixa alta costuma ser sigla: (SCAO)
  let inicio = true;      // começo do título ou logo depois de "|" ou "–"
  return min.split(/(\s+|[|/()–-])/).map((w) => {
    if (!w || /^\s+$/.test(w)) return w;
    if (w === '(' || w === ')') parenteses = w === '(';
    if (w === '|' || w === '–') { inicio = true; return w; }
    const up = w.toLocaleUpperCase('pt-BR');
    const maiuscula = inicio && /\p{L}/u.test(w);
    if (/\p{L}/u.test(w)) inicio = false;
    if (SIGLAS.has(semAcento(up).toUpperCase()) || (parenteses && w.length > 1)) return up;
    return maiuscula ? w.charAt(0).toLocaleUpperCase('pt-BR') + w.slice(1) : w;
  }).join('');
}

// Nomes de serviço que a Triunfo já usa no escopo das OS para as partes fixas da proposta
export const SERVICO_OBJETIVO = 'Objetivo da Proposta';
export const SERVICO_PRE_REQUISITOS = 'Pré-requisitos';
export const SERVICO_PRODUTOS = 'Produtos Técnicos';

const marcador = (p, lista) => {
  if (!p.num || p.num === lista) return p.texto;
  return (p.nivel > 0 ? '   '.repeat(p.nivel) + '◦ ' : '• ') + p.texto;
};

// ------------------------------------------------------------------ seções da proposta
export function escopoDoXml(xml) {
  const ps = paragrafos(xml);
  const i = ps.findIndex((p) => /^(\d+\.?\s*)?escopo\b/.test(semAcento(p.texto)));
  if (i < 0) return { itens: [], aviso: 'Não encontrei a seção "Escopo técnico" neste arquivo.' };
  const cab = ps[i];
  // numeração digitada à mão ("3. ESCOPO TÉCNICO", "3.1 Análise...", "4. PRODUTOS")
  const n = cab.num ? null : cab.texto.match(/^(\d+)\.?\s/)?.[1];
  const eSecao = (p) => cab.num ? (p.num === cab.num && p.nivel <= cab.nivel) : (n ? /^\d+\.?\s+\D/.test(p.texto) : false);
  const nomeSecao = (p) => semAcento(p.texto).replace(/^\d+\.?\s*/, '');

  // separa o documento nas seções numeradas (Objetivo, Pré-requisitos, Escopo, Produtos...)
  const secoes = [];
  for (const p of ps) {
    if (eSecao(p)) secoes.push({ nome: nomeSecao(p), cab: p, corpo: [] });
    else secoes.at(-1)?.corpo.push(p);
  }
  const secao = (re) => secoes.find((x) => re.test(x.nome));
  let esc = secoes.find((x) => x.cab === cab);
  if (!esc) { // escopo sem numeração: vai até "Produtos", "Cronograma"...
    const corpo = [];
    for (const p of ps.slice(i + 1)) { if (/^(produtos?|cronograma|vigencia|dos valores)\b/.test(nomeSecao(p))) break; corpo.push(p); }
    esc = { corpo };
  }

  // escopo: cada subitem (3.1, 3.2...) vira um item
  const itens = [];
  let atual = null;
  for (const p of esc.corpo) {
    const subitem = n && new RegExp(`^${n}\\.\\d+\\.?\\s+`).exec(p.texto);
    if (subitem || (cab.num && p.num === cab.num && p.nivel === cab.nivel + 1)) {
      atual = { titulo: ajustarCaixa(limparTitulo(subitem ? p.texto.slice(subitem[0].length) : p.texto)), linhas: [] };
      itens.push(atual); continue;
    }
    if (!atual) { atual = { titulo: '', linhas: [] }; itens.push(atual); }
    atual.linhas.push(marcador(p, cab.num));
  }
  const servicos = itens.filter((x) => x.titulo || x.linhas.length)
    .map((x) => ({ titulo: x.titulo || 'Escopo técnico', descricao: x.linhas.join('\n'), parte: 'escopo' }));
  if (!servicos.length) return { itens: [], aviso: 'A seção "Escopo técnico" deste arquivo está vazia.' };

  // partes fixas: Objetivo e Pré-requisitos antes; Produtos depois
  const fixo = (s, titulo, parte, filtro = () => true) => {
    const linhas = (s?.corpo || []).filter(filtro).map((p) => marcador(p, cab.num));
    return linhas.length ? [{ titulo, descricao: linhas.join('\n'), parte }] : [];
  };
  const produtos = fixo(secao(/^produtos?\b/), SERVICO_PRODUTOS, 'produtos', (p) => !/^descricao\b/.test(semAcento(p.texto)))
    .map((x) => ({ ...x, descricao: x.descricao.split('\n').map((l) => /^[•◦ ]/.test(l) ? l : '• ' + l).join('\n') }));
  return {
    itens: [
      ...fixo(secao(/^objetivo/), SERVICO_OBJETIVO, 'objetivo'),
      ...fixo(secao(/^pre.?requisito/), SERVICO_PRE_REQUISITOS, 'pre-requisitos'),
      ...servicos,
      ...produtos,
    ],
    aviso: '',
  };
}

// bytes: Uint8Array do arquivo .docx
export async function escopoDoDocx(bytes) {
  return escopoDoXml(await lerArquivoDoZip(bytes, 'word/document.xml'));
}
