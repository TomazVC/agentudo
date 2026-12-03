// Atalho global: uma caixinha do Agentudo por cima de qualquer janela.
// A tela é capturada no momento do atalho (antes de a caixa aparecer) e pode ir junto com o pedido.
const { app, BrowserWindow, globalShortcut, screen, desktopCapturer, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const store = require('./store');

const PADRAO = { tecla: 'CommandOrControl+Shift+Space', ativo: true };
const LARGURA = 680;
const ALTURA_INICIAL = 190;
const DIAS_CAPTURA = 7;
const PASTA_CAPTURAS = path.join(store.DATA_DIR, 'capturas');

let ctx = { getJanela: () => null, mostrar: () => {} };
let caixa = null;          // BrowserWindow da caixinha
let pronta = null;         // Promise: a página da caixa terminou de carregar
let capturaAtual = null;   // caminho do PNG da tela capturada ao abrir
let registrado = false;
let teclaRegistrada = null;
let maxAltura = 700;
let posicao = { x: 0, y: 0 }; // canto superior esquerdo da caixa no monitor atual
const conversasDaCaixa = new Set();

const lerConfig = () => ({ ...PADRAO, ...(store.readJson('atalho.json', {}) || {}) });
const salvarConfig = (c) => store.writeJson('atalho.json', { tecla: c.tecla, ativo: c.ativo });

// ---------------- captura da tela ----------------
function limparCapturasAntigas() {
  try {
    const limite = Date.now() - DIAS_CAPTURA * 24 * 3600 * 1000;
    for (const n of fs.readdirSync(PASTA_CAPTURAS)) {
      const f = path.join(PASTA_CAPTURAS, n);
      try { if (fs.statSync(f).mtimeMs < limite) fs.unlinkSync(f); } catch {}
    }
  } catch {}
}

async function capturarTela(display) {
  try {
    const d = display || screen.getPrimaryDisplay();
    const thumbnailSize = { width: Math.round(d.size.width * d.scaleFactor), height: Math.round(d.size.height * d.scaleFactor) };
    const fontes = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize });
    const fonte = fontes.find((s) => String(s.display_id) === String(d.id)) || fontes[0];
    if (!fonte || fonte.thumbnail.isEmpty()) return null;
    fs.mkdirSync(PASTA_CAPTURAS, { recursive: true });
    limparCapturasAntigas();
    const carimbo = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const arquivo = path.join(PASTA_CAPTURAS, `tela-${carimbo}.png`);
    fs.writeFileSync(arquivo, fonte.thumbnail.toPNG());
    return arquivo;
  } catch (e) {
    console.error('atalho: captura da tela falhou:', e.message);
    return null;
  }
}

