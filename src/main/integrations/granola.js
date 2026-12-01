// Granola: lê o cache local do app Granola (somente leitura) e as reuniões já organizadas no THE-Memory.
const fs = require('fs');
const path = require('path');
const os = require('os');
const store = require('../store');
const memory = require('../memory');

function candidatos() {
  const custom = store.getSettings().granola.caminho;
  const bases = [
    process.env.APPDATA && path.join(process.env.APPDATA, 'Granola'),
    path.join(os.homedir(), 'Library', 'Application Support', 'Granola'),
    path.join(os.homedir(), '.config', 'Granola'),
  ].filter(Boolean);
  const files = [];
  if (custom) files.push(custom);
  for (const b of bases) for (const n of ['cache-v4.json', 'cache-v3.json', 'cache.json']) files.push(path.join(b, n));
  return files;
}

function lerCache() {
  for (const f of candidatos()) {
    if (!fs.existsSync(f)) continue;
    try {
      let j = JSON.parse(fs.readFileSync(f, 'utf8'));
      if (typeof j.cache === 'string') j = JSON.parse(j.cache);
      const docs = j.state?.documents || j.documents || {};
      return { arquivo: f, docs: Object.values(docs) };
    } catch { /* tenta próximo */ }
  }
  return null;
}

function listar({ limite = 20 } = {}) {
  const c = lerCache();
  const locais = c ? c.docs
    .filter((d) => !d.deleted_at)
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
    .slice(0, limite)
    .map((d) => ({ id: d.id, origem: 'granola', titulo: d.title || '(sem título)', data: d.created_at, resumo: String(d.notes_markdown || d.notes_plain || '').slice(0, 400) })) : [];
  const vault = memory.vaultOk() ? memory.listNotes({ pasta: 'Reunioes/', limite }).map((n) => ({ id: n.caminho, origem: 'the-memory', titulo: n.titulo, data: n.modificado })) : [];
  return { granolaLocal: Boolean(c), arquivo: c?.arquivo || null, reunioes: locais, noVault: vault };
}

function ler(id) {
  if (id.endsWith('.md')) return { origem: 'the-memory', texto: memory.readNote(id) };
  const c = lerCache();
  const d = c?.docs.find((x) => x.id === id);
  if (!d) throw new Error('Reunião não encontrada no cache do Granola.');
  return { origem: 'granola', titulo: d.title, data: d.created_at, texto: d.notes_markdown || d.notes_plain || JSON.stringify(d.notes || '').slice(0, 20000) };
}

module.exports = { listar, ler, disponivel: () => Boolean(lerCache()) };
