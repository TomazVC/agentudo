// WhatsApp Web numa janela escondida do próprio Agentudo (sem bibliotecas de terceiros).
// A criptografia e a conexão são as do próprio WhatsApp Web; aqui só LEMOS o que a página já tem:
// o QR code para conectar, a lista de conversas e as mensagens das conversas liberadas.
//
// Só leitura, por construção:
// - nenhum código aqui digita, envia, marca como lida ou abre conversas na tela;
// - a página acha que está em segundo plano (whatsapp-janela-preload.js): você não aparece online;
// - a janela nunca é mostrada, não navega para fora do web.whatsapp.com, não baixa arquivos e
//   não recebe permissões (microfone, câmera, notificações).
const path = require('path');
const fs = require('fs');

const URL_WA = 'https://web.whatsapp.com/';
const PARTICAO = 'persist:agentudo-whatsapp';
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

let win = null;
let ouvinte = null;
let timer = null;
let permitidas = new Set();
let desde = {};                 // chatId -> último horário (segundos) já entregue
let historico = new Set();      // conversas recém-liberadas: carregar mensagens anteriores uma vez
let preparada = false;

function sessao() { return require('electron').session.fromPartition(PARTICAO); }
function agenteDeNavegador() { return sessao().getUserAgent().replace(/\s(?:Electron|agentudo|Agentudo)\/\S+/g, ''); }

function prepararSessao() {
  if (preparada) return;
  preparada = true;
  const s = sessao();
  s.setUserAgent(agenteDeNavegador());
  s.setPermissionRequestHandler((_wc, _p, cb) => cb(false));
  s.setPermissionCheckHandler(() => false);
  s.on('will-download', (e) => e.preventDefault());
}

// ---------------- o que roda dentro da página ----------------
// modo 'estado': só diz se está no QR, carregando ou conectado. modo 'coletar': também lê conversas e mensagens.
function script(modo, perm = [], desdeMapa = {}, carregarAntes = []) {
  return `(async () => {
  const modo = ${JSON.stringify(modo)}, perm = new Set(${JSON.stringify(perm)}), desde = ${JSON.stringify(desdeMapa)}, antes = new Set(${JSON.stringify(carregarAntes)});
  const out = { estado: 'carregando' };
  const ref = document.querySelector('div[data-ref]');
  if (ref) {
    if (ref.querySelector('button, [role="button"]')) { out.estado = 'qr_expirado'; return out; }
    const t = ref.getAttribute('data-ref');
    if (t) { out.estado = 'qr'; out.qr = t; return out; }
  }
  if (!document.querySelector('#pane-side')) return out;
  out.estado = 'conectado';
  const req = typeof window.require === 'function' ? window.require : null;
  const sid = (w) => (w ? (w._serialized || String(w)) : '');
  try { const U = req && req('WAWebUserPrefsMeUser'); const me = U && ((U.getMaybeMePnUser && U.getMaybeMePnUser()) || (U.getMaybeMeUser && U.getMaybeMeUser())); out.numero = (me && me.user) || null; } catch (e) {}
  if (modo !== 'coletar') return out;
  let C = null; try { C = req && req('WAWebCollections'); } catch (e) {}
  if (!C || !C.Chat) { out.erro = 'Conectado, mas não consegui ler as conversas nesta versão do WhatsApp Web. Pode ser preciso atualizar o Agentudo.'; return out; }
  const chats = C.Chat.getModelsArray();
  out.conversas = chats.slice(0, 500).map((c) => ({ id: sid(c.id), nome: c.name || c.formattedTitle || (c.contact && (c.contact.name || c.contact.pushname)) || (c.id && c.id.user) || '', grupo: Boolean(c.isGroup || (c.id && c.id.server === 'g.us')), t: c.t || 0, naoLidas: c.unreadCount || 0 }));
  out.mensagens = [];
  for (const c of chats) {
    const id = sid(c.id);
    if (!perm.has(id)) continue;
    if (antes.has(id)) { try { const L = req('WAWebChatLoadMessages'); for (let i = 0; i < 3; i++) { const r = await L.loadEarlierMsgs(c); if (!r || !r.length) break; } } catch (e) {} }
    const lim = desde[id] || 0;
    const msgs = (c.msgs && c.msgs.getModelsArray && c.msgs.getModelsArray()) || [];
    for (const m of msgs) {
      if ((m.t || 0) < lim) continue;
      out.mensagens.push({ id: sid(m.id), chat: id, fromMe: Boolean(m.id && m.id.fromMe), autor: sid(m.author || m.from), nome: m.notifyName || (m.senderObj && (m.senderObj.pushname || m.senderObj.name)) || '', tipo: m.type, corpo: m.type === 'chat' ? (m.body || '') : '', legenda: m.caption || '', arquivo: m.filename || '', t: m.t || 0 });
    }
  }
  return out;
})()`;
}

