// Calendário editorial local (JSON). Pode ser espelhado no Google Agenda / Outlook pelas integrações.
// Vários calendários (ex.: "LinkedIn THE", "Instagram Dani"): cada item pertence a um calendário (calendarioId).
// Arquivos: calendario.json (itens, formato antigo preservado) e calendarios.json (lista de calendários).
const crypto = require('crypto');
const store = require('./store');

const STATUS = ['ideia', 'roteiro', 'producao', 'edicao', 'agendado', 'publicado'];
const FORMATOS = ['reels', 'carrossel', 'post', 'story', 'video-longo', 'shorts', 'artigo', 'newsletter', 'podcast'];
const CANAIS = ['instagram', 'linkedin', 'facebook', 'youtube', 'tiktok', 'blog', 'email'];
// Paleta neutra de cores suaves para os calendários.
const CORES = ['#8fa8c8', '#c49a8c', '#93b59a', '#c9b37e', '#a79cc6', '#86b8b3', '#c79fb6', '#a5a097'];

const PADRAO = [
  { id: 'linkedin-the', nome: 'LinkedIn THE', cor: CORES[0], canal: 'linkedin' },
  { id: 'instagram-dani', nome: 'Instagram Dani', cor: CORES[1], canal: 'instagram' },
  { id: 'linkedin-dani', nome: 'LinkedIn Dani', cor: CORES[2], canal: 'linkedin' },
  { id: 'instagram-vetra', nome: 'Instagram Vetra', cor: CORES[3], canal: 'instagram' },
  { id: 'criativos-vetra-w', nome: 'Criativos Vetra e W (tráfego pago)', cor: CORES[4], canal: '' },
];
const GERAL = { id: 'geral', nome: 'Geral', cor: CORES[7], canal: '' };
const CAMPOS_DERIVADOS = ['calendarioNome', 'calendarioCor'];

