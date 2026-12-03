// Layout padrão de impressão da Triunfo (o mesmo da medição): logo à esquerda, título do documento
// à direita, faixa verde, seções com título verde, tabelas com cabeçalho verde-claro e rodapé com a
// empresa e a data. Usado pelos documentos gerados (medição, financeiro) e, via estilo.css, pelo Ctrl+P.

export const EMPRESA = 'Triunfo Engenharia Ambiental';

export const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export const CSS_DOCUMENTO = `
  @page { size: A4; margin: 14mm 12mm; }
  * { box-sizing: border-box; }
  body { font-family: "Segoe UI", Arial, sans-serif; color: #1d2724; font-size: 10.5pt; margin: 0; padding: 18px;
    -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .topo { display: flex; justify-content: space-between; align-items: center; border-bottom: 3px solid #1f6f5c; padding-bottom: 8px; margin-bottom: 14px; }
  .topo img { height: 46px; }
  .topo .doc { text-align: right; }
  .topo .doc h1 { margin: 0; font-size: 16pt; color: #1f6f5c; }
  .topo .doc div { color: #5f6d68; font-size: 9.5pt; }
  .dados { display: grid; grid-template-columns: max-content 1fr max-content 1fr; gap: 3px 14px; margin: 0 0 14px; }
  .dados dt { color: #5f6d68; } .dados dd { margin: 0; font-weight: 600; }
  h2 { font-size: 11pt; color: #1f6f5c; margin: 16px 0 6px; border-bottom: 1px solid #dde3e0; padding-bottom: 3px; break-after: avoid; }
  table { width: 100%; border-collapse: collapse; }
  th { background: #e3f1ec; text-align: left; font-size: 9pt; padding: 5px 6px; }
  td { border-bottom: 1px solid #dde3e0; padding: 5px 6px; vertical-align: top; font-size: 9.5pt; }
  tr { break-inside: avoid; }
  .num { text-align: right; white-space: nowrap; } .nw { white-space: nowrap; }
  tfoot td { font-weight: 700; border-top: 2px solid #1f6f5c; border-bottom: 0; }
  .total { margin-top: 16px; margin-left: auto; width: 400px; max-width: 100%; border: 2px solid #1f6f5c; border-radius: 6px; padding: 8px 12px; break-inside: avoid; }
  .total div { display: flex; justify-content: space-between; gap: 12px; padding: 2px 0; }
  .total .grande { font-size: 13pt; font-weight: 700; color: #1f6f5c; border-top: 1px solid #dde3e0; margin-top: 4px; padding-top: 6px; }
  .obs { margin-top: 14px; white-space: pre-wrap; }
  .vazio { color: #5f6d68; font-style: italic; margin: 4px 0; }
  .situacao { display: inline-block; padding: 1px 8px; border-radius: 10px; font-size: 9pt; font-weight: 600; white-space: nowrap; }
  .situacao.paga { background: #dff3e6; color: #1b6b3a; } .situacao.aberta { background: #fff3d6; color: #8a5a00; }
  .situacao.atrasada { background: #fde8e6; color: #b42318; } .situacao.cinza { background: #eceeed; color: #56605c; }
  .situacao.roxo { background: #efe8fb; color: #6a3fb5; } .situacao.laranja { background: #fbe9dc; color: #b0510e; }
  .rodape { margin-top: 24px; color: #5f6d68; font-size: 8.5pt; text-align: center; }
  .barra { position: sticky; top: 0; background: #fff; padding: 6px 0 10px; text-align: right; }
  .barra button { font: inherit; padding: 6px 14px; border-radius: 6px; border: 1px solid #1f6f5c; background: #1f6f5c; color: #fff; cursor: pointer; }
  @media print { .barra { display: none; } body { padding: 0; } }
`;

export const hojeBR = () => new Date().toLocaleDateString('pt-BR');

// Abre a aba do documento já no clique (para o navegador não bloquear) e mostra "Preparando…".
export function novaAbaDocumento(aviso) {
  const janela = window.open('', '_blank');
  if (!janela) { aviso?.('O navegador bloqueou a nova aba. Permita pop-ups para este site e tente de novo.', 'erro'); return null; }
  janela.document.write('<p style="font-family:sans-serif;padding:2rem">Preparando o documento…</p>');
  return janela;
}

// Escreve o documento no layout padrão e abre a impressão.
// titulo: nome do documento (à direita do logo); subtitulo: linha menor abaixo; corpo: HTML; rodape: texto após a empresa.
// O logo vai embutido no documento (a nova aba não depende de carregar a imagem do site).
let logoEmbutido = null;
async function logoDoDocumento() {
  const url = new URL('img/logo-triunfo-verde.png', location.href).href;
  if (logoEmbutido) return logoEmbutido;
  try {
    const blob = await (await fetch(url)).blob();
    logoEmbutido = await new Promise((ok, erro) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = erro; r.readAsDataURL(blob); });
    if (!logoEmbutido.startsWith('data:image/')) logoEmbutido = logoEmbutido.replace(/^data:[^;]*;/, 'data:image/png;');
    return logoEmbutido;
  } catch { return url; }
}

export async function escreverDocumento(janela, { titulo, subtitulo = '', corpo, rodape = '', titulo_aba }) {
  const logo = await logoDoDocumento();
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<title>${esc(titulo_aba || titulo)}</title>
<style>${CSS_DOCUMENTO}</style></head><body>
<div class="barra"><button onclick="print()">Imprimir / salvar PDF</button></div>
<div class="topo"><img src="${logo}" alt="${EMPRESA}">
  <div class="doc"><h1>${esc(titulo)}</h1>${subtitulo ? `<div>${esc(subtitulo)}</div>` : ''}</div></div>
${corpo}
<div class="rodape">${EMPRESA}${rodape ? ' · ' + esc(rodape) : ''} · emitido em ${hojeBR()}</div>
<script>window.addEventListener('load', () => setTimeout(() => print(), 300));<\/script>
</body></html>`;
  janela.document.open(); janela.document.write(html); janela.document.close();
}

// ------------------------------------------------------------------ Ctrl+P nas telas do sistema
// Cabeçalho e rodapé que só aparecem no papel (o estilo fica em estilo.css, @media print).
export function prepararImpressaoDasTelas() {
  const logo = 'img/logo-triunfo-verde.png';
  const data = document.createElement('div');
  const cab = document.createElement('div');
  cab.className = 'cabecalho-impressao';
  cab.innerHTML = `<img src="${logo}" alt="${EMPRESA}"><div class="doc"><strong>Gestão de Serviços</strong></div>`;
  cab.querySelector('.doc').append(data);
  const rod = document.createElement('div');
  rod.className = 'rodape-impressao';
  const atualizar = () => {
    const tela = document.querySelector('#conteudo h1')?.textContent?.trim();
    data.textContent = `Impresso em ${hojeBR()}`;
    rod.textContent = `${EMPRESA}${tela ? ' · ' + tela : ''} · impresso em ${hojeBR()}`;
  };
  window.addEventListener('beforeprint', () => {
    atualizar();
    const conteudo = document.getElementById('conteudo');
    if (conteudo) { conteudo.before(cab); conteudo.after(rod); }
  });
}
