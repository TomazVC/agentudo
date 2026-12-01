// Redes sociais: desempenho da semana (Instagram, Facebook, LinkedIn, YouTube, Metricool, CSV de qualquer ferramenta)
// e publicação (Instagram, Facebook, LinkedIn, YouTube).
const fs = require('fs');
const path = require('path');
const store = require('../store');

const GRAPH = 'https://graph.facebook.com/v21.0';

// ---------- utilidades ----------
function num(v) { const n = Number(String(v ?? '').replace(/\./g, '').replace(',', '.')); return Number.isFinite(n) ? n : 0; }
function semanaAtras(dias = 7) { return new Date(Date.now() - dias * 864e5); }

function pontuar(p) {
  const eng = p.curtidas + p.comentarios + 2 * p.salvamentos + 2 * p.compartilhamentos;
  const base = p.alcance || p.visualizacoes || 0;
  return { ...p, engajamento: eng, taxa: base ? Number(((eng / base) * 100).toFixed(2)) : 0 };
}

async function getJson(url, opts) {
  const r = await fetch(url, opts);
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(j.error?.message || j.message || `HTTP ${r.status}`);
  return j;
}

// ---------- Meta: Instagram ----------
async function instagramSemana(dias = 7) {
  const token = store.getSecret('metaToken');
  const ig = store.getSettings().meta.igUserId;
  if (!token || !ig) return { erro: 'Instagram não configurado (token Meta + ID da conta profissional).' };
  const since = Math.floor(semanaAtras(dias).getTime() / 1000);
  const j = await getJson(`${GRAPH}/${ig}/media?fields=id,caption,media_type,media_product_type,timestamp,permalink,like_count,comments_count&since=${since}&limit=50&access_token=${token}`);
  const out = [];
  for (const m of j.data || []) {
    if (new Date(m.timestamp) < semanaAtras(dias)) continue;
    const ins = {};
    for (const metrics of ['reach,saved,shares,views', 'reach,saved,shares', 'reach']) {
      try {
        const r = await getJson(`${GRAPH}/${m.id}/insights?metric=${metrics}&access_token=${token}`);
        for (const x of r.data || []) ins[x.name] = x.values?.[0]?.value ?? x.total_value?.value ?? 0;
        break;
      } catch { /* tenta conjunto menor */ }
    }
    const formato = m.media_product_type === 'REELS' ? 'reels' : m.media_type === 'CAROUSEL_ALBUM' ? 'carrossel' : m.media_product_type === 'STORY' ? 'story' : 'post';
    out.push(pontuar({ rede: 'instagram', id: m.id, titulo: (m.caption || '').split('\n')[0].slice(0, 90) || '(sem legenda)', data: m.timestamp, formato, link: m.permalink, visualizacoes: num(ins.views), alcance: num(ins.reach), curtidas: num(m.like_count), comentarios: num(m.comments_count), salvamentos: num(ins.saved), compartilhamentos: num(ins.shares) }));
  }
  return { itens: out };
}

// ---------- Meta: Facebook Page ----------
async function pageToken() {
  const token = store.getSecret('metaToken');
  const page = store.getSettings().meta.pageId;
  if (!token || !page) return null;
  try { const j = await getJson(`${GRAPH}/${page}?fields=access_token&access_token=${token}`); return { page, token: j.access_token || token }; } catch { return { page, token }; }
}

async function facebookSemana(dias = 7) {
  const pt = await pageToken();
  if (!pt) return { erro: 'Facebook não configurado (token Meta + ID da página).' };
  const since = Math.floor(semanaAtras(dias).getTime() / 1000);
  const j = await getJson(`${GRAPH}/${pt.page}/posts?fields=id,message,created_time,permalink_url,shares,reactions.summary(true).limit(0),comments.summary(true).limit(0)&since=${since}&limit=50&access_token=${pt.token}`);
  return { itens: (j.data || []).map((p) => pontuar({ rede: 'facebook', id: p.id, titulo: (p.message || '').split('\n')[0].slice(0, 90) || '(sem texto)', data: p.created_time, formato: 'post', link: p.permalink_url, visualizacoes: 0, alcance: 0, curtidas: num(p.reactions?.summary?.total_count), comentarios: num(p.comments?.summary?.total_count), salvamentos: 0, compartilhamentos: num(p.shares?.count) })) };
}