const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const slug = (s) => norm(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'calendario';

function lerCalendarios() { return store.readJson('calendarios.json', null); }
function salvarCalendarios(cals) { store.writeJson('calendarios.json', cals); }

// Migração: cria os calendários padrão na primeira execução e coloca itens sem calendário em "Geral".
function garantir() {
  let cals = lerCalendarios();
  let mudouCals = false;
  if (!Array.isArray(cals)) { cals = PADRAO.map((c) => ({ ...c })); mudouCals = true; }
  const items = store.readJson('calendario.json', []);
  const ids = new Set(cals.map((c) => c.id));
  let mudouItens = false;
  for (const it of items) {
    if (it.calendarioId && ids.has(it.calendarioId)) continue;
    if (!ids.has(GERAL.id)) { cals.push({ ...GERAL }); ids.add(GERAL.id); mudouCals = true; }
    it.calendarioId = GERAL.id; mudouItens = true;
  }
  if (mudouCals) salvarCalendarios(cals);
  if (mudouItens) store.writeJson('calendario.json', items);
  return { cals, items };
}

function all() { return garantir().items; }
function save(items) { store.writeJson('calendario.json', items); }

function calendarios() { return garantir().cals; }

// Aceita id ou nome (sem diferenciar maiúsculas/acentos).
function acharCalendario(ref, cals = calendarios()) {
  if (!ref) return null;
  const r = typeof ref === 'object' ? ref.id || ref.nome : ref;
  return cals.find((c) => c.id === r) || cals.find((c) => norm(c.nome) === norm(r)) || null;
}

function idsDosCalendarios(filtro, cals) {
  if (filtro === undefined || filtro === null || filtro === '') return null;
  const lista = Array.isArray(filtro) ? filtro : String(filtro).split(',');
  return new Set(lista.map((x) => acharCalendario(String(x).trim(), cals)?.id).filter(Boolean));
}

function list({ de, ate, status, canal, calendario, calendarios: filtroCals } = {}) {
  const { cals, items } = garantir();
  const filtro = idsDosCalendarios(filtroCals ?? calendario, cals);
  const porId = new Map(cals.map((c) => [c.id, c]));
  return items
    .filter((i) => (!de || i.data >= de) && (!ate || i.data <= ate) && (!status || i.status === status) && (!canal || i.canal === canal) && (!filtro || filtro.has(i.calendarioId)))
    .sort((a, b) => (a.data + (a.hora || '')).localeCompare(b.data + (b.hora || '')))
    .map((i) => ({ ...i, calendarioNome: porId.get(i.calendarioId)?.nome || '', calendarioCor: porId.get(i.calendarioId)?.cor || '' }));
}

function checkPerm() {
  if (!store.getSettings().permissoes.editarCalendarioEditorial) throw new Error('Edição do calendário editorial desativada em Configurações > Permissões.');
}

function resolverCalendarioId(item, cals, obrigatorio) {
  const ref = item.calendarioId || item.calendario;
  if (!ref) return obrigatorio ? (cals[0]?.id || null) : undefined;
  const c = acharCalendario(ref, cals);
  if (!c) throw new Error(`Calendário "${ref}" não encontrado. Disponíveis: ${cals.map((x) => x.nome).join(', ')}.`);
  return c.id;
}

function add(item) {
  checkPerm();
  if (!item.titulo || !item.data) throw new Error('Informe ao menos título e data (AAAA-MM-DD).');
  const cals = calendarios();
  const calendarioId = resolverCalendarioId(item, cals, true);
  const cal = cals.find((c) => c.id === calendarioId);
  const novo = {
    id: crypto.randomUUID(),
    titulo: String(item.titulo),
    data: String(item.data).slice(0, 10),
    hora: item.hora || '',
    calendarioId,
    canal: CANAIS.includes(item.canal) ? item.canal : (item.canal || cal?.canal || 'instagram'),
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
  const { id: _ignore, calendario, ...rest } = patch || {};
  for (const k of CAMPOS_DERIVADOS) delete rest[k];
  if (rest.calendarioId || calendario) rest.calendarioId = resolverCalendarioId({ calendarioId: rest.calendarioId, calendario }, calendarios(), false);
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

// ----- calendários -----

// Cria (sem id) ou atualiza (com id) um calendário: { id?, nome, cor?, canal? }.
function salvarCalendario(c = {}) {
  checkPerm();
  const cals = calendarios();
  const nome = String(c.nome ?? '').trim();
  const existente = c.id ? cals.find((x) => x.id === c.id) : null;
  if (c.id && !existente) throw new Error('Calendário não encontrado.');
  if (!existente && !nome) throw new Error('Dê um nome ao calendário.');
  if (nome && cals.some((x) => x.id !== c.id && norm(x.nome) === norm(nome))) throw new Error(`Já existe um calendário chamado "${nome}".`);
  if (existente) {
    if (nome) existente.nome = nome;
    if (c.cor) existente.cor = String(c.cor);
    if (c.canal !== undefined) existente.canal = String(c.canal || '');
    salvarCalendarios(cals);
    return existente;
  }
  let id = slug(nome);
  for (let n = 2; cals.some((x) => x.id === id); n++) id = `${slug(nome)}-${n}`;
  const usadas = new Set(cals.map((x) => x.cor));
  const novo = { id, nome, cor: c.cor || CORES.find((k) => !usadas.has(k)) || CORES[cals.length % CORES.length], canal: String(c.canal || '') };
  cals.push(novo);
  salvarCalendarios(cals);
  return novo;
}

// Remove um calendário. Com moverPara, os itens vão para esse calendário; sem, os itens dele são apagados.
function removerCalendario(id, { moverPara } = {}) {
  checkPerm();
  const cals = calendarios();
  const alvo = cals.find((x) => x.id === id);
  if (!alvo) throw new Error('Calendário não encontrado.');
  if (cals.length <= 1) throw new Error('Mantenha ao menos um calendário.');
  let destino = null;
  if (moverPara) {
    destino = acharCalendario(moverPara, cals);
    if (!destino || destino.id === id) throw new Error('Escolha outro calendário para receber os conteúdos.');
  }
  const items = all();
  let movidos = 0, removidos = 0;
  const restantes = [];
  for (const it of items) {
    if (it.calendarioId !== id) { restantes.push(it); continue; }
    if (destino) { it.calendarioId = destino.id; restantes.push(it); movidos++; } else removidos++;
  }
  save(restantes);
  salvarCalendarios(cals.filter((x) => x.id !== id));
  return { ok: true, movidos, removidos };
}

module.exports = {
  list, add, update, remove, markNotified,
  calendarios, salvarCalendario, removerCalendario, acharCalendario,
  STATUS, FORMATOS, CANAIS, CORES,
};
