// Dias úteis do cronograma: sem sábado, domingo, feriados (nacionais, estadual de SP e de Santos)
// e recessos cadastrados em Cadastros > Recessos.
// Datas sempre no formato 'AAAA-MM-DD'.

import { st } from './base.js';

const iso = (d) => d.toLocaleDateString('sv-SE');
const data = (s) => new Date(s + 'T12:00:00');
const mais = (s, n) => { const d = data(s); d.setDate(d.getDate() + n); return iso(d); };

// Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher)
function pascoa(ano) {
  const a = ano % 19, b = Math.floor(ano / 100), c = ano % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1;
  return `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
}

const cache = new Map();
export function feriados(ano) {
  if (cache.has(ano)) return cache.get(ano);
  const p = pascoa(ano);
  const lista = new Map([
    ['01-01', 'Confraternização Universal'], ['01-26', 'Aniversário de Santos'], ['04-21', 'Tiradentes'],
    ['05-01', 'Dia do Trabalho'], ['07-09', 'Revolução Constitucionalista (SP)'], ['09-07', 'Independência do Brasil'],
    ['09-08', 'Nossa Senhora do Monte Serrat (Santos)'], ['10-12', 'Nossa Senhora Aparecida'], ['11-02', 'Finados'],
    ['11-15', 'Proclamação da República'], ['11-20', 'Dia da Consciência Negra'], ['12-25', 'Natal'],
  ].map(([md, nome]) => [`${ano}-${md}`, nome]));
  lista.set(mais(p, -48), 'Carnaval');
  lista.set(mais(p, -47), 'Carnaval');
  lista.set(mais(p, -2), 'Paixão de Cristo');
  lista.set(mais(p, 60), 'Corpus Christi');
  cache.set(ano, lista);
  return lista;
}

const recesso = (s) => (st.listas.recesso || []).find((r) => r.data_inicio <= s && s <= r.data_fim);
// nome do feriado ou do recesso naquele dia (ou null)
export const nomeFeriado = (s) => s ? (feriados(Number(s.slice(0, 4))).get(s) || recesso(s)?.descricao || null) : null;
export function ehDiaUtil(s) {
  const dia = data(s).getDay();
  return dia !== 0 && dia !== 6 && !nomeFeriado(s);
}
// o próprio dia, se for útil; senão o próximo dia útil
export function proximoUtil(s) { while (!ehDiaUtil(s)) s = mais(s, 1); return s; }
// o próprio dia, se for útil; senão o dia útil anterior (regra conservadora para prazos)
export function anteriorUtil(s) { while (!ehDiaUtil(s)) s = mais(s, -1); return s; }
// n dias úteis depois de s (n = 0 devolve s)
export function somarUteis(s, n) {
  let d = s;
  for (let i = 0; i < n; i++) { d = mais(d, 1); while (!ehDiaUtil(d)) d = mais(d, 1); }
  return d;
}
// término de uma atividade que começa em "inicio" e dura "dias" dias úteis (contando o dia do início)
export const terminoPorDuracao = (inicio, dias) => somarUteis(proximoUtil(inicio), Math.max(1, dias || 1) - 1);
// quantos dias úteis entre início e término (os dois contam)
export function contarUteis(inicio, termino) {
  if (!inicio || !termino || termino < inicio) return null;
  let n = 0;
  for (let d = inicio; d <= termino; d = mais(d, 1)) if (ehDiaUtil(d)) n++;
  return n;
}
// data final do prazo: dias úteis ou corridos a partir da data inicial; nunca cai em dia não útil (volta para o anterior)
export function dataFinalPrazo(inicio, dias, tipo) {
  const ini = proximoUtil(inicio);
  if (tipo === 'corridos') return anteriorUtil(mais(inicio, Math.max(1, dias) - 1));
  return terminoPorDuracao(ini, dias);
}

// Distribui as atividades do modelo entre a data inicial e a data final, proporcional à duração do cadastro.
// Atividades "junto com a anterior" formam um bloco com a de cima. As de ordem acima de 990 (depois da entrega)
// ficam fora do prazo, logo após a data final, com a duração do cadastro.
export function distribuirNoPrazo(atividades, inicio, final) {
  const dentro = atividades.filter((a) => (a.ordem ?? 0) <= 990), depois = atividades.filter((a) => (a.ordem ?? 0) > 990);
  const blocos = [];
  for (const a of dentro) (a.junto_anterior && blocos.length ? blocos[blocos.length - 1] : (blocos.push([]), blocos[blocos.length - 1])).push(a);
  const ini = proximoUtil(inicio);
  const N = contarUteis(ini, final) || 1;
  const L = blocos.map((b) => Math.max(...b.map((a) => a.duracao_dias || 1)));
  const T = L.reduce((s, x) => s + x, 0) || 1;
  // maiores restos: a soma dos blocos fecha exatamente nos N dias úteis do prazo (mínimo 1 dia por bloco)
  const bruto = L.map((x) => x * N / T);
  const dur = bruto.map((x) => Math.max(1, Math.floor(x)));
  let soma = dur.reduce((s, x) => s + x, 0);
  const porResto = bruto.map((x, i) => [x - Math.floor(x), i]).sort((a, b) => b[0] - a[0]);
  for (let k = 0; soma < N && porResto.length; k = (k + 1) % porResto.length) { dur[porResto[k][1]]++; soma++; }
  while (soma > N) {   // muitos blocos de 1 dia: tira dos maiores
    const i = dur.indexOf(Math.max(...dur));
    if (dur[i] <= 1) break;
    dur[i]--; soma--;
  }
  const linhas = [];
  let cursor = ini;
  blocos.forEach((b, i) => {
    for (const a of b) {
      const d = Math.min(dur[i], Math.max(1, Math.round((a.duracao_dias || 1) * dur[i] / L[i])));
      linhas.push({ atividade: a, data_inicio: cursor, duracao: d, data_termino: terminoPorDuracao(cursor, d) });
    }
    cursor = somarUteis(terminoPorDuracao(cursor, dur[i]), 1);
  });
  let prox = somarUteis(final, 1), anterior = null;
  for (const a of depois) {
    const i0 = a.junto_anterior && anterior ? anterior : prox;
    const d = a.duracao_dias || 1;
    const fim = terminoPorDuracao(i0, d);
    linhas.push({ atividade: a, data_inicio: i0, duracao: d, data_termino: fim });
    anterior = i0;
    const seg = somarUteis(fim, 1);
    if (seg > prox) prox = seg;
  }
  return { linhas, estourou: soma > N };
}
