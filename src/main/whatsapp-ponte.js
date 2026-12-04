// Ponte do WhatsApp (experimental, só leitura). Roda num processo separado (o executável do Electron em
// modo Node, iniciado por whatsapp.js com child_process.fork) para que uma falha da biblioteca ou do protocolo
// nunca derrube o app. Conversa com o processo principal pelo canal IPC do fork.
//
// Garantias de só leitura (verificadas no npm run check):
// - esta ponte não tem caminho de envio: não chama envio de mensagens, confirmação de leitura nem presença;
// - markOnlineOnConnect: false (o aparelho não aparece "online"); syncFullHistory: false;
// - uma única sessão estável, reconexão com espera exponencial e limite de tentativas;
// - só as conversas permitidas pelo usuário têm mensagens gravadas (texto, legenda e tipo da mídia; nada é baixado).
//
// Mensagens do principal: { tipo: 'iniciar', chave, sessaoDir, mensagensDir, baseDir, permitidas, modo }
//                         { tipo: 'permitidas', ids } | { tipo: 'parar' } | { tipo: 'sair' }
// Mensagens para o principal: { tipo: 'estado', estado, qr, numero, erro } | { tipo: 'conversas', lista }
//                             { tipo: 'mensagens', chatIds } | { tipo: 'fim', motivo, deslogado, reiniciar }
const dados = require('./whatsapp-dados');

const MAX_ESPERA_MS = 5 * 60 * 1000;
const JANELA_TENTATIVAS_MS = 30 * 60 * 1000;
const MAX_TENTATIVAS_NA_JANELA = 8;

let cfg = null;          // dados de 'iniciar'
let B = null;            // módulo da biblioteca
let sock = null;
let auth = null;
let armazem = null;
let encerrando = false;
let tentativas = [];     // horários das reconexões recentes
let falhasSeguidas = 0;
let gruposBuscados = false;
const conversas = new Map(); // id -> { id, nome, grupo, ultimaEm, naoLidas }
const contatos = new Map();  // id -> nome
let timerConversas = null;

const silencioso = { level: 'silent', child() { return silencioso; }, trace() {}, debug() {}, info() {}, warn() {}, error() {}, fatal() {} };
const log = (...a) => { try { process.stderr.write(`[whatsapp] ${a.join(' ')}\n`); } catch {} };

function enviar(m) { try { if (process.connected) process.send(m); } catch {} }
function terminar(msg, codigo = 0) {
  if (encerrando) return;
  encerrando = true;
  try { armazem?.gravar(); } catch (e) { log('falha ao gravar mensagens', e.message); }
  try { salvarConversas(true); } catch {}
  try { sock?.end(undefined); } catch {}
  const sair = () => process.exit(codigo);
  try { if (process.connected && msg) process.send(msg, () => setTimeout(sair, 50)); else sair(); } catch { sair(); }
  setTimeout(sair, 3000).unref();
}
function estado(e, extra = {}) { enviar({ tipo: 'estado', estado: e, qr: null, numero: null, erro: null, ...extra }); }

// ---------------- lista de conversas (só metadados, para o usuário escolher) ----------------
function nomeDe(id) {
  const c = conversas.get(id);
  return contatos.get(id) || c?.nome || dados.numeroDoJid(id) || String(id).split('@')[0];
}
function tocarConversa(id, patch = {}) {
  if (!dados.conversaValida(id)) return;
  const atual = conversas.get(id) || { id, nome: '', grupo: dados.ehGrupo(id), ultimaEm: null, naoLidas: 0 };
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined || v === null || v === '') continue;
    if (k === 'ultimaEm' && atual.ultimaEm && String(v) < String(atual.ultimaEm)) continue;
    atual[k] = v;
  }
  conversas.set(id, atual);
}
function aplicarChats(lista) {
  for (const c of lista || []) {
    if (!c?.id) continue;
    const patch = { nome: c.name || c.subject || undefined };
    if (c.conversationTimestamp) patch.ultimaEm = dados.paraIso(c.conversationTimestamp);
    if (typeof c.unreadCount === 'number') patch.naoLidas = Math.max(0, c.unreadCount);
    tocarConversa(c.id, patch);
  }
  agendarConversas();
}
function aplicarContatos(lista) {
  for (const c of lista || []) {
    const n = c?.name || c?.notify || c?.verifiedName;
    if (c?.id && n) contatos.set(c.id, n);
  }
  agendarConversas();
}
function aplicarMensagens(msgs) {
  for (const m of msgs || []) {
    const id = m?.key?.remoteJid;
    if (!id || !m.message) continue;
    tocarConversa(id, { ultimaEm: dados.paraIso(m.messageTimestamp) });
    if (!m.key.fromMe && m.pushName && !dados.ehGrupo(id) && !contatos.has(id)) contatos.set(id, m.pushName);
  }
  agendarConversas();
}
function listaConversas() {
  return [...conversas.values()]
    .map((c) => ({ id: c.id, nome: nomeDe(c.id), grupo: c.grupo, ultimaEm: c.ultimaEm, naoLidas: c.naoLidas || 0 }))
    .sort((a, b) => String(b.ultimaEm || '').localeCompare(String(a.ultimaEm || '')))
    .slice(0, 3000);
}
function agendarConversas() { if (!timerConversas) timerConversas = setTimeout(() => { timerConversas = null; salvarConversas(); }, 2500); }
function salvarConversas(agora = false) {
  if (timerConversas) { clearTimeout(timerConversas); timerConversas = null; }
  if (!cfg || (!conversas.size && !agora)) return;
  const lista = listaConversas();
  if (!lista.length) return;
  dados.gravarConversas(cfg.baseDir, cfg.chave, lista);
  enviar({ tipo: 'conversas', lista });
}