// ---------- LinkedIn ----------
const LI_HEADERS = (t) => ({ Authorization: `Bearer ${t}`, 'LinkedIn-Version': '202411', 'X-Restli-Protocol-Version': '2.0.0', 'Content-Type': 'application/json' });

async function linkedinSemana(dias = 7) {
  const t = store.getSecret('linkedinToken');
  const org = store.getSettings().linkedin.orgUrn;
  if (!t || !org) return { erro: 'LinkedIn não configurado (token + URN da organização).' };
  const j = await getJson(`https://api.linkedin.com/rest/posts?author=${encodeURIComponent(org)}&q=author&count=30&sortBy=LAST_MODIFIED`, { headers: LI_HEADERS(t) });
  const posts = (j.elements || []).filter((p) => new Date(p.publishedAt || p.createdAt) >= semanaAtras(dias));
  const out = [];
  for (const p of posts) {
    let st = {};
    try {
      const key = p.id.includes('ugcPost') ? 'ugcPosts' : 'shares';
      const s = await getJson(`https://api.linkedin.com/rest/organizationalEntityShareStatistics?q=organizationalEntity&organizationalEntity=${encodeURIComponent(org)}&${key}=List(${encodeURIComponent(p.id)})`, { headers: LI_HEADERS(t) });
      st = s.elements?.[0]?.totalShareStatistics || {};
    } catch {}
    out.push(pontuar({ rede: 'linkedin', id: p.id, titulo: (p.commentary || '').split('\n')[0].slice(0, 90), data: new Date(p.publishedAt || p.createdAt).toISOString(), formato: p.content?.multiImage ? 'carrossel' : p.content?.media ? 'post' : 'texto', link: `https://www.linkedin.com/feed/update/${p.id}`, visualizacoes: num(st.impressionCount), alcance: num(st.uniqueImpressionsCount || st.impressionCount), curtidas: num(st.likeCount), comentarios: num(st.commentCount), salvamentos: 0, compartilhamentos: num(st.shareCount) }));
  }
  return { itens: out };
}

// ---------- Metricool ----------
async function metricoolSemana(dias = 7) {
  const t = store.getSecret('metricoolToken');
  const { userId, blogId } = store.getSettings().metricool;
  if (!t || !userId || !blogId) return { erro: 'Metricool não configurado (token, userId e blogId).' };
  const fmt = (d) => d.toISOString().slice(0, 10);
  const from = fmt(semanaAtras(dias)), to = fmt(new Date());
  const out = [];
  for (const [rede, tipo] of [['instagram', 'posts'], ['instagram', 'reels'], ['linkedin', 'posts'], ['facebook', 'posts'], ['tiktok', 'posts']]) {
    try {
      const j = await getJson(`https://app.metricool.com/api/v2/analytics/${tipo}/${rede}?from=${from}T00:00:00&to=${to}T23:59:59&userId=${userId}&blogId=${blogId}`, { headers: { 'X-Mc-Auth': t } });
      for (const p of j.data || j || []) {
        out.push(pontuar({ rede: `${rede} (metricool)`, id: String(p.postId || p.id || p.url), titulo: String(p.text || p.content || p.caption || '').split('\n')[0].slice(0, 90), data: p.publishedAt?.dateTime || p.created || p.date, formato: tipo === 'reels' ? 'reels' : (p.type || 'post').toLowerCase(), link: p.url || p.link, visualizacoes: num(p.views || p.videoViews || p.impressions), alcance: num(p.reach || p.impressions), curtidas: num(p.likes || p.reactions), comentarios: num(p.comments), salvamentos: num(p.saved || p.saves), compartilhamentos: num(p.shares) }));
      }
    } catch { /* rede não conectada no Metricool */ }
  }
  return { itens: out };
}

