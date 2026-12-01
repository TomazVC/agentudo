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

function defaultVault() {
  const candidatos = [
    path.join(os.homedir(), 'Obsidian', 'THE-Memory'),
    path.join(os.homedir(), 'Documents', 'THE-Memory'),
    path.join(os.homedir(), 'THE-Memory'),
  ];
  return candidatos.find((p) => fs.existsSync(p)) || candidatos[0];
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
  iniciarComSistema: false,
};

function file(name) { return path.join(DATA_DIR, name); }

function readJson(name, fallback) {
  try { return JSON.parse(fs.readFileSync(file(name), 'utf8')); } catch { return structuredClone(fallback); }
}

function writeJson(name, data) {
  const tmp = file(name) + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmp, file(name));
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
function readSecrets() { return readJson('segredos.json', {}); }
function setSecret(key, value) {
  const all = readSecrets();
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
  const item = readSecrets()[key];
  if (!item) return null;
  let text = null;
  try {
    if (item.enc && safeStorage) text = safeStorage.decryptString(Buffer.from(item.enc, 'base64'));
    else if (item.plain) text = Buffer.from(item.plain, 'base64').toString('utf8');
  } catch { return null; }
  if (!asJson) return text;
  try { return JSON.parse(text); } catch { return null; }
}
function hasSecret(key) { return Boolean(readSecrets()[key]); }
function secretStatus() {
  const keys = ['anthropicKey', 'openaiKey', 'elevenlabsKey', 'googleClientSecret', 'googleTokens', 'msTokens', 'metaToken', 'linkedinToken', 'metricoolToken'];
  return Object.fromEntries(keys.map((k) => [k, hasSecret(k)]));
}

module.exports = { DATA_DIR, readJson, writeJson, getSettings, setSettings, getSecret, setSecret, hasSecret, secretStatus, file };