// ---------------- mensagens ----------------
function receberMensagens(msgs) {
  aplicarMensagens(msgs);
  armazem.receber(msgs); // só guarda as conversas permitidas; a gravação é agendada pelo armazém
}

// ---------------- conexão ----------------
async function carregarBiblioteca() {
  if (B) return B;
  const mod = await import('@whiskeysockets/baileys');
  B = { ...mod, makeWASocket: mod.makeWASocket || mod.default?.default || mod.default };
  return B;
}
const comTempo = (p, ms) => Promise.race([p, new Promise((_, falha) => setTimeout(() => falha(new Error('tempo esgotado')), ms))]);

async function conectar() {
  if (encerrando) return;
  await carregarBiblioteca();
  auth = dados.estadoCifrado(cfg.sessaoDir, cfg.chave, B);
  let version;
  try { const r = await comTempo(B.fetchLatestWaWebVersion({ timeout: 8000 }), 10000); if (r?.version) version = r.version; } catch { /* usa a versão embutida */ }
  if (encerrando) return;
  const s = B.makeWASocket({
    auth: { creds: auth.state.creds, keys: B.makeCacheableSignalKeyStore(auth.state.keys, silencioso) },
    ...(version ? { version } : {}),
    logger: silencioso,
    browser: B.Browsers.appropriate('Desktop'),
    markOnlineOnConnect: false,
    syncFullHistory: false,
    generateHighQualityLinkPreview: false,
    getMessage: async () => undefined,
  });
  sock = s;
  s.ev.on('creds.update', () => { try { auth.saveCreds(); } catch (e) { log('falha ao salvar sessão', e.message); } });
  s.ev.on('connection.update', (u) => { if (s === sock) aoMudarConexao(u).catch((e) => log('conexão', e.message)); });
  s.ev.on('messaging-history.set', ({ chats, contacts, messages }) => { aplicarContatos(contacts); aplicarChats(chats); receberMensagens(messages); });
  s.ev.on('chats.upsert', aplicarChats);
  s.ev.on('chats.update', aplicarChats);
  s.ev.on('contacts.upsert', aplicarContatos);
  s.ev.on('contacts.update', aplicarContatos);
  s.ev.on('groups.upsert', (l) => aplicarChats((l || []).map((g) => ({ id: g.id, name: g.subject }))));
  s.ev.on('groups.update', (l) => aplicarChats((l || []).map((g) => ({ id: g.id, name: g.subject }))));
  s.ev.on('messages.upsert', ({ messages }) => receberMensagens(messages));
}

