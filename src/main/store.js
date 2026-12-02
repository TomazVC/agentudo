// Armazenamento local simples em JSON (sem login, sem nuvem).
// Segredos (chaves de API e tokens) ficam criptografados com o cofre do sistema (safeStorage).
const fs = require('fs');
const path = require('path');
const os = require('os');

let safeStorage = null;
try { ({ safeStorage } = require('electron')); } catch { /* modo MCP (node puro) */ }

const DATA_DIR = process.env.AGENTUDO_DATA || (() => {
  try { return path.join(require('electron').app.getPath('userData'), 'dados'); } catch { return path.join(os.homedir(), '.agentudo'); }
})();
fs.mkdirSync(DATA_DIR, { recursive: true });

// Para quem instala do zero: a memória começa numa pasta própria do Agentudo (Documentos/Agentudo/Memória).
// Quem já usa um vault do Obsidian escolhe a pasta em Configurações > Memória.
function defaultVault() {
  return path.join(os.homedir(), 'Documents', 'Agentudo', 'Memória');
}

const DEFAULT_SETTINGS = {
  nome: '',
  tema: 'sistema',
  provider: 'claude',
  modeloClaude: 'claude-sonnet-5-5',
  modeloOpenai: 'gpt-5',
  vaultPath: defaultVault(),
  pastaNotas: 'Agentudo',
  memoriaEscrita: true,
  notificacoes: { ativas: true, antecedenciaMin: 30, resumoDiario: '08:30', calendarioEditorial: true, agenda: true },
  permissoes: {
    editarCalendarioEditorial: true,
    criarEventosAgenda: true,
    enviarEmails: false,
    publicarRedes: false,
    claudeDesktop: false,
    registrarCheckpoints: true,
  },
  google: { clientId: '' },
  microsoft: { clientId: '', tenant: 'common' },
  meta: { igUserId: '', pageId: '' },
  linkedin: { orgUrn: '', personUrn: '' },
  metricool: { userId: '', blogId: '' },
  granola: { caminho: '' },
  voz: { provedor: 'elevenlabs', vozPadrao: '' },
  skillsExtras: [],
  // Onde salvar o que o Agentudo gera. Vazio = padrão (vídeo/imagem: pasta Agentudo-editados ao lado do original).
  pastas: { video: '', imagem: '', voz: '', projetos: '', documentos: '' },
  ia: { modoAvancado: false, modeloTranscricao: '' },
  iniciarComSistema: false,
};

function file(name) { return path.join(DATA_DIR, name); }

// Espera curta síncrona (para novas tentativas de leitura/gravação no Windows).
function pausa(ms) { try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); } catch {} }

// Lê um JSON. Arquivo inexistente devolve o padrão; arquivo momentaneamente ocupado (outro processo
// gravando, antivírus) é lido de novo algumas vezes antes de desistir. Com estrito, a falha vira erro
// em vez de devolver o padrão (usado nos segredos, para nunca "esquecer" uma conexão por engano).
function readJson(name, fallback, { estrito = false } = {}) {
  let ultimo;
  for (let i = 0; i < 6; i++) {
    try { return JSON.parse(fs.readFileSync(file(name), 'utf8')); } catch (e) {
      if (e.code === 'ENOENT') return structuredClone(fallback);
      ultimo = e; pausa(40 * (i + 1));
    }
  }
  registrarFalha(`leitura de ${name} falhou: ${ultimo?.code || ''} ${ultimo?.message || ultimo}`);
  if (estrito) throw new Error(`Não consegui ler ${name} agora (${ultimo?.code || 'erro'}). Tente de novo em instantes.`);
  return structuredClone(fallback);
}

function writeJson(name, data) {
  const tmp = file(name) + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  for (let i = 0; ; i++) {
    try { fs.renameSync(tmp, file(name)); return; } catch (e) {
      if (i >= 6 || !['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) throw e;
      pausa(50 * (i + 1));
    }
  }
}

// Registro de diagnóstico (sem segredos) em dados/conexoes.log.
function registrarFalha(msg) {
  try {
    const f = file('conexoes.log');
    fs.appendFileSync(f, `${new Date().toISOString()} armazenamento: ${String(msg).slice(0, 300)}\n`, 'utf8');
  } catch {}
}

function deepMerge(base, extra) {
  const out = Array.isArray(base) ? [...base] : { ...base };
  for (const [k, v] of Object.entries(extra || {})) {
    if (v && typeof v === 'object' && !Array.isArray(v) && base && typeof base[k] === 'object' && !Array.isArray(base[k])) out[k] = deepMerge(base[k], v);
    else out[k] = v;
  }
  return out;
}

function getSettings() { return deepMerge(DEFAULT_SETTINGS, readJson('config.json', {})); }
function setSettings(patch) {
  const next = deepMerge(getSettings(), patch);
  writeJson('config.json', next);
  return next;
}

// ---- segredos ----
// Leitura estrita: se o arquivo estiver ocupado, é melhor falhar do que achar que não há conexão
// (e, pior, regravar o arquivo sem as outras contas).
function readSecrets() { return readJson('segredos.json', {}, { estrito: true }); }
const cacheSegredos = new Map(); // últimos valores lidos com sucesso neste processo
// No modo MCP (Claude Desktop, node puro) não há cofre do sistema: não grava segredos.
function setSecret(key, value) {
  if (process.env.ELECTRON_RUN_AS_NODE) { registrarFalha(`gravação de segredo ignorada no modo MCP (${key})`); return; }
  const all = readSecrets();
  cacheSegredos.delete(key);
  if (value === null || value === undefined || value === '') { delete all[key]; writeJson('segredos.json', all); return; }
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  if (safeStorage && safeStorage.isEncryptionAvailable && safeStorage.isEncryptionAvailable()) {
    all[key] = { enc: safeStorage.encryptString(text).toString('base64') };
  } else {
    all[key] = { plain: Buffer.from(text).toString('base64') };
  }
  writeJson('segredos.json', all);
}
function getSecret(key, asJson = false) {
  let all;
  try { all = readSecrets(); } catch (e) {
    // arquivo ocupado: usa o último valor bom em memória, se houver
    if (cacheSegredos.has(key)) return asJson ? safeParse(cacheSegredos.get(key)) : cacheSegredos.get(key);
    throw e;
  }
  const item = all[key];
  if (!item) { cacheSegredos.delete(key); return null; }
  let text = null;
  try {
    if (item.enc && safeStorage) text = safeStorage.decryptString(Buffer.from(item.enc, 'base64'));
    else if (item.plain) text = Buffer.from(item.plain, 'base64').toString('utf8');
  } catch (e) {
    registrarFalha(`não consegui decifrar ${key}: ${e.message}`);
    if (cacheSegredos.has(key)) text = cacheSegredos.get(key);
    else return null;
  }
  if (text !== null) cacheSegredos.set(key, text);
  if (!asJson) return text;
  return safeParse(text);
}
function safeParse(t) { try { return JSON.parse(t); } catch { return null; } }
function hasSecret(key) { try { return Boolean(readSecrets()[key]); } catch { return cacheSegredos.has(key); } }
function secretStatus() {
  const keys = ['anthropicKey', 'openaiKey', 'elevenlabsKey', 'googleClientSecret', 'googleTokens', 'msTokens', 'metaToken', 'linkedinToken', 'metricoolToken'];
  return Object.fromEntries(keys.map((k) => [k, hasSecret(k)]));
}

module.exports = { DATA_DIR, readJson, writeJson, getSettings, setSettings, getSecret, setSecret, hasSecret, secretStatus, file };