// ---------------- janela da caixinha ----------------
function criarCaixa() {
  caixa = new BrowserWindow({
    width: LARGURA, height: ALTURA_INICIAL, show: false, frame: false, transparent: true, backgroundColor: '#00000000', hasShadow: false,
    resizable: false, minimizable: false, maximizable: false, fullscreenable: false, skipTaskbar: true, alwaysOnTop: true,
    title: 'Agentudo', icon: path.join(__dirname, '..', '..', 'build', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload-rapido.js'), contextIsolation: true, nodeIntegration: false, sandbox: false, spellcheck: true },
  });
  caixa.setAlwaysOnTop(true, 'screen-saver');
  caixa.setMenuBarVisibility(false);
  pronta = new Promise((res) => caixa.webContents.once('did-finish-load', res));
  caixa.loadFile(path.join(__dirname, '..', 'renderer', 'rapido.html'));
  caixa.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  caixa.webContents.on('will-navigate', (e, url) => { e.preventDefault(); if (/^https?:/.test(url)) shell.openExternal(url); });
  // Perder o foco: a própria caixa decide (some se estiver ociosa; fica se houver rascunho ou resposta em andamento).
  caixa.on('blur', () => enviarParaCaixa('rapido-evento', { canal: 'blur' }));
  caixa.on('moved', () => { const b = caixa.getBounds(); posicao = { x: b.x, y: b.y }; }); // arrastada pelo topo
  caixa.on('closed', () => { caixa = null; pronta = null; });
  return caixa;
}

function enviarParaCaixa(canal, dados) {
  if (caixa && !caixa.isDestroyed()) caixa.webContents.send(canal, dados);
}

function posicionar() {
  const d = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const wa = d.workArea;
  maxAltura = Math.round(wa.height * 0.7);
  const [, altura] = caixa.getContentSize();
  posicao = { x: Math.round(wa.x + (wa.width - LARGURA) / 2), y: Math.round(wa.y + wa.height * 0.22) };
  caixa.setBounds({ ...posicao, width: LARGURA, height: Math.min(altura || ALTURA_INICIAL, maxAltura) });
  return d;
}

async function abrir() {
  if (caixa && !caixa.isDestroyed() && caixa.isVisible()) {
    if (caixa.isFocused()) esconder(); else { caixa.show(); caixa.focus(); }
    return;
  }
  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  capturaAtual = await capturarTela(display); // antes de mostrar: a caixa não aparece na captura
  if (!caixa || caixa.isDestroyed()) criarCaixa();
  posicionar();
  await pronta;
  enviarParaCaixa('rapido-captura', { caminho: capturaAtual });
  caixa.show();
  caixa.focus();
}

function esconder() {
  if (caixa && !caixa.isDestroyed() && caixa.isVisible()) caixa.hide();
}

// ---------------- atalho ----------------
function registrar(tecla) {
  if (teclaRegistrada) { try { globalShortcut.unregister(teclaRegistrada); } catch {} }
  teclaRegistrada = null; registrado = false;
  if (!tecla) return false;
  let ok = false;
  try { ok = globalShortcut.register(tecla, () => { abrir().catch((e) => console.error('atalho:', e.message)); }); } catch { ok = false; }
  if (ok) { teclaRegistrada = tecla; registrado = true; }
  return ok;
}

function iniciar(opcoes = {}) {
  ctx = { ...ctx, ...opcoes };
  const c = lerConfig();
  let r = { tecla: c.tecla, ativo: c.ativo, registrado: false };
  if (c.ativo) {
    const ok = registrar(c.tecla);
    r = { ...r, registrado: ok };
    if (!ok) console.error(`atalho: não consegui registrar ${c.tecla} (outro programa pode estar usando essa combinação).`);
  }
  // repassa à caixa os eventos das conversas que ela começou
  require('./motor').ouvir((canal, dados) => {
    if (!dados || !conversasDaCaixa.has(dados.id)) return;
    enviarParaCaixa('rapido-evento', { canal, ...dados });
    if (canal === 'chat-concluido') conversasDaCaixa.delete(dados.id);
  });
  limparCapturasAntigas();
  // Teste isolado (AGENTUDO_TESTE_RAPIDO=1): abre a caixa, salva uma captura dela e fecha o app.
  if (process.env.AGENTUDO_TESTE_RAPIDO) testeRapido();
  return r;
}

function parar() {
  if (teclaRegistrada) { try { globalShortcut.unregister(teclaRegistrada); } catch {} }
  teclaRegistrada = null; registrado = false;
  if (caixa && !caixa.isDestroyed()) caixa.destroy();
}

function definir({ tecla, ativo } = {}) {
  const atual = lerConfig();
  const nova = { tecla: String(tecla || atual.tecla).trim(), ativo: ativo === undefined ? atual.ativo : Boolean(ativo) };
  if (!nova.ativo) {
    registrar(null);
    salvarConfig(nova);
    return { ...nova, registrado: false };
  }
  if (registrar(nova.tecla)) {
    salvarConfig(nova);
    return { ...nova, registrado: true };
  }
  // não deu: volta ao atalho que funcionava
  if (atual.ativo) registrar(atual.tecla);
  throw new Error(`Não consegui usar ${nova.tecla}. Outro programa pode estar usando essa combinação; tente outra.`);
}

// ---------------- pedido ----------------
const EXT = {
  imagem: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'heic'],
  video: ['mp4', 'mov', 'm4v', 'webm', 'mkv', 'avi'],
  documento: ['docx', 'pdf', 'md', 'txt', 'csv', 'json', 'html'],
};
const tipoDe = (f) => { const e = String(f).split('.').pop().toLowerCase(); return Object.keys(EXT).find((k) => EXT[k].includes(e)) || 'documento'; };

// Mesmo formato da tela Conversar (views/chat.js), com a captura da tela em destaque.
function montarTexto(texto, arquivos, captura) {
  const partes = [];
  if (captura) partes.push(`Captura da tela (o que a pessoa estava vendo ao chamar o Agentudo; olhe com ver_imagem):\n- ${captura}`);
  const grupo = (t) => arquivos.filter((f) => tipoDe(f) === t);
  if (grupo('documento').length) partes.push(`Documentos (leia com ler_documento; para editar, salve uma versão nova com salvar_documento e diga onde ficou):\n${grupo('documento').map((f) => `- ${f}`).join('\n')}`);
  if (grupo('imagem').length) partes.push(`Fotos/imagens (olhe com ver_imagem; edite com editar_imagem ou montar_colagem):\n${grupo('imagem').map((f) => `- ${f}`).join('\n')}`);
  if (grupo('video').length) partes.push(`Vídeos (edite com editar_video; legendas e transcrição funcionam sem chave):\n${grupo('video').map((f) => `- ${f}`).join('\n')}`);
  const total = arquivos.length + (captura ? 1 : 0);
  if (!total) return texto;
  const padrao = captura && !arquivos.length ? 'Veja a minha tela e me diga o que você vê.' : 'Veja os arquivos anexados e me diga o que você vê.';
  return `${texto || padrao}\n\nArquivos anexados (${total}):\n${partes.join('\n\n')}`;
}

