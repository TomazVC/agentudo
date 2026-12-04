// WhatsApp (experimental, só leitura): dados em disco, sempre criptografados.
// Usado pelos dois lados: pelo processo principal (whatsapp.js) e pela ponte (whatsapp-ponte.js, processo filho).
//
// - Cifra: AES-256-GCM com a chave de 32 bytes guardada no cofre do sistema (store.setSecret('whatsappChave')).
//   Formato do arquivo: "AGW1" + iv (12) + tag (16) + dados cifrados. O nome lógico do arquivo entra como AAD,
//   então trocar um arquivo de lugar invalida a leitura.
// - Nomes de arquivo: HMAC do nome lógico com a chave, para não expor números de telefone no nome dos arquivos.
// - Sessão do WhatsApp: estado de autenticação próprio (equivalente ao multi-arquivo da biblioteca), todo cifrado.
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

// Lê/grava um JSON cifrado numa pasta, pelo nome lógico. reviver/replacer opcionais (BufferJSON da biblioteca).
function lerCifrado(pasta, chave, nome, reviver) {
  let buf;
  try { buf = fs.readFileSync(path.join(pasta, nomeArquivo(chave, nome))); } catch (e) { if (e.code === 'ENOENT') return null; throw e; }
  return JSON.parse(decifrar(buf, chave, nome).toString('utf8'), reviver);
}
function gravarCifrado(pasta, chave, nome, valor, replacer) {
  gravarAtomico(path.join(pasta, nomeArquivo(chave, nome)), cifrar(JSON.stringify(valor, replacer), chave, nome));
}
function apagarCifrado(pasta, chave, nome) { try { fs.rmSync(path.join(pasta, nomeArquivo(chave, nome)), { force: true }); } catch {} }

// ---------------- estado de autenticação cifrado ----------------
// Recebe os utilitários da biblioteca por injeção (BufferJSON, initAuthCreds, proto), porque ela é um módulo ES.
function estadoCifrado(pasta, chave, { BufferJSON, initAuthCreds, proto }) {
  fs.mkdirSync(pasta, { recursive: true });
  const ler = (nome) => lerCifrado(pasta, chave, nome, BufferJSON.reviver);
  const gravar = (nome, v) => gravarCifrado(pasta, chave, nome, v, BufferJSON.replacer);
  // credenciais: se existirem e não puderem ser decifradas, é erro (chave errada), não "sessão nova"
  const creds = ler('creds') || initAuthCreds();
  return {
    state: {
      creds,
      keys: {
        async get(tipo, ids) {
          const out = {};
          for (const id of ids) {
            let v = null;
            try { v = ler(`${tipo}/${id}`); } catch { v = null; }
            if (v && tipo === 'app-state-sync-key' && proto?.Message?.AppStateSyncKeyData) v = proto.Message.AppStateSyncKeyData.fromObject(v);
            out[id] = v;
          }
          return out;
        },
        async set(dados) {
          for (const [tipo, itens] of Object.entries(dados || {})) {
            for (const [id, v] of Object.entries(itens || {})) {
              if (v) gravar(`${tipo}/${id}`, v); else apagarCifrado(pasta, chave, `${tipo}/${id}`);
            }
          }
        },
      },
    },
    async saveCreds() { gravar('creds', creds); },
  };
}
function temSessao(pasta, chave) {
  try { return Boolean(chave) && fs.existsSync(path.join(pasta, nomeArquivo(chave, 'creds'))); } catch { return false; }
}

// ---------------- mensagens: conversão do formato do WhatsApp para o nosso ----------------
const TIPOS_MIDIA = {
  imageMessage: 'imagem', videoMessage: 'video', audioMessage: 'audio', documentMessage: 'documento', stickerMessage: 'figurinha',
  contactMessage: 'contato', contactsArrayMessage: 'contato', locationMessage: 'localizacao', liveLocationMessage: 'localizacao',
  pollCreationMessage: 'enquete', pollCreationMessageV2: 'enquete', pollCreationMessageV3: 'enquete', ptvMessage: 'video',
};
const IGNORAR = new Set(['protocolMessage', 'reactionMessage', 'senderKeyDistributionMessage', 'messageContextInfo', 'pollUpdateMessage', 'keepInChatMessage', 'pinInChatMessage', 'encReactionMessage']);

