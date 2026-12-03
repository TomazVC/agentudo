// Estudar um canal de referência do YouTube: lista os vídeos mais recentes, pega a transcrição de cada um
// pelas legendas do próprio YouTube (sem Whisper), resume cada vídeo e monta um playbook do canal na memória.
//
// Ordem de tentativas (do mais leve para o mais pesado):
//   listagem:  página da playlist de uploads (até ~100) + feed RSS (datas exatas, ~15) -> yt-dlp --flat-playlist
//   legendas:  cliente interno (player ANDROID, como a youtube-transcript-api) -> captionTracks da página -> yt-dlp --write-auto-subs
//   sem legenda: áudio baixado com yt-dlp (-f bestaudio) + transcrição do Agentudo (Whisper local ou chave de API)
// O yt-dlp oficial é baixado do GitHub na primeira vez que for necessário, para <dados>/bin.
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const HEADERS = { 'User-Agent': UA, 'Accept-Language': 'pt-BR,pt;q=0.9,en;q=0.8', Cookie: 'SOCS=CAI; CONSENT=YES+1' };
const LIMITE_PADRAO = 15;
const LIMITE_MAX = 50;
const MAX_TRANSCRICAO_LLM = 12000; // caracteres de transcrição enviados ao modelo por vídeo
const MAX_WHISPER_SEG = 40 * 60;   // não transcreve com Whisper vídeos acima de 40 min (pesado demais)
const ARQ_CANAIS = 'youtube-canais.json';

// ---------------- utilitários puros (testados em scripts/check.js) ----------------

const ENTIDADES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" };
function decodificarEntidades(s) {
  return String(s || '')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&(amp|lt|gt|quot|apos|nbsp);/g, (_, e) => ENTIDADES[e]);
}

/**
 * Entende o que o usuário colou: URL de canal (@handle, /channel/UC..., /c/, /user/), @handle solto,
 * id UC... solto ou link de um vídeo do canal. Devolve { tipo: 'id'|'handle'|'caminho'|'video', valor, url }.
 */
