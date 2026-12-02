// Estúdio de mídia: presets de edição de vídeo (ffmpeg) e imagem (sharp), transcrição (Whisper: API ou local)
// e análise de vídeos de referência (quadros + transcrição + ritmo de cortes → playbook salvo na memória).
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const store = require('./store');

function unpacked(p) { return p ? p.replace('app.asar' + path.sep, 'app.asar.unpacked' + path.sep) : p; }
const FFMPEG = unpacked(require('ffmpeg-static'));
const FFPROBE = unpacked(require('ffprobe-static').path);

function run(bin, args, { cwd, onProgress, duracao } = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(bin, args, { cwd, windowsHide: true });
    let out = '', err = '';
    p.stdout.on('data', (d) => { out += d; });
    p.stderr.on('data', (d) => {
      err += d; if (err.length > 2e6) err = err.slice(-1e6);
      const m = String(d).match(/time=(\d+):(\d+):(\d+\.\d+)/);
      if (m && onProgress && duracao) onProgress(Math.min(99, Math.round(((+m[1] * 3600 + +m[2] * 60 + +m[3]) / duracao) * 100)));
    });
    p.on('error', reject);
    p.on('close', (code) => (code === 0 ? resolve({ out, err }) : reject(new Error(`ffmpeg falhou (${code}): ${err.split('\n').slice(-4).join(' ')}`))));
  });
}

async function probe(arquivo) {
  const { out } = await run(FFPROBE, ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', arquivo]);
  const j = JSON.parse(out);
  const v = j.streams.find((s) => s.codec_type === 'video');
  return { duracao: Number(j.format.duration) || 0, largura: v?.width || 0, altura: v?.height || 0, temAudio: j.streams.some((s) => s.codec_type === 'audio') };
}

function saida(arquivo, sufixo, ext) {
  const final = ext || path.extname(arquivo).slice(1) || 'mp4';
  const pastas = require('./store').getSettings().pastas || {};
  const escolhida = /^(jpe?g|png|webp)$/i.test(final) ? pastas.imagem : pastas.video;
  const dir = escolhida || path.join(path.dirname(arquivo), 'Agentudo-editados');
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, `${path.basename(arquivo, path.extname(arquivo))}-${sufixo}.${final}`);
}

const H264 = ['-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart'];
const LOUD = 'loudnorm=I=-14:TP=-1.5:LRA=11';

// ---------------- presets de vídeo ----------------
const VIDEO_PRESETS = {
  'reels-vertical': { nome: 'Reels / Shorts / TikTok (9:16)', ocasiao: 'Transformar vídeo horizontal em vertical com corte central, áudio normalizado.', opcoes: [] },
  'corte-podcast': { nome: 'Corte de podcast', ocasiao: 'Recortar um trecho (início/fim), vertical, voz equalizada e normalizada.', opcoes: ['inicio', 'fim'] },
  'legenda-queimada': { nome: 'Legenda queimada (automática)', ocasiao: 'Transcreve a fala (Whisper, funciona até sem chave de API) e grava legenda grande e legível no vídeo.', opcoes: [] },
  'remover-silencios': { nome: 'Remover silêncios', ocasiao: 'Corta pausas longas — ótimo para vídeos falados e aulas.', opcoes: ['limiarDb'] },
  'tutorial-acelerado': { nome: 'Tutorial acelerado', ocasiao: 'Acelera (1,25×) mantendo o tom da voz, reduz ruído.', opcoes: ['velocidade'] },
  'teaser': { nome: 'Teaser', ocasiao: 'Primeiros segundos com fade in/out para chamada.', opcoes: ['duracao'] },
  'narracao-com-trilha': { nome: 'Narração com trilha', ocasiao: 'Mistura voiceover + trilha com ducking (música abaixa quando a voz entra).', opcoes: ['narracao', 'trilha'] },
  'whatsapp-leve': { nome: 'Leve para WhatsApp', ocasiao: 'Comprime para envio rápido (720p).', opcoes: [] },
  'gif-loop': { nome: 'GIF em loop', ocasiao: 'GIF leve para apresentações e posts.', opcoes: ['inicio', 'duracao'] },
  'youtube-horizontal': { nome: 'YouTube horizontal (16:9)', ocasiao: 'Padroniza 1920×1080 com barras desfocadas se necessário.', opcoes: [] },
};

