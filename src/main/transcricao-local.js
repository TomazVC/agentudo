// Transcrição local (sem chave de API): Whisper rodando no próprio computador com transformers.js + onnxruntime-node.
// Na primeira vez o modelo é baixado do Hugging Face para <dados do Agentudo>/modelos; depois funciona offline.
// A inferência roda num processo separado (o próprio executável do Electron em modo Node) para não travar a
// interface nem segurar memória depois que termina.
//
// Uso interno: transcreverLocal(arquivo, { idioma, onProgress }) -> { texto, segmentos: [{ inicio, fim, texto }] }
// Este arquivo também é o "trabalhador": quando executado diretamente, lê o pedido em JSON pelo stdin.
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');

// whisper-base multilíngue (~80 MB quantizado): bom equilíbrio entre qualidade em português e velocidade na CPU.
// Dá para trocar por outro modelo Whisper ONNX (ex.: onnx-community/whisper-small, melhor e ~2x mais lento)
// com a configuração ia.modeloTranscricao ou a variável AGENTUDO_WHISPER_MODELO.
const MODELO_PADRAO = 'onnx-community/whisper-base';
const TAMANHO_APROX = { 'onnx-community/whisper-tiny': '~45 MB', 'onnx-community/whisper-base': '~80 MB', 'onnx-community/whisper-small': '~250 MB' };

function modelo() {
  let cfg = '';
  try { cfg = require('./store').getSettings().ia?.modeloTranscricao || ''; } catch { /* sem store */ }
  return process.env.AGENTUDO_WHISPER_MODELO || cfg || MODELO_PADRAO;
}
function pastaModelos(dataDir) { const d = path.join(dataDir, 'modelos'); fs.mkdirSync(d, { recursive: true }); return d; }

const IDIOMAS = { pt: 'portuguese', en: 'english', es: 'spanish', fr: 'french', it: 'italian', de: 'german' };

// ---------------- lado do app ----------------

// Converte qualquer áudio/vídeo em PCM float32 mono 16 kHz (o formato que o Whisper espera).
async function decodificar(arquivo) {
  const { FFMPEG, run } = require('./media');
  const pcm = path.join(os.tmpdir(), `agentudo-${crypto.randomUUID()}.f32`);
  await run(FFMPEG, ['-y', '-i', arquivo, '-vn', '-ac', '1', '-ar', '16000', '-f', 'f32le', '-acodec', 'pcm_f32le', pcm]);
  return pcm;
}

function transcreverLocal(arquivo, { idioma = 'pt', onProgress = () => {} } = {}) {
  const store = require('./store');
  return decodificar(arquivo).then((pcm) => new Promise((ok, falha) => {
    const env = { ...process.env, ELECTRON_RUN_AS_NODE: '1' };
    const p = spawn(process.execPath, [__filename], { windowsHide: true, env, stdio: ['pipe', 'pipe', 'pipe'] });
    let buf = '', err = '', fim = null;
    p.stdout.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const linha = buf.slice(0, i); buf = buf.slice(i + 1);
        let m; try { m = JSON.parse(linha); } catch { continue; }
        if (m.progresso) onProgress(m.progresso);
        else if ('ok' in m || 'erro' in m) fim = m;
      }
    });
    p.stderr.on('data', (d) => { err += d; if (err.length > 1e5) err = err.slice(-5e4); });
    p.on('error', (e) => { fs.rm(pcm, { force: true }, () => {}); falha(e); });
    p.on('close', (code) => {
      fs.rm(pcm, { force: true }, () => {});
      if (fim?.ok) return ok(fim.ok);
      if (fim?.erro) return falha(new Error(fim.erro));
      falha(new Error(`Transcrição local falhou (código ${code}): ${err.trim().split('\n').slice(-3).join(' ').slice(0, 400)}`));
    });
    p.stdin.end(JSON.stringify({ pcm, idioma, modelo: modelo(), cacheDir: pastaModelos(store.DATA_DIR) }));
  }));
}

// ---------------- legendas: agrupa palavras em blocos curtos e legíveis ----------------

// Recebe trechos [{inicio, fim, texto}] (ou palavras com tempo) e devolve blocos de até 2 linhas de ~42 caracteres.
function blocosLegenda(trechos, { porLinha = 42, maxSeg = 6 } = {}) {
  // 1) espalha cada trecho em palavras com tempo proporcional ao tamanho
  const palavras = [];
  for (const t of trechos) {
    const ws = String(t.texto || '').trim().split(/\s+/).filter(Boolean);
    if (!ws.length) continue;
    const ini = Number(t.inicio) || 0, fim = Math.max(Number(t.fim) || ini, ini + 0.3);
    const total = ws.reduce((s, w) => s + w.length + 1, 0);
    let acc = 0;
    for (const w of ws) {
      const a = ini + ((fim - ini) * acc) / total; acc += w.length + 1;
      palavras.push({ w, a, b: ini + ((fim - ini) * acc) / total });
    }
  }
  // 2) agrupa
  const blocos = [];
  let cur = null;
  const fecha = () => { if (cur) blocos.push(cur); cur = null; };
  for (const p of palavras) {
    if (cur) {
      const len = cur.txt.length + 1 + p.w.length;
      const pausa = p.a - cur.fim > 0.7;
      const fimFrase = /[.!?]$/.test(cur.txt) && cur.txt.length > 18;
      const virgula = /[,;:]$/.test(cur.txt) && cur.txt.length > porLinha * 1.2;
      if (len > porLinha * 2 || p.b - cur.ini > maxSeg || pausa || fimFrase || virgula) fecha();
    }
    if (!cur) cur = { ini: p.a, fim: p.b, txt: p.w };
    else { cur.txt += ` ${p.w}`; cur.fim = p.b; }
  }
  fecha();
  // 3) quebra em duas linhas equilibradas
  return blocos.map((b) => {
    let txt = b.txt;
    if (txt.length > porLinha) {
      const meio = txt.length / 2;
      let melhor = -1;
      for (let i = 0; i < txt.length; i++) if (txt[i] === ' ' && (melhor < 0 || Math.abs(i - meio) < Math.abs(melhor - meio))) melhor = i;
      if (melhor > 0) txt = `${txt.slice(0, melhor)}\n${txt.slice(melhor + 1)}`;
    }
    return { inicio: b.ini, fim: Math.max(b.fim, b.ini + 0.5), texto: txt };
  });
}

