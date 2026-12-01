// OAuth 2.0 para apps de desktop: abre o navegador, recebe o código em 127.0.0.1 (loopback) e usa PKCE.
const http = require('http');
const crypto = require('crypto');

function b64url(buf) { return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }

const PAGINA_OK = `<!doctype html><meta charset="utf-8"><title>Agentudo</title>
<body style="font-family:Nunito,system-ui,sans-serif;background:#f6f5f2;color:#2b2a28;display:grid;place-items:center;height:100vh;margin:0">
<div style="text-align:center"><div style="font-size:48px"></div><h2>Conectado ao Agentudo</h2><p>Pode fechar esta aba e voltar ao app.</p></div></body>`;

/**
 * @param {object} o
 * @param {string} o.authUrl  endpoint de autorização
 * @param {string} o.tokenUrl endpoint de token
 * @param {string} o.clientId
 * @param {string} [o.clientSecret]
 * @param {string[]} o.scopes
 * @param {object} [o.extraAuth] parâmetros extras de autorização
 * @param {string} [o.host] '127.0.0.1' ou 'localhost'
 * @param {string} [o.caminho] caminho do redirect (ex.: '/callback')
 * @param {(redirectUri:string)=>Promise<string>} [o.registrar] registro dinâmico do cliente (RFC 7591); devolve o client_id
 */
function authorize(o) {
  const { shell } = require('electron');
  return new Promise((resolve, reject) => {
    const verifier = b64url(crypto.randomBytes(48));
    const challenge = b64url(crypto.createHash('sha256').update(verifier).digest());
    const state = b64url(crypto.randomBytes(16));
    const host = o.host || '127.0.0.1';
    const server = http.createServer(async (req, res) => {
      const url = new URL(req.url, `http://${host}`);
      if (!url.searchParams.has('code') && !url.searchParams.has('error')) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(PAGINA_OK);
      clearTimeout(timer);
      server.close();
      if (url.searchParams.get('state') !== state) return reject(new Error('Estado OAuth inválido.'));
      if (url.searchParams.get('error')) return reject(new Error(url.searchParams.get('error_description') || url.searchParams.get('error')));
      try {
        const body = new URLSearchParams({
          grant_type: 'authorization_code',
          code: url.searchParams.get('code'),
          redirect_uri: redirectUri,
          client_id: clientId,
          code_verifier: verifier,
        });
        if (o.clientSecret) body.set('client_secret', o.clientSecret);
        const r = await fetch(o.tokenUrl, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body });
        const j = await r.json();
        if (!r.ok) throw new Error(j.error_description || j.error || `Falha no token (${r.status})`);
        resolve({ ...j, obtido_em: Date.now(), client_id: clientId });
      } catch (e) { reject(e); }
    });
    let redirectUri = '';
    let clientId = o.clientId;
    const timer = setTimeout(() => { server.close(); reject(new Error('Tempo esgotado aguardando a autorização no navegador.')); }, 5 * 60_000);
    server.listen(0, host, async () => {
      redirectUri = `http://${host}:${server.address().port}${o.caminho || ''}`;
      if (o.registrar) {
        try { clientId = await o.registrar(redirectUri); } catch (e) { clearTimeout(timer); server.close(); return reject(e); }
      }
      const params = new URLSearchParams({
        client_id: clientId,
        response_type: 'code',
        redirect_uri: redirectUri,
        scope: o.scopes.join(' '),
        state,
        code_challenge: challenge,
        code_challenge_method: 'S256',
        ...(o.extraAuth || {}),
      });
      shell.openExternal(`${o.authUrl}?${params}`);
    });
  });
}

async function refresh({ tokenUrl, clientId, clientSecret, refreshToken, scopes }) {
  const body = new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refreshToken, client_id: clientId });
  if (clientSecret) body.set('client_secret', clientSecret);
  if (scopes) body.set('scope', scopes.join(' '));
  const r = await fetch(tokenUrl, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error_description || j.error || 'Falha ao renovar acesso; reconecte a conta.');
  return { ...j, refresh_token: j.refresh_token || refreshToken, obtido_em: Date.now() };
}

// Renovação segura do acesso, usada por Microsoft, Google e Granola:
// - uma renovação por vez para cada conta (a tela e os lembretes pedindo ao mesmo tempo não brigam);
// - tenta de novo quando a internet ainda não voltou (ex.: logo depois de atualizar e reabrir o app);
// - registra o motivo de cada falha em dados/conexoes.log (sem tokens), para diagnóstico.
const emAndamento = new Map();
function registrar(conta, msg) {
  try {
    const store = require('../store');
    const fs = require('fs');
    const f = store.file('conexoes.log');
    const linha = `${new Date().toISOString()} ${conta}: ${String(msg).replace(/[A-Za-z0-9_\-.]{40,}/g, '[…]').slice(0, 400)}\n`;
    fs.appendFileSync(f, linha, 'utf8');
    if (fs.statSync(f).size > 200_000) fs.writeFileSync(f, fs.readFileSync(f, 'utf8').slice(-100_000), 'utf8');
  } catch {}
}
const erroDeRede = (e) => /fetch failed|ENOTFOUND|ECONNRESET|ETIMEDOUT|EAI_AGAIN|ECONNREFUSED|network|socket/i.test(`${e?.message} ${e?.cause?.code || ''} ${e?.cause?.message || ''}`);

function renovarSeguro(conta, fn) {
  if (emAndamento.has(conta)) return emAndamento.get(conta);
  const p = (async () => {
    let ultimo;
    for (let tentativa = 0; tentativa < 4; tentativa++) {
      try { return await fn(); } catch (e) {
        ultimo = e;
        registrar(conta, `${erroDeRede(e) ? 'rede' : 'recusado'} (tentativa ${tentativa + 1}): ${e.message}`);
        if (!erroDeRede(e)) break;
        await new Promise((r) => setTimeout(r, 1500 * (tentativa + 1)));
      }
    }
    throw erroDeRede(ultimo) ? new Error(`Sem conexão com a internet para renovar o acesso (${conta}). Tente "Atualizar" em instantes.`) : ultimo;
  })().finally(() => emAndamento.delete(conta));
  emAndamento.set(conta, p);
  return p;
}

module.exports = { authorize, refresh, renovarSeguro, registrar };
