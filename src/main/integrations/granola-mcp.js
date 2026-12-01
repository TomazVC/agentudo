// Granola pelo conector oficial (MCP remoto em https://mcp.granola.ai/mcp), com login OAuth da sua conta Granola.
// Substitui a leitura do cache local, que nas versões novas do app Granola fica criptografado.
const store = require('../store');
const oauth = require('./oauth');

const MCP = 'https://mcp.granola.ai/mcp';
const RECURSO = 'https://mcp.granola.ai/.well-known/oauth-protected-resource';
const SEGREDO = 'granolaMcp';

async function descobrir() {
  const r = await (await fetch(RECURSO)).json();
  const as = String(r.authorization_servers?.[0] || 'https://mcp-auth.granola.ai').replace(/\/$/, '');
  const m = await (await fetch(`${as}/.well-known/oauth-authorization-server`)).json();
  return { recurso: r.resource || MCP, ...m };
}

async function conectar() {
  const m = await descobrir();
  const tok = await oauth.authorize({
    authUrl: m.authorization_endpoint, tokenUrl: m.token_endpoint, host: '127.0.0.1', caminho: '/callback',
    scopes: ['openid', 'email', 'profile', 'offline_access'],
    extraAuth: { resource: m.recurso },
    registrar: async (redirectUri) => {
      const r = await fetch(m.registration_endpoint, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ client_name: 'Agentudo', redirect_uris: [redirectUri], grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: 'none' }) });
      const j = await r.json();
      if (!r.ok || !j.client_id) throw new Error(`Granola: não consegui registrar o Agentudo (${j.error_description || r.status}).`);
      return j.client_id;
    },
  });
  store.setSecret(SEGREDO, { ...tok, tokenUrl: m.token_endpoint });
  sessao = null;
  const ferramentas = await listarFerramentas().catch(() => []);
  return { ok: true, ferramentas: ferramentas.map((f) => f.name) };
}

function desconectar() { store.setSecret(SEGREDO, null); sessao = null; return { ok: true }; }
function conectado() { return store.hasSecret(SEGREDO); }

async function token() {
  let t = store.getSecret(SEGREDO, true);
  if (!t) throw new Error('Granola não conectado. Vá em Conexões > Granola > Entrar com Granola.');
  if (t.expires_in && Date.now() > t.obtido_em + (t.expires_in - 120) * 1000) {
    if (!t.refresh_token) throw new Error('O acesso ao Granola expirou: clique em "Entrar com Granola" de novo.');
    t = await oauth.renovarSeguro('granola', async () => {
      const atual = store.getSecret(SEGREDO, true);
      if (atual && Date.now() < atual.obtido_em + (atual.expires_in - 120) * 1000) return atual;
      const novo = { ...atual, ...(await oauth.refresh({ tokenUrl: atual.tokenUrl, clientId: atual.client_id, refreshToken: atual.refresh_token })) };
      store.setSecret(SEGREDO, novo);
      return novo;
    });
  }
  return t.access_token;
}

// ---------- cliente MCP (Streamable HTTP) ----------
let sessao = null;
let seq = 0;

async function rpc(method, params, { notificacao = false } = {}) {
  const headers = { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: `Bearer ${await token()}`, 'mcp-protocol-version': '2025-06-18' };
  if (sessao) headers['mcp-session-id'] = sessao;
  const corpo = notificacao ? { jsonrpc: '2.0', method, params } : { jsonrpc: '2.0', id: ++seq, method, params };
  const r = await fetch(MCP, { method: 'POST', headers, body: JSON.stringify(corpo) });
  const sid = r.headers.get('mcp-session-id');
  if (sid) sessao = sid;
  if (r.status === 401) { throw new Error('O Granola pediu login de novo: clique em "Entrar com Granola" em Conexões.'); }
  if (notificacao) return null;
  const txt = await r.text();
  if (!r.ok) throw new Error(`Granola: ${r.status} ${txt.slice(0, 200)}`);
  let msg;
  if ((r.headers.get('content-type') || '').includes('text/event-stream')) {
    const linhas = txt.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim()).filter(Boolean);
    for (const l of linhas) { try { const j = JSON.parse(l); if (j.id === corpo.id) msg = j; } catch {} }
  } else msg = JSON.parse(txt);
  if (!msg) throw new Error('Granola: resposta vazia.');
  if (msg.error) throw new Error(`Granola: ${msg.error.message}`);
  return msg.result;
}

async function iniciar() {
  if (sessao) return;
  await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'agentudo', version: '1' } });
  await rpc('notifications/initialized', {}, { notificacao: true });
}

async function comSessao(fn) {
  try { await iniciar(); return await fn(); } catch (e) {
    if (/session|404/i.test(e.message)) { sessao = null; await iniciar(); return fn(); }
    throw e;
  }
}

async function listarFerramentas() {
  return comSessao(async () => (await rpc('tools/list', {})).tools || []);
}

async function chamar(nome, argumentos = {}) {
  return comSessao(async () => {
    const r = await rpc('tools/call', { name: nome, arguments: argumentos });
    const texto = (r.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('\n');
    if (r.isError) throw new Error(`Granola: ${texto.slice(0, 300)}`);
    return texto;
  });
}

// Reuniões recentes: usa a ferramenta de listagem que o servidor oferecer.
async function reunioesRecentes({ dias = 14 } = {}) {
  const ferramentas = await listarFerramentas();
  const lista = ferramentas.find((f) => /^list_meetings$/.test(f.name)) || ferramentas.find((f) => /list|search_meetings|get_meetings/i.test(f.name));
  if (!lista) return { texto: 'O Granola não ofereceu uma ferramenta de listagem.', ferramentas: ferramentas.map((f) => f.name) };
  const props = lista.inputSchema?.properties || {};
  const args = {};
  const de = new Date(Date.now() - dias * 864e5).toISOString().slice(0, 10);
  for (const k of Object.keys(props)) {
    if (/^(start|from|since|after|start_date|date_from)/i.test(k)) args[k] = de;
    if (/^(limit|max|page_size|count)$/i.test(k)) args[k] = 30;
  }
  return { texto: await chamar(lista.name, args), ferramenta: lista.name, ferramentas: ferramentas.map((f) => f.name) };
}

module.exports = { conectar, desconectar, conectado, listarFerramentas, chamar, reunioesRecentes };