async function aplicarPresetVideo({ arquivo, preset, opcoes = {} }, onProgress) {
  if (!fs.existsSync(arquivo)) throw new Error('Arquivo de vídeo não encontrado.');
  const info = await probe(arquivo);
  const o = opcoes;
  const vert = "scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1";
  let args, out;
  switch (preset) {
    case 'reels-vertical':
      out = saida(arquivo, 'reels', 'mp4');
      args = ['-y', '-i', arquivo, '-vf', vert, ...(info.temAudio ? ['-af', LOUD] : []), '-r', '30', ...H264, out];
      break;
    case 'corte-podcast': {
      out = saida(arquivo, 'corte', 'mp4');
      const ini = String(o.inicio || '0'); const fim = o.fim ? ['-to', String(o.fim)] : ['-t', '60'];
      args = ['-y', '-ss', ini, ...fim, '-i', arquivo, '-vf', vert, '-af', `highpass=f=80,acompressor=threshold=-18dB:ratio=3,${LOUD}`, ...H264, out];
      break;
    }
    case 'legenda-queimada': {
      const tr = await transcrever({ arquivo, formato: 'srt' }, (p) => onProgress?.(Math.round(p / 2)));
      if (!tr.texto) throw new Error('Não encontrei fala no vídeo para legendar.');
      const dir = path.dirname(tr.srt);
      out = saida(arquivo, 'legendado', 'mp4');
      const estilo = "FontName=Arial,FontSize=13,Bold=1,PrimaryColour=&H00FFFFFF,OutlineColour=&H00000000,BorderStyle=1,Outline=2,Shadow=0,Alignment=2,MarginV=60";
      args = ['-y', '-i', arquivo, '-vf', `subtitles=${path.basename(tr.srt)}:force_style='${estilo}'`, ...H264, out];
      await run(FFMPEG, args, { cwd: dir, onProgress: onProgress && ((p) => onProgress(50 + Math.round(p / 2))), duracao: info.duracao });
      return { saida: out, legenda: tr.srt, transcricao: tr.via };
    }
    case 'remover-silencios': {
      out = saida(arquivo, 'sem-silencio', 'mp4');
      const db = Number(o.limiarDb || -35);
      const { err } = await run(FFMPEG, ['-i', arquivo, '-af', `silencedetect=noise=${db}dB:d=0.6`, '-f', 'null', '-']);
      const starts = [...err.matchAll(/silence_start: ([\d.]+)/g)].map((m) => +m[1]);
      const ends = [...err.matchAll(/silence_end: ([\d.]+)/g)].map((m) => +m[1]);
      const keep = []; let cur = 0;
      starts.forEach((s, i) => { if (s - cur > 0.15) keep.push([cur, s + 0.1]); cur = Math.max(cur, (ends[i] ?? info.duracao) - 0.1); });
      if (info.duracao - cur > 0.15) keep.push([cur, info.duracao]);
      if (!keep.length) throw new Error('Nenhum trecho com fala detectado.');
      const sel = keep.map(([a, b]) => `between(t,${a.toFixed(2)},${b.toFixed(2)})`).join('+');
      args = ['-y', '-i', arquivo, '-vf', `select='${sel}',setpts=N/FRAME_RATE/TB`, '-af', `aselect='${sel}',asetpts=N/SR/TB`, ...H264, out];
      break;
    }
    case 'tutorial-acelerado': {
      const v = Math.min(2, Math.max(1, Number(o.velocidade || 1.25)));
      out = saida(arquivo, `x${v}`, 'mp4');
      args = ['-y', '-i', arquivo, '-vf', `setpts=PTS/${v}`, ...(info.temAudio ? ['-af', `afftdn=nf=-25,atempo=${v},${LOUD}`] : []), ...H264, out];
      break;
    }
    case 'teaser': {
      const d = Number(o.duracao || 15);
      out = saida(arquivo, 'teaser', 'mp4');
      args = ['-y', '-t', String(d), '-i', arquivo, '-vf', `fade=t=in:st=0:d=0.5,fade=t=out:st=${d - 0.8}:d=0.8`, ...(info.temAudio ? ['-af', `afade=t=in:st=0:d=0.5,afade=t=out:st=${d - 0.8}:d=0.8,${LOUD}`] : []), ...H264, out];
      break;
    }
    case 'narracao-com-trilha': {
      if (!o.narracao) throw new Error('Informe o arquivo de narração (voiceover).');
      out = saida(arquivo, 'narrado', 'mp4');
      const inputs = ['-i', arquivo, '-i', o.narracao, ...(o.trilha ? ['-stream_loop', '-1', '-i', o.trilha] : [])];
      const fc = o.trilha
        ? '[1:a]aformat=channel_layouts=stereo,volume=1.0,asplit=2[voz][sc];[2:a]volume=0.35[mus];[mus][sc]sidechaincompress=threshold=0.03:ratio=8:attack=20:release=400[duck];[voz][duck]amix=inputs=2:duration=first,' + LOUD + '[a]'
        : '[1:a]' + LOUD + '[a]';
      args = ['-y', ...inputs, '-filter_complex', fc, '-map', '0:v', '-map', '[a]', '-shortest', ...H264, out];
      break;
    }
    case 'whatsapp-leve':
      out = saida(arquivo, 'whatsapp', 'mp4');
      args = ['-y', '-i', arquivo, '-vf', "scale='if(gt(iw,ih),1280,-2)':'if(gt(iw,ih),-2,1280)'", '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '28', '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', out];
      break;
    case 'gif-loop': {
      out = saida(arquivo, 'loop', 'gif');
      const ini = String(o.inicio || 0), d = String(o.duracao || 4);
      args = ['-y', '-ss', ini, '-t', d, '-i', arquivo, '-vf', 'fps=12,scale=540:-1:flags=lanczos,split[a][b];[a]palettegen[p];[b][p]paletteuse', '-loop', '0', out];
      break;
    }
    case 'youtube-horizontal':
      out = saida(arquivo, 'youtube', 'mp4');
      args = ['-y', '-i', arquivo, '-filter_complex', '[0:v]scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,boxblur=20:2[bg];[0:v]scale=1920:1080:force_original_aspect_ratio=decrease[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2,setsar=1[v]', '-map', '[v]', '-map', '0:a?', ...(info.temAudio ? ['-af', LOUD] : []), ...H264, out];
      break;
    default:
      throw new Error(`Preset de vídeo desconhecido: ${preset}`);
  }
  await run(FFMPEG, args, { onProgress, duracao: info.duracao });
  return { saida: out };
}

// ---------------- presets de imagem ----------------
const IMAGEM_PRESETS = {
  'post-feed': { nome: 'Post de feed (4:5)', ocasiao: '1080×1350, nitidez leve.' },
  'story': { nome: 'Story / Reels capa (9:16)', ocasiao: '1080×1920 com fundo desfocado.' },
  'carrossel-dividir': { nome: 'Carrossel panorâmico', ocasiao: 'Divide uma imagem larga em slides 1080×1350 contínuos.' },
  'thumbnail-youtube': { nome: 'Thumbnail YouTube', ocasiao: '1280×720, contraste e saturação realçados.' },
  'marca-dagua': { nome: 'Marca d’água', ocasiao: 'Aplica logo no canto inferior direito.' },
  'pb-editorial': { nome: 'P&B editorial', ocasiao: 'Preto e branco com contraste para citações.' },
  'comprimir-web': { nome: 'Comprimir para web', ocasiao: 'WebP leve, até 1600 px.' },
  'linkedin-post': { nome: 'Post LinkedIn', ocasiao: '1200×1500 (4:5).' },
};

async function aplicarPresetImagem({ arquivo, preset, opcoes = {} }) {
  const sharp = require('sharp');
  if (!fs.existsSync(arquivo)) throw new Error('Imagem não encontrada.');
  const img = sharp(arquivo).rotate();
  const meta = await img.metadata();
  const outFile = (suf, ext = 'jpg') => saida(arquivo, suf, ext);
  switch (preset) {
    case 'post-feed': { const o = outFile('feed'); await img.resize(1080, 1350, { fit: 'cover', position: 'attention' }).sharpen({ sigma: 0.6 }).jpeg({ quality: 90, mozjpeg: true }).toFile(o); return { saida: o }; }
    case 'linkedin-post': { const o = outFile('linkedin'); await img.resize(1200, 1500, { fit: 'cover', position: 'attention' }).jpeg({ quality: 90, mozjpeg: true }).toFile(o); return { saida: o }; }
    case 'story': {
      const o = outFile('story');
      const fundo = await sharp(arquivo).rotate().resize(1080, 1920, { fit: 'cover' }).blur(40).modulate({ brightness: 0.7 }).toBuffer();
      const frente = await sharp(arquivo).rotate().resize(1080, 1920, { fit: 'inside' }).toBuffer();
      await sharp(fundo).composite([{ input: frente, gravity: 'center' }]).jpeg({ quality: 90 }).toFile(o); return { saida: o };
    }
    case 'carrossel-dividir': {
      const n = Math.max(2, Math.min(10, Number(opcoes.slides) || Math.round(meta.width / (meta.height * 0.8)) || 3));
      const W = 1080 * n, H = 1350;
      const base = await sharp(arquivo).rotate().resize(W, H, { fit: 'cover', position: 'attention' }).toBuffer();
      const saidas = [];
      for (let i = 0; i < n; i++) { const o = outFile(`slide-${i + 1}`); await sharp(base).extract({ left: i * 1080, top: 0, width: 1080, height: H }).jpeg({ quality: 92 }).toFile(o); saidas.push(o); }
      return { saida: saidas[0], saidas };
    }
    case 'thumbnail-youtube': { const o = outFile('thumb'); await img.resize(1280, 720, { fit: 'cover', position: 'attention' }).modulate({ saturation: 1.25 }).linear(1.12, -10).sharpen().jpeg({ quality: 92 }).toFile(o); return { saida: o }; }
    case 'pb-editorial': { const o = outFile('pb'); await img.grayscale().linear(1.25, -25).jpeg({ quality: 92 }).toFile(o); return { saida: o }; }
    case 'comprimir-web': { const o = outFile('web', 'webp'); await img.resize(1600, 1600, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 78 }).toFile(o); return { saida: o }; }
    case 'marca-dagua': {
      if (!opcoes.logo || !fs.existsSync(opcoes.logo)) throw new Error('Escolha o arquivo do logo (PNG com transparência).');
      const o = outFile('marca');
      const w = Math.round((meta.width || 1080) * 0.16);
      const logo = await sharp(opcoes.logo).resize(w).ensureAlpha(0.85).toBuffer();
      await img.composite([{ input: logo, gravity: 'southeast', blend: 'over' }]).jpeg({ quality: 92 }).toFile(o); return { saida: o };
    }
    default: throw new Error(`Preset de imagem desconhecido: ${preset}`);
  }
}