function enviar({ texto, anexos, incluirTela, conversa } = {}) {
  const limpo = String(texto || '').trim();
  const arquivos = [...new Set((Array.isArray(anexos) ? anexos : []).filter((f) => typeof f === 'string' && f))].slice(0, 30);
  const captura = incluirTela && capturaAtual && fs.existsSync(capturaAtual) ? capturaAtual : null;
  if (!limpo && !arquivos.length && !captura) throw new Error('Escreva um pedido ou anexe algo.');
  const id = conversa || crypto.randomUUID();
  const mostrado = limpo || (captura && !arquivos.length ? '(tela anexada)' : '(arquivos anexados)');
  const todos = captura ? [captura, ...arquivos] : arquivos;
  conversasDaCaixa.add(id);
  require('./motor').enviar({ id, texto: montarTexto(limpo, arquivos, captura), titulo: mostrado, anexos: todos, mostrado, origem: 'atalho' })
    .catch(() => { /* o erro chega à caixa pelo evento chat-concluido */ });
  return { id };
}

function redimensionar(altura) {
  if (!caixa || caixa.isDestroyed()) return null;
  const h = Math.max(120, Math.min(Math.round(Number(altura) || ALTURA_INICIAL), maxAltura));
  // Sempre a partir da posição e largura guardadas: com escala de tela fracionária (ex.: 115%) o
  // Windows arredonda e a janela "anda" 1 px a cada ajuste se usarmos o tamanho atual.
  if (Math.abs(caixa.getContentSize()[1] - h) > 1) caixa.setBounds({ ...posicao, width: LARGURA, height: h });
  return { altura: h, maxima: maxAltura };
}

async function escolherArquivos() {
  const r = await dialog.showOpenDialog(caixa && !caixa.isDestroyed() ? caixa : undefined, {
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'Arquivos (documentos, fotos e vídeos)', extensions: [...EXT.documento, ...EXT.imagem, ...EXT.video] }, { name: 'Todos os arquivos', extensions: ['*'] }],
  });
  return r.canceled ? [] : r.filePaths;
}

// ---------------- teste isolado ----------------
async function testeRapido() {
  const os = require('os');
  const espera = (ms) => new Promise((r) => setTimeout(r, ms));
  const erros = [];
  await espera(3000);
  if (!caixa || caixa.isDestroyed()) criarCaixa();
  caixa.webContents.on('console-message', (_e, level, msg) => { if (level >= 2) erros.push(msg); });
  await abrir();
  await espera(1500);
  if (process.env.AGENTUDO_TESTE_RAPIDO === 'tela') { // liga "Incluir a tela" para conferir a miniatura
    await caixa.webContents.executeJavaScript("document.querySelector('.rap-tela')?.click()");
    await espera(600);
  }
  const dir = process.env.AGENTUDO_CAPTURAS || fs.mkdtempSync(path.join(os.tmpdir(), 'agentudo-rapido-'));
  const arquivo = path.join(dir, 'rapido.png');
  fs.writeFileSync(arquivo, (await caixa.webContents.capturePage()).toPNG());
  const texto = await caixa.webContents.executeJavaScript("document.body.innerText.slice(0, 200).replace(/\\n/g, ' | ')");
  console.log(`RAPIDO texto: ${texto}`);
  console.log(`RAPIDO captura da tela: ${capturaAtual || 'nenhuma'}`);
  console.log(`RAPIDO imagem: ${arquivo}`);
  console.log(`RAPIDO atalho: ${JSON.stringify({ ...lerConfig(), registrado })}`);
  console.log(erros.length ? `RAPIDO ERROS_CONSOLE: ${erros.join(' || ')}` : 'RAPIDO SEM_ERROS_CONSOLE');
  app.quit();
}

const api = {
  'atalho.config': () => ({ ...lerConfig(), registrado }),
  'atalho.definir': (o) => definir(o || {}),
  'rapido.enviar': (o) => enviar(o || {}),
  'rapido.fechar': () => { esconder(); return true; },
  'rapido.abrirNoApp': (id) => { esconder(); ctx.mostrar(id ? { rota: 'chat', params: { conversa: id } } : 'chat'); return true; },
  'rapido.redimensionar': (altura) => redimensionar(altura),
  'rapido.captura': () => (capturaAtual && fs.existsSync(capturaAtual) ? capturaAtual : null),
  'rapido.escolherArquivos': () => escolherArquivos(),
};

module.exports = { iniciar, parar, abrir, esconder, api, montarTexto };
