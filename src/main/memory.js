// Segundo cérebro: indexa o vault de memória (pasta de Markdown, ex.: Obsidian) e as notas do próprio Agentudo.
// Busca por relevância (BM25), leitura seletiva e gravação de notas/checkpoints seguindo o PROTOCOLO.md.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const store = require('./store');

const IGNORAR = new Set(['.git', '.obsidian', '.trash', 'node_modules', '.local']);
const STOP = new Set('a o e é de da do das dos em no na nos nas um uma para por com sem que se ao à as os ou mais como mas foi ser são the and of to in for on is it this that with'.split(' '));

let index = { docs: [], df: new Map(), avgLen: 0, root: null, at: 0 };

function vaultRoot() { return store.getSettings().vaultPath; }
function vaultOk() {
  const r = vaultRoot();
  if (!r) return false;
  if (!fs.existsSync(r) && /[\\/]Agentudo[\\/]Mem/.test(r)) { try { fs.mkdirSync(r, { recursive: true }); } catch {} } // pasta padrão: cria sozinha
  return fs.existsSync(r);
}
// Onde ficam os registros de sessão: Codex/Sessoes quando o vault já usa esse protocolo; senão Agentudo/Sessoes.
function pastaSessoes() { return fs.existsSync(path.join(vaultRoot(), 'Codex')) ? 'Codex' : 'Agentudo'; }

function norm(s) { return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }
function tokens(s) { return norm(s).split(/[^a-z0-9]+/).filter((t) => t.length > 1 && !STOP.has(t)); }

