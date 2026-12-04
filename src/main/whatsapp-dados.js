// WhatsApp (experimental, só leitura): dados em disco, sempre criptografados.
// Usado pelo processo principal (whatsapp.js), que recebe o que a janela do WhatsApp Web (whatsapp-janela.js) leu.
//
// - Cifra: AES-256-GCM com a chave de 32 bytes guardada no cofre do sistema (store.setSecret('whatsappChave')).
//   Formato do arquivo: "AGW1" + iv (12) + tag (16) + dados cifrados. O nome lógico do arquivo entra como AAD,
//   então trocar um arquivo de lugar invalida a leitura.
// - Nomes de arquivo: HMAC do nome lógico com a chave, para não expor números de telefone no nome dos arquivos.
// - Mensagens: só das conversas permitidas, só texto, legenda e o tipo da mídia (nada é baixado).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const MAGICO = Buffer.from('AGW1');
const LIMITE_POR_CONVERSA = 2000;

// ---------------- cifra ----------------
function chaveBuffer(chave) {
  const k = Buffer.isBuffer(chave) ? chave : Buffer.from(String(chave || ''), 'base64');
  if (k.length !== 32) throw new Error('Chave do WhatsApp inválida.');
  return k;
}
function cifrar(dados, chave, nome = '') {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', chaveBuffer(chave), iv);
  c.setAAD(Buffer.from(nome));
  const corpo = Buffer.concat([c.update(Buffer.isBuffer(dados) ? dados : Buffer.from(String(dados), 'utf8')), c.final()]);
  return Buffer.concat([MAGICO, iv, c.getAuthTag(), corpo]);
}
function decifrar(buf, chave, nome = '') {
  if (!Buffer.isBuffer(buf) || buf.length < 32 || !buf.subarray(0, 4).equals(MAGICO)) throw new Error('Arquivo do WhatsApp em formato desconhecido.');
  const d = crypto.createDecipheriv('aes-256-gcm', chaveBuffer(chave), buf.subarray(4, 16));
  d.setAAD(Buffer.from(nome));
  d.setAuthTag(buf.subarray(16, 32));
  return Buffer.concat([d.update(buf.subarray(32)), d.final()]);
}
function nomeArquivo(chave, nome) { return `${crypto.createHmac('sha256', chaveBuffer(chave)).update(nome).digest('hex').slice(0, 40)}.bin`; }

