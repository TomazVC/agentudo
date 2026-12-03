// Organização da memória: caixa de entrada (material bruto, nunca alterado), organizador que transforma
// esse material em páginas por pessoa/projeto/cliente/assunto com fatos datados e com fonte, lista de
// pendências por pessoa, respostas salvas, coleta automática de novidades e painel da memória.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const store = require('./store');
const memory = require('./memory');

const LIMITE_TEXTO = 15000;
const TIPOS_PASTA = { pessoa: 'Pessoas', projeto: 'Projetos', cliente: 'Clientes', assunto: 'Assuntos' };
const ROTULO_TIPO = { pessoa: 'Pessoas', projeto: 'Projetos', cliente: 'Clientes', assunto: 'Assuntos' };

const EXT_TIPO = {
  pdf: 'pdf',
  docx: 'documento', doc: 'documento', odt: 'documento', rtf: 'documento', csv: 'documento', tsv: 'documento', json: 'documento', html: 'documento', htm: 'documento', xml: 'documento', xlsx: 'documento', pptx: 'documento', yml: 'documento', yaml: 'documento',
  txt: 'texto', md: 'texto', markdown: 'texto', srt: 'texto', log: 'texto',
  jpg: 'imagem', jpeg: 'imagem', png: 'imagem', webp: 'imagem', gif: 'imagem', bmp: 'imagem', tif: 'imagem', tiff: 'imagem', heic: 'imagem', avif: 'imagem',
  mp3: 'audio', wav: 'audio', m4a: 'audio', ogg: 'audio', opus: 'audio', flac: 'audio', aac: 'audio', wma: 'audio',
  mp4: 'video', mov: 'video', mkv: 'video', webm: 'video', avi: 'video', m4v: 'video', wmv: 'video',
  eml: 'email', msg: 'email',
};