// ---------------- transcrição ----------------
// Ordem: chave da OpenAI (Whisper API) > chave da ElevenLabs (Scribe) > Whisper local (sem chave, roda no computador).
async function extrairAudio(arquivo) {
  const tmp = path.join(os.tmpdir(), `agentudo-${crypto.randomUUID()}.mp3`);
  await run(FFMPEG, ['-y', '-i', arquivo, '-vn', '-ac', '1', '-ar', '16000', '-b:a', '48k', tmp]);
  return tmp;
}

function caminhoSrt(arquivo) { return path.join(path.dirname(saida(arquivo, 'x')), `${path.basename(arquivo, path.extname(arquivo))}.srt`); }

async function transcreverOpenAI({ arquivo, formato, idioma, key }) {
  const audio = await extrairAudio(arquivo);
  try {
    if (fs.statSync(audio).size > 24.5 * 1024 * 1024) throw new Error('Áudio longo demais para uma única transcrição (limite ~25 MB / ~70 min). Corte o vídeo antes.');
    const fd = new FormData();
    fd.append('file', new Blob([fs.readFileSync(audio)], { type: 'audio/mpeg' }), 'audio.mp3');
    fd.append('model', 'whisper-1');
    fd.append('language', idioma);
    fd.append('response_format', formato === 'srt' ? 'srt' : 'verbose_json');
    const r = await fetch('https://api.openai.com/v1/audio/transcriptions', { method: 'POST', headers: { Authorization: `Bearer ${key}` }, body: fd });
    const text = await r.text();
    if (!r.ok) throw new Error(`Whisper: ${text.slice(0, 300)}`);
    if (formato === 'srt') {
      const srt = caminhoSrt(arquivo);
      fs.writeFileSync(srt, text, 'utf8');
      return { srt, texto: text.replace(/^\d+\s*$|^[\d:,]+ --> [\d:,]+$/gm, '').replace(/\n{2,}/g, '\n').trim(), via: 'OpenAI Whisper' };
    }
    const j = JSON.parse(text);
    return { texto: j.text, segmentos: (j.segments || []).map((s) => ({ inicio: s.start, fim: s.end, texto: s.text })), via: 'OpenAI Whisper' };
  } finally { fs.rm(audio, { force: true }, () => {}); }
}

