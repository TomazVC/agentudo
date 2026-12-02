// Publicação nas redes (Instagram, LinkedIn, YouTube) com vários perfis por rede e agendamento local.
// Perfis em perfis.json; tokens de cada perfil no cofre (segredo "perfil:<id>").
// Agendamentos e histórico em publicacoes-agendadas.json (o agendador chama verificarAgendados a cada minuto).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const store = require('./store');

const GRAPH = 'https://graph.facebook.com/v21.0';
const LI = 'https://api.linkedin.com/rest';
const LI_VERSAO_PADRAO = '202511';
const GOOGLE_AUTH = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN = 'https://oauth2.googleapis.com/token';
const YT = 'https://www.googleapis.com/youtube/v3';
const YT_UPLOAD = 'https://www.googleapis.com/upload/youtube/v3';
const YT_SCOPES = [
  'https://www.googleapis.com/auth/youtube.upload',
  'https://www.googleapis.com/auth/youtube',
  'https://www.googleapis.com/auth/youtube.readonly',
];

const REDES = { instagram: 'Instagram', linkedin: 'LinkedIn', youtube: 'YouTube' };
const ARQ_PERFIS = 'perfis.json';
const ARQ_FILA = 'publicacoes-agendadas.json';
const ATRASO_MAXIMO = 12 * 3600_000; // agendamento atrasado mais que isso (app fechado) não é publicado sozinho
const LI_DURACOES = ['ONE_DAY', 'THREE_DAYS', 'SEVEN_DAYS', 'FOURTEEN_DAYS'];
const YT_PRIVACIDADES = ['public', 'unlisted', 'private'];

let esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const emAndamento = new Set();
let filaRodando = false;