// ---------- CSV (Appfy, mLabs, Reportei, planilhas…) ----------
const ALIASES = {
  rede: ['rede', 'network', 'plataforma', 'canal', 'platform'],
  titulo: ['titulo', 'título', 'title', 'legenda', 'caption', 'texto', 'post'],
  data: ['data', 'date', 'publicado', 'published', 'data de publicação'],
  formato: ['formato', 'tipo', 'type', 'format'],
  link: ['link', 'url', 'permalink'],
  visualizacoes: ['visualizacoes', 'visualizações', 'views', 'plays', 'reproduções', 'impressoes', 'impressões', 'impressions'],
  alcance: ['alcance', 'reach'],
  curtidas: ['curtidas', 'likes', 'reações', 'reacoes'],
  comentarios: ['comentarios', 'comentários', 'comments'],
  salvamentos: ['salvamentos', 'saves', 'salvos', 'saved'],
  compartilhamentos: ['compartilhamentos', 'shares', 'envios'],
};

function parseCsv(text) {
  const sep = (text.split('\n')[0].match(/;/g) || []).length > (text.split('\n')[0].match(/,/g) || []).length ? ';' : ',';
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
    else if (c === '"') q = true;
    else if (c === sep) { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; }
    else cur += c;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim()));
}

function importCsv(arquivo) {
  const rows = parseCsv(fs.readFileSync(arquivo, 'utf8').replace(/^﻿/, ''));
  const head = rows.shift().map((h) => h.trim().toLowerCase());
  const col = Object.fromEntries(Object.entries(ALIASES).map(([k, al]) => [k, head.findIndex((h) => al.includes(h))]));
  const itens = rows.map((r, i) => {
    const g = (k) => (col[k] >= 0 ? r[col[k]] : '');
    return pontuar({ rede: g('rede') || 'importado', id: `csv-${i}`, titulo: g('titulo').slice(0, 90), data: g('data'), formato: (g('formato') || 'post').toLowerCase(), link: g('link'), visualizacoes: num(g('visualizacoes')), alcance: num(g('alcance')), curtidas: num(g('curtidas')), comentarios: num(g('comentarios')), salvamentos: num(g('salvamentos')), compartilhamentos: num(g('compartilhamentos')) });
  });
  store.writeJson('desempenho-importado.json', { arquivo: path.basename(arquivo), em: new Date().toISOString(), itens });
  return { importados: itens.length };
}

// ---------- consolidação ----------
async function semana({ dias = 7 } = {}) {
  const google = require('./google');
  const fontes = {
    instagram: () => instagramSemana(dias),
    facebook: () => facebookSemana(dias),
    linkedin: () => linkedinSemana(dias),
    metricool: () => metricoolSemana(dias),
    youtube: async () => (google.connected() ? { itens: (await google.youtubeStats()).filter((v) => new Date(v.data) >= semanaAtras(dias)).map(pontuar) } : { erro: 'Google não conectado.' }),
    importado: async () => { const d = store.readJson('desempenho-importado.json', null); return d ? { itens: d.itens } : { erro: 'Nenhum CSV importado.' }; },
  };
  const itens = []; const avisos = {};
  await Promise.all(Object.entries(fontes).map(async ([k, fn]) => {
    try { const r = await fn(); if (r.erro) avisos[k] = r.erro; else itens.push(...r.itens); } catch (e) { avisos[k] = e.message; }
  }));
  const ordenar = (arr, key) => [...arr].sort((a, b) => b[key] - a[key]);
  const videos = itens.filter((i) => ['reels', 'video', 'shorts', 'video-longo'].includes(i.formato));
  const carrosseis = itens.filter((i) => i.formato === 'carrossel');
  const resultado = {
    geradoEm: new Date().toISOString(), dias, total: itens.length, avisos,
    topVideos: ordenar(videos, 'engajamento').slice(0, 5),
    topCarrosseis: ordenar(carrosseis, 'engajamento').slice(0, 5),
    topGeral: ordenar(itens, 'engajamento').slice(0, 10),
    maiorTaxa: ordenar(itens.filter((i) => i.alcance || i.visualizacoes), 'taxa').slice(0, 5),
    itens,
  };
  store.writeJson('desempenho-ultima.json', resultado);
  return resultado;
}

// ---------- publicação ----------
function checkPublish() { if (!store.getSettings().permissoes.publicarRedes) throw new Error('Publicação desativada em Configurações > Permissões.'); }

