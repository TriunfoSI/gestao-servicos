// Palavras-chave dos serviços do escopo e das OS.
// Cada serviço do catálogo tem as suas palavras-chave (uma por linha). A OS junta as palavras
// dos serviços do escopo, sem repetir. Objetivo, Pré-requisitos, Serviços não contemplados,
// Produtos Técnicos e Prazos não geram palavras-chave.

const semAcento = (s) => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
export const chavePalavra = (s) => semAcento(s).replace(/[^a-z0-9]+/g, ' ').trim();

// itens fixos da proposta que não caracterizam o tipo de serviço
const NAO_SERVICO = /^(objetivo|pre[ -]?requisito|produtos? tecnicos?|prazos?\b|servicos? (nao|sob demanda)|atividades nao|nao (estao|esta) inclus|limitac|escopo tecnico|composicao da equipe)/;
export const eItemFixo = (nome) => NAO_SERVICO.test(chavePalavra(nome)) || /\bnao (inclus|contemplad)/.test(chavePalavra(nome));

const SIGLAS = new Set('ADA APP ART ARTESP AUMPF CAR CETESB CONDEPHAAT DAEE DOF DRONE EIA EIV EVA GPR GRAPROHAB IBAMA IT PAE PCAO PDCA PGRCC PGRS PRA PRAD REURB RIMA RIT SARE SCAO SICAR SIGAM SMA SP TAC'.split(' '));
const MINUSCULAS = new Set('a o as os e de do da dos das em no na nos nas com para por ao aos à às sob'.split(' '));
// verbos/ações que abrem o nome do serviço e não ajudam a achar o tipo de trabalho
const ACOES = 'elaboracao|obtencao|execucao|realizacao|emissao|solicitacao|atuacao como|participacao em|instalacao|fornecimento|aquisicao|apresentacao|preparacao|confeccao|desenvolvimento|implantacao|definicao|identificacao|retificacao|comunicacao com';
const RE_ACAO = new RegExp(`^(?:${ACOES})(?:\\s+(?:de|do|da|dos|das|para|em|no|na|com))?\\s+(?!e\\s)`);
const RE_DIVIDE = new RegExp(`\\s+e\\s+(?=(?:${ACOES})\\b)|\\s*[|;]\\s*|,\\s+(?=(?:${ACOES})\\b)`);

function caixa(t) {
  return t.split(/(\s+|[/()–-])/).map((w, i) => {
    if (!w || /^\s+$/.test(w) || !/\p{L}/u.test(w)) return w;
    const up = semAcento(w).toUpperCase();
    if (SIGLAS.has(up) || /^(I{1,3}|IV|VI{0,3})$/.test(up) || (/^[A-ZÀ-Ú]{2,}$/.test(w) && w.length <= 6)) return w.toLocaleUpperCase('pt-BR');
    const min = w.toLocaleLowerCase('pt-BR');
    if (i > 0 && MINUSCULAS.has(min)) return min;
    return min.charAt(0).toLocaleUpperCase('pt-BR') + min.slice(1);
  }).join('');
}

// Sugere as palavras-chave a partir do nome do serviço.
// Ex.: "Elaboração do plano de trabalho e obtenção do termo de referência" -> Plano de Trabalho, Termo de Referência
export function sugerirPalavras(nome) {
  let t = String(nome || '').replace(/\s+/g, ' ').trim();
  if (!t || eItemFixo(t)) return [];
  t = t.replace(/^etapa\s*\d+\s*[–-]\s*/i, '');
  const partes = [];
  for (let p of semAcentoSplit(t)) {
    p = p.replace(/\s*\((?:mensal|fora do escopo base)\)\s*$/i, '').replace(/,?\s+com\s+ART$/i, '').trim();
    // "EIV – Estudo de impacto de vizinhança" -> EIV e Estudo de Impacto de Vizinhança
    for (let q of p.split(/\s*[–-]\s+|\s+[–-]\s*/)) {
      q = q.trim();
      let k = semAcento(q);
      while (RE_ACAO.test(k)) { const n = k.match(RE_ACAO)[0].length; q = q.slice(n); k = k.slice(n); }
      q = q.replace(/[.:;,]+$/, '').trim();
      if (q.length >= 2) partes.push(caixa(q));
    }
  }
  return unir([], partes);
}
// divide o nome (sem perder os acentos) onde há "e <ação>", "|" ou ";"
function semAcentoSplit(t) {
  const k = semAcento(t), out = [];
  let i = 0, m;
  const re = new RegExp(RE_DIVIDE.source, 'g');
  while ((m = re.exec(k))) { out.push(t.slice(i, m.index)); i = m.index + m[0].length; }
  out.push(t.slice(i));
  return out.filter((x) => x.trim());
}

// texto (uma por linha, ou separadas por vírgula/;) -> lista
export const listaPalavras = (txt) => String(txt || '').split(/\r?\n|;/).map((s) => s.trim()).filter(Boolean);
export const textoPalavras = (lista) => lista.join('\n');

// junta listas sem repetir (ignora maiúsculas e acentos), mantendo a ordem
export function unir(...listas) {
  const vistos = new Set(), out = [];
  for (const l of listas) for (const p of l) {
    const k = chavePalavra(p);
    if (k && !vistos.has(k)) { vistos.add(k); out.push(p.trim()); }
  }
  return out;
}
