// Edição livre pela conversa: o agente descreve a edição como uma lista de operações (cortar, formato,
// texto, velocidade, trilha, juntar, cor…) e o Agentudo executa com ffmpeg (vídeo) ou sharp (imagem).
// Sempre gera arquivos novos, na pasta pedida ou na pasta de saída configurada; nunca sobrescreve.
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const store = require('./store');
const { FFMPEG, run, probe } = require('./media');

const H264 = ['-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart'];
const PROPORCOES = { '9:16': [1080, 1920], '4:5': [1080, 1350], '1:1': [1080, 1080], '16:9': [1920, 1080], '4:3': [1440, 1080] };

// ---------- pastas e nomes ----------
function pastaDestino(original, tipo, pasta) {
  const cfg = store.getSettings().pastas || {};
  const d = pasta || (tipo === 'imagem' ? cfg.imagem : cfg.video) || path.join(path.dirname(original), 'Agentudo-editados');
  fs.mkdirSync(d, { recursive: true });
  return d;
}
function nomeLivre(dir, base, ext) {
  const limpo = String(base).replace(/[\\/:*?"<>|]/g, '-').slice(0, 120);
  let f = path.join(dir, `${limpo}.${ext}`);
  for (let i = 2; fs.existsSync(f); i++) f = path.join(dir, `${limpo} (${i}).${ext}`);
  return f;
}
function existe(f) { if (!f || !fs.existsSync(f)) throw new Error(`Arquivo não encontrado: ${f}`); return f; }
const tmp = (ext) => path.join(os.tmpdir(), `agentudo-${crypto.randomBytes(5).toString('hex')}.${ext}`);
function seg(v) {
  if (v === undefined || v === null || v === '') return null;
  if (typeof v === 'number') return v;
  const p = String(v).trim().split(':').map(Number);
  return p.reduce((a, n) => a * 60 + n, 0);
}
function fonte() {
  const c = process.platform === 'win32' ? ['C:/Windows/Fonts/segoeuib.ttf', 'C:/Windows/Fonts/arialbd.ttf', 'C:/Windows/Fonts/arial.ttf']
    : process.platform === 'darwin' ? ['/System/Library/Fonts/Supplemental/Arial Bold.ttf', '/System/Library/Fonts/Supplemental/Arial.ttf', '/Library/Fonts/Arial.ttf']
      : ['/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', '/usr/share/fonts/TTF/DejaVuSans-Bold.ttf'];
  return c.find((f) => fs.existsSync(f)) || null;
}
// escapa texto e caminhos para filtros do ffmpeg
const escFiltro = (s) => String(s).replace(/\\/g, '/').replace(/:/g, '\\:').replace(/'/g, "\u2019").replace(/%/g, '\\%');

// Move um arquivo gerado por um preset para a pasta pedida (sem sobrescrever).
function moverPara(arquivo, pasta) {
  if (!pasta || !arquivo || !fs.existsSync(arquivo)) return arquivo;
  fs.mkdirSync(pasta, { recursive: true });
  const destino = nomeLivre(pasta, path.basename(arquivo, path.extname(arquivo)), path.extname(arquivo).slice(1));
  try { fs.renameSync(arquivo, destino); } catch { fs.copyFileSync(arquivo, destino); fs.rmSync(arquivo, { force: true }); }
  return destino;
}

// ======================= VÍDEO =======================
async function passo(entrada, op) {
  const info = await probe(entrada);
  const out = tmp('mp4');
  const a = (args) => run(FFMPEG, ['-y', '-i', entrada, ...args, out]).then(() => out);
  switch (op.tipo) {
    case 'cortar': {
      const ini = seg(op.inicio) || 0; const fim = seg(op.fim);
      if (fim !== null && fim <= ini) throw new Error('No corte, o fim precisa ser depois do início.');
      return run(FFMPEG, ['-y', '-ss', String(ini), '-i', entrada, ...(fim !== null ? ['-t', String(fim - ini)] : []), ...H264, out]).then(() => out);
    }
    case 'formato': {
      const [W, H] = PROPORCOES[op.proporcao] || PROPORCOES['9:16'];
      const modo = op.modo || 'recortar';
      if (modo === 'barras') return a(['-vf', `scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:color=black,setsar=1`, ...H264]);
      if (modo === 'desfocado') return a(['-filter_complex', `[0:v]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},boxblur=20:2[bg];[0:v]scale=${W}:${H}:force_original_aspect_ratio=decrease[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2,setsar=1[v]`, '-map', '[v]', '-map', '0:a?', ...H264]);
      return a(['-vf', `scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},setsar=1`, ...H264]);
    }
    case 'redimensionar': return a(['-vf', `scale=${op.largura || -2}:${op.altura || -2}`, ...H264]);
    case 'velocidade': {
      const f = Math.max(0.25, Math.min(4, Number(op.fator) || 1));
      const atempo = []; let r = f; while (r > 2) { atempo.push('atempo=2'); r /= 2; } while (r < 0.5) { atempo.push('atempo=0.5'); r /= 0.5; } atempo.push(`atempo=${r}`);
      return a(['-filter:v', `setpts=PTS/${f}`, ...(info.temAudio ? ['-filter:a', atempo.join(',')] : []), ...H264]);
    }
    case 'volume': return a(['-af', `volume=${Number(op.fator) || 1}`, '-c:v', 'copy', '-c:a', 'aac', '-b:a', '160k']);
    case 'normalizar_audio': return a(['-af', 'loudnorm=I=-14:TP=-1.5:LRA=11', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '160k']);
    case 'sem_audio': return a(['-an', '-c:v', 'copy']);
    case 'girar': { const g = Number(op.graus) || 90; const vf = g === 180 ? 'transpose=1,transpose=1' : g === 270 || g === -90 ? 'transpose=2' : 'transpose=1'; return a(['-vf', vf, ...H264]); }
    case 'espelhar': return a(['-vf', 'hflip', ...H264]);
    case 'fade': {
      const d = info.duracao; const e = Number(op.entrada ?? 0.5); const s = Number(op.saida ?? 0.5);
      return a(['-vf', `fade=t=in:st=0:d=${e},fade=t=out:st=${Math.max(0, d - s)}:d=${s}`, ...(info.temAudio ? ['-af', `afade=t=in:st=0:d=${e},afade=t=out:st=${Math.max(0, d - s)}:d=${s}`] : []), ...H264]);
    }
    case 'cor': {
      const b = Number(op.brilho ?? 0); const c = Number(op.contraste ?? 1); const s = Number(op.saturacao ?? 1);
      return a(['-vf', `eq=brightness=${b}:contrast=${c}:saturation=${s}`, ...H264]);
    }
    case 'texto': {
      // O texto vira uma imagem transparente (sharp) sobreposta ao vídeo: funciona em todos os sistemas,
      // inclusive onde o ffmpeg não tem o filtro drawtext (ex.: Linux).
      const W = info.largura || 1080; const Hh = info.altura || 1920;
      const png = tmp('png');
      await require('sharp')(svgTexto(op.texto || '', W, Hh, op)).png().toFile(png);
      const ini = seg(op.inicio); const fim = seg(op.fim);
      const quando = (ini !== null || fim !== null) ? `:enable='between(t,${ini || 0},${fim || 99999})'` : '';
      try {
        await run(FFMPEG, ['-y', '-i', entrada, '-loop', '1', '-i', png, '-filter_complex', `[0:v][1:v]overlay=0:0:shortest=1${quando}[v]`, '-map', '[v]', '-map', '0:a?', ...H264, out]);
        return out;
      } finally { fs.rm(png, { force: true }, () => {}); }
    }
    case 'legendas': {
      const media = require('./media');
      const r = await media.aplicarPresetVideo({ arquivo: entrada, preset: 'legenda-queimada', opcoes: op });
      return r.saida;
    }
    case 'remover_silencios': {
      const r = await require('./media').aplicarPresetVideo({ arquivo: entrada, preset: 'remover-silencios', opcoes: op });
      return r.saida;
    }
    case 'trilha': {
      existe(op.arquivo);
      const vol = Number(op.volume ?? 0.25);
      if (!info.temAudio) return run(FFMPEG, ['-y', '-i', entrada, '-stream_loop', '-1', '-i', op.arquivo, '-filter_complex', `[1:a]volume=${vol}[m]`, '-map', '0:v', '-map', '[m]', '-shortest', ...H264, out]).then(() => out);
      return run(FFMPEG, ['-y', '-i', entrada, '-stream_loop', '-1', '-i', op.arquivo, '-filter_complex', `[1:a]volume=${vol}[m];[m][0:a]sidechaincompress=threshold=0.05:ratio=8[d];[0:a][d]amix=inputs=2:duration=first:dropout_transition=2[aout]`, '-map', '0:v', '-map', '[aout]', ...H264, out]).then(() => out);
    }
    case 'comprimir': {
      const crf = op.qualidade === 'baixa' ? 32 : op.qualidade === 'alta' ? 23 : 28;
      return a(['-c:v', 'libx264', '-preset', 'slow', '-crf', String(crf), '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart']);
    }
    case 'filtro': {
      // filtros do ffmpeg escritos pelo agente (só filtros; a saída é sempre controlada pelo app)
      if (/(^|[,;\[])\s*(movie|amovie|sendcmd|asendcmd|zmq|azmq)\s*=/i.test(`${op.video || ''} ${op.audio || ''}`)) throw new Error('Filtro não permitido.');
      return a([...(op.video ? ['-vf', op.video] : []), ...(op.audio ? ['-af', op.audio] : []), ...H264]);
    }
    default: throw new Error(`Operação de vídeo desconhecida: ${op.tipo}`);
  }
}

async function juntar(arquivos) {
  arquivos.forEach(existe);
  const infos = await Promise.all(arquivos.map(probe));
  const W = infos[0].largura || 1080; const H = infos[0].altura || 1920;
  const entradas = arquivos.flatMap((f) => ['-i', f]);
  const partes = []; const rotulos = [];
  infos.forEach((inf, i) => {
    partes.push(`[${i}:v]scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=30[v${i}]`);
    partes.push(inf.temAudio ? `[${i}:a]aresample=48000,aformat=channel_layouts=stereo[a${i}]` : `anullsrc=r=48000:cl=stereo,atrim=0:${inf.duracao || 1}[a${i}]`);
    rotulos.push(`[v${i}][a${i}]`);
  });
  const out = tmp('mp4');
  await run(FFMPEG, ['-y', ...entradas, '-filter_complex', `${partes.join(';')};${rotulos.join('')}concat=n=${arquivos.length}:v=1:a=1[v][a]`, '-map', '[v]', '-map', '[a]', ...H264, out]);
  return out;
}

async function editarVideo({ arquivo, arquivos, operacoes = [], nome, pasta, saida }) {
  const lista = (arquivos && arquivos.length ? arquivos : [arquivo]).filter(Boolean);
  if (!lista.length) throw new Error('Informe o vídeo (arquivo) ou os vídeos para juntar (arquivos).');
  lista.forEach(existe);
  const ops = Array.isArray(operacoes) ? operacoes : [];
  const temporarios = [];
  let atual = lista.length > 1 ? await juntar(lista) : lista[0];
  if (atual !== lista[0]) temporarios.push(atual);
  try {
    for (const op of ops.filter((o) => o?.tipo && o.tipo !== 'juntar')) {
      const proximo = await passo(atual, op);
      if (proximo !== atual) { temporarios.push(proximo); atual = proximo; }
    }
    const base = nome || `${path.basename(lista[0], path.extname(lista[0]))}-editado`;
    const dir = pastaDestino(lista[0], 'video', pasta);
    // saídas especiais
    if (saida === 'gif') {
      const f = nomeLivre(dir, base, 'gif');
      await run(FFMPEG, ['-y', '-i', atual, '-vf', 'fps=12,scale=540:-1:flags=lanczos,split[s0][s1];[s0]palettegen[p];[s1][p]paletteuse', f]);
      return { saida: f };
    }
    if (saida === 'audio' || saida === 'mp3') {
      const f = nomeLivre(dir, base, 'mp3');
      await run(FFMPEG, ['-y', '-i', atual, '-vn', '-c:a', 'libmp3lame', '-q:a', '2', f]);
      return { saida: f };
    }
    if (saida === 'quadros') {
      const info = await probe(atual);
      const n = 6; const saidas = [];
      for (let i = 0; i < n; i++) {
        const f = nomeLivre(dir, `${base}-quadro-${i + 1}`, 'jpg');
        await run(FFMPEG, ['-y', '-ss', String(((i + 0.5) * info.duracao) / n), '-i', atual, '-frames:v', '1', '-q:v', '2', f]);
        saidas.push(f);
      }
      return { saida: saidas[0], saidas };
    }
    const f = nomeLivre(dir, base, 'mp4');
    if (atual === lista[0]) await run(FFMPEG, ['-y', '-i', atual, ...H264, f]);
    else { try { fs.renameSync(atual, f); } catch { fs.copyFileSync(atual, f); } }
    const info = await probe(f).catch(() => ({}));
    return { saida: f, duracao: info.duracao, largura: info.largura, altura: info.altura };
  } finally {
    for (const t of temporarios) fs.rm(t, { force: true }, () => {});
  }
}

// ======================= IMAGEM =======================
// Quebra o texto em linhas que cabem em ~88% da largura, reduzindo o tamanho se precisar (máx. 4 linhas).
function quebrarTexto(texto, W, tamanhoInicial) {
  let tam = tamanhoInicial;
  const quebrar = () => {
    const max = Math.max(8, Math.floor((W * 0.88) / (tam * 0.56)));
    const linhas = [];
    for (const par of String(texto).split(/\r?\n/)) {
      let l = '';
      for (const w of par.split(/\s+/).filter(Boolean)) { if ((l + ' ' + w).trim().length > max && l) { linhas.push(l); l = w; } else l = (l + ' ' + w).trim(); }
      linhas.push(l);
    }
    return linhas;
  };
  let linhas = quebrar();
  while ((linhas.length > 4 || linhas.some((l) => l.length * tam * 0.56 > W * 0.92)) && tam > 16) { tam = Math.round(tam * 0.88); linhas = quebrar(); }
  return { linhas, tam };
}

function svgTexto(texto, W, H, { posicao = 'base', tamanho, cor = '#ffffff', fundo = true } = {}) {
  const { linhas, tam } = quebrarTexto(texto, W, Number(tamanho) || Math.round(Math.min(W, H) * 0.07));
  const alt = tam * 1.22;
  const bloco = linhas.length * alt;
  const topo = posicao === 'topo' ? H * 0.07 : posicao === 'centro' ? (H - bloco) / 2 : H * 0.84 - bloco;
  const corOk = /^(#[0-9a-f]{3,8}|[a-z]+)$/i.test(cor) ? cor : '#ffffff';
  const esc = (x) => x.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const textos = linhas.map((l, i) => `<text x="50%" y="${Math.round(topo + tam + i * alt)}" text-anchor="middle" font-family="Nunito, Segoe UI, Arial, Helvetica, DejaVu Sans, sans-serif" font-weight="800" font-size="${tam}" fill="${corOk}"${fundo ? ` stroke="rgba(0,0,0,.7)" stroke-width="${Math.max(2, Math.round(tam / 11))}" paint-order="stroke" stroke-linejoin="round"` : ''}>${esc(l)}</text>`).join('');
  return Buffer.from(`<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">${textos}</svg>`);
}

async function editarImagem({ arquivo, operacoes = [], nome, pasta, formato }) {
  const sharp = require('sharp');
  existe(arquivo);
  let buf = await sharp(arquivo).rotate().toBuffer();
  for (const op of (Array.isArray(operacoes) ? operacoes : []).filter((o) => o?.tipo)) {
    let img = sharp(buf);
    const meta = await img.metadata();
    const W = meta.width; const H = meta.height;
    switch (op.tipo) {
      case 'recortar': {
        if (op.proporcao) {
          const [pw, ph] = String(op.proporcao).split(':').map(Number);
          const alvo = pw / ph;
          const w = W / H > alvo ? Math.round(H * alvo) : W; const h = W / H > alvo ? H : Math.round(W / alvo);
          img = img.resize(w, h, { fit: 'cover', position: op.foco === 'centro' ? 'centre' : 'attention' });
        } else img = img.extract({ left: Math.round(op.x || 0), top: Math.round(op.y || 0), width: Math.round(op.largura || W), height: Math.round(op.altura || H) });
        break;
      }
      case 'formato': {
        const [w, h] = PROPORCOES[op.proporcao] || PROPORCOES['4:5'];
        img = op.modo === 'barras' ? img.resize(w, h, { fit: 'contain', background: op.fundo || '#000000' }) : img.resize(w, h, { fit: 'cover', position: 'attention' });
        break;
      }
      case 'redimensionar': img = img.resize(op.largura ? Math.round(op.largura) : null, op.altura ? Math.round(op.altura) : null, { fit: op.altura && op.largura ? 'cover' : 'inside' }); break;
      case 'girar': img = img.rotate(Number(op.graus) || 90); break;
      case 'espelhar': img = op.vertical ? img.flip() : img.flop(); break;
      case 'cor': img = img.modulate({ brightness: Number(op.brilho ?? 1), saturation: Number(op.saturacao ?? 1) }).linear(Number(op.contraste ?? 1), -(128 * (Number(op.contraste ?? 1) - 1))); break;
      case 'pb': img = img.grayscale(); break;
      case 'nitidez': img = img.sharpen({ sigma: Number(op.intensidade) || 1 }); break;
      case 'desfoque': img = img.blur(Number(op.intensidade) || 4); break;
      case 'texto': img = img.composite([{ input: svgTexto(op.texto || '', W, H, op), top: 0, left: 0 }]); break;
      case 'marca_dagua': {
        existe(op.logo);
        const largura = Math.round(W * (Number(op.escala) || 0.18));
        const logo = await sharp(op.logo).resize(largura).png().toBuffer();
        const grav = { 'canto-inferior-direito': 'southeast', 'canto-inferior-esquerdo': 'southwest', 'canto-superior-direito': 'northeast', 'canto-superior-esquerdo': 'northwest', centro: 'centre' }[op.posicao] || 'southeast';
        img = img.composite([{ input: logo, gravity: grav }]);
        break;
      }
      case 'borda': img = img.extend({ top: op.tamanho || 40, bottom: op.tamanho || 40, left: op.tamanho || 40, right: op.tamanho || 40, background: op.cor || '#ffffff' }); break;
      default: throw new Error(`Operação de imagem desconhecida: ${op.tipo}`);
    }
    buf = await img.toBuffer();
  }
  const ext = (formato || path.extname(arquivo).slice(1) || 'jpg').toLowerCase().replace('jpeg', 'jpg');
  const dir = pastaDestino(arquivo, 'imagem', pasta);
  const f = nomeLivre(dir, nome || `${path.basename(arquivo, path.extname(arquivo))}-editada`, ext);
  const final = sharp(buf);
  if (ext === 'png') await final.png().toFile(f); else if (ext === 'webp') await final.webp({ quality: 88 }).toFile(f); else await final.jpeg({ quality: 92, mozjpeg: true }).toFile(f);
  const m = await sharp(f).metadata();
  return { saida: f, largura: m.width, altura: m.height };
}

// Junta várias imagens numa grade (colagem) ou numa faixa.
async function montarGrade({ arquivos = [], colunas = 2, espaco = 12, fundo = '#ffffff', largura = 1080, nome, pasta }) {
  const sharp = require('sharp');
  if (arquivos.length < 2) throw new Error('Informe pelo menos 2 imagens.');
  arquivos.forEach(existe);
  const cols = Math.max(1, Math.min(colunas, arquivos.length));
  const cel = Math.floor((largura - espaco * (cols + 1)) / cols);
  const linhas = Math.ceil(arquivos.length / cols);
  const altura = linhas * cel + espaco * (linhas + 1);
  const pecas = await Promise.all(arquivos.map((f) => sharp(f).rotate().resize(cel, cel, { fit: 'cover', position: 'attention' }).toBuffer()));
  const comp = pecas.map((b, i) => ({ input: b, left: espaco + (i % cols) * (cel + espaco), top: espaco + Math.floor(i / cols) * (cel + espaco) }));
  const dir = pastaDestino(arquivos[0], 'imagem', pasta);
  const f = nomeLivre(dir, nome || 'colagem', 'jpg');
  await sharp({ create: { width: largura, height: altura, channels: 3, background: fundo } }).composite(comp).jpeg({ quality: 92 }).toFile(f);
  return { saida: f };
}

module.exports = { editarVideo, editarImagem, montarGrade, moverPara };
