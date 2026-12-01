// Pastas da biblioteca de referências. As referências continuam em referencias.json (media.js);
// aqui só guardamos as pastas e em qual pasta cada referência está (referencias-pastas.json).
const crypto = require('crypto');
const store = require('./store');

const ARQ = 'referencias-pastas.json';
const VAZIO = { pastas: [], mapa: {} };

function ler() {
  const d = store.readJson(ARQ, VAZIO);
  return { pastas: Array.isArray(d.pastas) ? d.pastas : [], mapa: d.mapa && typeof d.mapa === 'object' ? d.mapa : {} };
}
function gravar(d) { store.writeJson(ARQ, d); return d; }

function limparNome(nome) {
  const n = String(nome || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  if (!n) throw new Error('Dê um nome para a pasta.');
  return n;
}

function pastas() {
  const d = ler();
  const contagem = {};
  for (const p of Object.values(d.mapa)) contagem[p] = (contagem[p] || 0) + 1;
  return d.pastas.map((p) => ({ ...p, total: contagem[p.id] || 0 }));
}

function criarPasta(nome) {
  const d = ler();
  const n = limparNome(nome);
  if (d.pastas.some((p) => p.nome.toLowerCase() === n.toLowerCase())) throw new Error(`Já existe uma pasta "${n}".`);
  const pasta = { id: crypto.randomUUID(), nome: n };
  d.pastas.push(pasta);
  gravar(d);
  return pasta;
}

function renomearPasta(id, nome) {
  const d = ler();
  const p = d.pastas.find((x) => x.id === id);
  if (!p) throw new Error('Pasta não encontrada.');
  const n = limparNome(nome);
  if (d.pastas.some((x) => x.id !== id && x.nome.toLowerCase() === n.toLowerCase())) throw new Error(`Já existe uma pasta "${n}".`);
  p.nome = n;
  gravar(d);
  return p;
}

// Excluir a pasta não apaga referências: elas voltam para "Sem pasta".
function excluirPasta(id) {
  const d = ler();
  if (!d.pastas.some((x) => x.id === id)) throw new Error('Pasta não encontrada.');
  d.pastas = d.pastas.filter((x) => x.id !== id);
  let movidas = 0;
  for (const [ref, p] of Object.entries(d.mapa)) if (p === id) { delete d.mapa[ref]; movidas++; }
  gravar(d);
  return { ok: true, movidas };
}

// pastaId vazio/null = "Sem pasta"
function mover(refId, pastaId) {
  if (!refId) throw new Error('Referência inválida.');
  const d = ler();
  if (pastaId) {
    if (!d.pastas.some((x) => x.id === pastaId)) throw new Error('Pasta não encontrada.');
    d.mapa[refId] = pastaId;
  } else delete d.mapa[refId];
  gravar(d);
  return { ok: true, refId, pastaId: pastaId || null };
}

// Referências (de referencias.json) com a pasta de cada uma.
function listar(limite = 300) {
  const d = ler();
  const validas = new Set(d.pastas.map((p) => p.id));
  return store.readJson('referencias.json', []).slice(0, limite).map((r) => ({ ...r, pastaId: validas.has(d.mapa[r.id]) ? d.mapa[r.id] : null }));
}

module.exports = { pastas, criarPasta, renomearPasta, excluirPasta, mover, listar };