// ElevenLabs Scribe: devolve palavras com tempo; viram trechos para o SRT.
async function transcreverElevenLabs({ arquivo, idioma, key }) {
  const audio = await extrairAudio(arquivo);
  try {
    const fd = new FormData();
    fd.append('file', new Blob([fs.readFileSync(audio)], { type: 'audio/mpeg' }), 'audio.mp3');
    fd.append('model_id', 'scribe_v1');
    fd.append('language_code', idioma === 'pt' ? 'por' : idioma);
    const r = await fetch('https://api.elevenlabs.io/v1/speech-to-text', { method: 'POST', headers: { 'xi-api-key': key }, body: fd });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`Transcrição (ElevenLabs): ${j.detail?.message || j.detail || r.status}`);
    const palavras = (j.words || []).filter((w) => w.type === 'word' && String(w.text || '').trim());
    const segmentos = palavras.map((w) => ({ inicio: w.start, fim: w.end, texto: String(w.text).trim() }));
    return { texto: String(j.text || '').trim(), segmentos, via: 'ElevenLabs Scribe' };
  } finally { fs.rm(audio, { force: true }, () => {}); }
}

/**
 * Transcreve áudio/vídeo. Sem chave de API, usa o Whisper local (o modelo é baixado uma vez).
 * formato 'text' -> { texto, segmentos: [{inicio, fim, texto}] }; formato 'srt' -> { srt (caminho), texto }.
 * onProgress (opcional) recebe 0-100 durante a transcrição local.
 */