// ---------- utilidades ----------
function base() { return store.getSettings().pastaNotas || 'Agentudo'; }
function agoraISO() { return new Date().toISOString(); }
function abs(rel) { return memory.safePath(rel); }
function relSemMd(rel) { return rel.replace(/\.md$/i, ''); }
function exigirEscrita() {
  if (!memory.vaultOk()) throw new Error('Pasta de memória não encontrada. Ajuste o caminho em Configurações > Memória.');
  if (!store.getSettings().memoriaEscrita) throw new Error('Escrita na memória está desligada em Configurações.');
}
function nomeArquivoSeguro(s, max = 80) {
  const n = String(s || '').replace(/[\\/:*?"<>|#^[\]\r\n\t]+/g, ' ').replace(/\s+/g, ' ').replace(/^[.\s]+|[.\s]+$/g, '').slice(0, max).trim();
  return n || 'sem título';
}
function nomeLivre(dirAbs, nome) {
  if (!fs.existsSync(path.join(dirAbs, nome))) return nome;
  const ext = path.extname(nome);
  const b = nome.slice(0, nome.length - ext.length);
  for (let i = 2; ; i++) { const n = `${b} (${i})${ext}`; if (!fs.existsSync(path.join(dirAbs, n))) return n; }
}
function tipoDe(nome) { return EXT_TIPO[path.extname(nome).slice(1).toLowerCase()] || 'documento'; }
function chave(s) { return memory.norm(String(s || '')).replace(/[^a-z0-9]+/g, ' ').trim(); }
function mascarar(texto, excecoes) { return memory.mascarar(texto, excecoes); }
function limpar(s) { return memory.mascararSeAtivo(String(s ?? '').replace(/\s+/g, ' ').trim()); }

// Extrai o primeiro objeto JSON de uma resposta do modelo (tolera cercas de código e texto ao redor).
function extrairJson(txt) {
  const s = String(txt || '').replace(/```(?:json)?/gi, '');
  const ini = s.indexOf('{');
  if (ini < 0) throw new Error('A resposta do modelo não trouxe JSON.');
  let prof = 0, emStr = false, esc = false;
  for (let i = ini; i < s.length; i++) {
    const c = s[i];
    if (emStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') emStr = false; continue; }
    if (c === '"') emStr = true;
    else if (c === '{') prof++;
    else if (c === '}' && --prof === 0) return JSON.parse(s.slice(ini, i + 1));
  }
  throw new Error('JSON incompleto na resposta do modelo.');
}

// ---------- caixa de entrada ----------
const LEIA_ME = `---
tags: [categoria/agentudo, memoria/entrada]
---
# Caixa de entrada da memória

Esta pasta guarda o material bruto que você (ou o Agentudo) jogou na memória: arquivos, textos, links, reuniões, conversas e e-mails, separados por dia.

- O que entra aqui nunca é alterado. Os arquivos são copiados sem mudanças, com o nome original, e ficam como somente leitura.
- O organizador lê esse material e cria ou atualiza as páginas de Pessoas, Projetos, Clientes e Assuntos, sempre com um link de volta para o arquivo de origem.
- Mesmo com "Ocultar dados pessoais" ligado, os originais desta pasta continuam como chegaram; a ocultação vale para as páginas organizadas.
`;

function registro() { return store.readJson('entrada.json', []); }
function salvarRegistro(l) { store.writeJson('entrada.json', l); }
function atualizarItem(id, patch) {
  const l = registro();
  const it = l.find((x) => x.id === id);
  if (it) { Object.assign(it, patch); salvarRegistro(l); }
  return it;
}

function pastaEntrada(dia = memory.hoje()) {
  const raiz = `${base()}/Entrada`;
  fs.mkdirSync(abs(raiz), { recursive: true });
  const leia = abs(`${raiz}/LEIA-ME.md`);
  if (!fs.existsSync(leia)) fs.writeFileSync(leia, LEIA_ME, 'utf8');
  const rel = `${raiz}/${dia}`;
  fs.mkdirSync(abs(rel), { recursive: true });
  return rel;
}

function somenteLeitura(full) { try { fs.chmodSync(full, 0o444); } catch {} }

function novoItem({ caminho, tipo, titulo, origem = 'manual', ref = null }) {
  const it = { id: crypto.randomUUID(), caminho, tipo, titulo: titulo || path.basename(caminho), origem, ref, recebidoEm: agoraISO(), processado: false, erro: null };
  const l = registro();
  l.unshift(it);
  salvarRegistro(l.slice(0, 5000));
  return it;
}

// Grava um texto (Markdown) na caixa de entrada, somente leitura.
function escreverEntrada({ nome, conteudo, tipo = 'texto', titulo, origem, ref }) {
  if (memory.SEGREDO.test(conteudo)) throw new Error('O conteúdo parece ter uma chave ou token. Por segurança, não foi guardado.');
  const dir = pastaEntrada();
  const arq = nomeLivre(abs(dir), `${nomeArquivoSeguro(nome)}.md`);
  const rel = `${dir}/${arq}`;
  fs.writeFileSync(abs(rel), conteudo, 'utf8');
  somenteLeitura(abs(rel));
  return novoItem({ caminho: rel, tipo, titulo, origem, ref });
}

function decodificarEntidades(s) {
  const mapa = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ccedil: 'ç', atilde: 'ã', otilde: 'õ', aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú', acirc: 'â', ecirc: 'ê', ocirc: 'ô', agrave: 'à' };
  return s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, c) => {
    if (c[0] === '#') { const n = c[1] === 'x' || c[1] === 'X' ? parseInt(c.slice(2), 16) : parseInt(c.slice(1), 10); return Number.isFinite(n) ? String.fromCodePoint(n) : m; }
    return mapa[c.toLowerCase()] ?? m;
  });
}
function htmlParaTexto(html) {
  const titulo = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1];
  const corpo = html
    .replace(/<(script|style|noscript|svg|nav|footer|header|form|iframe)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<\/(p|div|li|h[1-6]|tr|section|article|br)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');
  const texto = decodificarEntidades(corpo).split('\n').map((l) => l.replace(/[ \t]+/g, ' ').trim()).filter(Boolean).join('\n');
  return { titulo: titulo ? decodificarEntidades(titulo).replace(/\s+/g, ' ').trim() : '', texto };
}
async function lerLink(url) {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(10_000), redirect: 'follow', headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Agentudo', accept: 'text/html,text/plain;q=0.9,*/*;q=0.5' } });
    if (!r.ok) return { erro: `HTTP ${r.status}` };
    const tipo = r.headers.get('content-type') || '';
    if (!/text|html|json|xml/i.test(tipo)) return { erro: `conteúdo ${tipo || 'desconhecido'} não lido` };
    const bruto = (await r.text()).slice(0, 2_000_000);
    if (/html/i.test(tipo)) return htmlParaTexto(bruto);
    return { titulo: '', texto: bruto };
  } catch (e) { return { erro: e.name === 'TimeoutError' ? 'tempo esgotado (10 s)' : e.message }; }
}

async function jogar({ arquivos = [], texto, link, titulo } = {}) {
  exigirEscrita();
  if (typeof arquivos === 'string') arquivos = [arquivos];
  const itens = [];
  const erros = [];
  const dir = pastaEntrada();
  for (const orig of arquivos || []) {
    try {
      if (!orig || !fs.existsSync(orig) || !fs.statSync(orig).isFile()) throw new Error('arquivo não encontrado');
      const nome = nomeLivre(abs(dir), path.basename(orig));
      const rel = `${dir}/${nome}`;
      fs.copyFileSync(orig, abs(rel));
      somenteLeitura(abs(rel));
      itens.push(novoItem({ caminho: rel, tipo: tipoDe(nome), titulo: nome, origem: 'arquivo' }));
    } catch (e) { erros.push({ arquivo: orig, erro: e.message }); }
  }
  if (texto && String(texto).trim()) {
    const t = String(texto).trim();
    const tit = (titulo && !link ? titulo : '') || t.split('\n')[0].replace(/^#+\s*/, '').slice(0, 70) || 'Texto';
    itens.push(escreverEntrada({ nome: tit, titulo: tit, conteudo: `---\nrecebido: ${agoraISO()}\norigem: texto\n---\n# ${tit}\n\n${t}\n`, tipo: 'texto', origem: 'texto' }));
  }
  if (link && String(link).trim()) {
    let url = String(link).trim();
    if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
    const r = await lerLink(url);
    const tit = titulo || r.titulo || url.replace(/^https?:\/\//, '').slice(0, 70);
    const corpo = r.erro
      ? `Não foi possível ler a página (${r.erro}). Ficou guardado só o endereço.`
      : `## Texto extraído\n\n${r.texto.slice(0, 60_000)}`;
    itens.push(escreverEntrada({ nome: `Link - ${tit}`, titulo: tit, conteudo: `---\nrecebido: ${agoraISO()}\norigem: link\nurl: ${url}\n---\n# ${tit}\n\nLink: ${url}\nCapturado em: ${memory.hoje()}\n\n${corpo}\n`, tipo: 'link', origem: 'link', ref: url }));
  }
  memory.invalidar();
  if (!itens.length && erros.length) throw new Error(erros.map((e) => `${e.arquivo}: ${e.erro}`).join('; '));
  return { itens, erros, pasta: dir };
}

function listar({ limite = 300 } = {}) {
  const root = memory.vaultRoot();
  return registro().slice(0, limite).map((it) => ({ ...it, status: it.processado ? 'processado' : it.erro ? 'erro' : 'aguardando', absoluto: root ? path.join(root, it.caminho) : null }));
}

async function escolherEJogar() {
  const { dialog, BrowserWindow } = require('electron');
  const win = BrowserWindow.getFocusedWindow() || BrowserWindow.getAllWindows()[0];
  const r = await dialog.showOpenDialog(win, { title: 'Jogar na memória', properties: ['openFile', 'multiSelections'] });
  if (r.canceled || !r.filePaths.length) return null;
  return jogar({ arquivos: r.filePaths });
}

// ---------- leitura do material ----------
async function extrairTexto(item, completar) {
  const full = abs(item.caminho);
  if (!fs.existsSync(full)) throw new Error('O arquivo saiu da caixa de entrada.');
  const ext = path.extname(full).toLowerCase();
  let t = '';
  if (item.tipo === 'imagem') {
    const sharp = require('sharp');
    const b64 = (await sharp(full).rotate().resize(1568, 1568, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 85 }).toBuffer()).toString('base64');
    t = await completar({ prompt: 'Descreva esta imagem para uma base de conhecimento: transcreva todo texto visível, identifique pessoas, empresas, projetos, datas, números e o contexto. Seja objetivo.', imagens: [b64] });
  } else if (item.tipo === 'audio' || item.tipo === 'video') {
    const r = await require('./media').transcrever({ arquivo: full, formato: 'text', idioma: 'pt' });
    t = r.texto || '';
  } else if (['.md', '.txt', '.markdown', '.eml', '.srt', '.log'].includes(ext)) {
    t = fs.readFileSync(full, 'utf8');
  } else {
    t = (await require('./documentos').ler(full)).texto || '';
  }
  t = String(t).trim();
  if (!t) throw new Error('Não encontrei texto neste material.');
  return t.length > LIMITE_TEXTO ? `${t.slice(0, LIMITE_TEXTO)}\n\n[...material cortado em ${LIMITE_TEXTO} caracteres]` : t;
}

// ---------- páginas de entidades ----------
function parsePagina(texto) {
  const fm = {};
  let corpo = texto;
  const m = texto.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (m) {
    corpo = texto.slice(m[0].length);
    for (const l of m[1].split(/\r?\n/)) { const k = l.match(/^([\w-]+):\s*(.*)$/); if (k) fm[k[1]] = k[2].trim(); }
  }
  const secoes = [];
  let atual = { titulo: null, linhas: [] };
  for (const l of corpo.split(/\r?\n/)) {
    const s = l.match(/^##\s+(.+?)\s*$/);
    if (s) { secoes.push(atual); atual = { titulo: s[1], linhas: [] }; } else atual.linhas.push(l);
  }
  secoes.push(atual);
  return { fm, secoes };
}
function lerLista(v) {
  if (!v) return [];
  const s = String(v).trim().replace(/^\[|\]$/g, '');
  const out = [];
  const re = /"((?:[^"\\]|\\.)*)"|'([^']*)'|([^,]+)/g;
  let m;
  while ((m = re.exec(s))) { const x = (m[1] ?? m[2] ?? m[3] ?? '').replace(/\\"/g, '"').trim(); if (x) out.push(x); }
  return out;
}
function yamlLista(arr) { return `[${arr.map((a) => `"${String(a).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`).join(', ')}]`; }

// Mapa de todas as entidades conhecidas: nome/apelido normalizado -> { rel, tipo, nome }.
function mapaEntidades() {
  const mapa = new Map();
  const lista = [];
  for (const [tipo, pasta] of Object.entries(TIPOS_PASTA)) {
    const dirRel = `${base()}/${pasta}`;
    let arqs = [];
    try { arqs = fs.readdirSync(abs(dirRel)).filter((f) => f.endsWith('.md')); } catch { continue; }
    for (const f of arqs) {
      const rel = `${dirRel}/${f}`;
      let fm = {};
      try { fm = parsePagina(fs.readFileSync(abs(rel), 'utf8')).fm; } catch {}
      const nome = f.replace(/\.md$/, '');
      const e = { rel, tipo: fm.tipo || tipo, nome, aliases: lerLista(fm.aliases) };
      lista.push(e);
      for (const n of [nome, ...e.aliases]) { const k = chave(n); if (k && !mapa.has(k)) mapa.set(k, e); }
    }
  }
  return { mapa, lista };
}

function linhasSecao(pag, titulo) {
  const s = pag.secoes.find((x) => x.titulo && chave(x.titulo) === chave(titulo));
  return s ? s.linhas.filter((l) => l.trim()) : [];
}

function montarPagina({ tipo, nome, aliases, resumo, fatos, pendencias, ligacoes, extras, criado }) {
  const sec = (t, linhas, vazio) => `## ${t}\n${(linhas.length ? linhas : [vazio]).join('\n')}\n`;
  const fm = `---\ntipo: ${tipo}\naliases: ${yamlLista(aliases)}\ntags: [categoria/agentudo, memoria/${tipo}]\ncriado: ${criado || memory.hoje()}\natualizado: ${memory.hoje()}\n---\n`;
  const outras = (extras || []).map((s) => `## ${s.titulo}\n${s.linhas.join('\n').trim()}\n`).join('\n');
  return `${fm}# ${nome}\n\n${sec('Resumo', resumo ? [resumo] : [], '_Sem resumo ainda._')}\n${sec('Fatos', fatos, '_Nenhum fato registrado._')}\n${sec('Pendências', pendencias, '_Nada pendente._')}\n${sec('Ligações', ligacoes, '_Sem ligações ainda._')}${outras ? `\n${outras}` : ''}`;
}

const FIXAS = ['resumo', 'fatos', 'pendencias', 'ligacoes'];

// Cria ou atualiza a página de uma entidade, sem duplicar fato+fonte, pendência ou ligação.
function atualizarEntidade({ alvo, ent, fonte, data, ligacoes }) {
  const full = abs(alvo.rel);
  const existe = fs.existsSync(full);
  const pag = existe ? parsePagina(fs.readFileSync(full, 'utf8')) : { fm: {}, secoes: [] };
  const nomePagina = alvo.nome;

  // apelidos: junta sem diferenciar maiúsculas/acentos
  const vistos = new Set([chave(nomePagina)]);
  const aliases = [];
  for (const a of [...lerLista(pag.fm.aliases), ent.nome, ...(ent.aliases || [])]) {
    const t = limpar(a); const k = chave(t);
    if (k && !vistos.has(k)) { vistos.add(k); aliases.push(t); }
  }

  const resumoAtual = linhasSecao(pag, 'Resumo').filter((l) => !/^_.*_$/.test(l.trim())).join('\n').trim();
  const resumo = resumoAtual || limpar(ent.resumo || '');

  const fatos = linhasSecao(pag, 'Fatos').filter((l) => !/^_.*_$/.test(l.trim()));
  const fatoChaves = new Set(fatos.map((l) => { const m = l.match(/^- (?:\d{4}-\d{2}-\d{2}: )?(.*?) — fonte: \[\[(.+?)\]\]/); return m ? `${chave(m[1])}|${m[2]}` : chave(l); }));
  let novosFatos = 0;
  for (const f of ent.fatos || []) {
    const t = limpar(f);
    if (!t || memory.SEGREDO.test(t)) continue;
    const k = `${chave(t)}|${fonte}`;
    if (fatoChaves.has(k)) continue;
    fatoChaves.add(k); fatos.push(`- ${data}: ${t} — fonte: [[${fonte}]]`); novosFatos++;
  }

  const pends = linhasSecao(pag, 'Pendências').filter((l) => !/^_.*_$/.test(l.trim()));
  const pendChaves = new Set(pends.map((l) => chave(l.replace(/^- \[.\]\s*/, '').split(' — fonte:')[0].replace(/\s*\(prazo:[^)]*\)/, ''))));
  for (const p of ent.pendencias || []) {
    const quem = limpar(p.quem || ''); const oque = limpar(p.oque || '');
    if (!oque) continue;
    const txt = quem ? `${quem}: ${oque}` : oque;
    const k = chave(txt);
    if (pendChaves.has(k)) continue;
    pendChaves.add(k); pends.push(`- [ ] ${txt}${p.prazo ? ` (prazo: ${limpar(p.prazo)})` : ''} — fonte: [[${fonte}]]`);
  }

  const ligs = linhasSecao(pag, 'Ligações').filter((l) => !/^_.*_$/.test(l.trim()));
  const ligAlvos = new Set(ligs.map((l) => { const m = l.match(/\[\[([^\]|]+)/); return m ? m[1] : l; }));
  for (const l of ligacoes) if (!ligAlvos.has(l.alvo)) { ligAlvos.add(l.alvo); ligs.push(`- [[${l.alvo}|${l.nome}]]`); }

  const extras = pag.secoes.filter((s) => s.titulo && !FIXAS.includes(chave(s.titulo).replace(/ /g, '')));
  const texto = montarPagina({ tipo: pag.fm.tipo || ent.tipo, nome: nomePagina, aliases, resumo, fatos, pendencias: pends, ligacoes: ligs, extras, criado: pag.fm.criado });
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, texto, 'utf8');
  return { criada: !existe, novosFatos };
}

// ---------- pendências por pessoa ----------
function pendenciasReg() { return store.readJson('memoria-pendencias.json', []); }
function arquivoPendencias() { return `${base()}/Pendências.md`; }

function lerMarcadas() {
  const marcadas = new Set();
  try {
    let quem = '';
    for (const l of fs.readFileSync(abs(arquivoPendencias()), 'utf8').split(/\r?\n/)) {
      const h = l.match(/^##\s+(.+)$/);
      if (h) { quem = h[1].trim(); continue; }
      const m = l.match(/^- \[([ xX])\]\s*(.*)$/);
      if (m && m[1].toLowerCase() === 'x') marcadas.add(`${chave(quem)}|${chave(m[2].split(' — fonte:')[0].replace(/\s*\(prazo:[^)]*\)/, ''))}`);
    }
  } catch {}
  return marcadas;
}

function escreverPendencias() {
  const reg = pendenciasReg();
  const marcadas = lerMarcadas();
  for (const p of reg) if (!p.feito && marcadas.has(`${chave(p.quem)}|${chave(p.oque)}`)) { p.feito = true; p.feitoEm = agoraISO(); }
  store.writeJson('memoria-pendencias.json', reg);
  const grupos = new Map();
  for (const p of reg) { const k = p.quem || 'Sem responsável'; if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(p); }
  const ordem = [...grupos.entries()].sort((a, b) => b[1].filter((x) => !x.feito).length - a[1].filter((x) => !x.feito).length || a[0].localeCompare(b[0], 'pt-BR'));
  const blocos = ordem.map(([quem, l]) => {
    l.sort((a, b) => Number(a.feito) - Number(b.feito) || String(a.prazo || '9999').localeCompare(String(b.prazo || '9999')));
    return `## ${quem}\n${l.map((p) => `- [${p.feito ? 'x' : ' '}] ${p.oque}${p.prazo ? ` (prazo: ${p.prazo})` : ''} — fonte: [[${p.fonte}]]${p.entidade ? ` · [[${relSemMd(p.entidade)}|página]]` : ''}`).join('\n')}\n`;
  });
  const abertas = reg.filter((p) => !p.feito).length;
  const texto = `---\ntags: [categoria/agentudo, memoria/pendencias]\natualizado: ${memory.hoje()}\n---\n# Pendências\n\nO que está pendente com quem. Atualizado pelo Agentudo sempre que a memória é organizada; marque [x] aqui quando resolver.\n\n${abertas} em aberto.\n\n${blocos.join('\n') || '_Nada pendente._\n'}`;
  fs.writeFileSync(abs(arquivoPendencias()), texto, 'utf8');
  return abertas;
}

function registrarPendencias(lista) {
  const reg = pendenciasReg();
  const chaves = new Set(reg.map((p) => `${chave(p.quem)}|${chave(p.oque)}`));
  let novas = 0;
  for (const p of lista) {
    const k = `${chave(p.quem)}|${chave(p.oque)}`;
    if (!p.oque || chaves.has(k)) continue;
    chaves.add(k); reg.push({ ...p, criadoEm: agoraISO(), feito: false }); novas++;
  }
  store.writeJson('memoria-pendencias.json', reg);
  return novas;
}

function escreverIndice() {
  const { lista } = mapaEntidades();
  const partes = Object.entries(TIPOS_PASTA).map(([tipo]) => {
    const l = lista.filter((e) => e.tipo === tipo).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
    return `## ${ROTULO_TIPO[tipo]} (${l.length})\n${l.length ? l.map((e) => `- [[${relSemMd(e.rel)}|${e.nome}]]`).join('\n') : '_Nenhuma página ainda._'}\n`;
  });
  const texto = `---\ntags: [categoria/agentudo, memoria/indice]\natualizado: ${memory.hoje()}\n---\n# Índice da memória\n\nPáginas organizadas pelo Agentudo a partir da caixa de entrada. Veja também [[${relSemMd(arquivoPendencias())}|Pendências]].\n\n${partes.join('\n')}`;
  fs.writeFileSync(abs(`${base()}/Índice da memória.md`), texto, 'utf8');
}

// ---------- organizador ----------
function montarPrompt(item, texto, nomesExistentes) {
  const cfg = memory.configMemoria();
  const s = store.getSettings();
  const priv = cfg.ocultarDadosPessoais
    ? `\n- PRIVACIDADE: substitua nomes de pessoas físicas de terceiros pelas iniciais (ex.: "Maria Silva" vira "M. S."), inclusive no campo "nome", "aliases", "quem" e nos fatos. Não abrevie nomes de empresas e clientes, o nome do próprio usuário${s.nome ? ` (${s.nome})` : ''} nem estes nomes: ${cfg.excecoes.join(', ') || '(nenhum)'}. Não copie e-mails, telefones nem CPF/CNPJ.`
    : '';
  return `Organize o material abaixo para a memória (segundo cérebro) do usuário. Devolva SOMENTE um JSON válido, sem nenhum texto fora dele, exatamente neste formato:
{"resumo":"2 a 4 frases sobre o material","entidades":[{"tipo":"pessoa|projeto|cliente|assunto","nome":"nome mais completo","aliases":["outros nomes ou apelidos usados"],"resumo":"uma frase sobre quem ou o que é","fatos":["fato curto e verificável"],"pendencias":[{"quem":"responsável","oque":"o que precisa ser feito","prazo":"AAAA-MM-DD ou vazio"}]}],"decisoes":["decisão tomada, com o porquê se houver"],"previsoes":["previsão ou aposta feita, com prazo se houver"]}

Regras:
- Em português do Brasil. Use só o que está no material; não invente nem deduza além do que está escrito.
- pessoa = indivíduo; cliente = empresa ou cliente; projeto = iniciativa com objetivo; assunto = tema recorrente. Ignore entidades irrelevantes.
- Fatos curtos (uma linha cada), datados no texto quando o material trouxer a data. Nada de opinião.
- Pendências: quem deve fazer o quê. Se for o próprio usuário, use "Eu". Coloque a pendência na entidade a que ela se refere.
- Se a entidade já tem página, use exatamente o mesmo nome. Páginas existentes: ${nomesExistentes.slice(0, 300).join('; ') || '(nenhuma)'}.
- Listas vazias quando não houver nada.${priv}

Título: ${item.titulo || path.basename(item.caminho)}
Tipo: ${item.tipo}
Recebido em: ${String(item.recebidoEm).slice(0, 10)}

Material:
"""
${texto}
"""`;
}

let organizando = null;

async function organizar(opcoes = {}) {
  if (organizando) return organizando;
  organizando = organizarAgora(opcoes).finally(() => { organizando = null; });
  return organizando;
}

async function organizarAgora({ limite = 20, onProgresso = () => {}, completar } = {}) {
  exigirEscrita();
  completar = completar || ((o) => require('./llm').completar(o));
  const pend = registro().filter((it) => !it.processado && (it.tentativas || 0) < 3).reverse().slice(0, limite);
  const res = { processados: 0, paginasCriadas: 0, paginasAtualizadas: 0, pendencias: 0, erros: [], decisoes: 0 };
  const criadas = new Set(); const atualizadas = new Set();
  const data = memory.hoje();
  for (let i = 0; i < pend.length; i++) {
    const item = pend[i];
    onProgresso({ atual: i + 1, total: pend.length, titulo: item.titulo });
    try {
      const texto = await extrairTexto(item, completar);
      const { mapa, lista } = mapaEntidades();
      const dados = extrairJson(await completar({ prompt: montarPrompt(item, texto, lista.map((e) => e.nome)), system: 'Você extrai fatos estruturados para uma base de conhecimento pessoal. Responda apenas com JSON válido.' }));
      const fonte = /\.md$/i.test(item.caminho) ? relSemMd(item.caminho) : item.caminho;
      const ents = (Array.isArray(dados.entidades) ? dados.entidades : []).filter((e) => e && e.nome && TIPOS_PASTA[String(e.tipo || '').toLowerCase()]);
      // resolve a página de cada entidade (existente por nome/apelido, ou nova)
      const alvos = ents.map((e) => {
        e.tipo = String(e.tipo).toLowerCase();
        e.nome = limpar(e.nome);
        for (const n of [e.nome, ...(e.aliases || [])]) { const ach = mapa.get(chave(limpar(n))); if (ach) return ach; }
        const nome = nomeArquivoSeguro(e.nome);
        const novo = { rel: `${base()}/${TIPOS_PASTA[e.tipo]}/${nome}.md`, tipo: e.tipo, nome, aliases: [] };
        for (const n of [e.nome, ...(e.aliases || [])]) mapa.set(chave(limpar(n)), novo);
        return novo;
      });
      const pendNovas = [];
      ents.forEach((e, k) => {
        const alvo = alvos[k];
        const ligacoes = alvos.filter((o) => o.rel !== alvo.rel).map((o) => ({ alvo: relSemMd(o.rel), nome: o.nome }));
        const r = atualizarEntidade({ alvo, ent: e, fonte, data, ligacoes });
        if (r.criada && !atualizadas.has(alvo.rel)) criadas.add(alvo.rel); else if (!criadas.has(alvo.rel)) atualizadas.add(alvo.rel);
        for (const p of e.pendencias || []) if (p && p.oque) pendNovas.push({ quem: limpar(p.quem || '') || 'Sem responsável', oque: limpar(p.oque), prazo: limpar(p.prazo || ''), fonte, entidade: alvo.rel });
      });
      res.pendencias += registrarPendencias(pendNovas);
      // decisões e previsões citadas no material vão para o registro de decisões
      try {
        const dec = require('./decisoes');
        for (const d of Array.isArray(dados.decisoes) ? dados.decisoes : []) { const t = limpar(typeof d === 'string' ? d : d?.decisao || d?.texto); if (t && dec.registrar({ tipo: 'decisao', decisao: t, contexto: `Extraída de [[${fonte}]]`, origem: 'organizador', evitarDuplicada: true }).novo !== false) res.decisoes++; }
        for (const p of Array.isArray(dados.previsoes) ? dados.previsoes : []) { const t = limpar(typeof p === 'string' ? p : p?.previsao || p?.texto); if (t && dec.registrar({ tipo: 'previsao', previsao: t, contexto: `Extraída de [[${fonte}]]`, origem: 'organizador', evitarDuplicada: true }).novo !== false) res.decisoes++; }
      } catch {}
      atualizarItem(item.id, { processado: true, processadoEm: agoraISO(), erro: null, resumo: limpar(dados.resumo || ''), entidades: alvos.map((a) => a.nome) });
      res.processados++;
    } catch (e) {
      atualizarItem(item.id, { erro: e.message, tentativas: (item.tentativas || 0) + 1 });
      res.erros.push({ item: item.titulo || item.caminho, erro: e.message });
    }
  }
  if (pend.length) {
    try { escreverPendencias(); } catch (e) { res.erros.push({ item: 'Pendências.md', erro: e.message }); }
    try { escreverIndice(); } catch (e) { res.erros.push({ item: 'Índice da memória.md', erro: e.message }); }
  }
  res.paginasCriadas = criadas.size;
  res.paginasAtualizadas = atualizadas.size;
  res.restantes = registro().filter((it) => !it.processado && (it.tentativas || 0) < 3).length;
  memory.invalidar();
  return res;
}

// ---------- coleta automática ----------
function separarReunioes(texto) {
  const t = String(texto || '').trim();
  if (!t || /não ofereceu/i.test(t)) return [];
  try {
    const j = JSON.parse(t);
    const arr = Array.isArray(j) ? j : j.meetings || j.items || j.results || j.data || [];
    if (Array.isArray(arr) && arr.length) return arr.filter((m) => m && (m.id || m.meeting_id)).map((m) => ({ id: String(m.id || m.meeting_id), titulo: m.title || m.titulo || m.name || 'Reunião', data: m.date || m.meeting_at || m.created_at || '', texto: JSON.stringify(m, null, 2) }));
  } catch {}
  const out = [];
  const re = /<meeting\b([^>]*)>([\s\S]*?)<\/meeting>/gi;
  let m;
  while ((m = re.exec(t))) {
    const at = (n) => (m[1].match(new RegExp(`${n}="([^"]*)"`, 'i')) || [])[1];
    const id = at('id') || at('meeting_id');
    if (id) out.push({ id, titulo: at('title') || (m[2].match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || 'Reunião', data: at('date') || at('meeting_at') || '', texto: m[0] });
  }
  if (out.length) return out;
  return [{ id: `hash:${crypto.createHash('sha1').update(t).digest('hex')}`, titulo: 'Reuniões recentes', data: '', texto: t }];
}

async function coletarNovidades() {
  exigirEscrita();
  const cfg = memory.configMemoria();
  const vistos = { granola: [], emails: [], ...store.readJson('memoria-coleta.json', {}) };
  const out = { reunioes: 0, conversas: 0, emails: 0, avisos: [] };

  // reuniões do Granola
  try {
    const gm = require('./integrations/granola-mcp');
    if (gm.conectado()) {
      const r = await gm.reunioesRecentes({ dias: 2 });
      for (const reu of separarReunioes(r.texto)) {
        if (vistos.granola.includes(reu.id)) continue;
        let corpo = reu.texto;
        if (!reu.id.startsWith('hash:') && (r.ferramentas || []).includes('get_meetings')) {
          try { corpo = await gm.chamar('get_meetings', { meeting_ids: [reu.id] }); } catch {}
        }
        escreverEntrada({ nome: `Reunião - ${reu.titulo}`, titulo: reu.titulo, conteudo: `---\nrecebido: ${agoraISO()}\norigem: granola\nreuniao: ${reu.id}\n---\n# Reunião: ${reu.titulo}\n\n${reu.data ? `Data: ${reu.data}\n\n` : ''}${String(corpo).slice(0, 60_000)}\n`, tipo: 'texto', origem: 'granola', ref: reu.id });
        vistos.granola.push(reu.id); out.reunioes++;
      }
    }
  } catch (e) { out.avisos.push(`Granola: ${e.message}`); }

  // conversas marcadas para a memória
  try {
    const conversas = store.readJson('conversas.json', []);
    const alvo = conversas.filter((c) => c.paraMemoria && !c.memoriaColetada && !c.emAndamento);
    const feitas = [];
    for (const c of alvo) {
      const msgs = (c.mensagens || []).filter((m) => m.content && !m.erro).map((m) => `**${m.role === 'user' ? 'Você' : 'Agentudo'}**${m.em ? ` (${String(m.em).slice(0, 16).replace('T', ' ')})` : ''}:\n${String(m.content).trim()}`);
      if (!msgs.length) { feitas.push(c.id); continue; }
      escreverEntrada({ nome: `Conversa - ${c.titulo || 'sem título'}`, titulo: c.titulo || 'Conversa', conteudo: `---\nrecebido: ${agoraISO()}\norigem: conversa\nconversa: ${c.id}\n---\n# Conversa: ${c.titulo || 'sem título'}\n\nIniciada em: ${String(c.criadoEm || '').slice(0, 10)}\n\n${msgs.join('\n\n')}\n`, tipo: 'texto', origem: 'conversa', ref: c.id });
      feitas.push(c.id); out.conversas++;
    }
    if (feitas.length) {
      const atual = store.readJson('conversas.json', []);
      for (const c of atual) if (feitas.includes(c.id)) { c.memoriaColetada = true; c.memoriaColetadaEm = agoraISO(); }
      store.writeJson('conversas.json', atual);
    }
  } catch (e) { out.avisos.push(`Conversas: ${e.message}`); }

  // e-mails importantes (só com a opção ligada)
  if (cfg.coletarEmails) {
    const fontes = [];
    try { const g = require('./integrations/google'); if (g.connected()) fontes.push(['Gmail', () => g.listEmails({ consulta: 'is:important newer_than:1d', max: 10 })]); } catch {}
    try { const ms = require('./integrations/microsoft'); if (ms.connected()) fontes.push(['Outlook', () => ms.listEmails({})]); } catch {}
    for (const [nome, fn] of fontes) {
      try {
        for (const m of await fn()) {
          const id = `${nome}:${m.id}`;
          if (!m.id || vistos.emails.includes(id)) continue;
          escreverEntrada({ nome: `E-mail - ${m.assunto || 'sem assunto'}`, titulo: m.assunto || 'E-mail', conteudo: `---\nrecebido: ${agoraISO()}\norigem: ${nome}\n---\n# E-mail: ${m.assunto || 'sem assunto'}\n\nDe: ${m.de || ''}\nData: ${m.data || ''}\n\n${m.resumo || ''}\n`, tipo: 'email', origem: nome.toLowerCase(), ref: id });
          vistos.emails.push(id); out.emails++;
        }
      } catch (e) { out.avisos.push(`${nome}: ${e.message}`); }
    }
  }

  store.writeJson('memoria-coleta.json', { granola: vistos.granola.slice(-1000), emails: vistos.emails.slice(-2000) });
  memory.invalidar();
  return out;
}

function marcarConversa(id, valor = true) {
  const l = store.readJson('conversas.json', []);
  const c = l.find((x) => x.id === id);
  if (!c) throw new Error('Conversa não encontrada.');
  c.paraMemoria = Boolean(valor);
  if (valor) c.memoriaColetada = false;
  store.writeJson('conversas.json', l);
  return { ok: true, paraMemoria: c.paraMemoria };
}

async function rotinaDiaria({ forcar = false } = {}) {
  if (!forcar && memory.configMemoria().autoOrganizar === false) return 'Organização automática da memória está desligada.';
  if (!memory.vaultOk()) return 'Memória não organizada: pasta de memória não encontrada.';
  const partes = [];
  try {
    const c = await coletarNovidades();
    const n = c.reunioes + c.conversas + c.emails;
    partes.push(n ? `Entraram ${n} novidade(s) na caixa de entrada (${c.reunioes} reunião(ões), ${c.conversas} conversa(s), ${c.emails} e-mail(s)).` : 'Nenhuma novidade nova para a caixa de entrada.');
    if (c.avisos.length) partes.push(`Avisos: ${c.avisos.join('; ')}.`);
  } catch (e) { partes.push(`Coleta falhou: ${e.message}.`); }
  try {
    const r = await organizar();
    partes.push(r.processados
      ? `Organizei ${r.processados} item(ns): ${r.paginasCriadas} página(s) nova(s), ${r.paginasAtualizadas} atualizada(s), ${r.pendencias} pendência(s) nova(s).`
      : 'Nada novo para organizar.');
    if (r.erros.length) partes.push(`${r.erros.length} item(ns) com erro.`);
  } catch (e) { partes.push(`Organização falhou: ${e.message}.`); }
  return partes.join(' ');
}

// ---------- respostas salvas ----------
function fonteParaLink(f) {
  const s = String(f || '').trim();
  if (!s) return null;
  if (/^\[\[.*\]\]$/.test(s)) return s;
  const m = s.match(/^mem[oó]ria\s*:\s*(.+)$/i);
  if (m) return `[[${relSemMd(m[1].trim())}]]`;
  return s;
}

function salvarResposta({ pergunta, resposta, fontes = [], titulo } = {}) {
  exigirEscrita();
  if (!resposta || !String(resposta).trim()) throw new Error('Resposta vazia.');
  const tudo = `${pergunta || ''}\n${resposta}`;
  if (memory.SEGREDO.test(tudo)) throw new Error('A resposta parece conter uma chave ou token. Por segurança, não foi salva.');
  const tit = String(titulo || pergunta || 'Resposta').split('\n')[0].slice(0, 90).trim();
  const dirRel = `${base()}/Respostas`;
  fs.mkdirSync(abs(dirRel), { recursive: true });
  const nome = nomeLivre(abs(dirRel), `${memory.hoje()}-${memory.slug(tit)}.md`);
  const rel = `${dirRel}/${nome}`;
  const lf = (Array.isArray(fontes) ? fontes : [fontes]).map(fonteParaLink).filter(Boolean);
  const md = `---\ntipo: resposta\ntags: [categoria/agentudo, memoria/resposta]\ncriado: ${agoraISO()}\n---\n# ${tit}\n\n## Pergunta\n${memory.mascararSeAtivo(String(pergunta || '_Sem pergunta registrada._').trim())}\n\n## Resposta\n${memory.mascararSeAtivo(String(resposta).trim())}\n\n## Fontes\n${lf.length ? lf.map((f) => `- ${f}`).join('\n') : '_Sem fontes citadas._'}\n`;
  fs.writeFileSync(abs(rel), md, 'utf8');
  memory.invalidar();
  return { caminho: rel };
}

// ---------- painel ----------
function painel() {
  const ok = memory.vaultOk();
  const idx = memory.buildIndex();
  const pasta = base();
  const agora = Date.now();
  const SEMANA = 7 * 864e5;
  const docs = idx.docs;

  const porTipo = {};
  for (const [tipo, p] of Object.entries(TIPOS_PASTA)) porTipo[tipo] = docs.filter((d) => d.rel.startsWith(`${pasta}/${p}/`)).length;
  const ehEntidade = (d) => Object.values(TIPOS_PASTA).some((p) => d.rel.startsWith(`${pasta}/${p}/`));

  let wikiLinks = 0;
  const porRel = new Map(); const porNome = new Map();
  for (const d of docs) {
    wikiLinks += (d.links || []).length;
    const semExt = relSemMd(d.rel).toLowerCase();
    porRel.set(semExt, d);
    const nome = path.posix.basename(semExt);
    if (!porNome.has(nome)) porNome.set(nome, d);
  }
  const contagem = new Map();
  for (const d of docs) {
    for (const alvo of new Set(d.links || [])) {
      const a = relSemMd(alvo.replace(/\\/g, '/')).toLowerCase();
      const doc = porRel.get(a) || porNome.get(path.posix.basename(a));
      if (doc && doc !== d) contagem.set(doc, (contagem.get(doc) || 0) + 1);
    }
  }
  const maisLigadas = [...contagem.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([d, n]) => ({ titulo: d.title, caminho: d.rel, links: n }));

  const semanas = [];
  for (let i = 11; i >= 0; i--) semanas.push({ inicio: new Date(agora - (i + 1) * SEMANA + 864e5).toISOString().slice(0, 10), criadas: 0, modificadas: 0 });
  for (const d of docs) {
    const bc = Math.floor((agora - (d.criado || d.mtime)) / SEMANA);
    const bm = Math.floor((agora - d.mtime) / SEMANA);
    if (bc >= 0 && bc < 12) semanas[11 - bc].criadas++;
    if (bm >= 0 && bm < 12) semanas[11 - bm].modificadas++;
  }

  const entrada = registro();
  const entradaSemana = entrada.filter((it) => agora - Date.parse(it.recebidoEm) < SEMANA);
  let abertas = [];
  try { abertas = require('./decisoes').listar({ status: 'aberta' }); } catch {}
  const hoje = memory.hoje();

  return {
    disponivel: ok,
    totalNotas: docs.length,
    paginasPorTipo: porTipo,
    totalPaginas: Object.values(porTipo).reduce((a, b) => a + b, 0),
    wikiLinks,
    semanas,
    entrada: {
      semana: entradaSemana.length,
      pendentes: entrada.filter((it) => !it.processado).length,
      comErro: entrada.filter((it) => !it.processado && it.erro).length,
      total: entrada.length,
      recentes: entradaSemana.slice(0, 12).map((it) => ({ id: it.id, titulo: it.titulo, tipo: it.tipo, caminho: it.caminho, recebidoEm: it.recebidoEm, processado: it.processado })),
    },
    paginasAtualizadasSemana: docs.filter((d) => ehEntidade(d) && agora - d.mtime < SEMANA).length,
    maisLigadas,
    respostasSalvas: docs.filter((d) => d.rel.startsWith(`${pasta}/Respostas/`)).length,
    decisoesAbertas: abertas.filter((d) => d.tipo === 'decisao').length,
    previsoesAbertas: abertas.filter((d) => d.tipo === 'previsao').length,
    vencidas: abertas.filter((d) => (d.revisarEm || d.conferirEm || '9999') <= hoje).length,
    pendenciasAbertas: pendenciasReg().filter((p) => !p.feito).length,
    indiceEm: new Date(idx.at).toISOString(),
  };
}

// ---------- interface e ferramentas ----------
const api = {
  'entrada.jogar': (o) => jogar(o || {}),
  'entrada.listar': () => listar(),
  'entrada.escolherEJogar': () => escolherEJogar(),
  'entrada.tentarDeNovo': (id) => atualizarItem(id, { erro: null, tentativas: 0 }),
  'memoria.organizar': () => organizar(),
  'memoria.coletar': () => coletarNovidades(),
  'memoria.marcarConversa': (id, valor = true) => marcarConversa(id, valor),
  'memoria.salvarResposta': (o) => salvarResposta(o || {}),
  'memoria.config.get': () => memory.configMemoria(),
  'memoria.config.set': (patch) => memory.salvarConfigMemoria(patch || {}),
  'memoria.painel': () => painel(),
};

const ferramentas = [
  {
    name: 'jogar_na_memoria',
    description: 'Joga material bruto na caixa de entrada da memória (arquivos do computador, um texto ou um link). O original é guardado sem alterações e depois o organizador extrai pessoas, projetos, clientes, assuntos, fatos e pendências. Use quando o usuário pedir para guardar, lembrar ou "jogar na memória" algum material.',
    parameters: { type: 'object', properties: { texto: { type: 'string', description: 'texto a guardar' }, link: { type: 'string', description: 'endereço de uma página para guardar' }, arquivos: { type: 'array', items: { type: 'string' }, description: 'caminhos completos de arquivos' }, titulo: { type: 'string', description: 'título opcional' } } },
    executar: async (a) => { const r = await jogar(a); return { guardados: r.itens.map((i) => ({ caminho: i.caminho, tipo: i.tipo })), erros: r.erros, dica: 'Use organizar_memoria para transformar em páginas organizadas.' }; },
  },
  {
    name: 'organizar_memoria',
    description: 'Organiza a caixa de entrada da memória: lê o material ainda não processado e cria ou atualiza as páginas de pessoas, projetos, clientes e assuntos (fatos com data e fonte, pendências e ligações), além de Pendências.md e do Índice da memória. Também pode buscar novidades antes (reuniões do Granola, conversas marcadas e e-mails importantes).',
    parameters: { type: 'object', properties: { limite: { type: 'number', description: 'máximo de itens nesta rodada (padrão 20)' }, coletarAntes: { type: 'boolean', description: 'buscar novidades antes de organizar' } } },
    executar: async (a) => { const coleta = a.coletarAntes ? await coletarNovidades() : undefined; const r = await organizar({ limite: a.limite || 20 }); return coleta ? { coleta, ...r } : r; },
  },
  {
    name: 'salvar_resposta',
    description: 'Salva uma resposta importante e reutilizável na memória (pasta Respostas), com a pergunta, a resposta e as fontes. Use para respostas que valem a pena consultar de novo: análises, decisões explicadas, sínteses de várias notas. Fontes no formato "memória: caminho/da/nota.md" viram links para as notas.',
    parameters: { type: 'object', properties: { pergunta: { type: 'string' }, resposta: { type: 'string' }, fontes: { type: 'array', items: { type: 'string' }, description: 'ex.: "memória: Agentudo/Pessoas/Ana.md" ou um link' }, titulo: { type: 'string' } }, required: ['resposta'] },
    executar: async (a) => salvarResposta(a),
  },
];

module.exports = {
  api, ferramentas,
  jogar, listar, escolherEJogar, organizar, coletarNovidades, rotinaDiaria, marcarConversa, salvarResposta, painel,
  mascarar, extrairJson, separarReunioes, htmlParaTexto, parsePagina,
};
