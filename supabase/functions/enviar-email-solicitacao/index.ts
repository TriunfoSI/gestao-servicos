// Função do Supabase (Edge Function) "enviar-email-solicitacao".
// Chamada pelo formulário público (proposta.html) depois de enviar os dados e os arquivos.
// Monta um e-mail com os dados do pedido e os anexos, envia pelo Resend para
// propostas@triunfoambiental.com.br e APAGA os arquivos do Storage (para não ocupar espaço).
//
// Segredos (Edge Functions > Secrets):
//   RESEND_API_KEY   chave do Resend (obrigatória)
//   EMAIL_DESTINO    opcional, padrão propostas@triunfoambiental.com.br
//   EMAIL_REMETENTE  opcional, padrão "Formulário Triunfo <onboarding@resend.dev>"
// SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY já existem em toda Edge Function.
// Publicar com "Verify JWT" DESLIGADO: quem chama é o cliente, sem login. A função
// só aceita a pasta de um pedido feito nas últimas 2 horas e que ainda não foi enviado.
import { createClient } from 'npm:@supabase/supabase-js@2.49.1';

const BALDE = 'solicitacoes-proposta';
const GRUPOS: [string, string][] = [['demanda', 'Documentação que gerou a demanda'], ['delimitacao', 'Delimitação da área'], ['area', 'Matrícula / documento da área']];
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const resposta = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const esc = (t: unknown) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

function base64(buf: Uint8Array) {
  let s = '';
  for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(s);
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return resposta({ erro: 'Método não permitido.' }, 405);
  let pasta = '';
  try { pasta = String((await req.json()).pasta || ''); } catch { /* corpo inválido */ }
  if (!/^[0-9a-f-]{36}$/i.test(pasta)) return resposta({ erro: 'Pedido inválido.' }, 400);

  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const { data: s } = await sb.from('solicitacao_proposta').select('*').eq('token', pasta).maybeSingle();
  if (!s || s.email_enviado_em || Date.now() - new Date(s.criado_em).getTime() > 2 * 3600e3) return resposta({ erro: 'Pedido não encontrado.' }, 404);
  const { data: p } = s.proposta_id ? await sb.from('proposta').select('numero').eq('id', s.proposta_id).maybeSingle() : { data: null };
  const numero = p?.numero || s.protocolo || '';

  // anexos
  const anexos: { filename: string; content: string }[] = [];
  const caminhos: string[] = [];
  const listaArq: string[] = [];
  for (const [g, rotulo] of GRUPOS) {
    const { data: ls } = await sb.storage.from(BALDE).list(`${pasta}/${g}`, { limit: 100 });
    for (const a of (ls || []).filter((x) => x.id)) {
      const caminho = `${pasta}/${g}/${a.name}`;
      const { data: blob } = await sb.storage.from(BALDE).download(caminho);
      if (!blob) continue;
      anexos.push({ filename: `${g}-${a.name}`, content: base64(new Uint8Array(await blob.arrayBuffer())) });
      caminhos.push(caminho);
      listaArq.push(`<li><b>${esc(rotulo)}:</b> ${esc(a.name)}</li>`);
    }
  }

  const linha = (r: string, v: unknown) => v ? `<tr><td style="color:#5f6d68;padding:3px 12px 3px 0;vertical-align:top">${esc(r)}</td><td style="padding:3px 0">${esc(v)}</td></tr>` : '';
  const bloco = (t: string, linhas: string) => `<h3 style="color:#1f6f5c;margin:18px 0 6px">${t}</h3><table style="border-collapse:collapse">${linhas}</table>`;
  const html = `<div style="font-family:Arial,sans-serif;font-size:14px;color:#1d2724">
    <p>Nova solicitação de proposta recebida pelo formulário do site.</p>
    <p style="font-size:16px"><b>Proposta nº ${esc(numero)}</b> · recebida em ${new Date(s.criado_em).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}</p>
    ${bloco('Contratante', linha('Nome / Razão social', s.contratante_nome) + linha('CPF / CNPJ', s.contratante_cpf_cnpj) + linha('Endereço', s.contratante_endereco) + linha('E-mail', s.contratante_email) + linha('Telefone', s.contratante_telefone))}
    ${bloco('Representante', s.representante_mesmo ? linha('', 'O próprio contratante') : linha('Nome', s.representante_nome) + linha('Cargo', s.representante_cargo) + linha('Celular', s.representante_celular) + linha('E-mail', s.representante_email))}
    ${bloco('Local do serviço', linha('Denominação', s.local_denominacao) + linha('Endereço', s.local_endereco) + linha('Google Maps', s.local_link_mapa))}
    <h3 style="color:#1f6f5c;margin:18px 0 6px">Serviço solicitado</h3><p style="white-space:pre-wrap;margin:0">${esc(s.descricao)}</p>
    <h3 style="color:#1f6f5c;margin:18px 0 6px">Arquivos anexados</h3>${listaArq.length ? `<ul>${listaArq.join('')}</ul>` : '<p>Nenhum arquivo enviado.</p>'}
    <p style="color:#5f6d68;font-size:12px;margin-top:24px">A proposta já está cadastrada no sistema de Gestão de Serviços com a situação "Solicitada".</p></div>`;

  const envio = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${Deno.env.get('RESEND_API_KEY')}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: Deno.env.get('EMAIL_REMETENTE') || 'Formulário Triunfo <onboarding@resend.dev>',
      to: [Deno.env.get('EMAIL_DESTINO') || 'propostas@triunfoambiental.com.br'],
      reply_to: s.contratante_email || undefined,
      subject: `Solicitação de proposta ${numero} · ${s.contratante_nome}`,
      html, attachments: anexos,
    }),
  });
  if (!envio.ok) {
    const erro = (await envio.text()).slice(0, 500);
    await sb.from('solicitacao_proposta').update({ email_erro: erro }).eq('id', s.id);
    return resposta({ erro: 'Não foi possível enviar o e-mail.' }, 502);   // os arquivos ficam guardados
  }
  // e-mail enviado: apaga os arquivos do Storage
  if (caminhos.length) await sb.storage.from(BALDE).remove(caminhos);
  await sb.from('solicitacao_proposta').update({ email_enviado_em: new Date().toISOString(), email_erro: null, arquivos_enviados: listaArq.length }).eq('id', s.id);
  return resposta({ ok: true });
});