function normalizarCanal(entrada) {
  let s = String(entrada || '').trim();
  if (!s) throw new Error('Informe o link do canal do YouTube (ex.: https://www.youtube.com/@canal) ou o @ do canal.');
  if (/^UC[\w-]{22}$/.test(s)) return { tipo: 'id', valor: s, url: `https://www.youtube.com/channel/${s}` };
  if (/^@[\w.\-·]+$/u.test(s)) return { tipo: 'handle', valor: s, url: `https://www.youtube.com/${s}` };
  if (!/^https?:\/\//i.test(s)) s = `https://${s.replace(/^\/+/, '')}`;
  let u;
  try { u = new URL(s); } catch { throw new Error('Link inválido. Cole o endereço do canal, por exemplo https://www.youtube.com/@canal.'); }
  const host = u.hostname.replace(/^(www|m|music)\./, '');
  if (host === 'youtu.be') {
    const v = u.pathname.split('/').filter(Boolean)[0];
    if (v) return { tipo: 'video', valor: v, url: `https://www.youtube.com/watch?v=${v}` };
  }
  if (host !== 'youtube.com') throw new Error('Esse link não é do YouTube. Cole o endereço do canal, por exemplo https://www.youtube.com/@canal.');
  const partes = u.pathname.split('/').filter(Boolean).map(decodeURIComponent);
  if (partes[0] === 'watch' && u.searchParams.get('v')) return { tipo: 'video', valor: u.searchParams.get('v'), url: `https://www.youtube.com/watch?v=${u.searchParams.get('v')}` };
  if ((partes[0] === 'shorts' || partes[0] === 'live') && partes[1]) return { tipo: 'video', valor: partes[1], url: `https://www.youtube.com/watch?v=${partes[1]}` };
  if (partes[0] === 'channel' && /^UC[\w-]{22}$/.test(partes[1] || '')) return { tipo: 'id', valor: partes[1], url: `https://www.youtube.com/channel/${partes[1]}` };
  if (partes[0]?.startsWith('@')) return { tipo: 'handle', valor: partes[0], url: `https://www.youtube.com/${encodeURIComponent(partes[0]).replace(/^%40/, '@')}` };
  if ((partes[0] === 'c' || partes[0] === 'user') && partes[1]) return { tipo: 'caminho', valor: `${partes[0]}/${partes[1]}`, url: `https://www.youtube.com/${partes[0]}/${encodeURIComponent(partes[1])}` };
  if (partes.length === 1 && !['feed', 'results', 'playlist', 'watch'].includes(partes[0])) return { tipo: 'caminho', valor: partes[0], url: `https://www.youtube.com/${encodeURIComponent(partes[0])}` };
  throw new Error('Não reconheci o canal nesse link. Use o endereço da página do canal (com @) ou o id que começa com UC.');
}

// Extrai um objeto JSON literal que começa logo depois de `marcador` (ex.: "ytInitialData = ").
function extrairJson(html, marcador) {
  const i = html.indexOf(marcador);
  if (i < 0) return null;
  const ini = html.indexOf('{', i + marcador.length);
  if (ini < 0) return null;
  let prof = 0, str = false, esc = false;
  for (let k = ini; k < html.length; k++) {
    const c = html[k];
    if (str) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') str = false; continue; }
    if (c === '"') str = true;
    else if (c === '{') prof++;
    else if (c === '}' && --prof === 0) { try { return JSON.parse(html.slice(ini, k + 1)); } catch { return null; } }
  }
  return null;
}

function segundosDeTempo(t) {
  const p = String(t).trim().replace(',', '.').split(':').map(Number);
  if (p.some((n) => Number.isNaN(n))) return 0;
  return p.reduce((a, n) => a * 60 + n, 0);
}

// WebVTT (inclusive as legendas automáticas "roladas" do YouTube, que repetem a linha anterior).
function parseVtt(texto) {
  const segs = [];
  const blocos = String(texto || '').replace(/\r/g, '').split(/\n{2,}/);
  for (const b of blocos) {
    const linhas = b.split('\n');
    const k = linhas.findIndex((l) => l.includes('-->'));
    if (k < 0) continue;
    const inicio = segundosDeTempo(linhas[k].split('-->')[0]);
    const txt = linhas.slice(k + 1).map((l) => decodificarEntidades(l.replace(/<[^>]+>/g, '')).trim()).filter(Boolean);
    for (const l of txt) segs.push({ inicio, texto: l });
  }
  return dedupe(segs);
}

// Formato json3 do timedtext do YouTube.
function parseJson3(texto) {
  let j;
  try { j = typeof texto === 'string' ? JSON.parse(texto) : texto; } catch { return []; }
  const segs = [];
  for (const ev of j?.events || []) {
    if (!ev.segs) continue;
    const t = ev.segs.map((s) => s.utf8 || '').join('').replace(/\s+/g, ' ').trim();
    if (t) segs.push({ inicio: (ev.tStartMs || 0) / 1000, texto: t });
  }
  return dedupe(segs);
}

// XML do timedtext (formato antigo <text start dur> e srv3 <p t d><s>).
function parseXml(texto) {
  const segs = [];
  const s = String(texto || '');
  for (const m of s.matchAll(/<text[^>]*\bstart="([\d.]+)"[^>]*>([\s\S]*?)<\/text>/g)) {
    const t = decodificarEntidades(decodificarEntidades(m[2]).replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
    if (t) segs.push({ inicio: Number(m[1]), texto: t });
  }
  if (!segs.length) {
    for (const m of s.matchAll(/<p[^>]*\bt="(\d+)"[^>]*>([\s\S]*?)<\/p>/g)) {
      const t = decodificarEntidades(m[2].replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
      if (t) segs.push({ inicio: Number(m[1]) / 1000, texto: t });
    }
  }
  return dedupe(segs);
}

function parseLegenda(texto) {
  const s = String(texto || '').trim();
  if (!s) return [];
  if (s.startsWith('{')) return parseJson3(s);
  if (/^WEBVTT/.test(s) || /\d\d:\d\d[.,]\d{3}\s*-->/.test(s)) return parseVtt(s);
  if (s.startsWith('<')) return parseXml(s);
  return [];
}

// Remove repetições consecutivas (legenda automática repete a linha anterior a cada bloco).
function dedupe(segs) {
  const out = [];
  for (const sg of segs) {
    const ant = out[out.length - 1];
    if (ant && (ant.texto === sg.texto || ant.texto.endsWith(sg.texto))) continue;
    if (ant && sg.texto.startsWith(ant.texto)) { ant.texto = sg.texto; continue; }
    out.push({ ...sg });
  }
  return out;
}

function textoCorrido(segs) { return segs.map((s) => s.texto).join(' ').replace(/\[(música|music|aplausos|applause|risos|laughter)\]/gi, ' ').replace(/\s+/g, ' ').trim(); }
function trechoInicial(segs, ate = 15) { return textoCorrido(segs.filter((s) => s.inicio < ate)); }

function fmtDuracao(seg) {
  const n = Math.round(Number(seg) || 0);
  if (!n) return 'desconhecida';
  const h = Math.floor(n / 3600), m = Math.floor((n % 3600) / 60), s = n % 60;
  return h ? `${h}h${String(m).padStart(2, '0')}min` : `${m}min${String(s).padStart(2, '0')}s`;
}

// Nome seguro para pasta (Windows não aceita : * ? " < > | e barras).
function nomePasta(nome) { return String(nome || 'Canal').replace(/[\\/:*?"<>|#^[\]]+/g, ' ').replace(/\.+$/, '').replace(/\s+/g, ' ').trim().slice(0, 60) || 'Canal'; }
function rotuloLink(s) { return String(s || '').replace(/[|[\]#^]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90); }

// Frequência de postagem a partir das datas (ISO) dos vídeos.
function frequencia(datas) {
  const ds = datas.map((d) => new Date(d)).filter((d) => !Number.isNaN(d.getTime())).sort((a, b) => b - a);
  if (ds.length < 2) return { videos: ds.length, texto: 'Datas insuficientes para calcular a frequência.' };
  const dias = (ds[0] - ds[ds.length - 1]) / 86400000;
  const intervalo = dias / (ds.length - 1);
  const porSemana = intervalo > 0 ? 7 / intervalo : ds.length;
  const NOMES = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
  const cont = {};
  for (const d of ds) { const n = NOMES[d.getUTCDay()]; cont[n] = (cont[n] || 0) + 1; }
  const dist = Object.entries(cont).sort((a, b) => b[1] - a[1]).map(([n, c]) => `${n} (${c})`).join(', ');
  if (dias < 2) return { videos: ds.length, periodoDias: Math.round(dias), texto: `${ds.length} vídeos publicados em menos de 2 dias (amostra curta demais para medir a frequência; estude mais vídeos). Mais recente: ${ds[0].toISOString().slice(0, 10)}.` };
  return {
    videos: ds.length, periodoDias: Math.round(dias), intervaloMedioDias: Number(intervalo.toFixed(1)), porSemana: Number(porSemana.toFixed(1)),
    texto: `${ds.length} vídeos em ${Math.round(dias)} dias: em média 1 a cada ${intervalo.toFixed(1)} dias (~${porSemana.toFixed(1)} por semana). Dias da semana: ${dist}. Mais recente: ${ds[0].toISOString().slice(0, 10)}.`,
  };
}

// ---------------- rede ----------------

async function baixarTexto(url, { timeout = 20000, metodo = 'GET', corpo, headers = {} } = {}) {
  let r;
  try {
    r = await fetch(url, { method: metodo, headers: { ...HEADERS, ...headers }, body: corpo, signal: AbortSignal.timeout(timeout), redirect: 'follow' });
  } catch (e) {
    if (e.name === 'TimeoutError' || e.name === 'AbortError') throw new Error('O YouTube demorou demais para responder. Verifique a internet e tente de novo.');
    throw new Error(`Não consegui acessar o YouTube (${e.cause?.code || e.message}). Verifique a internet.`);
  }
  const t = await r.text();
  if (r.status === 429) throw new Error('O YouTube limitou as requisições por agora (erro 429). Espere alguns minutos e tente de novo.');
  if (!r.ok) { const e = new Error(`O YouTube respondeu com erro ${r.status}.`); e.status = r.status; throw e; }
  return t;
}

async function resolverCanal(entrada) {
  const alvo = normalizarCanal(entrada);
  let url = alvo.url;
  if (alvo.tipo === 'video') {
    const html = await baixarTexto(`${alvo.url}&hl=pt-BR`);
    const pr = extrairJson(html, 'ytInitialPlayerResponse = ');
    const id = pr?.videoDetails?.channelId || html.match(/"channelId":"(UC[\w-]{22})"/)?.[1];
    if (!id) throw new Error('Não consegui descobrir o canal a partir desse vídeo.');
    url = `https://www.youtube.com/channel/${id}`;
  }
  let html;
  try { html = await baixarTexto(`${url}${url.includes('?') ? '&' : '?'}hl=pt-BR`); } catch (e) {
    if (e.status === 404) throw new Error('Canal não encontrado. Confira o link ou o @ do canal.');
    throw e;
  }
  const id = html.match(/<link rel="canonical" href="https:\/\/www\.youtube\.com\/channel\/(UC[\w-]{22})"/)?.[1]
    || html.match(/"externalId":"(UC[\w-]{22})"/)?.[1]
    || html.match(/"channelId":"(UC[\w-]{22})"/)?.[1]
    || (alvo.tipo === 'id' ? alvo.valor : null);
  if (!id) throw new Error('Não encontrei o id do canal nessa página. Confira se o link é da página do canal.');
  const nome = decodificarEntidades(html.match(/<meta property="og:title" content="([^"]*)"/)?.[1] || html.match(/<title>([^<]*)<\/title>/)?.[1]?.replace(/\s*-\s*YouTube\s*$/, '') || '').trim() || id;
  const handle = html.match(/"canonicalBaseUrl":"\/(@[^"]+)"/)?.[1] || (alvo.tipo === 'handle' ? alvo.valor : null);
  const descricao = decodificarEntidades(html.match(/<meta property="og:description" content="([^"]*)"/)?.[1] || '').trim();
  return { id, nome, handle, descricao, url: handle ? `https://www.youtube.com/${handle}` : `https://www.youtube.com/channel/${id}` };
}

// Percorre o ytInitialData juntando vídeos (renderer clássico e o novo lockupViewModel).
function videosDoInitialData(data) {
  const out = [];
  const vistos = new Set();
  const visitar = (o) => {
    if (!o || typeof o !== 'object') return;
    if (Array.isArray(o)) { for (const x of o) visitar(x); return; }
    const r = o.playlistVideoRenderer || o.gridVideoRenderer || o.videoRenderer;
    if (r?.videoId && !vistos.has(r.videoId)) {
      vistos.add(r.videoId);
      out.push({ id: r.videoId, titulo: r.title?.runs?.map((x) => x.text).join('') || r.title?.simpleText || '', duracaoSeg: Number(r.lengthSeconds) || segundosDeTempo(r.lengthText?.simpleText || '0') || 0 });
      return;
    }
    const l = o.lockupViewModel;
    if (l?.contentId && l.contentType === 'LOCKUP_CONTENT_TYPE_VIDEO' && !vistos.has(l.contentId)) {
      vistos.add(l.contentId);
      out.push({ id: l.contentId, titulo: l.metadata?.lockupMetadataViewModel?.title?.content || '', duracaoSeg: 0 });
      return;
    }
    for (const v of Object.values(o)) visitar(v);
  };
  visitar(data);
  return out;
}

function parseRss(xml) {
  const out = [];
  for (const m of String(xml).matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
    const e = m[1];
    const id = e.match(/<yt:videoId>([^<]+)<\/yt:videoId>/)?.[1];
    if (!id) continue;
    out.push({ id, titulo: decodificarEntidades(e.match(/<title>([^<]*)<\/title>/)?.[1] || ''), publicado: e.match(/<published>([^<]+)<\/published>/)?.[1] || null });
  }
  return out;
}

async function listarVideosScrape(canalId, limite) {
  const lista = [];
  const erros = [];
  try {
    const html = await baixarTexto(`https://www.youtube.com/playlist?list=UU${canalId.slice(2)}&hl=pt-BR`);
    lista.push(...videosDoInitialData(extrairJson(html, 'ytInitialData = ')));
  } catch (e) { erros.push(e.message); }
  let rss = [];
  try { rss = parseRss(await baixarTexto(`https://www.youtube.com/feeds/videos.xml?channel_id=${canalId}`, { timeout: 15000 })); } catch (e) { erros.push(e.message); }
  const porId = new Map(rss.map((v) => [v.id, v]));
  if (!lista.length) lista.push(...rss.map((v) => ({ id: v.id, titulo: v.titulo, duracaoSeg: 0 })));
  return { videos: lista.slice(0, limite).map((v) => ({ ...v, publicado: porId.get(v.id)?.publicado || null })), erros };
}

// ---------------- yt-dlp (baixado sob demanda) ----------------

function nomeBinario() { return process.platform === 'win32' ? 'yt-dlp.exe' : process.platform === 'darwin' ? 'yt-dlp_macos' : 'yt-dlp'; }
function caminhoYtDlp() { return path.join(require('./store').DATA_DIR, 'bin', process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp'); }

function executar(bin, args, timeout = 120000) {
  return new Promise((ok, falha) => {
    execFile(bin, args, { windowsHide: true, timeout, maxBuffer: 64 * 1024 * 1024 }, (e, stdout, stderr) => {
      if (e) {
        const msg = e.killed ? 'o yt-dlp demorou demais e foi interrompido' : (String(stderr || '').trim().split('\n').filter((l) => /ERROR/.test(l)).pop() || e.message);
        return falha(new Error(String(msg).replace(/^ERROR:\s*/, '').slice(0, 400)));
      }
      ok(String(stdout));
    });
  });
}

let ytdlpPronto = null;
async function garantirYtDlp(aviso = () => {}) {
  if (ytdlpPronto) return ytdlpPronto;
  const destino = caminhoYtDlp();
  if (fs.existsSync(destino)) return (ytdlpPronto = destino);
  try { await executar('yt-dlp', ['--version'], 15000); return (ytdlpPronto = 'yt-dlp'); } catch { /* não está no PATH: baixa */ }
  aviso('Baixando o yt-dlp (só na primeira vez, ~15 MB)...');
  fs.mkdirSync(path.dirname(destino), { recursive: true });
  const url = `https://github.com/yt-dlp/yt-dlp/releases/latest/download/${nomeBinario()}`;
  let r;
  try { r = await fetch(url, { headers: { 'User-Agent': UA }, redirect: 'follow', signal: AbortSignal.timeout(180000) }); } catch (e) { throw new Error(`Não consegui baixar o yt-dlp do GitHub (${e.cause?.code || e.message}). Verifique a internet.`); }
  if (!r.ok) throw new Error(`Não consegui baixar o yt-dlp do GitHub (erro ${r.status}).`);
  const buf = Buffer.from(await r.arrayBuffer());
  if (buf.length < 1_000_000) throw new Error('O download do yt-dlp veio incompleto. Tente de novo.');
  const tmp = `${destino}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, buf, { mode: 0o755 });
  fs.renameSync(tmp, destino);
  try { fs.chmodSync(destino, 0o755); } catch { /* windows */ }
  return (ytdlpPronto = destino);
}

async function listarVideosYtDlp(canal, limite, aviso, idioma = 'pt') {
  const bin = await garantirYtDlp(aviso);
  const out = await executar(bin, ['--flat-playlist', '-J', '--playlist-end', String(limite), '--extractor-args', `youtube:lang=${idioma}`, '--no-warnings', `https://www.youtube.com/channel/${canal.id}/videos`], 180000);
  const j = JSON.parse(out);
  return (j.entries || []).filter((e) => e?.id).slice(0, limite).map((e) => ({ id: e.id, titulo: e.title || '', duracaoSeg: Number(e.duration) || 0, publicado: e.timestamp ? new Date(e.timestamp * 1000).toISOString() : null }));
}

async function legendaYtDlp(videoId, idioma, aviso) {
  const bin = await garantirYtDlp(aviso);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agentudo-yt-'));
  try {
    await executar(bin, ['--skip-download', '--write-subs', '--write-auto-subs', '--sub-langs', `${idioma},${idioma}-orig,${idioma}.*,en,en-orig,en.*`, '--sub-format', 'vtt/best', '--no-warnings', '-o', path.join(dir, '%(id)s.%(ext)s'), `https://www.youtube.com/watch?v=${videoId}`], 120000);
    const arqs = fs.readdirSync(dir).filter((f) => /\.(vtt|srv3|json3|ttml|srt)$/.test(f));
    const pref = arqs.find((f) => f.includes(`.${idioma}.`)) || arqs.find((f) => f.includes(`.${idioma}`)) || arqs[0];
    if (!pref) return null;
    const segs = parseLegenda(fs.readFileSync(path.join(dir, pref), 'utf8'));
    return segs.length ? { segmentos: segs, via: 'legenda do YouTube (yt-dlp)' } : null;
  } finally { fs.rm(dir, { recursive: true, force: true }, () => {}); }
}

async function transcreverAudio(videoId, idioma, aviso) {
  const bin = await garantirYtDlp(aviso);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agentudo-yt-'));
  try {
    await executar(bin, ['-f', 'bestaudio[ext=m4a]/bestaudio', '--no-playlist', '--no-warnings', '-o', path.join(dir, 'audio.%(ext)s'), `https://www.youtube.com/watch?v=${videoId}`], 15 * 60000);
    const arq = fs.readdirSync(dir).find((f) => f.startsWith('audio.') && !f.endsWith('.part'));
    if (!arq) return null;
    const r = await require('./media').transcrever({ arquivo: path.join(dir, arq), formato: 'text', idioma });
    const segs = (r.segmentos || []).map((s) => ({ inicio: Number(s.inicio) || 0, texto: String(s.texto || '').trim() })).filter((s) => s.texto);
    return { segmentos: segs.length ? segs : [{ inicio: 0, texto: r.texto || '' }], via: `transcrição do áudio (${r.via || 'Whisper'})` };
  } finally { fs.rm(dir, { recursive: true, force: true }, () => {}); }
}

// ---------------- legendas sem yt-dlp ----------------

function escolherTrilha(trilhas, idioma) {
  const ts = (trilhas || []).filter((t) => t?.baseUrl);
  const ling = (t) => String(t.languageCode || '').toLowerCase();
  const auto = (t) => t.kind === 'asr';
  return ts.find((t) => ling(t).startsWith(idioma) && !auto(t)) || ts.find((t) => ling(t).startsWith(idioma)) || ts.find((t) => !auto(t)) || ts[0] || null;
}

async function baixarTrilha(baseUrl) {
  const absoluta = baseUrl.startsWith('http') ? baseUrl : `https://www.youtube.com${baseUrl}`;
  const semFmt = absoluta.replace(/&fmt=[^&]*/g, '');
  for (const url of [`${semFmt}&fmt=json3`, semFmt]) {
    try { const segs = parseLegenda(await baixarTexto(url, { timeout: 20000 })); if (segs.length) return segs; } catch { /* tenta o próximo formato */ }
  }
  return [];
}

async function infoVideo(videoId) {
  const html = await baixarTexto(`https://www.youtube.com/watch?v=${videoId}&hl=pt-BR`);
  const pr = extrairJson(html, 'ytInitialPlayerResponse = ') || {};
  const vd = pr.videoDetails || {};
  const mf = pr.microformat?.playerMicroformatRenderer || {};
  return {
    titulo: vd.title || '', duracaoSeg: Number(vd.lengthSeconds) || 0, views: Number(vd.viewCount) || null,
    descricao: String(vd.shortDescription || '').slice(0, 1500), publicado: mf.publishDate || mf.uploadDate || null,
    categoria: mf.category || null, aoVivo: !!vd.isLiveContent,
    trilhas: pr.captions?.playerCaptionsTracklistRenderer?.captionTracks || [],
    chave: html.match(/"INNERTUBE_API_KEY":"([^"]+)"/)?.[1] || null,
    status: pr.playabilityStatus?.status || null,
  };
}

// Mesmo caminho usado pela youtube-transcript-api: o player do app Android devolve links de legenda que funcionam sem token.
async function trilhasAndroid(videoId, chave) {
  const corpo = JSON.stringify({ context: { client: { clientName: 'ANDROID', clientVersion: '20.10.38', hl: 'pt', gl: 'BR' } }, videoId });
  const url = `https://www.youtube.com/youtubei/v1/player${chave ? `?key=${chave}` : ''}`;
  const t = await baixarTexto(url, { metodo: 'POST', corpo, timeout: 20000, headers: { 'Content-Type': 'application/json', 'User-Agent': 'com.google.android.youtube/20.10.38 (Linux; U; Android 14) gzip' } });
  const j = JSON.parse(t);
  return j.captions?.playerCaptionsTracklistRenderer?.captionTracks || [];
}

/**
 * Transcrição de um vídeo. Tenta, em ordem: player Android -> legenda da página -> yt-dlp -> áudio + Whisper.
 * Devolve { segmentos, texto, inicio15, via, info, avisos }.
 */
async function transcricaoVideo(videoId, { idioma = 'pt', usarWhisper = true, aviso = () => {}, info: infoPrevia } = {}) {
  const avisos = [];
  let info = infoPrevia || null;
  if (!info) { try { info = await infoVideo(videoId); } catch (e) { avisos.push(`página do vídeo: ${e.message}`); info = { trilhas: [] }; } }
  let r = null;
  const deTrilha = async (t) => {
    if (!t) return null;
    const segs = await baixarTrilha(t.baseUrl);
    return segs.length ? { segmentos: segs, via: `legenda do YouTube${t.kind === 'asr' ? ' (automática)' : ''} [${t.languageCode}]` } : null;
  };
  // 1) player Android: hoje é o caminho que funciona (os links da página web costumam exigir token e voltam vazios)
  try { r = await deTrilha(escolherTrilha(await trilhasAndroid(videoId, info.chave), idioma)); } catch (e) { avisos.push(`legendas (player): ${e.message}`); }
  // 2) links de legenda da própria página do vídeo
  if (!r) { try { r = await deTrilha(escolherTrilha(info.trilhas, idioma)); } catch (e) { avisos.push(`legendas (página): ${e.message}`); } }
  if (!r) {
    try { r = await legendaYtDlp(videoId, idioma, aviso); } catch (e) { avisos.push(`yt-dlp (legendas): ${e.message}`); }
  }
  if (!r && usarWhisper) {
    if (info.duracaoSeg && info.duracaoSeg > MAX_WHISPER_SEG) avisos.push(`sem legenda e longo demais (${fmtDuracao(info.duracaoSeg)}) para transcrever o áudio no computador`);
    else {
      aviso('Sem legenda: baixando o áudio para transcrever...');
      try { r = await transcreverAudio(videoId, idioma, aviso); } catch (e) { avisos.push(`transcrição do áudio: ${e.message}`); }
    }
  }
  const segmentos = r?.segmentos || [];
  return { segmentos, texto: textoCorrido(segmentos), inicio15: trechoInicial(segmentos), via: r?.via || null, info, avisos };
}

// ---------------- estudo do canal ----------------

const SYSTEM = 'Você é o Agentudo, estrategista de conteúdo. Analise canais de referência para aprender técnicas replicáveis, sem copiar o conteúdo. Responda em português do Brasil, em Markdown, de forma objetiva.';

function promptVideo(canal, v, t) {
  const transcricao = t.texto ? t.texto.slice(0, MAX_TRANSCRICAO_LLM) + (t.texto.length > MAX_TRANSCRICAO_LLM ? ' [...transcrição cortada]' : '') : '';
  return `Canal: ${canal.nome}
Vídeo: "${v.titulo}" (${v.url})
Publicado: ${v.publicado || 'desconhecido'} · Duração: ${fmtDuracao(v.duracaoSeg)}${v.views ? ` · ${v.views} visualizações` : ''}
Descrição (trecho): """${(v.descricao || '').slice(0, 800)}"""
Primeiros 15 segundos (fala): """${t.inicio15 || '(indisponível)'}"""
Transcrição: """${transcricao || '(sem transcrição disponível: analise só pelo título e pela descrição e avise isso no resumo)'}"""

Escreva o resumo deste vídeo com exatamente estas seções:
## Tema
## Gancho (primeiros 15 s): o que é dito/prometido e por que prende
## Estrutura (blocos em ordem, com o papel de cada um)
## CTA (qual, onde aparece e como é pedido)
## Falas marcantes (até 5, curtas, entre aspas)
## Formato e duração (short ou longo, estilo, ${fmtDuracao(v.duracaoSeg)})
## O que dá para aproveitar (2 a 3 tópicos)`;
}

function contextoUsuario() {
  try { return require('./memory').baseContext(1500).slice(0, 4000); } catch { return ''; }
}

function promptPlaybook(canal, itens, freq) {
  const lista = itens.map((x, i) => `${i + 1}. "${x.titulo}" · ${x.publicado ? String(x.publicado).slice(0, 10) : 's/ data'} · ${fmtDuracao(x.duracaoSeg)}${x.views ? ` · ${x.views} views` : ''}`).join('\n');
  const resumos = itens.map((x, i) => `### ${i + 1}. ${x.titulo}\n${String(x.resumo || '').slice(0, 2500)}`).join('\n\n');
  const ctx = contextoUsuario();
  return `Você estudou ${itens.length} vídeos recentes do canal de referência "${canal.nome}" (${canal.url}).
${canal.descricao ? `Descrição do canal: ${canal.descricao.slice(0, 500)}\n` : ''}Frequência calculada pelas datas: ${freq.texto}

Vídeos (mais recente primeiro):
${lista}

Resumos por vídeo:
${resumos}

${ctx ? `Contexto do usuário (para adaptar as ideias):\n"""${ctx}"""\n` : ''}
Monte o playbook do canal com exatamente estas seções:
## Visão geral (3 linhas: quem fala, para quem, qual promessa)
## Ganchos que se repetem (padrões com exemplos reais dos vídeos)
## Estruturas recorrentes (esqueleto típico, passo a passo)
## Formatos (durações, shorts x longos, séries, estilo de gravação)
## Temas e pilares
## Padrões de título (fórmulas, com exemplos)
## Frequência de postagem
## O que copiar (técnicas, não conteúdo)
## O que evitar
## 10 ideias adaptadas para mim (título provisório + gancho de uma linha + formato)
## Tags (5 palavras-chave)`;
}

function lerCanais() { return require('./store').readJson(ARQ_CANAIS, []); }

function registrarReferencia(canal, playbook, notaPlaybook, videos) {
  const store = require('./store');
  const refs = store.readJson('referencias.json', []);
  const anterior = refs.find((r) => r.tipo === 'canal-youtube' && r.canalId === canal.id);
  const item = {
    id: anterior?.id || crypto.randomUUID(), tipo: 'canal-youtube', canalId: canal.id, url: canal.url,
    titulo: `Canal: ${canal.nome}`, arquivo: canal.url, em: new Date().toISOString(),
    duracao: videos.reduce((a, v) => a + (v.duracaoSeg || 0), 0), cortes: 0, cortesPorMinuto: 0,
    videos: videos.length, analise: playbook, nota: notaPlaybook || null,
  };
  store.writeJson('referencias.json', [item, ...refs.filter((r) => r.id !== item.id)].slice(0, 300));
  return item;
}

/**
 * Estuda um canal: opcoes { url, limite = 15 (máx. 50), idioma = 'pt', usarWhisper = true }.
 * job: id para os eventos de progresso ('progresso' { job, pct, msg }).
 */
async function estudarCanal(opcoes = {}, job = null) {
  const motor = require('./motor');
  const llm = require('./llm');
  const memory = require('./memory');
  const { url, idioma = 'pt', usarWhisper = true } = typeof opcoes === 'string' ? { url: opcoes } : opcoes;
  const limite = Math.max(1, Math.min(LIMITE_MAX, Math.round(Number(opcoes.limite) || LIMITE_PADRAO)));
  const progresso = (pct, msg) => { try { motor.emitir('progresso', { job, pct: Math.round(pct), msg }); } catch { /* sem janela */ } };
  const avisos = [];

  progresso(2, 'Encontrando o canal...');
  const canal = await resolverCanal(url);
  progresso(5, `Listando os vídeos de ${canal.nome}...`);
  let { videos, erros } = await listarVideosScrape(canal.id, limite);
  if (!videos.length) {
    try { videos = await listarVideosYtDlp(canal, limite, (m) => progresso(6, m), idioma); } catch (e) { erros.push(`yt-dlp: ${e.message}`); }
  }
  if (!videos.length) throw new Error(`Não consegui listar os vídeos desse canal. ${erros.join(' / ')}`.trim());

  const pasta = `Referencias/Canais/${nomePasta(canal.nome)}`;
  let vaultOk = true;
  const itens = [];
  const total = videos.length;
  for (let i = 0; i < total; i++) {
    const v = { ...videos[i], url: `https://www.youtube.com/watch?v=${videos[i].id}` };
    const base = 8 + (i / total) * 77;
    const passo = 77 / total;
    const rotulo = `Vídeo ${i + 1} de ${total}`;
    progresso(base, `${rotulo}: lendo a legenda de "${(v.titulo || v.id).slice(0, 60)}"...`);
    const t = await transcricaoVideo(v.id, { idioma, usarWhisper, aviso: (m) => progresso(base + passo * 0.2, `${rotulo}: ${m}`) });
    const inf = t.info || {};
    Object.assign(v, { titulo: inf.titulo || v.titulo || v.id, duracaoSeg: inf.duracaoSeg || v.duracaoSeg || 0, views: inf.views || null, descricao: inf.descricao || '', publicado: inf.publicado || v.publicado || null });
    if (!t.texto) avisos.push(`"${v.titulo}": sem transcrição (${t.avisos.join('; ') || 'sem legenda'})`);

    progresso(base + passo * 0.5, `${rotulo}: resumindo...`);
    let resumo;
    try { resumo = await llm.completar({ prompt: promptVideo(canal, v, t), system: SYSTEM }); } catch (e) { resumo = `(não consegui resumir: ${e.message})`; avisos.push(`"${v.titulo}": resumo falhou (${e.message})`); }

    let nota = null;
    if (vaultOk) {
      const conteudo = `Canal: [${canal.nome}](${canal.url})\nVídeo: ${v.url}\nPublicado: ${v.publicado || 'desconhecido'} · Duração: ${fmtDuracao(v.duracaoSeg)}${v.views ? ` · ${v.views} visualizações` : ''}\nTranscrição: ${t.via || 'indisponível'}\n\n${resumo}\n\n### Transcrição\n${t.texto ? t.texto.slice(0, 40000) : 'Indisponível.'}`;
      try { nota = memory.saveNote({ titulo: v.titulo, conteudo, pasta, tags: ['referencia', 'youtube', `canal/${memory.slug(canal.nome)}`] }).caminho; } catch (e) { vaultOk = false; avisos.push(`Notas não salvas na memória: ${e.message}`); }
    }
    itens.push({ ...v, resumo, via: t.via, nota, temTranscricao: !!t.texto });
    if (i < total - 1) await new Promise((r) => setTimeout(r, 800)); // gentileza com o YouTube
  }

  progresso(88, 'Montando o playbook do canal...');
  const freq = frequencia(itens.map((x) => x.publicado).filter(Boolean));
  const playbook = await llm.completar({ prompt: promptPlaybook(canal, itens, freq), system: SYSTEM });

  progresso(95, 'Salvando o playbook na memória...');
  let notaPlaybook = null;
  if (vaultOk) {
    const links = itens.map((x) => `- ${x.nota ? `[[${x.nota.replace(/\.md$/, '')}|${rotuloLink(x.titulo)}]]` : rotuloLink(x.titulo)} · ${x.publicado ? String(x.publicado).slice(0, 10) : 's/ data'} · ${fmtDuracao(x.duracaoSeg)} · ${x.url}${x.temTranscricao ? '' : ' (sem transcrição)'}`).join('\n');
    const conteudo = `Canal: [${canal.nome}](${canal.url})\nEstudado em: ${memory.hoje()} · ${itens.length} vídeos · ${freq.texto}\n\n${playbook}\n\n## Vídeos estudados\n${links}`;
    try { notaPlaybook = memory.saveNote({ titulo: `Playbook do canal ${canal.nome}`, conteudo, pasta, tags: ['referencia', 'youtube', 'playbook', `canal/${memory.slug(canal.nome)}`] }).caminho; } catch (e) { avisos.push(`Playbook não salvo na memória: ${e.message}`); }
  }

  const ref = registrarReferencia(canal, playbook, notaPlaybook, itens);
  const store = require('./store');
  const registro = { canalId: canal.id, nome: canal.nome, url: canal.url, em: new Date().toISOString(), videos: itens.length, nota: notaPlaybook, pasta: notaPlaybook ? path.posix.dirname(notaPlaybook) : null, referenciaId: ref.id };
  store.writeJson(ARQ_CANAIS, [registro, ...lerCanais().filter((c) => c.canalId !== canal.id)].slice(0, 100));
  progresso(100, 'Pronto.');
  return {
    canal, playbook, nota: notaPlaybook, pasta: registro.pasta, referenciaId: ref.id, frequencia: freq, avisos,
    videos: itens.map(({ id, titulo, url: u, publicado, duracaoSeg, via, nota }) => ({ id, titulo, url: u, publicado, duracaoSeg, via, nota })),
  };
}

const api = {
  'youtube.estudarCanal': (opcoes, job) => estudarCanal(opcoes, job),
  'youtube.canais': () => lerCanais(),
};

const ferramentas = [{
  name: 'estudar_canal_youtube',
  description: 'Estuda um canal de referência do YouTube: lista os vídeos mais recentes, lê as legendas do próprio YouTube (sem Whisper; usa transcrição do áudio só se não houver legenda), resume cada vídeo e cria um playbook do canal (ganchos, estruturas, formatos, temas, padrões de título, frequência, o que copiar e evitar, 10 ideias adaptadas). Salva tudo na memória em Referencias/Canais/<canal> e na tela Referências. Demora alguns minutos (cerca de 20 a 40 s por vídeo).',
  parameters: {
    type: 'object',
    properties: {
      url: { type: 'string', description: 'link do canal (https://www.youtube.com/@canal), @handle, id UC... ou link de um vídeo do canal' },
      limite: { type: 'number', description: `quantos vídeos recentes estudar (padrão ${LIMITE_PADRAO}, máximo ${LIMITE_MAX})` },
      idioma: { type: 'string', description: 'idioma preferido das legendas (padrão pt)' },
    },
    required: ['url'],
  },
  executar: async (args) => {
    const r = await estudarCanal({ url: args.url, limite: args.limite, idioma: args.idioma || 'pt' }, `ferramenta-${crypto.randomUUID().slice(0, 8)}`);
    return {
      canal: r.canal.nome, url: r.canal.url, nota: r.nota, pasta: r.pasta, frequencia: r.frequencia.texto,
      videos: r.videos.map((v) => ({ titulo: v.titulo, nota: v.nota, transcricao: v.via || 'indisponível' })),
      avisos: r.avisos, playbook: r.playbook.slice(0, 8000),
    };
  },
}];

module.exports = {
  api, ferramentas, estudarCanal, resolverCanal, listarVideosScrape, listarVideosYtDlp, legendaYtDlp, transcricaoVideo, infoVideo, garantirYtDlp,
  // utilitários puros (testes)
  normalizarCanal, extrairJson, parseVtt, parseJson3, parseXml, parseLegenda, parseRss, textoCorrido, trechoInicial, frequencia, nomePasta, decodificarEntidades,
};