function walk(dir, out = []) {
  let entries = [];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of entries) {
    if (e.name.startsWith('.') && e.name !== '.') { if (IGNORAR.has(e.name) || e.isDirectory()) continue; }
    if (IGNORAR.has(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (e.name.endsWith('.md')) out.push(p);
  }
  return out;
}

function titleOf(text, file) {
  const m = text.match(/^#\s+(.+)$/m);
  return m ? m[1].trim() : path.basename(file, '.md');
}

// Alvos dos wiki-links [[alvo|apelido]] de um texto (sem apelido e sem #seção).
function wikiLinks(text) {
  const out = [];
  const re = /\[\[([^\]\r\n]+?)\]\]/g;
  let m;
  while ((m = re.exec(text))) { const alvo = m[1].split('|')[0].split('#')[0].trim(); if (alvo) out.push(alvo); }
  return out;
}

function buildIndex(force = false) {
  const root = vaultRoot();
  if (!force && index.root === root && Date.now() - index.at < 60_000) return index;
  const docs = [];
  const df = new Map();
  if (root && fs.existsSync(root)) {
    for (const f of walk(root)) {
      let text = '';
      try { text = fs.readFileSync(f, 'utf8'); } catch { continue; }
      const rel = path.relative(root, f).split(path.sep).join('/');
      const title = titleOf(text, f);
      const tf = new Map();
      const toks = tokens(title + ' ' + title + ' ' + rel + ' ' + text);
      for (const t of toks) tf.set(t, (tf.get(t) || 0) + 1);
      for (const t of tf.keys()) df.set(t, (df.get(t) || 0) + 1);
      let mtime = 0, criado = 0; try { const st = fs.statSync(f); mtime = st.mtimeMs; criado = st.birthtimeMs || st.ctimeMs || mtime; } catch {}
      docs.push({ rel, title, tf, len: toks.length, mtime, criado, size: text.length, links: wikiLinks(text) });
    }
  }
  const avgLen = docs.reduce((a, d) => a + d.len, 0) / (docs.length || 1);
  index = { docs, df, avgLen, root, at: Date.now() };
  return index;
}

function search(query, limit = 8) {
  const idx = buildIndex();
  const q = tokens(query);
  if (!q.length) return [];
  const N = idx.docs.length;
  const k1 = 1.4, b = 0.75;
  const scored = [];
  for (const d of idx.docs) {
    let s = 0;
    for (const t of q) {
      const f = d.tf.get(t);
      if (!f) continue;
      const n = idx.df.get(t) || 0;
      const idf = Math.log(1 + (N - n + 0.5) / (n + 0.5));
      s += idf * ((f * (k1 + 1)) / (f + k1 * (1 - b + (b * d.len) / idx.avgLen)));
    }
    if (s > 0) scored.push({ d, s });
  }
  scored.sort((a, b2) => b2.s - a.s);
  return scored.slice(0, limit).map(({ d, s }) => ({ caminho: d.rel, titulo: d.title, score: Number(s.toFixed(2)), trecho: snippet(d.rel, q), modificado: new Date(d.mtime).toISOString() }));
}

function snippet(rel, qTokens) {
  const text = readNote(rel, 200_000) || '';
  const lines = text.split(/\r?\n/).filter((l) => l.trim() && !l.startsWith('---') && !l.startsWith('tags:'));
  let best = '', bestScore = -1;
  for (const l of lines) {
    const n = norm(l);
    const sc = qTokens.reduce((a, t) => a + (n.includes(t) ? 1 : 0), 0);
    if (sc > bestScore) { bestScore = sc; best = l; }
  }
  return best.trim().slice(0, 280);
}

function safePath(rel) {
  const root = path.resolve(vaultRoot());
  const full = path.resolve(root, rel);
  if (full !== root && !full.startsWith(root + path.sep)) throw new Error('Caminho fora do vault.');
  return full;
}

function readNote(rel, max = 20_000) {
  try { const t = fs.readFileSync(safePath(rel), 'utf8'); return t.length > max ? t.slice(0, max) + '\n\n[…nota truncada]' : t; } catch { return null; }
}

function listNotes({ pasta = '', limite = 50 } = {}) {
  const idx = buildIndex();
  return idx.docs
    .filter((d) => !pasta || d.rel.startsWith(pasta))
    .sort((a, b) => b.mtime - a.mtime)
    .slice(0, limite)
    .map((d) => ({ caminho: d.rel, titulo: d.title, modificado: new Date(d.mtime).toISOString() }));
}

function slug(s) { return norm(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'nota'; }

function hoje() {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(new Date());
}

const SEGREDO = /(sk-[a-z0-9_-]{16,}|sk-ant-[a-z0-9_-]{16,}|xox[abp]-[a-z0-9-]+|ghp_[a-z0-9]{20,}|AIza[0-9a-z_-]{30,}|EAA[a-z0-9]{40,}|-----BEGIN [A-Z ]*PRIVATE KEY-----)/i;

// ---- privacidade: ocultar dados pessoais (configuração em memoria-config.json) ----
const CONFIG_PADRAO = { ocultarDadosPessoais: false, excecoes: [], coletarEmails: false, autoOrganizar: true };
function configMemoria() { return { ...CONFIG_PADRAO, ...store.readJson('memoria-config.json', {}) }; }
function salvarConfigMemoria(patch = {}) {
  const atual = configMemoria();
  const novo = { ...atual };
  for (const k of Object.keys(CONFIG_PADRAO)) if (patch[k] !== undefined) novo[k] = patch[k];
  if (!Array.isArray(novo.excecoes)) novo.excecoes = String(novo.excecoes || '').split(/[,;\n]/);
  novo.excecoes = novo.excecoes.map((x) => String(x).trim()).filter(Boolean);
  for (const k of ['ocultarDadosPessoais', 'coletarEmails', 'autoOrganizar']) novo[k] = Boolean(novo[k]);
  store.writeJson('memoria-config.json', novo);
  return novo;
}

const PADROES_PESSOAIS = [
  [/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[e-mail oculto]'],
  [/\b\d{2}\.?\d{3}\.?\d{3}\/\d{4}-?\d{2}\b/g, '[documento oculto]'], // CNPJ
  [/\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g, '[documento oculto]'], // CPF formatado
  [/(?:\+55[\s-]?)?(?:\(\d{2}\)|\b\d{2})[\s-]?9?\d{4}[\s.-]?\d{4}\b/g, '[telefone oculto]'], // (11) 98765-4321, 11 98765 4321, +55 11987654321
  [/\b9\d{4}-\d{4}\b/g, '[telefone oculto]'], // celular sem DDD
];
// Troca e-mails, telefones e CPF/CNPJ por marcadores, mantendo o que estiver nas exceções.
function mascarar(texto, excecoes = configMemoria().excecoes) {
  if (!texto) return texto;
  const exc = (excecoes || []).map((e) => String(e).trim().toLowerCase()).filter(Boolean);
  const manter = (v) => exc.some((e) => v.toLowerCase() === e || e.includes(v.toLowerCase()) || v.toLowerCase().includes(e));
  let out = String(texto);
  for (const [re, troca] of PADROES_PESSOAIS) out = out.replace(re, (v) => (manter(v) ? v : troca));
  return out;
}
function mascararSeAtivo(texto) { const c = configMemoria(); return c.ocultarDadosPessoais ? mascarar(texto, c.excecoes) : texto; }

function saveNote({ titulo, conteudo, pasta = 'Notas', tags = [] }) {
  conteudo = mascararSeAtivo(String(conteudo ?? ''));
  if (!vaultOk()) throw new Error('Pasta de memória não encontrada. Ajuste o caminho em Configurações > Memória.');
  if (!store.getSettings().memoriaEscrita) throw new Error('Escrita na memória está desligada em Configurações.');
  if (SEGREDO.test(conteudo)) throw new Error('A nota parece conter uma chave ou token. Por segurança, ela não foi salva.');
  const base = store.getSettings().pastaNotas || 'Agentudo';
  const dirRel = path.posix.join(base, pasta.replace(/\.\./g, ''));
  const dir = safePath(dirRel);
  fs.mkdirSync(dir, { recursive: true });
  const nome = `${hoje()}-${slug(titulo)}.md`;
  let rel = path.posix.join(dirRel, nome);
  let i = 2;
  while (fs.existsSync(safePath(rel))) rel = path.posix.join(dirRel, nome.replace(/\.md$/, `-${i++}.md`));
  const tagLine = ['categoria/agentudo', ...tags.map((t) => String(t).replace(/\s+/g, '-'))].join(', ');
  const md = `---\ntags: [${tagLine}]\ncriado: ${new Date().toISOString()}\nfonte: Agentudo\n---\n# ${titulo}\n\n${conteudo.trim()}\n`;
  fs.writeFileSync(safePath(rel), md, 'utf8');
  index.at = 0;
  return { caminho: rel };
}

function appendToNote(rel, texto) {
  if (SEGREDO.test(texto)) throw new Error('Conteúdo parece conter credencial; não gravado.');
  const full = safePath(rel);
  if (!fs.existsSync(full)) throw new Error('Nota não encontrada.');
  fs.appendFileSync(full, `\n\n${texto.trim()}\n`, 'utf8');
  index.at = 0;
  return { caminho: rel };
}

// Conhecimento prévio: PROTOCOLO, CONTEXTO, INDICE, DECISOES e APRENDIZADOS (resumidos).
function baseContext(maxPorArquivo = 3500) {
  if (!vaultOk()) return '';
  const arquivos = ['CONTEXTO.md', 'PROTOCOLO.md', 'INDICE.md', 'DECISOES.md', 'APRENDIZADOS.md'];
  const partes = [];
  for (const a of arquivos) {
    const t = readNote(a, maxPorArquivo);
    if (t) partes.push(`### ${a}\n${t.replace(/^---[\s\S]*?---\n/, '').trim()}`);
  }
  return partes.join('\n\n');
}

// ---- checkpoints conforme PROTOCOLO.md (Codex/Sessoes/<uuid>.md + Codex/INDICE.md) ----
function withLock(fn) {
  const lock = path.join(vaultRoot(), '.memory.lock');
  let fd;
  try { fd = fs.openSync(lock, 'wx'); } catch { throw new Error('Memória em uso por outra sessão (.memory.lock). Tente novamente em instantes.'); }
  try { fs.writeSync(fd, `agentudo ${process.pid} ${new Date().toISOString()}`); return fn(); } finally { fs.closeSync(fd); try { fs.unlinkSync(lock); } catch {} }
}

function lista(itens, vazio = 'Nenhum registro nesta etapa.') {
  const arr = (itens || []).map((s) => String(s).trim()).filter(Boolean);
  return (arr.length ? arr : [vazio]).map((s) => `- ${s.replace(/\n/g, '\n  ')}`).join('\n');
}

function saveCheckpoint(data) {
  if (!vaultOk()) throw new Error('Pasta de memória não encontrada. Ajuste em Configurações > Memória.');
  const s = store.getSettings();
  if (!s.permissoes.registrarCheckpoints) throw new Error('Registro de checkpoints desativado em Configurações > Permissões.');
  const texto = JSON.stringify(data);
  if (SEGREDO.test(texto)) throw new Error('O checkpoint parece conter credencial; não gravado.');
  const id = data.id || crypto.randomUUID();
  const base = pastaSessoes();
  const dir = safePath(`${base}/Sessoes`);
  fs.mkdirSync(dir, { recursive: true });
  const rel = `${base}/Sessoes/${id}.md`;
  const titulo = (data.titulo || 'Agentudo — registro').replace(/\n/g, ' ');
  const md = `---\ntags: [categoria/memoria, categoria/agentudo]\n---\n# ${titulo}\n\n## Identificação\n- ID: ${id}\n- Agente: Agentudo (${s.provider === 'openai' ? 'OpenAI ' + s.modeloOpenai : 'Claude ' + s.modeloClaude})\n- Projeto: ${data.projeto || 'Agentudo — segundo cérebro'}\n- Data: ${hoje()}\n- Fuso: America/Sao_Paulo\n- Fontes: ${data.fontes || 'conversa no Agentudo'}\n\n## Aprendido / fatos confirmados\n${lista(data.aprendido)}\n\n## Alterado e verificado\n${lista(data.alterado)}\n\n## Decisões\n${lista(data.decisoes)}\n\n## Hipóteses\n${lista(data.hipoteses)}\n\n## Pendências\n${lista(data.pendencias)}\n\n## Referências\n${lista(data.referencias)}\n`;
  withLock(() => {
    fs.writeFileSync(safePath(rel), md, 'utf8');
    const idxPath = safePath(`${base}/INDICE.md`);
    if (fs.existsSync(idxPath)) {
      const idx = fs.readFileSync(idxPath, 'utf8');
      const linha = `- [[Sessoes/${id}|${titulo}]]`;
      if (!idx.includes(`Sessoes/${id}|`)) {
        const marcador = '## Sessões recentes';
        const novo = idx.includes(marcador) ? idx.replace(marcador, `${marcador}\n\n${linha}`).replace(`${linha}\n\n-`, `${linha}\n-`) : `${idx.trim()}\n${linha}\n`;
        fs.writeFileSync(idxPath, novo, 'utf8');
      }
    }
  });
  index.at = 0;
  return { caminho: rel, id };
}

function stats() {
  const idx = buildIndex();
  const pasta = store.getSettings().pastaNotas || 'Agentudo';
  return {
    vault: vaultRoot(),
    disponivel: vaultOk(),
    notas: idx.docs.length,
    notasAgentudo: idx.docs.filter((d) => d.rel.startsWith(pasta + '/')).length,
    sessoes: idx.docs.filter((d) => /^(Codex|Agentudo)\/Sessoes\//.test(d.rel)).length,
    reunioes: idx.docs.filter((d) => d.rel.startsWith('Reunioes/')).length,
  };
}

function invalidar() { index.at = 0; }

module.exports = { buildIndex, search, readNote, listNotes, saveNote, appendToNote, baseContext, saveCheckpoint, stats, vaultOk, hoje, slug, norm, safePath, vaultRoot, invalidar, wikiLinks, mascarar, mascararSeAtivo, configMemoria, salvarConfigMemoria, SEGREDO };