async function aoMudarConexao({ connection, lastDisconnect, qr }) {
  if (qr) {
    if (cfg.modo === 'sair') return terminar({ tipo: 'fim', motivo: 'sem sessão para desconectar', reiniciar: false });
    estado('qr', { qr });
  }
  if (connection === 'connecting' && !qr) estado(auth?.state?.creds?.registered ? 'reconectar' : 'iniciando');
  if (connection === 'open') {
    falhasSeguidas = 0;
    const numero = dados.numeroDoJid(B.jidNormalizedUser(sock.user?.id || '')) || String(sock.user?.id || '').split(/[:@]/)[0] || null;
    if (cfg.modo === 'sair') {
      try { await comTempo(sock.logout(), 8000); } catch (e) { log('logout', e.message); }
      return terminar({ tipo: 'fim', motivo: 'desconectado', deslogado: true, reiniciar: false });
    }
    estado('conectado', { numero });
    // nomes dos grupos (consulta única por conexão, igual ao WhatsApp Web)
    if (!gruposBuscados) {
      gruposBuscados = true;
      setTimeout(() => { sock?.groupFetchAllParticipating?.().then((g) => aplicarChats(Object.values(g || {}).map((x) => ({ id: x.id, name: x.subject })))).catch(() => {}); }, 4000);
    }
  }
  if (connection === 'close') {
    if (encerrando) return;
    const codigo = lastDisconnect?.error?.output?.statusCode;
    const R = B.DisconnectReason || {};
    const registrado = Boolean(auth?.state?.creds?.registered);
    if (codigo === R.loggedOut) return terminar({ tipo: 'fim', motivo: 'O WhatsApp encerrou esta conexão (o aparelho foi desconectado no celular).', deslogado: true, reiniciar: false });
    if (codigo === R.connectionReplaced) return terminar({ tipo: 'fim', motivo: 'Outra conexão com esta mesma sessão foi aberta. Para evitar sessões duplicadas, o Agentudo parou.', reiniciar: false });
    if (codigo === R.forbidden) return terminar({ tipo: 'fim', motivo: 'O WhatsApp recusou a conexão (acesso negado). Verifique o número no celular antes de tentar de novo.', reiniciar: false });
    if (codigo === R.restartRequired) { sock = null; return conectar(); } // normal logo depois de ler o QR
    if (!registrado) return terminar({ tipo: 'fim', motivo: 'O QR code expirou. Clique em "Conectar com QR code" de novo.', reiniciar: false });
    if (cfg.modo === 'sair') return terminar({ tipo: 'fim', motivo: 'não conectou para desconectar', reiniciar: false });
    // reconexão com espera exponencial e limite de tentativas por janela de tempo
    const agora = Date.now();
    tentativas = tentativas.filter((t) => agora - t < JANELA_TENTATIVAS_MS);
    if (tentativas.length >= MAX_TENTATIVAS_NA_JANELA) return terminar({ tipo: 'fim', motivo: 'A conexão caiu muitas vezes seguidas. Pausei para não insistir; tente de novo mais tarde.', reiniciar: false });
    tentativas.push(agora);
    const espera = Math.min(MAX_ESPERA_MS, 3000 * 2 ** falhasSeguidas) + Math.floor(Math.random() * 1000);
    falhasSeguidas++;
    estado('reconectar', { erro: `Conexão caiu (${codigo || 'sem código'}). Nova tentativa em ${Math.round(espera / 1000)} s.` });
    sock = null;
    setTimeout(() => conectar().catch((e) => terminar({ tipo: 'fim', motivo: e.message, reiniciar: true }, 1)), espera);
  }
}

// ---------------- mensagens do processo principal ----------------
process.on('message', async (m) => {
  try {
    if (m?.tipo === 'iniciar' && !cfg) {
      cfg = m;
      armazem = new dados.Armazem({ dir: cfg.mensagensDir, chave: cfg.chave, permitidas: cfg.permitidas || [], aoGravar: (chatIds) => enviar({ tipo: 'mensagens', chatIds }) });
      for (const c of dados.lerConversas(cfg.baseDir, cfg.chave)) conversas.set(c.id, { ...c });
      estado('iniciando');
      await conectar();
    } else if (m?.tipo === 'permitidas' && armazem) {
      armazem.permitir(m.ids || []);
    } else if (m?.tipo === 'parar') {
      terminar({ tipo: 'fim', motivo: 'pausado', reiniciar: false });
    } else if (m?.tipo === 'sair') {
      if (sock?.user) { try { await comTempo(sock.logout(), 8000); } catch (e) { log('logout', e.message); } }
      terminar({ tipo: 'fim', motivo: 'desconectado', deslogado: true, reiniciar: false });
    }
  } catch (e) {
    terminar({ tipo: 'fim', motivo: e.message || String(e), reiniciar: !/decifr|formato|Chave/i.test(e.message || '') }, 1);
  }
});
// o processo principal saiu (ou fechou o canal): encerra junto
process.on('disconnect', () => terminar(null, 0));
process.on('uncaughtException', (e) => { log('erro', e?.stack || e); terminar({ tipo: 'fim', motivo: e?.message || 'erro', reiniciar: true }, 1); });
process.on('unhandledRejection', (e) => { log('promessa rejeitada', e?.message || e); });