function tempoSrt(s) {
  const ms = Math.max(0, Math.round(s * 1000));
  const p = (n, z = 2) => String(n).padStart(z, '0');
  return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)},${p(ms % 1000, 3)}`;
}

function montarSrt(trechos) {
  const blocos = blocosLegenda(trechos);
  // evita sobreposição entre blocos vizinhos
  for (let i = 0; i < blocos.length - 1; i++) if (blocos[i].fim > blocos[i + 1].inicio) blocos[i].fim = blocos[i + 1].inicio;
  return blocos.map((b, i) => `${i + 1}\n${tempoSrt(b.inicio)} --> ${tempoSrt(b.fim)}\n${b.texto}\n`).join('\n');
}

// ---------------- lado do trabalhador (processo separado) ----------------

function ehErroDeRede(e) {
  const s = `${e?.message || ''} ${e?.cause?.code || ''} ${e?.cause?.message || ''}`;
  return /fetch failed|ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ECONNRESET|ETIMEDOUT|network|getaddrinfo|Unable to connect|socket/i.test(s);
}

async function trabalhador() {
  const enviar = (m) => process.stdout.write(`${JSON.stringify(m)}\n`);
  let pedido = '';
  for await (const d of process.stdin) pedido += d;
  const { pcm, idioma, modelo: nomeModelo, cacheDir } = JSON.parse(pedido);
  const { pipeline, env } = require('@huggingface/transformers');
  env.cacheDir = cacheDir;
  env.localModelPath = cacheDir;
  env.allowLocalModels = true;
  env.allowRemoteModels = true;
  env.useFSCache = true;

  const jaBaixado = fs.existsSync(path.join(cacheDir, ...nomeModelo.split('/')));
  const arquivos = {};
  let asr, ultimoPct = -1;
  try {
    asr = await pipeline('automatic-speech-recognition', nomeModelo, {
      dtype: 'q8',
      device: 'cpu',
      progress_callback: (ev) => {
        if (jaBaixado || ev.status !== 'progress' || !ev.total) return; // já em cache: só está carregando do disco
        arquivos[ev.file] = [ev.loaded, ev.total];
        const [l, t] = Object.values(arquivos).reduce(([a, b], [x, y]) => [a + x, b + y], [0, 0]);
        const pct = Math.round((l / t) * 100);
        if (pct !== ultimoPct) { ultimoPct = pct; enviar({ progresso: { fase: 'baixando', pct, mb: Math.round(t / 1048576) } }); }
      },
    });
  } catch (e) {
    if (ehErroDeRede(e) || !jaBaixado) {
      const tam = TAMANHO_APROX[nomeModelo] || '';
      throw new Error(`Na primeira transcrição sem chave de API, o Agentudo baixa um modelo de voz (${nomeModelo}${tam ? `, ${tam}` : ''}) uma única vez. Não foi possível baixar agora: verifique a internet e tente de novo. Detalhe: ${e.message}`);
    }
    throw e;
  }

  const b = fs.readFileSync(pcm);
  const audio = new Float32Array(b.buffer, b.byteOffset, Math.floor(b.byteLength / 4));
  const duracao = audio.length / 16000;
  enviar({ progresso: { fase: 'transcrevendo', duracao } });
  if (duracao < 0.3) return { ok: { texto: '', segmentos: [], duracao } };

  const r = await asr(audio, {
    language: IDIOMAS[idioma] || idioma || 'portuguese',
    task: 'transcribe',
    chunk_length_s: 30,
    stride_length_s: 5,
    return_timestamps: true,
  });
  const segmentos = (r.chunks || [])
    .map((c) => ({ inicio: c.timestamp?.[0] ?? 0, fim: c.timestamp?.[1] ?? duracao, texto: String(c.text || '').trim() }))
    .filter((s) => s.texto);
  await asr.dispose?.();
  return { ok: { texto: String(r.text || '').trim(), segmentos, duracao } };
}

if (require.main === module) {
  const sair = (m, code) => process.stdout.write(`${JSON.stringify(m)}\n`, () => process.exit(code));
  trabalhador().then((m) => sair(m, 0), (e) => sair({ erro: e?.message || String(e) }, 1));
}

module.exports = { transcreverLocal, montarSrt, blocosLegenda, modelo, MODELO_PADRAO };