// ---------- utilidades ----------
function novoId(prefixo) { return `${prefixo}-${Date.now().toString(36)}${crypto.randomBytes(3).toString('hex')}`; }
function agoraISO() { return new Date().toISOString(); }
function ehVideo(s) { return /\.(mp4|mov|m4v|webm|avi|mkv)(\?|#|$)/i.test(String(s || '')); }
function nomeArquivo(c) { return path.basename(String(c || '')); }
function limpar(obj) {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && !v.length)));
}
function contarHashtags(t) { return (String(t || '').match(/(^|\s)#[\p{L}\p{N}_]+/gu) || []).length; }
function lista(v) { return (Array.isArray(v) ? v : String(v ?? '').split(/[,\n]/)).map((x) => String(x).trim()).filter(Boolean); }
function fmtQuando(iso) { try { return new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }); } catch { return iso; } }

function checkPermissao() {
  if (!store.getSettings().permissoes.publicarRedes) throw new Error('Publicação desativada em Configurações > Permissões.');
}

async function getJson(url, opts) {
  const r = await fetch(url, opts);
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(j.error?.error_user_msg || j.error?.message || j.message || `HTTP ${r.status}`);
  return j;
}

function exigirArquivo(c, rotulo = 'Arquivo') {
  if (!c) throw new Error(`${rotulo}: escolha um arquivo.`);
  if (!fs.existsSync(c)) throw new Error(`${rotulo} não encontrado: ${c}`);
  return fs.statSync(c).size;
}

function lerTrecho(fd, inicio, tamanho) {
  const buf = Buffer.alloc(tamanho);
  let lido = 0;
  while (lido < tamanho) {
    const n = fs.readSync(fd, buf, lido, tamanho - lido, inicio + lido);
    if (!n) break;
    lido += n;
  }
  return lido === tamanho ? buf : buf.subarray(0, lido);
}

// ---------- perfis ----------
function lerPerfis() {
  let d = store.readJson(ARQ_PERFIS, { migrado: false, perfis: [] });
  if (Array.isArray(d)) d = { migrado: true, perfis: d };
  if (!Array.isArray(d.perfis)) d.perfis = [];
  if (!d.migrado) d = migrar(d);
  return d;
}

// Converte a configuração antiga (uma conta por rede) em perfis, uma única vez.
function migrar(d) {
  const s = store.getSettings();
  const agora = agoraISO();
  const add = (p, segredo) => {
    const id = novoId(p.rede);
    d.perfis.push({ id, ...p, migrado: true, criadoEm: agora });
    store.setSecret(`perfil:${id}`, segredo);
  };
  const meta = store.getSecret('metaToken');
  if (meta && s.meta?.igUserId) add({ rede: 'instagram', nome: 'Instagram', igUserId: String(s.meta.igUserId) }, { token: meta });
  const li = store.getSecret('linkedinToken');
  if (li && s.linkedin?.orgUrn) add({ rede: 'linkedin', nome: 'LinkedIn (empresa)', autorUrn: s.linkedin.orgUrn }, { token: li });
  if (li && s.linkedin?.personUrn) add({ rede: 'linkedin', nome: 'LinkedIn (pessoal)', autorUrn: s.linkedin.personUrn }, { token: li });
  d.migrado = true;
  store.writeJson(ARQ_PERFIS, d);
  return d;
}

function publico(p) { return { ...p, conectado: store.hasSecret(`perfil:${p.id}`) }; }

function perfis(rede) {
  const l = lerPerfis().perfis;
  return (rede ? l.filter((p) => p.rede === rede) : l).map(publico);
}

function acharPerfil(id) {
  const p = lerPerfis().perfis.find((x) => x.id === id);
  if (!p) throw new Error('Perfil não encontrado.');
  return p;
}

function atualizarPerfil(id, campos) {
  const d = lerPerfis();
  const p = d.perfis.find((x) => x.id === id);
  if (!p) return null;
  Object.assign(p, campos, { atualizadoEm: agoraISO() });
  store.writeJson(ARQ_PERFIS, d);
  return p;
}

function salvarPerfil(dados = {}) {
  const d = lerPerfis();
  let atual = dados.id ? d.perfis.find((x) => x.id === dados.id) : null;
  if (dados.id && !atual) throw new Error('Perfil não encontrado.');
  const rede = atual ? atual.rede : String(dados.rede || '').toLowerCase();
  if (!REDES[rede]) throw new Error('Rede inválida (use Instagram, LinkedIn ou YouTube).');
  const nome = String(dados.nome || '').trim();
  if (!nome) throw new Error(`Dê um nome ao perfil (ex.: ${REDES[rede]} da marca).`);
  const campos = { nome };
  if (rede === 'instagram') {
    const ig = String(dados.igUserId || '').trim();
    if (!/^\d{5,}$/.test(ig)) throw new Error('Informe o ID numérico da conta profissional do Instagram.');
    campos.igUserId = ig;
    if (atual && atual.igUserId !== ig) campos.usuario = '';
  }
  if (rede === 'linkedin') {
    const urn = String(dados.autorUrn || '').trim();
    if (!/^urn:li:(person|organization):[\w-]+$/.test(urn)) throw new Error('URN do autor inválido. Use urn:li:person:... ou urn:li:organization:...');
    campos.autorUrn = urn;
  }
  if (atual) Object.assign(atual, campos, { atualizadoEm: agoraISO() });
  else { atual = { id: novoId(rede), rede, ...campos, criadoEm: agoraISO() }; d.perfis.push(atual); }
  const token = String(dados.token || '').trim();
  if (token && rede !== 'youtube') store.setSecret(`perfil:${atual.id}`, { token });
  store.writeJson(ARQ_PERFIS, d);
  return publico(atual);
}

function removerPerfil(id) {
  const d = lerPerfis();
  const antes = d.perfis.length;
  d.perfis = d.perfis.filter((p) => p.id !== id);
  if (d.perfis.length === antes) throw new Error('Perfil não encontrado.');
  store.writeJson(ARQ_PERFIS, d);
  store.setSecret(`perfil:${id}`, null);
  return { ok: true };
}

function tokenSimples(p) {
  const s = store.getSecret(`perfil:${p.id}`, true);
  if (!s?.token) throw new Error(`${p.nome}: token não configurado. Edite o perfil e cole o token.`);
  return s.token;
}

// ---------- Google / YouTube ----------
function googleCfg() {
  const clientId = store.getSettings().google?.clientId;
  const clientSecret = store.getSecret('googleClientSecret');
  if (!clientId) throw new Error('Google: informe o Client ID em Conexões > Google (as mesmas credenciais servem para os canais do YouTube).');
  return { clientId, clientSecret };
}

async function tokenYoutube(p) {
  let t = store.getSecret(`perfil:${p.id}`, true);
  if (!t?.access_token) throw new Error(`${p.nome}: clique em "Entrar com Google" neste perfil.`);
  if (Date.now() > (t.obtido_em || 0) + ((t.expires_in || 3600) - 120) * 1000) {
    if (!t.refresh_token) throw new Error(`${p.nome}: acesso expirou; entre com Google de novo.`);
    const { clientId, clientSecret } = googleCfg();
    t = await require('./integrations/oauth').refresh({ tokenUrl: GOOGLE_TOKEN, clientId, clientSecret, refreshToken: t.refresh_token });
    store.setSecret(`perfil:${p.id}`, t);
  }
  return t.access_token;
}

async function ytApi(p, url, opts = {}) {
  const r = await fetch(url, { ...opts, headers: { Authorization: `Bearer ${await tokenYoutube(p)}`, ...(typeof opts.body === 'string' ? { 'Content-Type': 'application/json' } : {}), ...(opts.headers || {}) } });
  const text = await r.text();
  let j = {};
  try { j = text ? JSON.parse(text) : {}; } catch { j = { raw: text }; }
  if (!r.ok) throw new Error(`YouTube: ${j.error?.message || r.status}`);
  return j;
}

async function canalYoutube(p) {
  const j = await ytApi(p, `${YT}/channels?part=snippet&mine=true`);
  const c = j.items?.[0];
  if (!c) throw new Error('Esta conta Google não tem canal do YouTube.');
  return { canalId: c.id, canalTitulo: c.snippet?.title || c.id };
}

async function conectarYoutube(id) {
  const p = acharPerfil(id);
  if (p.rede !== 'youtube') throw new Error('Este perfil não é do YouTube.');
  const { clientId, clientSecret } = googleCfg();
  const tok = await require('./integrations/oauth').authorize({
    authUrl: GOOGLE_AUTH, tokenUrl: GOOGLE_TOKEN, clientId, clientSecret, scopes: YT_SCOPES,
    extraAuth: { access_type: 'offline', prompt: 'consent select_account' },
  });
  store.setSecret(`perfil:${p.id}`, tok);
  const canal = await canalYoutube(p);
  return publico(atualizarPerfil(p.id, canal));
}

async function playlists(id) {
  const p = acharPerfil(id);
  if (p.rede !== 'youtube') throw new Error('Este perfil não é do YouTube.');
  const out = [];
  let page = '';
  for (let i = 0; i < 5; i++) {
    const j = await ytApi(p, `${YT}/playlists?part=snippet,status&mine=true&maxResults=50${page ? `&pageToken=${page}` : ''}`);
    for (const x of j.items || []) out.push({ id: x.id, titulo: x.snippet?.title || x.id, privacidade: x.status?.privacyStatus || '' });
    page = j.nextPageToken;
    if (!page) break;
  }
  return out;
}

// ---------- LinkedIn: utilidades ----------
function liVersao() { return store.getSettings().publicacao?.linkedinVersao || LI_VERSAO_PADRAO; }
function liHeaders(t) { return { Authorization: `Bearer ${t}`, 'LinkedIn-Version': liVersao(), 'X-Restli-Protocol-Version': '2.0.0', 'Content-Type': 'application/json' }; }

async function liFetch(t, url, opts = {}) {
  const r = await fetch(url, { ...opts, headers: { ...liHeaders(t), ...(opts.headers || {}) } });
  if (!r.ok) {
    const text = await r.text().catch(() => '');
    let msg = text;
    try { const j = JSON.parse(text); msg = j.message || j.error_description || text; } catch {}
    throw new Error(`LinkedIn ${r.status}: ${String(msg).slice(0, 300)}`);
  }
  return r;
}
async function liJson(t, url, opts) { const r = await liFetch(t, url, opts); const text = await r.text(); try { return text ? JSON.parse(text) : {}; } catch { return {}; } }

// Formato "little text" do LinkedIn: caracteres reservados precisam de escape (senão o texto é cortado).
// Hashtags (#palavra) viram o modelo oficial de hashtag.
function textoLinkedin(t) {
  const partes = String(t || '').split(/(#[\p{L}\p{N}_]+)/u);
  return partes.map((s) => (/^#[\p{L}\p{N}_]+$/u.test(s)
    ? `{hashtag|\\#|${s.slice(1)}}`
    : s.replace(/[\\|{}@[\]()<>#*_~]/g, (c) => `\\${c}`))).join('');
}

async function liAguardar(t, tipo, urn, rotulo) {
  for (let i = 0; i < 120; i++) {
    const j = await liJson(t, `${LI}/${tipo}/${encodeURIComponent(urn)}`);
    if (j.status === 'AVAILABLE') return;
    if (/FAIL/.test(j.status || '')) throw new Error(`LinkedIn não processou o ${rotulo}.`);
    await esperar(5000);
  }
  throw new Error(`Tempo esgotado esperando o LinkedIn processar o ${rotulo}.`);
}

async function liImagem(t, owner, caminho) {
  exigirArquivo(caminho, 'Imagem');
  const init = await liJson(t, `${LI}/images?action=initializeUpload`, { method: 'POST', body: JSON.stringify({ initializeUploadRequest: { owner } }) });
  const up = await fetch(init.value.uploadUrl, { method: 'PUT', headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/octet-stream' }, body: fs.readFileSync(caminho) });
  if (!up.ok) throw new Error(`LinkedIn (envio da imagem ${nomeArquivo(caminho)}): ${up.status}`);
  return init.value.image;
}

async function liDocumento(t, owner, caminho) {
  exigirArquivo(caminho, 'Documento');
  const init = await liJson(t, `${LI}/documents?action=initializeUpload`, { method: 'POST', body: JSON.stringify({ initializeUploadRequest: { owner } }) });
  const up = await fetch(init.value.uploadUrl, { method: 'PUT', headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/octet-stream' }, body: fs.readFileSync(caminho) });
  if (!up.ok) throw new Error(`LinkedIn (envio do documento): ${up.status}`);
  await liAguardar(t, 'documents', init.value.document, 'documento');
  return init.value.document;
}

async function liVideo(t, owner, caminho, miniatura) {
  const tamanho = exigirArquivo(caminho, 'Vídeo');
  const init = await liJson(t, `${LI}/videos?action=initializeUpload`, {
    method: 'POST',
    body: JSON.stringify({ initializeUploadRequest: { owner, fileSizeBytes: tamanho, uploadCaptions: false, uploadThumbnail: Boolean(miniatura) } }),
  });
  const v = init.value;
  const etags = [];
  const fd = fs.openSync(caminho, 'r');
  try {
    for (const ins of v.uploadInstructions || []) {
      const parte = lerTrecho(fd, ins.firstByte, ins.lastByte - ins.firstByte + 1);
      const r = await fetch(ins.uploadUrl, { method: 'PUT', headers: { 'Content-Type': 'application/octet-stream' }, body: parte });
      if (!r.ok) throw new Error(`LinkedIn (envio do vídeo): ${r.status}`);
      etags.push(r.headers.get('etag'));
    }
  } finally { fs.closeSync(fd); }
  if (miniatura && v.thumbnailUploadUrl) {
    const r = await fetch(v.thumbnailUploadUrl, { method: 'PUT', headers: { 'Content-Type': 'application/octet-stream' }, body: fs.readFileSync(miniatura) });
    if (!r.ok) throw new Error(`LinkedIn (miniatura do vídeo): ${r.status}`);
  }
  await liFetch(t, `${LI}/videos?action=finalizeUpload`, { method: 'POST', body: JSON.stringify({ finalizeUploadRequest: { video: v.video, uploadToken: v.uploadToken || '', uploadedPartIds: etags } }) });
  await liAguardar(t, 'videos', v.video, 'vídeo');
  return v.video;
}

// ---------- teste de perfil ----------
async function testarPerfil(id) {
  const p = acharPerfil(id);
  if (p.rede === 'instagram') {
    const t = tokenSimples(p);
    const j = await getJson(`${GRAPH}/${p.igUserId}?fields=username,name&access_token=${encodeURIComponent(t)}`);
    atualizarPerfil(p.id, { usuario: j.username || '' });
    return { ok: true, descricao: `@${j.username}${j.name ? ` (${j.name})` : ''}` };
  }
  if (p.rede === 'linkedin') {
    const t = tokenSimples(p);
    const idAutor = p.autorUrn.split(':').pop();
    if (p.autorUrn.includes(':organization:')) {
      try {
        const j = await liJson(t, `${LI}/organizations/${idAutor}`);
        const nome = j.localizedName || p.autorUrn;
        atualizarPerfil(p.id, { usuario: nome });
        return { ok: true, descricao: nome };
      } catch (e) {
        return { ok: false, descricao: `Não foi possível ler a organização (${e.message}). O token precisa de acesso de administrador à página.` };
      }
    }
    const r = await fetch('https://api.linkedin.com/v2/userinfo', { headers: { Authorization: `Bearer ${t}` } });
    if (r.status === 401) throw new Error('LinkedIn recusou o token (expirado ou inválido).');
    if (!r.ok) return { ok: true, descricao: 'Token aceito, mas sem permissão para ler o nome (escopo openid/profile). A publicação pode funcionar mesmo assim.' };
    const j = await r.json();
    if (j.sub && j.sub !== idAutor) return { ok: false, descricao: `O token é de ${j.name || j.sub}, mas o URN do perfil é ${p.autorUrn}. O URN correto seria urn:li:person:${j.sub}.` };
    atualizarPerfil(p.id, { usuario: j.name || '' });
    return { ok: true, descricao: j.name || p.autorUrn };
  }
  const canal = await canalYoutube(p);
  atualizarPerfil(p.id, canal);
  return { ok: true, descricao: canal.canalTitulo };
}

// ---------- normalização e validação ----------
const TIPOS_IG = { imagem: 'imagem', post: 'imagem', feed: 'imagem', foto: 'imagem', carrossel: 'carrossel', carousel: 'carrossel', reels: 'reels', reel: 'reels', video: 'reels', story: 'story', stories: 'story' };
const TIPOS_LI = ['texto', 'imagem', 'imagens', 'video', 'documento', 'artigo', 'enquete'];

function normalizar(entrada) {
  const d = JSON.parse(JSON.stringify(entrada || {}));
  d.rede = String(d.rede || '').toLowerCase();
  if (d.rede === 'facebook') throw new Error('O Facebook não faz parte da publicação.');
  if (!REDES[d.rede]) throw new Error('Rede inválida (instagram, linkedin ou youtube).');
  d.perfis = [].concat(d.perfis ?? d.perfil ?? []).filter(Boolean).map(String);
  if (d.agendarPara) {
    const t = new Date(d.agendarPara);
    if (isNaN(t)) throw new Error('Data de agendamento inválida.');
    d.agendarPara = t.toISOString();
  } else delete d.agendarPara;

  if (d.rede === 'instagram') {
    d.tipo = TIPOS_IG[String(d.tipo || 'imagem').toLowerCase()];
    if (!d.tipo) throw new Error('Formato do Instagram inválido (imagem, carrossel, reels ou story).');
    if (!d.midias && d.urls) d.midias = [].concat(d.urls).map((url) => ({ url }));
    d.midias = [].concat(d.midias || []).map((m) => (typeof m === 'string' ? { url: m } : m || {}))
      .map((m) => ({ ...m, url: String(m.url || '').trim(), tipo: m.tipo === 'video' || m.tipo === 'imagem' ? m.tipo : (ehVideo(m.url || m.arquivo) ? 'video' : 'imagem') }))
      .filter((m) => m.url || m.arquivo);
    d.legenda = String(d.legenda ?? d.texto ?? '');
    d.colaboradores = lista(d.colaboradores).map((u) => u.replace(/^@/, ''));
    d.marcacoes = lista(d.marcacoes).map((l) => { const [u, x, y] = l.split(/\s+/); return { username: u.replace(/^@/, ''), x: x === undefined ? 0.5 : Number(x), y: y === undefined ? 0.5 : Number(y) }; });
    d.primeiroComentario = String(d.primeiroComentario || '').trim();
    d.localId = String(d.localId || '').trim();
  }

  if (d.rede === 'linkedin') {
    d.texto = String(d.texto ?? d.legenda ?? '');
    if (!d.arquivos && d.arquivo) d.arquivos = [d.arquivo];
    d.arquivos = [].concat(d.arquivos || []).map((a) => (typeof a === 'string' ? { caminho: a } : a || {})).filter((a) => a.caminho);
    if (!d.artigo && d.url) d.artigo = { url: d.url, titulo: d.titulo, descricao: d.descricao };
    if (!d.tipo) {
      const a = d.arquivos[0]?.caminho || '';
      d.tipo = d.enquete ? 'enquete' : d.artigo?.url ? 'artigo' : !a ? 'texto' : ehVideo(a) ? 'video' : /\.(pdf|pptx?|docx?)$/i.test(a) ? 'documento' : d.arquivos.length > 1 ? 'imagens' : 'imagem';
    }
    if (!TIPOS_LI.includes(d.tipo)) throw new Error('Formato do LinkedIn inválido.');
    d.visibilidade = d.visibilidade === 'CONNECTIONS' ? 'CONNECTIONS' : 'PUBLIC';
    if (d.enquete) d.enquete = { pergunta: String(d.enquete.pergunta || '').trim(), opcoes: lista(d.enquete.opcoes), duracao: d.enquete.duracao || 'THREE_DAYS' };
  }

  if (d.rede === 'youtube') {
    d.descricao = String(d.descricao ?? d.legenda ?? '');
    d.titulo = String(d.titulo || '').trim();
    d.tags = lista(d.tags).map((x) => x.replace(/^#/, ''));
    d.privacidade = YT_PRIVACIDADES.includes(d.privacidade) ? d.privacidade : 'private';
    d.categoria = String(d.categoria || '22');
    d.notificarInscritos = d.notificarInscritos !== false;
    d.paraCriancas = Boolean(d.paraCriancas);
    d.playlists = d.playlists && typeof d.playlists === 'object' ? d.playlists : {};
  }
  return d;
}

function resolverPerfis(d) {
  const todos = lerPerfis().perfis.filter((p) => p.rede === d.rede);
  if (!d.perfis.length) {
    if (todos.length === 1) d.perfis = [todos[0].id];
    else throw new Error(todos.length ? `Escolha pelo menos um perfil do ${REDES[d.rede]}.` : `Nenhum perfil do ${REDES[d.rede]} cadastrado. Adicione um em Publicar.`);
  }
  d.perfis = [...new Set(d.perfis.map((ref) => {
    const p = todos.find((x) => x.id === ref) || todos.find((x) => x.nome.toLowerCase() === ref.toLowerCase());
    if (!p) throw new Error(`Perfil "${ref}" não encontrado no ${REDES[d.rede]}.`);
    return p.id;
  }))];
  return d;
}

function validar(d, { execucao = false } = {}) {
  if (!d.perfis.length) throw new Error('Escolha pelo menos um perfil.');
  if (d.agendarPara && !execucao && new Date(d.agendarPara).getTime() < Date.now() + 60_000) throw new Error('Escolha uma data de agendamento no futuro (pelo menos 1 minuto à frente).');

  if (d.rede === 'instagram') {
    if (d.legenda.length > 2200) throw new Error(`Legenda com ${d.legenda.length} caracteres; o Instagram aceita até 2.200.`);
    if (contarHashtags(d.legenda) > 30) throw new Error('O Instagram aceita no máximo 30 hashtags.');
    const n = d.midias.length;
    if (d.tipo === 'carrossel' && (n < 2 || n > 10)) throw new Error('O carrossel precisa de 2 a 10 itens.');
    if (d.tipo !== 'carrossel' && n !== 1) throw new Error('Informe uma mídia.');
    if (d.tipo === 'imagem' && d.midias[0].tipo !== 'imagem') throw new Error('Post de imagem: use uma imagem (para vídeo, escolha Reels).');
    if (d.tipo === 'reels' && d.midias[0].tipo !== 'video') throw new Error('Reels precisa de um vídeo.');
    for (const m of d.midias) {
      if (!/^https?:\/\//i.test(m.url)) throw new Error(m.arquivo ? `"${nomeArquivo(m.arquivo)}" está só no computador. O Instagram exige link público: envie o arquivo para um local público (site, CDN, Drive com link público) e cole o link.` : 'Cada mídia precisa de um link público (https://...).');
      if (m.tipo === 'imagem' && /\.(png|gif|webp|heic|bmp)(\?|#|$)/i.test(m.url)) throw new Error('O Instagram aceita imagens em JPEG pela API. Converta para .jpg.');
    }
    if (d.colaboradores.length > 3) throw new Error('No máximo 3 colaboradores.');
    if (d.marcacoes.some((t) => !t.username || !(t.x >= 0 && t.x <= 1 && t.y >= 0 && t.y <= 1))) throw new Error('Marcação de pessoas: use "usuario 0.5 0.5" (posição entre 0 e 1).');
    if (d.thumbOffset !== undefined && d.thumbOffset !== '' && !(Number(d.thumbOffset) >= 0)) throw new Error('Momento da capa inválido.');
  }

  if (d.rede === 'linkedin') {
    if (d.texto.length > 3000) throw new Error(`Texto com ${d.texto.length} caracteres; o LinkedIn aceita até 3.000.`);
    const n = d.arquivos.length;
    if (d.tipo === 'texto' && !d.texto.trim()) throw new Error('Escreva o texto do post.');
    if (d.tipo === 'imagem' && n !== 1) throw new Error('Escolha uma imagem.');
    if (d.tipo === 'imagens' && (n < 2 || n > 20)) throw new Error('Várias imagens: escolha de 2 a 20.');
    if (d.tipo === 'video' && n !== 1) throw new Error('Escolha o vídeo.');
    if (d.tipo === 'documento') {
      if (n !== 1) throw new Error('Escolha o documento (PDF, PPT, PPTX, DOC ou DOCX).');
      if (!/\.(pdf|pptx?|docx?)$/i.test(d.arquivos[0].caminho)) throw new Error('Documento precisa ser PDF, PPT, PPTX, DOC ou DOCX.');
      if (!String(d.titulo || '').trim()) throw new Error('Dê um título ao documento.');
    }
    if (['imagem', 'imagens', 'video', 'documento'].includes(d.tipo)) for (const a of d.arquivos) exigirArquivo(a.caminho);
    if (d.miniatura) exigirArquivo(d.miniatura, 'Miniatura');
    if (d.tipo === 'artigo') {
      if (!/^https?:\/\//i.test(d.artigo?.url || '')) throw new Error('Informe o link (https://...).');
      if (!String(d.artigo.titulo || '').trim()) throw new Error('Informe o título do link.');
      if (d.artigo.miniatura) exigirArquivo(d.artigo.miniatura, 'Miniatura');
    }
    if (d.tipo === 'enquete') {
      const e = d.enquete || {};
      if (!e.pergunta || e.pergunta.length > 140) throw new Error('A pergunta da enquete precisa ter de 1 a 140 caracteres.');
      if (!e.opcoes || e.opcoes.length < 2 || e.opcoes.length > 4) throw new Error('A enquete precisa de 2 a 4 opções.');
      if (e.opcoes.some((o) => o.length > 30)) throw new Error('Cada opção da enquete aceita até 30 caracteres.');
      if (!LI_DURACOES.includes(e.duracao)) throw new Error('Duração da enquete inválida.');
    }
  }

  if (d.rede === 'youtube') {
    const tam = exigirArquivo(d.arquivo, 'Vídeo');
    if (!tam) throw new Error('O arquivo de vídeo está vazio.');
    if (!d.titulo) throw new Error('Dê um título ao vídeo.');
    if (d.titulo.length > 100) throw new Error('Título do YouTube: no máximo 100 caracteres.');
    if (/[<>]/.test(d.titulo + d.descricao)) throw new Error('O YouTube não aceita os caracteres < e > no título e na descrição.');
    if (Buffer.byteLength(d.descricao, 'utf8') > 5000) throw new Error('Descrição do YouTube: no máximo 5.000 bytes.');
    if (d.tags.join(',').length > 500) throw new Error('Tags do YouTube: no máximo 500 caracteres no total.');
    if (d.miniatura) {
      const t = exigirArquivo(d.miniatura, 'Miniatura');
      if (t > 2 * 1024 * 1024) throw new Error('A miniatura precisa ter no máximo 2 MB.');
      if (!/\.(jpe?g|png)$/i.test(d.miniatura)) throw new Error('Miniatura: use JPG ou PNG.');
    }
    if (d.publicarEm && !execucao && new Date(d.publicarEm).getTime() < Date.now() + 60_000) throw new Error('A data de publicação no YouTube precisa estar no futuro.');
  }
  return d;
}

// ---------- publicação por rede ----------
async function publicarInstagram(p, d) {
  const token = tokenSimples(p);
  const ig = p.igUserId;
  const avisos = [];
  const post = (rota, body) => getJson(`${GRAPH}/${rota}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...limpar(body), access_token: token }) });
  const aguardar = async (id) => {
    for (let i = 0; i < 90; i++) {
      const s = await getJson(`${GRAPH}/${id}?fields=status_code,status&access_token=${encodeURIComponent(token)}`);
      if (s.status_code === 'FINISHED' || s.status_code === 'PUBLISHED') return;
      if (s.status_code === 'ERROR' || s.status_code === 'EXPIRED') throw new Error(`Instagram recusou a mídia${s.status ? `: ${s.status}` : '.'}`);
      await esperar(4000);
    }
    throw new Error('Tempo esgotado processando a mídia no Instagram.');
  };
  const feed = d.tipo !== 'story';
  const comuns = feed ? { location_id: d.localId, collaborators: d.colaboradores } : {};
  const tagsXY = d.marcacoes.map(({ username, x, y }) => ({ username, x, y }));
  let criacao;
  if (d.tipo === 'imagem') {
    const m = d.midias[0];
    criacao = await post(`${ig}/media`, { image_url: m.url, caption: d.legenda, alt_text: m.alt, user_tags: tagsXY, ...comuns });
  } else if (d.tipo === 'story') {
    const m = d.midias[0];
    criacao = await post(`${ig}/media`, m.tipo === 'video' ? { media_type: 'STORIES', video_url: m.url } : { media_type: 'STORIES', image_url: m.url });
  } else if (d.tipo === 'reels') {
    criacao = await post(`${ig}/media`, {
      media_type: 'REELS', video_url: d.midias[0].url, caption: d.legenda,
      share_to_feed: d.compartilharNoFeed !== false, cover_url: d.capaUrl,
      thumb_offset: d.capaUrl || d.thumbOffset === undefined || d.thumbOffset === '' ? undefined : Math.round(Number(d.thumbOffset)),
      audio_name: d.audioNome, user_tags: d.marcacoes.map(({ username }) => ({ username })), ...comuns,
    });
  } else {
    const filhos = [];
    const primeiraImagem = d.midias.findIndex((m) => m.tipo === 'imagem');
    for (const [i, m] of d.midias.entries()) {
      const c = await post(`${ig}/media`, m.tipo === 'video'
        ? { media_type: 'VIDEO', video_url: m.url, is_carousel_item: true }
        : { image_url: m.url, alt_text: m.alt, is_carousel_item: true, user_tags: i === primeiraImagem ? tagsXY : undefined });
      await aguardar(c.id);
      filhos.push(c.id);
    }
    criacao = await post(`${ig}/media`, { media_type: 'CAROUSEL', children: filhos, caption: d.legenda, ...comuns });
  }
  await aguardar(criacao.id);
  const pub = await post(`${ig}/media_publish`, { creation_id: criacao.id });
  let link = '';
  try { link = (await getJson(`${GRAPH}/${pub.id}?fields=permalink&access_token=${encodeURIComponent(token)}`)).permalink || ''; } catch {}
  if (feed && d.primeiroComentario) {
    try { await post(`${pub.id}/comments`, { message: d.primeiroComentario }); } catch (e) { avisos.push(`Primeiro comentário não foi postado: ${e.message}`); }
  }
  return { id: pub.id, link, avisos };
}

async function publicarLinkedin(p, d) {
  const t = tokenSimples(p);
  const author = p.autorUrn;
  const avisos = [];
  let visibilidade = d.visibilidade;
  if (author.includes(':organization:') && visibilidade !== 'PUBLIC') { visibilidade = 'PUBLIC'; avisos.push('Páginas de empresa só publicam como público.'); }
  let content;
  if (d.tipo === 'imagem') {
    const a = d.arquivos[0];
    content = { media: limpar({ id: await liImagem(t, author, a.caminho), altText: a.alt }) };
  } else if (d.tipo === 'imagens') {
    const images = [];
    for (const a of d.arquivos) images.push(limpar({ id: await liImagem(t, author, a.caminho), altText: a.alt }));
    content = { multiImage: { images } };
  } else if (d.tipo === 'video') {
    content = { media: limpar({ id: await liVideo(t, author, d.arquivos[0].caminho, d.miniatura), title: d.titulo }) };
  } else if (d.tipo === 'documento') {
    content = { media: { id: await liDocumento(t, author, d.arquivos[0].caminho), title: String(d.titulo).trim() } };
  } else if (d.tipo === 'artigo') {
    const a = d.artigo;
    content = { article: limpar({ source: a.url, title: a.titulo, description: a.descricao, thumbnail: a.miniatura ? await liImagem(t, author, a.miniatura) : undefined }) };
  } else if (d.tipo === 'enquete') {
    content = { poll: { question: d.enquete.pergunta, options: d.enquete.opcoes.map((text) => ({ text })), settings: { duration: d.enquete.duracao } } };
  }
  const body = {
    author, commentary: textoLinkedin(d.texto), visibility: visibilidade,
    distribution: { feedDistribution: 'MAIN_FEED', targetEntities: [], thirdPartyDistributionChannels: [] },
    lifecycleState: 'PUBLISHED', isReshareDisabledByAuthor: false,
    ...(content ? { content } : {}),
  };
  const r = await liFetch(t, `${LI}/posts`, { method: 'POST', body: JSON.stringify(body) });
  const id = r.headers.get('x-restli-id') || '';
  return { id, link: id ? `https://www.linkedin.com/feed/update/${id}` : '', avisos };
}

async function publicarYoutube(p, d) {
  const token = await tokenYoutube(p);
  const avisos = [];
  let descricao = d.descricao;
  if (d.shorts && !/#shorts\b/i.test(`${d.titulo} ${descricao}`)) descricao = `${descricao ? `${descricao}\n\n` : ''}#Shorts`;
  const status = limpar({
    privacyStatus: d.publicarEm ? 'private' : d.privacidade,
    publishAt: d.publicarEm,
    selfDeclaredMadeForKids: d.paraCriancas,
    containsSyntheticMedia: d.conteudoSintetico ? true : undefined,
  });
  const snippet = limpar({ title: d.titulo, description: descricao, tags: d.tags, categoryId: d.categoria });
  const tamanho = fs.statSync(d.arquivo).size;
  const init = await fetch(`${YT_UPLOAD}/videos?uploadType=resumable&part=snippet,status&notifySubscribers=${d.notificarInscritos ? 'true' : 'false'}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Length': String(tamanho), 'X-Upload-Content-Type': 'video/*' },
    body: JSON.stringify({ snippet, status }),
  });
  if (!init.ok) { const tx = await init.text(); let m = tx; try { m = JSON.parse(tx).error?.message || tx; } catch {} throw new Error(`YouTube: ${init.status} ${String(m).slice(0, 300)}`); }
  const local = init.headers.get('location');
  // envio retomável em partes (múltiplos de 256 KB), sem carregar o vídeo inteiro na memória
  const PARTE = 32 * 1024 * 1024;
  let video = null;
  const fd = fs.openSync(d.arquivo, 'r');
  try {
    let inicio = 0;
    for (let tentativas = 0; !video && tentativas < 100000; tentativas++) {
      const fim = Math.min(inicio + PARTE, tamanho) - 1;
      const r = await fetch(local, { method: 'PUT', headers: { Authorization: `Bearer ${token}`, 'Content-Length': String(fim - inicio + 1), 'Content-Range': `bytes ${inicio}-${fim}/${tamanho}` }, body: lerTrecho(fd, inicio, fim - inicio + 1) });
      if (r.status === 308) {
        const range = r.headers.get('range');
        inicio = range ? Number(range.split('-')[1]) + 1 : 0;
      } else if (r.ok) {
        video = await r.json();
      } else {
        const tx = await r.text().catch(() => '');
        throw new Error(`YouTube (envio): ${r.status} ${tx.slice(0, 200)}`);
      }
    }
  } finally { fs.closeSync(fd); }
  if (!video?.id) throw new Error('YouTube não confirmou o envio.');
  if (d.miniatura) {
    try {
      const tipo = /\.png$/i.test(d.miniatura) ? 'image/png' : 'image/jpeg';
      await ytApi(p, `${YT_UPLOAD}/thumbnails/set?videoId=${video.id}&uploadType=media`, { method: 'POST', headers: { 'Content-Type': tipo }, body: fs.readFileSync(d.miniatura) });
    } catch (e) { avisos.push(`Miniatura não aplicada (o canal precisa estar verificado): ${e.message}`); }
  }
  const pl = d.playlists[p.id];
  if (pl) {
    try {
      await ytApi(p, `${YT}/playlistItems?part=snippet`, { method: 'POST', body: JSON.stringify({ snippet: { playlistId: pl, resourceId: { kind: 'youtube#video', videoId: video.id } } }) });
    } catch (e) { avisos.push(`Não entrou na playlist: ${e.message}`); }
  }
  return { id: video.id, link: d.shorts ? `https://youtube.com/shorts/${video.id}` : `https://youtu.be/${video.id}`, avisos };
}

const PUBLICADORES = { instagram: publicarInstagram, linkedin: publicarLinkedin, youtube: publicarYoutube };

async function executar(d) {
  const todos = lerPerfis().perfis;
  const resultados = [];
  for (const id of d.perfis) {
    const p = todos.find((x) => x.id === id);
    if (!p) { resultados.push({ perfil: id, nome: id, ok: false, erro: 'Perfil não encontrado (foi removido?).' }); continue; }
    try {
      const r = await PUBLICADORES[d.rede](p, d);
      resultados.push({ perfil: p.id, nome: p.nome, ok: true, ...r });
    } catch (e) {
      resultados.push({ perfil: p.id, nome: p.nome, ok: false, erro: e.message });
    }
  }
  return resultados;
}

// ---------- fila / histórico ----------
function lerFila() { const l = store.readJson(ARQ_FILA, []); return Array.isArray(l) ? l : []; }
function mudarFila(fn) {
  const l = lerFila();
  const r = fn(l);
  const ativos = l.filter((i) => i.status === 'agendado' || i.status === 'publicando');
  const outros = l.filter((i) => !ativos.includes(i)).sort((a, b) => String(b.atualizadoEm || b.criadoEm).localeCompare(String(a.atualizadoEm || a.criadoEm))).slice(0, 150);
  store.writeJson(ARQ_FILA, [...ativos, ...outros]);
  return r;
}

function resumoDe(d) {
  const nomes = lerPerfis().perfis.filter((p) => d.perfis.includes(p.id)).map((p) => p.nome);
  const tipo = d.rede === 'youtube' ? (d.shorts ? 'Shorts' : 'vídeo') : d.tipo;
  const texto = d.rede === 'youtube' ? d.titulo : d.rede === 'linkedin' ? d.texto : d.legenda;
  return { perfisNomes: nomes, tipo, trecho: String(texto || '').replace(/\s+/g, ' ').trim().slice(0, 140) };
}

function statusFinal(resultados) {
  if (resultados.every((r) => r.ok)) return 'enviado';
  return resultados.some((r) => r.ok) ? 'parcial' : 'erro';
}

function registrar(d, status) {
  const item = { id: novoId('pub'), rede: d.rede, status, quando: d.agendarPara || agoraISO(), criadoEm: agoraISO(), ...resumoDe(d) };
  if (status === 'agendado') item.dados = d;
  mudarFila((l) => { l.push(item); });
  return item;
}

function finalizar(id, resultados, erro) {
  return mudarFila((l) => {
    const x = l.find((i) => i.id === id);
    if (!x) return null;
    x.resultados = resultados || [];
    x.status = erro ? 'erro' : statusFinal(x.resultados);
    if (erro) x.erro = erro;
    else if (x.status !== 'enviado') x.erro = x.resultados.filter((r) => !r.ok).map((r) => `${r.nome}: ${r.erro}`).join(' | ');
    x.atualizadoEm = agoraISO();
    delete x.dados;
    return x;
  });
}

function agendados() {
  const l = lerFila().map(({ dados, ...resto }) => resto);
  const ag = l.filter((i) => i.status === 'agendado' || i.status === 'publicando').sort((a, b) => String(a.quando).localeCompare(String(b.quando)));
  const outros = l.filter((i) => !ag.includes(i)).sort((a, b) => String(b.atualizadoEm || b.quando).localeCompare(String(a.atualizadoEm || a.quando)));
  return [...ag, ...outros];
}

function cancelarAgendado(id) {
  return mudarFila((l) => {
    const x = l.find((i) => i.id === id);
    if (!x) throw new Error('Agendamento não encontrado.');
    if (x.status !== 'agendado') throw new Error('Só dá para cancelar o que ainda está agendado.');
    x.status = 'cancelado'; x.atualizadoEm = agoraISO(); delete x.dados;
    return { ok: true };
  });
}

function removerRegistro(id) {
  return mudarFila((l) => {
    const i = l.findIndex((x) => x.id === id);
    if (i < 0) throw new Error('Registro não encontrado.');
    if (['agendado', 'publicando'].includes(l[i].status)) throw new Error('Cancele o agendamento antes de remover.');
    l.splice(i, 1);
    return { ok: true };
  });
}

// Publica os agendamentos vencidos. Chamado pelo agendador a cada minuto.
async function verificarAgendados(notificar = () => {}) {
  if (filaRodando) return { publicados: 0 };
  filaRodando = true;
  let publicados = 0;
  try {
    const agora = Date.now();
    const devidos = mudarFila((l) => {
      const out = [];
      for (const x of l) {
        if (x.status === 'publicando' && !emAndamento.has(x.id)) {
          x.status = 'erro'; x.erro = 'Interrompido: o app foi fechado durante a publicação. Confira na rede antes de tentar de novo.'; x.atualizadoEm = agoraISO(); delete x.dados;
        } else if (x.status === 'agendado' && new Date(x.quando).getTime() <= agora) {
          if (agora - new Date(x.quando).getTime() > ATRASO_MAXIMO) {
            x.status = 'erro'; x.erro = 'Não publicado: o horário passou com o Agentudo fechado. Publique de novo se ainda fizer sentido.'; x.atualizadoEm = agoraISO(); delete x.dados;
            out.push({ ...x, atrasado: true });
          } else {
            x.status = 'publicando'; x.atualizadoEm = agoraISO();
            emAndamento.add(x.id);
            out.push(JSON.parse(JSON.stringify(x)));
          }
        }
      }
      return out;
    });
    for (const item of devidos) {
      const rotulo = `${REDES[item.rede]} (${(item.perfisNomes || []).join(', ')})`;
      if (item.atrasado) { notificar('Publicação agendada não enviada', `${rotulo}: o horário passou com o app fechado.`, { rota: 'publicar' }); continue; }
      try {
        if (!store.getSettings().permissoes.publicarRedes) throw new Error('Publicação desativada em Configurações > Permissões; o agendamento não foi enviado.');
        const d = item.dados;
        validar(d, { execucao: true });
        const resultados = await executar(d);
        const x = finalizar(item.id, resultados);
        if (x?.status === 'enviado') { publicados++; notificar('Publicado', `${rotulo}: ${item.trecho || item.tipo}`, { rota: 'publicar' }); } else notificar('Falha na publicação agendada', `${rotulo}: ${x?.erro || 'erro'}`, { rota: 'publicar' });
      } catch (e) {
        finalizar(item.id, [], e.message);
        notificar('Falha na publicação agendada', `${rotulo}: ${e.message}`, { rota: 'publicar' });
      } finally { emAndamento.delete(item.id); }
    }
    return { publicados };
  } finally { filaRodando = false; }
}

// ---------- entrada principal ----------
function textoConfirmacao(d, agendar) {
  const nomes = lerPerfis().perfis.filter((p) => d.perfis.includes(p.id)).map((p) => p.nome).join(', ');
  const tipo = { imagem: 'imagem no feed', carrossel: `carrossel (${d.midias?.length} itens)`, reels: 'Reels', story: 'Story', texto: 'só texto', imagens: `${d.arquivos?.length} imagens`, video: 'vídeo', documento: 'documento', artigo: 'link', enquete: 'enquete' }[d.tipo] || (d.shorts ? 'Shorts' : 'vídeo');
  const linhas = [
    agendar ? `Agendar publicação no ${REDES[d.rede]} para ${fmtQuando(d.agendarPara)}?` : `Publicar agora no ${REDES[d.rede]}?`,
    `Perfis: ${nomes}`,
    `Formato: ${tipo}`,
  ];
  if (d.rede === 'youtube') {
    linhas.push(`Título: ${d.titulo}`);
    linhas.push(d.publicarEm ? `Sobe agora como privado e o YouTube publica em ${fmtQuando(d.publicarEm)}.` : `Privacidade: ${{ public: 'público', unlisted: 'não listado', private: 'privado' }[d.privacidade]}`);
  }
  const texto = d.rede === 'youtube' ? d.descricao : d.rede === 'linkedin' ? (d.tipo === 'enquete' ? `${d.texto}\n\nEnquete: ${d.enquete.pergunta}` : d.texto) : d.legenda;
  if (texto) linhas.push('', String(texto).slice(0, 500) + (texto.length > 500 ? '...' : ''));
  if (agendar) linhas.push('', 'O Agentudo precisa estar aberto (pode ficar na bandeja) no horário.');
  return linhas.join('\n');
}

/**
 * Publica (ou agenda) um post. dados.rede: instagram|linkedin|youtube; dados.perfis: ids ou nomes de perfis.
 * @param {object} dados
 * @param {{ confirmar: (texto: string) => Promise<boolean> }} opcoes
 */
async function publicar(dados, { confirmar } = {}) {
  checkPermissao();
  const d = validar(resolverPerfis(normalizar(dados)));
  let agendar = false;
  if (d.agendarPara) {
    if (d.rede === 'youtube') { d.publicarEm = d.agendarPara; delete d.agendarPara; validar(d); } else agendar = true;
  }
  if (typeof confirmar !== 'function') throw new Error('Confirmação indisponível.');
  if (!(await confirmar(textoConfirmacao(d, agendar)))) return { erro: 'Usuário não confirmou a publicação.' };
  checkPermissao();
  if (agendar) {
    const item = registrar(d, 'agendado');
    return { agendado: true, id: item.id, quando: item.quando, mensagem: `Agendado para ${fmtQuando(item.quando)}.` };
  }
  const reg = registrar(d, 'publicando');
  emAndamento.add(reg.id);
  try {
    const resultados = await executar(d);
    const x = finalizar(reg.id, resultados);
    return { ok: x.status === 'enviado', status: x.status, resultados };
  } catch (e) {
    finalizar(reg.id, [], e.message);
    throw e;
  } finally { emAndamento.delete(reg.id); }
}

module.exports = {
  perfis, salvarPerfil, removerPerfil, testarPerfil, conectarYoutube, playlists,
  publicar, agendados, cancelarAgendado, removerRegistro, verificarAgendados,
  _teste: { normalizar, validar, resolverPerfis, textoLinkedin, contarHashtags, setEsperar: (fn) => { esperar = fn; } },
};
