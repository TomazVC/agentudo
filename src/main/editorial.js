// Calendário editorial local (JSON). Pode ser espelhado no Google Agenda / Outlook pelas integrações.
const crypto = require('crypto');
const store = require('./store');

const STATUS = ['ideia', 'roteiro', 'producao', 'edicao', 'agendado', 'publicado'];
const FORMATOS = ['reels', 'carrossel', 'post', 'story', 'video-longo', 'shorts', 'artigo', 'newsletter', 'podcast'];
const CANAIS = ['instagram', 'linkedin', 'facebook', 'youtube', 'tiktok', 'blog', 'email'];

function all() { return store.readJson('calendario.json', []); }
function save(items) { store.writeJson('calendario.json', items); }

function list({ de, ate, status, canal } = {}) {
  return all()
    .filter((i) => (!de || i.data >= de) && (!ate || i.data <= ate) && (!status || i.status === status) && (!canal || i.canal === canal))
    .sort((a, b) => (a.data + (a.hora || '')).localeCompare(b.data + (b.hora || '')));
}

function checkPerm() {
  if (!store.getSettings().permissoes.editarCalendarioEditorial) throw new Error('Edição do calendário editorial desativada em Configurações > Permissões.');
}

function add(item) {
  checkPerm();
  if (!item.titulo || !item.data) throw new Error('Informe ao menos título e data (AAAA-MM-DD).');
  const novo = {
    id: crypto.randomUUID(),
    titulo: String(item.titulo),
    data: String(item.data).slice(0, 10),
    hora: item.hora || '',
    canal: CANAIS.includes(item.canal) ? item.canal : (item.canal || 'instagram'),
    formato: item.formato || 'post',
    status: STATUS.includes(item.status) ? item.status : 'ideia',
    pilar: item.pilar || '',
    responsavel: item.responsavel || '',
    notas: item.notas || '',
    roteiro: item.roteiro || '',
    legenda: item.legenda || '',
    notificar: item.notificar !== false,
    notificado: false,
    criadoEm: new Date().toISOString(),
  };
  const items = all(); items.push(novo); save(items);
  return novo;
}

function update(id, patch) {
  checkPerm();
  const items = all();
  const i = items.findIndex((x) => x.id === id);
  if (i < 0) throw new Error('Item do calendário não encontrado.');
  const { id: _ignore, ...rest } = patch || {};
  items[i] = { ...items[i], ...rest, atualizadoEm: new Date().toISOString() };
  if (rest.data || rest.hora) items[i].notificado = false;
  save(items);
  return items[i];
}

function remove(id) {
  checkPerm();
  save(all().filter((x) => x.id !== id));
  return { ok: true };
}

function markNotified(id) {
  const items = all();
  const it = items.find((x) => x.id === id);
  if (it) { it.notificado = true; save(items); }
}

module.exports = { list, add, update, remove, markNotified, STATUS, FORMATOS, CANAIS };