// Tira os envelopes (temporária, visualização única, editada, documento com legenda).
function desembrulhar(m) {
  for (let i = 0; i < 5 && m; i++) {
    const env = m.ephemeralMessage || m.viewOnceMessage || m.viewOnceMessageV2 || m.viewOnceMessageV2Extension || m.documentWithCaptionMessage || m.editedMessage;
    if (!env?.message) break;
    m = env.message;
  }
  return m;
}

function numeroDoJid(jid) { const m = /^(\d{6,15})(?::\d+)?@s\.whatsapp\.net$/.exec(String(jid || '')); return m ? m[1] : null; }
function ehGrupo(jid) { return String(jid || '').endsWith('@g.us'); }
// Conversas que nunca entram: status, transmissões e canais.
function conversaValida(jid) { const j = String(jid || ''); return Boolean(j) && j !== 'status@broadcast' && !j.endsWith('@broadcast') && !j.endsWith('@newsletter'); }

function paraIso(ts) {
  let n = ts;
  if (n && typeof n === 'object') n = typeof n.toNumber === 'function' ? n.toNumber() : Number(n.low ?? n);
  n = Number(n);
  return Number.isFinite(n) && n > 0 ? new Date(n * 1000).toISOString() : new Date().toISOString();
}

// Converte uma mensagem crua do WhatsApp em { id, chatId, de, deMim, texto, tipo, em } (ou null se não interessa).
function converter(raw) {
  const chatId = raw?.key?.remoteJid;
  if (!raw?.key?.id || !conversaValida(chatId) || !raw.message) return null;
  const m = desembrulhar(raw.message);
  if (!m) return null;
  const chaves = Object.keys(m).filter((k) => !IGNORAR.has(k) && m[k]);
  if (!chaves.length) return null;
  const k = chaves.find((x) => x === 'conversation' || x === 'extendedTextMessage') || chaves.find((x) => TIPOS_MIDIA[x]) || chaves[0];
  let texto = '', tipo = 'texto';
  if (k === 'conversation') texto = m.conversation;
  else if (k === 'extendedTextMessage') texto = m.extendedTextMessage.text || '';
  else if (TIPOS_MIDIA[k]) {
    tipo = TIPOS_MIDIA[k];
    const x = m[k] || {};
    texto = x.caption || (tipo === 'documento' ? x.fileName || x.title || '' : '') || (tipo === 'contato' ? x.displayName || '' : '') || (tipo === 'localizacao' ? x.name || x.address || '' : '') || (tipo === 'enquete' ? x.name || '' : '');
  } else if (k === 'buttonsResponseMessage' || k === 'listResponseMessage' || k === 'templateButtonReplyMessage') {
    texto = m[k].selectedDisplayText || m[k].title || m[k].selectedButtonId || '';
  } else return null;
  const deMim = Boolean(raw.key.fromMe);
  const autor = ehGrupo(chatId) ? raw.key.participant || raw.participant : chatId;
  const de = deMim ? 'Você' : (raw.pushName || raw.verifiedBizName || numeroDoJid(autor) || String(autor || '').split('@')[0] || 'Desconhecido');
  return { id: raw.key.id, chatId, de, deMim, texto: String(texto || '').slice(0, 8000), tipo, em: paraIso(raw.messageTimestamp) };
}

// Junta listas de mensagens (sem repetir id), da mais antiga para a mais nova, mantendo as mais novas.
function juntar(antigas, novas, limite = LIMITE_POR_CONVERSA) {
  const porId = new Map();
  for (const m of [...(antigas || []), ...(novas || [])]) porId.set(m.id, m);
  return [...porId.values()].sort((a, b) => String(a.em).localeCompare(String(b.em))).slice(-limite);
}

// ---------------- armazém de mensagens (usado pela ponte) ----------------
// Recebe mensagens cruas e grava só as das conversas permitidas. As demais são descartadas na hora,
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
      const chatId = raw?.key?.remoteJid;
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
  cifrar, decifrar, nomeArquivo, lerCifrado, gravarCifrado, apagarCifrado, estadoCifrado, temSessao,
  converter, juntar, Armazem, lerMensagens, apagarMensagens, lerConversas, gravarConversas, semResposta,
  numeroDoJid, ehGrupo, conversaValida, paraIso, LIMITE_POR_CONVERSA,
};
