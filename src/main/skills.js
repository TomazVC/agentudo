// Skills: pacotes de instruções (SKILL.md). Vêm embutidas no app, podem ser instaladas do GitHub
// (catálogo skills-registry.json) e o app também lê as skills já instaladas no Claude Code (~/.claude/skills).
const fs = require('fs');
const os = require('os');
const path = require('path');
const store = require('./store');

const APP_ROOT = path.join(__dirname, '..', '..');
const EMBUTIDAS = path.join(APP_ROOT, 'skills');
const INSTALADAS = path.join(store.DATA_DIR, 'skills');
const CLAUDE = path.join(os.homedir(), '.claude', 'skills');
fs.mkdirSync(INSTALADAS, { recursive: true });

function parseFrontmatter(text) {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!m) return { meta: {}, corpo: text };
  const meta = {};
  let lastKey = null;
  for (const line of m[1].split(/\r?\n/)) {
    const kv = line.match(/^([A-Za-z_][\w-]*):\s*(.*)$/);
    if (kv) { lastKey = kv[1]; meta[lastKey] = kv[2].replace(/^["']|["']$/g, '').trim(); }
    else if (lastKey && line.trim()) meta[lastKey] += ' ' + line.trim().replace(/^[>|-]\s*/, '');
  }
  return { meta, corpo: m[2] };
}

function lerPasta(base, origem, out) {
  if (!fs.existsSync(base)) return;
  for (const d of fs.readdirSync(base, { withFileTypes: true })) {
    if (!d.isDirectory()) continue;
    const f = path.join(base, d.name, 'SKILL.md');
    if (!fs.existsSync(f)) {
      // pacotes instalados guardam skills em subpastas
      if (origem === 'instalada') lerPasta(path.join(base, d.name), origem, out);
      continue;
    }
    const { meta } = parseFrontmatter(fs.readFileSync(f, 'utf8'));
    const nome = meta.name || d.name;
    if (out.some((s) => s.nome === nome)) continue;
    out.push({ nome, descricao: meta.description || '', categoria: meta.categoria || (origem === 'claude' ? 'claude-code' : 'geral'), icone: meta.icone || '', origem, arquivo: f, pacote: origem === 'instalada' ? path.relative(INSTALADAS, path.dirname(path.dirname(f))).split(path.sep)[0] : null });
  }
}

function listar() {
  const out = [];
  lerPasta(EMBUTIDAS, 'embutida', out);
  lerPasta(INSTALADAS, 'instalada', out);
  lerPasta(CLAUDE, 'claude', out);
  const desativadas = new Set(store.readJson('skills-estado.json', { desativadas: [] }).desativadas);
  return out.map((s) => ({ ...s, ativa: !desativadas.has(s.nome) }));
}

function alternar(nome, ativa) {
  const st = store.readJson('skills-estado.json', { desativadas: [] });
  const set = new Set(st.desativadas);
  if (ativa) set.delete(nome); else set.add(nome);
  store.writeJson('skills-estado.json', { desativadas: [...set] });
  return { ok: true };
}

function ler(nome) {
  const s = listar().find((x) => x.nome === nome);
  if (!s) throw new Error(`Skill "${nome}" não encontrada.`);
  const { corpo } = parseFrontmatter(fs.readFileSync(s.arquivo, 'utf8'));
  return { ...s, instrucoes: corpo.slice(0, 30000) };
}

function catalogo() {
  let reg = { itens: [] };
  try { reg = JSON.parse(fs.readFileSync(path.join(APP_ROOT, 'skills-registry.json'), 'utf8')); } catch {}
  const inst = new Set(fs.readdirSync(INSTALADAS));
  return reg.itens.map((i) => ({ ...i, instalado: inst.has(i.id) }));
}

async function instalar(id, onProgress = () => {}) {
  const AdmZip = require('adm-zip');
  const item = catalogoCompleto().find((i) => i.id === id);
  if (!item) throw new Error('Item não está no catálogo.');
  if (!item.repo) return { tipo: 'mcp', mensagem: 'Este item é um conector MCP — use Conexões > Claude Desktop (MCP) para ativá-lo.', mcp: item.mcp };
  onProgress(5);
  const url = `https://codeload.github.com/${item.repo}/zip/refs/heads/${item.branch || 'main'}`;
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Falha ao baixar ${item.repo} (${r.status}).`);
  const buf = Buffer.from(await r.arrayBuffer());
  onProgress(60);
  const zip = new AdmZip(buf);
  const destino = path.join(INSTALADAS, id);
  fs.rmSync(destino, { recursive: true, force: true });
  fs.mkdirSync(destino, { recursive: true });
  const entradas = zip.getEntries();
  const raiz = entradas[0]?.entryName.split('/')[0] + '/';
  const sub = item.subpath ? raiz + item.subpath.replace(/^\/|\/$/g, '') + '/' : raiz;
  // encontra as pastas que contêm SKILL.md
  const pastas = entradas
    .filter((e) => !e.isDirectory && e.entryName.endsWith('/SKILL.md') && e.entryName.startsWith(sub))
    .map((e) => e.entryName.slice(0, -'SKILL.md'.length))
    .concat(entradas.some((e) => e.entryName === sub + 'SKILL.md') ? [sub] : []);
  const filtro = item.filtro ? new Set(item.filtro) : null;
  const vistos = new Set();
  let n = 0;
  for (const pasta of pastas) {
    const nome = pasta === raiz || pasta === sub ? id : pasta.split('/').filter(Boolean).pop();
    const relPasta = pasta.slice(raiz.length).replace(/\/$/, '');
    if (filtro && !filtro.has(nome) && !filtro.has(relPasta)) continue;
    if (!item.subpath && /(^|\/)\./.test(relPasta)) continue; // ignora cópias em pastas ocultas (.gemini, .agents…)
    if (vistos.has(nome)) continue;
    vistos.add(nome);
    for (const e of entradas) {
      if (e.isDirectory || !e.entryName.startsWith(pasta)) continue;
      const rel = e.entryName.slice(pasta.length);
      if (pasta === raiz && rel.includes('/')) continue; // skill na raiz: só arquivos do topo
      if (e.header.size > 5 * 1024 * 1024) continue;
      const alvo = path.join(destino, nome, rel);
      if (!path.resolve(alvo).startsWith(path.resolve(destino) + path.sep)) continue; // proteção zip-slip
      fs.mkdirSync(path.dirname(alvo), { recursive: true });
      fs.writeFileSync(alvo, e.getData());
    }
    n++;
  }
  onProgress(100);
  if (!n) { fs.rmSync(destino, { recursive: true, force: true }); throw new Error('Nenhuma SKILL.md encontrada nesse repositório.'); }
  const out = { instaladas: n, pacote: id };
  // Configuração "Ao instalar, salvar também em ~/.claude/skills" (nunca substitui pastas que já existem).
  if (store.getSettings().skills?.copiarParaClaude) {
    try { out.copia = salvarNoComputador({ pacote: id }); } catch (e) { out.copiaErro = e.message; }
  }
  return out;
}

function desinstalar(id) { fs.rmSync(path.join(INSTALADAS, id), { recursive: true, force: true }); return { ok: true }; }

// Pastas (diretas ou em subpastas) que contêm SKILL.md.
function pastasComSkill(base, prof = 0, out = []) {
  if (!fs.existsSync(base) || prof > 4) return out;
  if (fs.existsSync(path.join(base, 'SKILL.md'))) { out.push(base); return out; }
  for (const d of fs.readdirSync(base, { withFileTypes: true })) if (d.isDirectory()) pastasComSkill(path.join(base, d.name), prof + 1, out);
  return out;
}

// Cópia recursiva feita à mão (em vez de fs.cpSync) porque as skills embutidas ficam dentro do
// app.asar no app empacotado, e só readdir/readFile/writeFile são garantidos lá. Links são ignorados.
function copiarPasta(orig, alvo) {
  fs.mkdirSync(alvo, { recursive: true });
  for (const d of fs.readdirSync(orig, { withFileTypes: true })) {
    const de = path.join(orig, d.name); const para = path.join(alvo, d.name);
    if (d.isDirectory()) copiarPasta(de, para);
    else if (d.isFile()) fs.writeFileSync(para, fs.readFileSync(de), { flag: 'wx' });
  }
}

const dentro = (filho, pai) => { const r = path.relative(pai, filho); return r === '' || (!r.startsWith('..') && !path.isAbsolute(r)); };

// Copia uma skill (nome) ou um pacote instalado inteiro (pacote) para uma pasta do computador.
// Padrão: ~/.claude/skills, onde o Claude Code e o Claude Desktop encontram as skills.
// Pastas que já existem no destino não são tocadas, a menos que substituir = true.
function salvarNoComputador({ nome, pacote, destino, substituir = false } = {}) {
  const alvoBase = path.resolve(destino || CLAUDE);
  let origens;
  if (pacote) {
    if (/[\\/]|\.\./.test(pacote)) throw new Error('Pacote inválido.');
    const base = path.join(INSTALADAS, pacote);
    if (!fs.existsSync(base)) throw new Error(`O pacote "${pacote}" não está instalado.`);
    origens = pastasComSkill(base);
  } else if (nome) {
    const s = listar().find((x) => x.nome === nome);
    if (!s) throw new Error(`Skill "${nome}" não encontrada.`);
    if (s.origem === 'claude') throw new Error(`A skill "${nome}" já está em ~/.claude/skills.`);
    origens = [path.dirname(s.arquivo)];
  } else throw new Error('Informe a skill ou o pacote.');
  if (!origens.length) throw new Error('Nenhuma SKILL.md encontrada para copiar.');
  fs.mkdirSync(alvoBase, { recursive: true });
  const copiadas = []; const existentes = []; const ignoradas = [];
  const vistos = new Set();
  for (const orig of origens) {
    const nomePasta = path.basename(orig);
    if (vistos.has(nomePasta)) { ignoradas.push(nomePasta); continue; }
    vistos.add(nomePasta);
    const alvo = path.join(alvoBase, nomePasta);
    if (dentro(alvo, orig) || dentro(orig, alvo)) { ignoradas.push(nomePasta); continue; } // mesma pasta ou uma dentro da outra
    if (fs.existsSync(alvo)) {
      if (!substituir) { existentes.push(nomePasta); continue; }
      fs.rmSync(alvo, { recursive: true, force: true });
    }
    copiarPasta(orig, alvo);
    copiadas.push(nomePasta);
  }
  return { destino: alvoBase, copiadas, existentes, ignoradas };
}

async function instalarDeUrl(repoUrl) {
  const m = String(repoUrl).match(/github\.com\/([^/]+)\/([^/#?]+)/);
  if (!m) throw new Error('Informe uma URL do GitHub (https://github.com/dono/repositorio).');
  const repo = `${m[1]}/${m[2].replace(/\.git$/, '')}`;
  const info = await (await fetch(`https://api.github.com/repos/${repo}`)).json();
  if (!info.default_branch) throw new Error('Repositório não encontrado ou privado.');
  const id = repo.replace('/', '__').toLowerCase();
  const extras = store.getSettings().skillsExtras || [];
  if (!extras.some((e) => e.id === id)) store.setSettings({ skillsExtras: [...extras, { id, nome: repo, repo, branch: info.default_branch, subpath: null, tipo: 'skills', descricao: info.description || '' }] });
  return { id, repo };
}

// junta o catálogo oficial com repositórios adicionados pelo usuário
function catalogoCompleto() {
  const inst = new Set(fs.readdirSync(INSTALADAS));
  const extras = (store.getSettings().skillsExtras || []).map((e) => ({ ...e, categoria: 'personalizado', verificado: false, instalado: inst.has(e.id) }));
  return [...catalogo(), ...extras];
}

module.exports = { listar, ler, alternar, catalogo: catalogoCompleto, instalar, desinstalar, instalarDeUrl, salvarNoComputador, parseFrontmatter, PASTA_CLAUDE: CLAUDE };