async function publicarInstagram({ tipo = 'imagem', urls = [], legenda = '' }) {
  checkPublish();
  const token = store.getSecret('metaToken');
  const ig = store.getSettings().meta.igUserId;
  if (!token || !ig) throw new Error('Instagram não configurado.');
  if (!urls.length) throw new Error('O Instagram exige URL pública da mídia (ex.: link público do Drive/servidor).');
  const post = (p, body) => getJson(`${GRAPH}/${p}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...body, access_token: token }) });
  const aguardar = async (id) => {
    for (let i = 0; i < 60; i++) {
      const s = await getJson(`${GRAPH}/${id}?fields=status_code&access_token=${token}`);
      if (s.status_code === 'FINISHED') return; if (s.status_code === 'ERROR') throw new Error('Instagram recusou a mídia.');
      await new Promise((r) => setTimeout(r, 5000));
    }
    throw new Error('Tempo esgotado processando a mídia no Instagram.');
  };
  let creation;
  if (tipo === 'carrossel') {
    const filhos = [];
    for (const u of urls) { const isV = /\.(mp4|mov)(\?|$)/i.test(u); const c = await post(`${ig}/media`, isV ? { media_type: 'VIDEO', video_url: u, is_carousel_item: true } : { image_url: u, is_carousel_item: true }); if (isV) await aguardar(c.id); filhos.push(c.id); }
    creation = await post(`${ig}/media`, { media_type: 'CAROUSEL', children: filhos.join(','), caption: legenda });
  } else if (tipo === 'reels') {
    creation = await post(`${ig}/media`, { media_type: 'REELS', video_url: urls[0], caption: legenda });
    await aguardar(creation.id);
  } else {
    creation = await post(`${ig}/media`, { image_url: urls[0], caption: legenda });
  }
  const pub = await post(`${ig}/media_publish`, { creation_id: creation.id });
  return { rede: 'instagram', id: pub.id };
}

async function publicarFacebook({ arquivo, legenda = '' }) {
  checkPublish();
  const pt = await pageToken();
  if (!pt) throw new Error('Facebook não configurado.');
  const isVideo = arquivo && /\.(mp4|mov|m4v|webm)$/i.test(arquivo);
  if (!arquivo) return { rede: 'facebook', ...(await getJson(`${GRAPH}/${pt.page}/feed`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message: legenda, access_token: pt.token }) })) };
  const fd = new FormData();
  fd.append('access_token', pt.token);
  fd.append(isVideo ? 'description' : 'caption', legenda);
  fd.append('source', new Blob([fs.readFileSync(arquivo)]), path.basename(arquivo));
  const j = await getJson(`${GRAPH}/${pt.page}/${isVideo ? 'videos' : 'photos'}`, { method: 'POST', body: fd });
  return { rede: 'facebook', id: j.post_id || j.id };
}

async function publicarLinkedin({ texto, arquivo, comoOrganizacao = true }) {
  checkPublish();
  const t = store.getSecret('linkedinToken');
  const { orgUrn, personUrn } = store.getSettings().linkedin;
  const author = comoOrganizacao ? orgUrn : personUrn;
  if (!t || !author) throw new Error('LinkedIn não configurado (token e URN do autor).');
  let content;
  if (arquivo) {
    const init = await getJson('https://api.linkedin.com/rest/images?action=initializeUpload', { method: 'POST', headers: LI_HEADERS(t), body: JSON.stringify({ initializeUploadRequest: { owner: author } }) });
    const up = await fetch(init.value.uploadUrl, { method: 'PUT', headers: { Authorization: `Bearer ${t}` }, body: fs.readFileSync(arquivo) });
    if (!up.ok) throw new Error(`LinkedIn upload: ${up.status}`);
    content = { media: { id: init.value.image, title: path.basename(arquivo) } };
  }
  const r = await fetch('https://api.linkedin.com/rest/posts', { method: 'POST', headers: LI_HEADERS(t), body: JSON.stringify({ author, commentary: texto, visibility: 'PUBLIC', distribution: { feedDistribution: 'MAIN_FEED', targetEntities: [], thirdPartyDistributionChannels: [] }, lifecycleState: 'PUBLISHED', isReshareDisabledByAuthor: false, ...(content ? { content } : {}) }) });
  if (!r.ok) throw new Error(`LinkedIn: ${r.status} ${await r.text()}`);
  return { rede: 'linkedin', id: r.headers.get('x-restli-id') };
}

module.exports = { semana, importCsv, publicarInstagram, publicarFacebook, publicarLinkedin };