// Desconecta este aparelho da conta (o mesmo que "Desconectar" no WhatsApp Web).
const SCRIPT_SAIR = `(async () => { try { await window.require('WAWebSocketModel').Socket.logout(); return true; } catch (e) { return false; } })()`;

function avaliar(codigo) {
  if (!win || win.isDestroyed()) return Promise.reject(new Error('janela fechada'));
  return win.webContents.executeJavaScript(codigo, false);
}

// ---------------- ciclo de leitura ----------------
async function ciclo() {
  timer = null;
  if (!win || !ouvinte) return;
  let r = null;
  try {
    const carregar = [...historico];
    r = await avaliar(script('coletar', [...permitidas], desde, carregar));
    if (r?.estado === 'conectado' && !r.erro) for (const id of carregar) historico.delete(id);
  } catch { r = null; }
  if (r) {
    try { await ouvinte.aoEstado({ estado: r.estado, qr: r.qr || null, numero: r.numero || null, erro: r.erro || null }); } catch {}
    if (r.conversas) { try { ouvinte.aoConversas(r.conversas); } catch {} }
    if (r.mensagens?.length) {
      // só conversas liberadas (de novo, por garantia)
      const ok = r.mensagens.filter((m) => permitidas.has(m.chat));
      try { ouvinte.aoMensagens(ok); } catch {}
      for (const m of ok) if ((m.t || 0) > (desde[m.chat] || 0)) desde[m.chat] = m.t;
    }
  }
  if (win && ouvinte) timer = setTimeout(ciclo, r?.estado === 'conectado' ? 15000 : 4000);
}
function agora() { if (!win || !ouvinte) return; clearTimeout(timer); timer = setTimeout(ciclo, 300); }

// ---------------- janela ----------------
function abrir(o = {}) {
  if (win) return;
  const { BrowserWindow } = require('electron');
  prepararSessao();
  ouvinte = o.soEstado ? null : o;
  permitidas = new Set(o.permitidas || []);
  historico = new Set(permitidas);
  desde = {};
  win = new BrowserWindow({
    show: false, skipTaskbar: true, width: 1200, height: 850, title: 'WhatsApp (Agentudo)',
    webPreferences: { partition: PARTICAO, preload: path.join(__dirname, 'whatsapp-janela-preload.js'), contextIsolation: false, nodeIntegration: false, sandbox: true, backgroundThrottling: false, spellcheck: false },
  });
  win.webContents.setAudioMuted(true);
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith(URL_WA)) e.preventDefault(); });
  win.webContents.on('render-process-gone', (_e, d) => { const o2 = ouvinte; fechar(); if (o2?.aoCair) o2.aoCair(`a página do WhatsApp parou (${d?.reason || 'erro'})`); });
  win.webContents.on('did-fail-load', (_e, codigo, desc, url, principal) => { if (principal && codigo !== -3) { const o2 = ouvinte; fechar(); if (o2?.aoCair) o2.aoCair(`sem acesso ao WhatsApp Web (${desc || codigo})`); } });
  win.on('closed', () => { win = null; clearTimeout(timer); timer = null; });
  win.loadURL(URL_WA, { userAgent: agenteDeNavegador() }).catch(() => {});
  if (ouvinte) timer = setTimeout(ciclo, 3000);
}

function fechar() {
  clearTimeout(timer); timer = null;
  ouvinte = null;
  const w = win; win = null;
  if (w && !w.isDestroyed()) { try { w.destroy(); } catch {} }
}

function permitir(ids) {
  const novas = (ids || []).filter((id) => !permitidas.has(id));
  permitidas = new Set(ids || []);
  for (const id of novas) historico.add(id);
  for (const id of Object.keys(desde)) if (!permitidas.has(id)) delete desde[id];
  agora();
}

// Abre (se preciso), espera conectar e desconecta o aparelho. Devolve se conseguiu.
async function sair(prazoMs = 25000) {
  if (!win) abrir({ soEstado: true });
  const fim = Date.now() + prazoMs;
  while (Date.now() < fim && win) {
    let e = null; try { e = await avaliar(script('estado')); } catch {}
    if (e?.estado === 'qr' || e?.estado === 'qr_expirado') break; // já não estava conectado
    if (e?.estado === 'conectado') {
      let ok = false; try { ok = await avaliar(SCRIPT_SAIR); } catch {}
      await espera(2000);
      fechar();
      return Boolean(ok);
    }
    await espera(1500);
  }
  fechar();
  return false;
}

// Apaga a sessão do WhatsApp Web guardada neste computador.
async function apagarSessao() {
  try { await sessao().clearStorageData(); } catch {}
  try { await sessao().clearCache(); } catch {}
  try {
    const { app } = require('electron');
    fs.rmSync(path.join(app.getPath('userData'), 'Partitions', PARTICAO.replace(/^persist:/, '')), { recursive: true, force: true });
  } catch {}
}

const aberta = () => Boolean(win);

module.exports = { abrir, fechar, permitir, sair, apagarSessao, aberta, _script: script };