async function transcrever({ arquivo, formato = 'text', idioma = 'pt' }, onProgress = () => {}) {
  if (!arquivo || !fs.existsSync(arquivo)) throw new Error('Arquivo de áudio/vídeo não encontrado.');
  const openai = store.getSecret('openaiKey');
  if (openai) return transcreverOpenAI({ arquivo, formato, idioma, key: openai });
  const local = require('./transcricao-local');
  let r;
  const eleven = store.getSecret('elevenlabsKey');
  if (eleven) r = await transcreverElevenLabs({ arquivo, idioma, key: eleven });
  else {
    let ultimo = -1;
    const avisar = (v) => { if (v > ultimo) { ultimo = v; onProgress(v); } };
    r = await local.transcreverLocal(arquivo, {
      idioma,
      // 0-40: download do modelo (só na primeira vez); 45: transcrevendo
      onProgress: (p) => avisar(p.fase === 'baixando' ? Math.min(40, Math.round(p.pct * 0.4)) : 45),
    });
    r.via = `Whisper local (${local.modelo()})`;
  }
  if (formato === 'srt') {
    const srt = caminhoSrt(arquivo);
    fs.writeFileSync(srt, local.montarSrt(r.segmentos), 'utf8');
    return { srt, texto: r.texto, via: r.via };
  }
  return { texto: r.texto, segmentos: r.segmentos, via: r.via };
}