function gravarAtomico(arq, buf) {
  fs.mkdirSync(path.dirname(arq), { recursive: true });
  const tmp = `${arq}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, buf);
  for (let i = 0; ; i++) {
    try { fs.renameSync(tmp, arq); return; } catch (e) {
      if (i >= 6 || !['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) { try { fs.rmSync(tmp, { force: true }); } catch {} throw e; }
      try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 40 * (i + 1)); } catch {}
    }
  }
}

// Lê/grava um JSON cifrado numa pasta, pelo nome lógico.
function lerCifrado(pasta, chave, nome, reviver) {
  let buf;
  try { buf = fs.readFileSync(path.join(pasta, nomeArquivo(chave, nome))); } catch (e) { if (e.code === 'ENOENT') return null; throw e; }
  return JSON.parse(decifrar(buf, chave, nome).toString('utf8'), reviver);
}
function gravarCifrado(pasta, chave, nome, valor, replacer) {
  gravarAtomico(path.join(pasta, nomeArquivo(chave, nome)), cifrar(JSON.stringify(valor, replacer), chave, nome));
}
function apagarCifrado(pasta, chave, nome) { try { fs.rmSync(path.join(pasta, nomeArquivo(chave, nome)), { force: true }); } catch {} }

// ---------------- mensagens: conversão do formato do WhatsApp para o nosso ----------------
// Tipos de mensagem do WhatsApp Web que interessam (o resto: avisos, apagadas, reações etc. é ignorado).
const TIPOS_WEB = {
  image: 'imagem', video: 'video', ptv: 'video', gif: 'video', ptt: 'audio', audio: 'audio', document: 'documento', sticker: 'figurinha',
  vcard: 'contato', multi_vcard: 'contato', location: 'localizacao', poll_creation: 'enquete',
};

// Ids de conversa: 5511...@c.us (pessoa), ...@g.us (grupo). Aceita também o formato antigo @s.whatsapp.net.
function numeroDoJid(jid) { const m = /^(\d{6,15})(?::\d+)?@(?:c\.us|s\.whatsapp\.net)$/.exec(String(jid || '')); return m ? m[1] : null; }
function ehGrupo(jid) { return String(jid || '').endsWith('@g.us'); }
// Conversas que nunca entram: status, transmissões e canais.
function conversaValida(jid) { const j = String(jid || ''); return Boolean(j) && j !== 'status@broadcast' && !j.endsWith('@broadcast') && !j.endsWith('@newsletter'); }

function paraIso(ts) {
  const n = Number(ts);
  return Number.isFinite(n) && n > 0 ? new Date(n * 1000).toISOString() : new Date().toISOString();
}

// Converte o que a janela leu ({ id, chat, fromMe, autor, nome, tipo, corpo, legenda, arquivo, t })
// em { id, chatId, de, deMim, texto, tipo, em } (ou null se não interessa).
function converter(r) {
  if (!r?.id || !conversaValida(r.chat)) return null;
  let tipo, texto;
  if (r.tipo === 'chat') { tipo = 'texto'; texto = String(r.corpo || ''); if (!texto.trim()) return null; }
  else if (TIPOS_WEB[r.tipo]) { tipo = TIPOS_WEB[r.tipo]; texto = r.legenda || (tipo === 'documento' ? r.arquivo : '') || ''; }
  else return null;
  const deMim = Boolean(r.fromMe);
  const autor = ehGrupo(r.chat) ? r.autor : r.chat;
  const de = deMim ? 'Você' : (r.nome || numeroDoJid(autor) || String(autor || '').split('@')[0] || 'Desconhecido');
  return { id: String(r.id), chatId: r.chat, de, deMim, texto: String(texto).slice(0, 8000), tipo, em: paraIso(r.t) };
}

// Junta listas de mensagens (sem repetir id), da mais antiga para a mais nova, mantendo as mais novas.
function juntar(antigas, novas, limite = LIMITE_POR_CONVERSA) {
  const porId = new Map();
  for (const m of [...(antigas || []), ...(novas || [])]) porId.set(m.id, m);
  return [...porId.values()].sort((a, b) => String(a.em).localeCompare(String(b.em))).slice(-limite);
}

// ---------------- armazém de mensagens ----------------
// Recebe o que a janela leu e grava só as mensagens das conversas permitidas. As demais são descartadas na hora,
// sem passar pelo disco. Gravação com atraso curto para juntar rajadas.
class Armazem {
  constructor({ dir, chave, permitidas = [], atrasoMs = 1500, aoGravar = null }) {
    this.dir = dir; this.chave = chave; this.atrasoMs = atrasoMs; this.aoGravar = aoGravar;
    this.permitidas = new Set(permitidas);
    this.cache = new Map(); // chatId -> lista
    this.sujos = new Set();
    this.timer = null;
  }
  nome(chatId) { return `mensagens/${chatId}`; }
  ler(chatId) {
    if (!this.cache.has(chatId)) {
      let l = [];
      try { l = lerCifrado(this.dir, this.chave, this.nome(chatId)) || []; } catch { l = []; }
      this.cache.set(chatId, l);
    }
    return this.cache.get(chatId);
  }
  // devolve quantas mensagens foram aceitas
  receber(cruas) {
    const porChat = new Map();
    for (const raw of cruas || []) {
      const chatId = raw?.chat;
      if (!this.permitidas.has(chatId)) continue; // conversa não permitida: nunca guarda
      const m = converter(raw);
      if (!m) continue;
      if (!porChat.has(chatId)) porChat.set(chatId, []);
      porChat.get(chatId).push(m);
    }
    let n = 0;
    for (const [chatId, novas] of porChat) {
      this.cache.set(chatId, juntar(this.ler(chatId), novas));
      this.sujos.add(chatId); n += novas.length;
    }
    if (n) this.agendar();
    return n;
  }
  permitir(ids) {
    this.permitidas = new Set(ids || []);
    for (const chatId of [...this.cache.keys(), ...this.sujos]) {
      if (this.permitidas.has(chatId)) continue;
      this.cache.delete(chatId); this.sujos.delete(chatId);
      apagarCifrado(this.dir, this.chave, this.nome(chatId));
    }
  }
  agendar() { if (!this.timer) this.timer = setTimeout(() => { this.timer = null; this.gravar(); }, this.atrasoMs); }
  gravar() {
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    const gravados = [];
    for (const chatId of this.sujos) {
      if (!this.permitidas.has(chatId)) continue;
      gravarCifrado(this.dir, this.chave, this.nome(chatId), this.cache.get(chatId) || []);
      gravados.push(chatId);
    }
    this.sujos.clear();
    if (gravados.length && this.aoGravar) { try { this.aoGravar(gravados); } catch {} }
    return gravados;
  }
}

function lerMensagens(dir, chave, chatId) { try { return lerCifrado(dir, chave, `mensagens/${chatId}`) || []; } catch { return []; } }
function apagarMensagens(dir, chave, chatId) { apagarCifrado(dir, chave, `mensagens/${chatId}`); }
function lerConversas(dir, chave) { try { return lerCifrado(dir, chave, 'conversas') || []; } catch { return []; } }
function gravarConversas(dir, chave, lista) { gravarCifrado(dir, chave, 'conversas', lista); }

// ---------------- quem ficou sem resposta ----------------
// conversas: [{ id, nome, grupo }]; mensagensDe(chatId) -> lista ordenada. Devolve as conversas cuja última
// mensagem é de outra pessoa e tem mais de `horas` horas (e menos de `dias` dias).
function semResposta(conversas, mensagensDe, { horas = 4, dias = 14, incluirGrupos = false, agora = Date.now() } = {}) {
  const out = [];
  for (const c of conversas || []) {
    if (c.grupo && !incluirGrupos) continue;
    const l = (mensagensDe(c.id) || []).filter((m) => m && m.em);
    const ult = l[l.length - 1];
    if (!ult || ult.deMim) continue;
    const idadeH = (agora - Date.parse(ult.em)) / 3600000;
    if (!(idadeH >= horas) || idadeH > dias * 24) continue;
    // quantas mensagens seguidas da outra parte desde a sua última resposta
    let seguidas = 0;
    for (let i = l.length - 1; i >= 0 && !l[i].deMim; i--) seguidas++;
    out.push({ chatId: c.id, nome: c.nome, grupo: Boolean(c.grupo), de: ult.de, ultimaMensagem: ult.texto, tipo: ult.tipo, em: ult.em, aguardandoHaHoras: Math.round(idadeH * 10) / 10, mensagensSemResposta: seguidas });
  }
  return out.sort((a, b) => b.aguardandoHaHoras - a.aguardandoHaHoras);
}

module.exports = {
  cifrar, decifrar, nomeArquivo, lerCifrado, gravarCifrado, apagarCifrado,
  converter, juntar, Armazem, lerMensagens, apagarMensagens, lerConversas, gravarConversas, semResposta,
  numeroDoJid, ehGrupo, conversaValida, paraIso, LIMITE_POR_CONVERSA,
};