// ---------------- análise de vídeo de referência ----------------
async function analisarReferencia({ arquivo, contexto = '' }, onProgress = () => {}) {
  const llm = require('./llm');
  const memory = require('./memory');
  onProgress(5);
  const info = await probe(arquivo);
  // ritmo de cortes
  const { err } = await run(FFMPEG, ['-i', arquivo, '-vf', "select='gt(scene,0.32)',showinfo", '-an', '-f', 'null', '-']);
  const cortes = [...err.matchAll(/pts_time:([\d.]+)/g)].map((m) => Number(Number(m[1]).toFixed(2)));
  onProgress(30);
  // quadros-chave (até 10)
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agentudo-ref-'));
  const n = Math.min(10, Math.max(4, Math.round(info.duracao / 6)));
  await run(FFMPEG, ['-y', '-i', arquivo, '-vf', `fps=${(n / Math.max(info.duracao, 1)).toFixed(4)},scale=512:-2`, '-frames:v', String(n), '-q:v', '4', path.join(dir, 'f%02d.jpg')]);
  const quadros = fs.readdirSync(dir).filter((f) => f.endsWith('.jpg')).sort().map((f) => fs.readFileSync(path.join(dir, f)).toString('base64'));
  onProgress(50);
  let transcricao = '';
  if (info.temAudio) { try { transcricao = (await transcrever({ arquivo })).texto; } catch (e) { transcricao = `(transcrição indisponível: ${e.message})`; } }
  onProgress(70);
  const cpm = info.duracao ? (cortes.length / (info.duracao / 60)).toFixed(1) : '0';
  const prompt = `Você está estudando um vídeo de referência para aprender por que ele funciona e como replicar a técnica (sem copiar o conteúdo).
Dados técnicos: duração ${info.duracao.toFixed(1)} s; formato ${info.largura}x${info.altura} (${info.altura > info.largura ? 'vertical' : 'horizontal'}); ${cortes.length} cortes detectados (~${cpm} cortes/min); momentos dos cortes (s): ${cortes.slice(0, 60).join(', ')}.
Quadros em ordem cronológica estão anexados. Transcrição: """${transcricao.slice(0, 12000) || '(sem áudio ou sem transcrição)'}"""
${contexto ? `Contexto do usuário: ${contexto}` : ''}
Responda em português do Brasil, em Markdown, com estas seções:
## Resumo (2 linhas)
## Gancho (0–3 s): o que prende e por quê
## Estrutura (linha do tempo com marcações de segundos)
## Edição e ritmo (cortes, zooms, b-roll, transições, legendas, texto na tela)
## Áudio (voz, trilha, efeitos)
## CTA e fechamento
## Por que funciona (gatilhos e psicologia)
## Playbook replicável (passo a passo em tópicos curtos)
## Preset sugerido no Agentudo (um destes: reels-vertical, corte-podcast, legenda-queimada, remover-silencios, tutorial-acelerado, teaser, narracao-com-trilha) e estilo de voz (narracao-documental, reels-energetico, calmo-explicativo, institucional, conversa)
## Tags (5 palavras-chave)`;
  const analise = await llm.completar({ prompt, imagens: quadros });
  onProgress(92);
  fs.rm(dir, { recursive: true, force: true }, () => {});
  const titulo = `Referência — ${path.basename(arquivo, path.extname(arquivo))}`;
  let nota = null;
  try { nota = memory.saveNote({ titulo, pasta: 'Referencias', tags: ['referencia', 'video'], conteudo: `Arquivo: ${path.basename(arquivo)}\nDuração: ${info.duracao.toFixed(1)} s · ${cortes.length} cortes (~${cpm}/min)\n\n${analise}\n\n### Transcrição\n${transcricao || '—'}` }); } catch { /* vault opcional */ }
  const refs = store.readJson('referencias.json', []);
  const item = { id: crypto.randomUUID(), titulo, arquivo, em: new Date().toISOString(), duracao: info.duracao, cortes: cortes.length, cortesPorMinuto: Number(cpm), analise, nota: nota?.caminho || null };
  refs.unshift(item); store.writeJson('referencias.json', refs.slice(0, 300));
  onProgress(100);
  return item;
}

function listarReferencias(limite = 20) { return store.readJson('referencias.json', []).slice(0, limite); }

module.exports = { VIDEO_PRESETS, IMAGEM_PRESETS, aplicarPresetVideo, aplicarPresetImagem, transcrever, analisarReferencia, listarReferencias, probe, FFMPEG, run };
