// Agentudo — processo principal (Electron).
const { app, BrowserWindow, ipcMain, dialog, shell, Notification, Tray, Menu, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

if (!app.requestSingleInstanceLock()) { app.quit(); process.exit(0); }
app.setAppUserModelId('br.com.grupothe.agentudo');

const store = require('./store');
const memory = require('./memory');
const editorial = require('./editorial');
const llm = require('./llm');
const tools = require('./tools');
const skills = require('./skills');
const media = require('./media');
const voice = require('./voice');
const scheduler = require('./scheduler');
const connectors = require('./connectors');
const updater = require('./updater');
const publicacao = require('./publicacao');
const google = require('./integrations/google');
const microsoft = require('./integrations/microsoft');
const social = require('./integrations/social');
const granola = require('./integrations/granola');
const granolaMcp = require('./integrations/granola-mcp');

const ICON = path.join(__dirname, '..', '..', 'build', 'icon.png');
let win = null;
let tray = null;
let sair = false;

function liberarMicrofone() {
  const { session } = require('electron');
  const local = (u) => String(u || '').startsWith('file:');
  session.defaultSession.setPermissionRequestHandler((wc, permissao, cb, detalhes) => cb(permissao === 'media' && local(detalhes?.requestingUrl || wc.getURL()) && (detalhes?.mediaTypes || ['audio']).every((t) => t === 'audio')));
  session.defaultSession.setPermissionCheckHandler((wc, permissao, origem) => permissao === 'media' && local(origem || wc?.getURL()));
}

function criarJanela() {
  win = new BrowserWindow({
    width: 1280, height: 820, minWidth: 940, minHeight: 620,
    title: 'Agentudo', icon: ICON, backgroundColor: '#f6f5f2', show: false, autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: false, spellcheck: true },
  });
  win.setMenuBarVisibility(false);
  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
  win.once('ready-to-show', () => win.show());
  win.on('close', (e) => { if (!sair) { e.preventDefault(); win.hide(); } });
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('file:')) { e.preventDefault(); shell.openExternal(url); } });
}

function mostrar(rota) {
  if (!win) criarJanela();
  win.show(); win.focus();
  if (rota) win.webContents.send('navegar', rota);
}

function criarTray() {
  try {
    const img = nativeImage.createFromPath(ICON).resize({ width: 16, height: 16 });
    tray = new Tray(img);
    tray.setToolTip('Agentudo — seu segundo cérebro');
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: 'Abrir Agentudo', click: () => mostrar() },
      { label: 'Nova nota rápida', click: () => mostrar('notas') },
      { label: 'Calendário editorial', click: () => mostrar('calendario') },
      { type: 'separator' },
      { label: 'Sair', click: () => { sair = true; app.quit(); } },
    ]));
    tray.on('click', () => mostrar());
  } catch { /* bandeja indisponível */ }
}

function notificar(titulo, corpo, extra = {}) {
  if (!Notification.isSupported()) return;
  const n = new Notification({ title: titulo, body: corpo, icon: ICON, silent: false });
  n.on('click', () => { if (extra.link) shell.openExternal(extra.link); mostrar(extra.rota); });
  n.show();
}

async function confirmar(mensagem) {
  const r = await dialog.showMessageBox(win, { type: 'question', buttons: ['Confirmar', 'Cancelar'], defaultId: 1, cancelId: 1, title: 'Agentudo pede confirmação', message: 'Confirmar ação?', detail: mensagem, noLink: true });
  return r.response === 0;
}

tools.setConfirmador(confirmar);
tools.setNotificador((t, m) => notificar(t, m));

// ---------------- IPC ----------------
function progresso(job) { return (pct) => win?.webContents.send('progresso', { job, pct }); }

const conversas = {
  all: () => store.readJson('conversas.json', []),
  save: (c) => store.writeJson('conversas.json', c.slice(0, 200)),
};

const API = {
  'config.get': () => ({ ...store.getSettings(), segredos: store.secretStatus(), versao: app.getVersion(), dados: store.DATA_DIR, plataforma: process.platform }),
  'config.set': (patch) => {
    const s = store.setSettings(patch);
    if (patch.iniciarComSistema !== undefined) app.setLoginItemSettings({ openAtLogin: Boolean(patch.iniciarComSistema), openAsHidden: true });
    return s;
  },
  'segredo.set': (k, v) => { const ok = ['anthropicKey', 'openaiKey', 'elevenlabsKey', 'googleClientSecret', 'metaToken', 'linkedinToken', 'metricoolToken']; if (!ok.includes(k)) throw new Error('Chave não permitida.'); store.setSecret(k, v); return store.secretStatus(); },
  'ia.testar': () => llm.testar(),
  'ia.contas': () => require('./contas').status(),
  'ia.entrarConta': (modo) => require('./contas').abrirLogin(modo),
  'skills.rodarNoClaudeCode': (nome, pasta) => require('./contas').rodarSkillNoClaudeCode(nome, pasta),
  'pastas.padraoProjetos': () => require('./contas').pastaProjetos(),

  'memoria.stats': () => memory.stats(),
  'memoria.reindex': () => { memory.buildIndex(true); return memory.stats(); },
  'memoria.buscar': (q, n) => memory.search(q, n || 20),
  'memoria.ler': (rel) => memory.readNote(rel, 200_000),
  'memoria.listar': (o) => memory.listNotes(o),
  'memoria.salvar': (o) => memory.saveNote(o),
  'memoria.checkpoint': (o) => memory.saveCheckpoint(o),
  'memoria.abrirNoObsidian': (rel) => shell.openExternal(`obsidian://open?path=${encodeURIComponent(path.join(store.getSettings().vaultPath, rel))}`),

  'chat.lista': () => conversas.all().map(({ id, titulo, atualizadoEm, agenteId }) => ({ id, titulo, atualizadoEm, agenteId })),
  'referencias.listar': () => require('./referencias').listar(),
  'referencias.pastas': () => require('./referencias').pastas(),
  'referencias.criarPasta': (nome) => require('./referencias').criarPasta(nome),
  'referencias.renomearPasta': (id, nome) => require('./referencias').renomearPasta(id, nome),
  'referencias.excluirPasta': (id) => require('./referencias').excluirPasta(id),
  'referencias.mover': (refId, pastaId) => require('./referencias').mover(refId, pastaId),
  'skills.salvarNoComputador': (o) => skills.salvarNoComputador(o),
  'agentes.listar': () => require('./agentes').listar(),
  'agentes.salvar': (a) => require('./agentes').salvar(a),
  'agentes.remover': (id) => require('./agentes').remover(id),
  'agentes.restaurar': (id) => require('./agentes').restaurar(id),
  'chat.abrir': (id) => conversas.all().find((c) => c.id === id) || null,
  'arquivo.salvarComo': async (origem) => {
    if (!origem || !fs.existsSync(origem)) throw new Error('Arquivo não encontrado.');
    const r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('downloads'), path.basename(origem)) });
    if (r.canceled || !r.filePath) return null;
    fs.copyFileSync(origem, r.filePath);
    return { arquivo: r.filePath };
  },
  'chat.transcreverVoz': (bytes, mime) => require('./ditado').transcrever(bytes, mime),
  'chat.provedor': () => { try { return llm.provedor(); } catch { return null; } },
  'chat.apagar': (id) => { conversas.save(conversas.all().filter((c) => c.id !== id)); return true; },
  // A resposta é gerada aqui (processo principal), então continua mesmo se a pessoa sair da tela.
  // A mensagem do usuário é salva na hora; a da IA quando termina. A tela acompanha por eventos.
  'chat.enviar': async (id, texto, opcoes = {}) => {
    const agora = () => new Date().toISOString();
    let c = conversas.all().find((x) => x.id === id);
    if (!c) c = { id: id || crypto.randomUUID(), titulo: (opcoes.titulo || texto).split('\n')[0].slice(0, 60), agenteId: opcoes.agenteId || null, mensagens: [], criadoEm: agora() };
    c.mensagens.push({ role: 'user', content: texto, em: agora(), ...(opcoes.anexos?.length ? { anexos: opcoes.anexos } : {}), ...(opcoes.mostrado ? { mostrado: opcoes.mostrado } : {}) });
    c.emAndamento = true; c.atualizadoEm = agora();
    salvarConversa(c);
    const estado = { ferramentas: [] };
    conversasAtivas.set(c.id, estado);
    const historico = c.mensagens.slice(-30).map(({ role, content }) => ({ role, content }));
    const arquivos = [];
    try {
      const resposta = await llm.conversar(historico, (ev) => {
        if (ev.arquivos?.length) arquivos.push(...ev.arquivos);
        if (ev.tipo === 'ferramenta') estado.ferramentas.push({ nome: ev.nome });
        if (ev.tipo === 'ferramenta-ok' && ev.erro && estado.ferramentas.length) estado.ferramentas[estado.ferramentas.length - 1].erro = true;
        win?.webContents.send('chat-evento', { id: c.id, ...ev });
      }, { agenteId: c.agenteId, pastaSaida: opcoes.pastaSaida });
      const fim = { role: 'assistant', content: resposta, em: agora(), ...(arquivos.length ? { arquivos: [...new Set(arquivos)] } : {}) };
      atualizarConversa(c.id, (x) => { x.mensagens.push(fim); x.emAndamento = false; x.atualizadoEm = agora(); });
      win?.webContents.send('chat-concluido', { id: c.id, resposta, arquivos: fim.arquivos || [] });
      if (win && !win.isFocused()) notificar('Agentudo respondeu', String(resposta).replace(/[#*_`>]/g, '').slice(0, 140), { rota: 'chat' });
      return { id: c.id, resposta, arquivos: fim.arquivos || [] };
    } catch (e) {
      atualizarConversa(c.id, (x) => { x.mensagens.push({ role: 'assistant', content: `Não consegui responder: ${e.message}`, erro: true, em: agora() }); x.emAndamento = false; });
      win?.webContents.send('chat-concluido', { id: c.id, erro: e.message });
      throw e;
    } finally { conversasAtivas.delete(c.id); }
  },
  'chat.estado': (id) => { const e = conversasAtivas.get(id); return e ? { emAndamento: true, ferramentas: e.ferramentas } : { emAndamento: false }; },

  'editorial.listar': (o) => editorial.list(o),
  'editorial.adicionar': (o) => editorial.add(o),
  'editorial.atualizar': (id, p) => editorial.update(id, p),
  'editorial.remover': (id) => editorial.remove(id),
  'editorial.calendarios': () => editorial.calendarios(),
  'editorial.salvarCalendario': (c) => editorial.salvarCalendario(c),
  'editorial.removerCalendario': (id, o) => editorial.removerCalendario(id, o || {}),
  'editorial.opcoes': () => ({ status: editorial.STATUS, formatos: editorial.FORMATOS, canais: editorial.CANAIS, cores: editorial.CORES, calendarios: editorial.calendarios() }),
  'editorial.enviarParaAgenda': async (id, onde) => {
    const it = editorial.list().find((x) => x.id === id);
    if (!it) throw new Error('Item não encontrado.');
    const inicio = `${it.data}T${it.hora || '09:00'}:00-03:00`;
    const alvo = onde === 'outlook' ? microsoft : google;
    return alvo.createEvent({ titulo: `${it.titulo} (${it.formato} · ${it.canal}${it.calendarioNome ? ' · ' + it.calendarioNome : ''})`, inicio, descricao: [it.notas, it.legenda].filter(Boolean).join('\n\n') });
  },

  'agenda.eventos': (o) => tools.eventosAgenda(o || {}),
  'conexoes.status': () => ({ google: google.connected(), microsoft: microsoft.connected(), granola: granola.disponivel() || granolaMcp.conectado(), granolaMcp: granolaMcp.conectado(), claude: connectors.status(), segredos: store.secretStatus() }),
  'google.conectar': () => google.connect(),
  'google.desconectar': () => google.disconnect(),
  'microsoft.conectar': () => microsoft.connect(),
  'microsoft.desconectar': () => microsoft.disconnect(),
  'emails.listar': (origem) => (origem === 'outlook' ? microsoft.listEmails({}) : google.listEmails({})),
  'teams.chats': () => microsoft.listChats(),
  'granola.listar': () => granola.listar({ limite: 30 }),
  'granola.conectar': () => granolaMcp.conectar(),
  'granola.desconectar': () => granolaMcp.desconectar(),
  'granola.recentes': (dias) => granolaMcp.reunioesRecentes({ dias: dias || 14 }),
  'granola.ler': (id) => granola.ler(id),
  'granola.salvarNoVault': (id) => { const r = granola.ler(id); return memory.saveNote({ titulo: `Reunião — ${r.titulo || id}`, pasta: 'Reunioes', tags: ['reuniao', 'granola'], conteudo: `Data: ${r.data || ''}\nFonte: Granola (cache local)\n\n${r.texto}` }); },

  'marketing.semana': (dias) => social.semana({ dias: dias || 7 }),
  'marketing.ultima': () => store.readJson('desempenho-ultima.json', null),
  'marketing.importarCsv': (f) => social.importCsv(f),
  'marketing.insights': async () => {
    const d = store.readJson('desempenho-ultima.json', null) || (await social.semana({}));
    const { itens, ...resumo } = d;
    return llm.completar({ prompt: `Analise o desempenho da semana e escreva em pt-BR: 1) os 3 conteúdos que mais performaram e por quê; 2) padrões (formato, tema, gancho, horário); 3) o que repetir e o que evitar na próxima semana; 4) 5 ideias de pauta derivadas dos vencedores. Seja direto, em tópicos.\n\n${JSON.stringify(resumo).slice(0, 20000)}` });
  },
  'publicar': async (o) => tools.executar('publicar', o),
  'publicacao.perfis': (rede) => publicacao.perfis(rede),
  'publicacao.salvarPerfil': (p) => publicacao.salvarPerfil(p),
  'publicacao.removerPerfil': (id) => publicacao.removerPerfil(id),
  'publicacao.testarPerfil': (id) => publicacao.testarPerfil(id),
  'publicacao.conectarYoutube': (id) => publicacao.conectarYoutube(id),
  'publicacao.playlists': (id) => publicacao.playlists(id),
  'publicacao.publicar': (dados) => publicacao.publicar(dados, { confirmar }),
  'publicacao.agendados': () => publicacao.agendados(),
  'publicacao.cancelarAgendado': (id) => publicacao.cancelarAgendado(id),
  'publicacao.removerRegistro': (id) => publicacao.removerRegistro(id),

  'media.presets': () => ({ video: media.VIDEO_PRESETS, imagem: media.IMAGEM_PRESETS }),
  'media.video': (o, job) => media.aplicarPresetVideo(o, progresso(job)),
  'media.imagem': (o) => media.aplicarPresetImagem(o),
  'media.transcrever': (f) => media.transcrever({ arquivo: f }),
  'media.analisarReferencia': (o, job) => media.analisarReferencia(o, progresso(job)),
  'media.referencias': () => media.listarReferencias(100),

  'voz.estilos': () => voice.ESTILOS,
  'voz.perfis': () => voice.perfis(),
  'voz.aprender': (o) => voice.aprenderVoz(o),
  'voz.gerar': (o) => voice.gerarVoz(o),
  'voz.remover': (id) => voice.removerPerfil(id),

  'skills.listar': () => skills.listar(),
  'skills.ler': (n) => skills.ler(n),
  'skills.alternar': (n, a) => skills.alternar(n, a),
  'skills.catalogo': () => skills.catalogo(),
  'skills.instalar': (id, job) => skills.instalar(id, progresso(job)),
  'skills.desinstalar': (id) => skills.desinstalar(id),
  'skills.adicionarRepo': (url) => skills.instalarDeUrl(url),
  'skills.abrirPasta': () => shell.openPath(path.join(store.DATA_DIR, 'skills')),

  'claude.status': () => connectors.status(),
  'claude.reiniciarDesktop': () => connectors.reiniciarClaudeDesktop(),
  'microsoft.conta': () => microsoft.conta(),
  'claude.conectar': () => connectors.conectarClaudeDesktop(),
  'claude.desconectar': () => connectors.desconectarClaudeDesktop(),
  'claude.adicionarMcp': (id) => connectors.adicionarMcpCatalogo(skills.catalogo().find((i) => i.id === id)),

  'sistema.escolherArquivo': async (filtros, multi) => {
    const r = await dialog.showOpenDialog(win, { properties: multi ? ['openFile', 'multiSelections'] : ['openFile'], filters: filtros || [] });
    return r.canceled ? null : (multi ? r.filePaths : r.filePaths[0]);
  },
  'sistema.escolherPasta': async () => { const r = await dialog.showOpenDialog(win, { properties: ['openDirectory'] }); return r.canceled ? null : r.filePaths[0]; },
  'sistema.abrir': (p) => shell.openPath(p),
  'sistema.mostrar': (p) => shell.showItemInFolder(p),
  'sistema.link': (u) => { if (/^https?:\/\//.test(u)) shell.openExternal(u); },
  'sistema.notificacaoTeste': () => notificar('Agentudo', 'As notificações estão funcionando!'),
  'atualizacao.estado': () => updater.estadoAtual(),
  'atualizacao.procurar': () => updater.procurar(true),
  'atualizacao.instalar': () => {
    const r = updater.instalar(() => { sair = true; });
    if (r.abrir) shell.openExternal(r.abrir);
    return r;
  },
};

// Grava uma conversa relendo a lista (outra conversa pode ter mudado enquanto esta rodava).
function salvarConversa(c) { conversas.save([c, ...conversas.all().filter((x) => x.id !== c.id)]); }
function atualizarConversa(id, fn) {
  const todas = conversas.all();
  const c = todas.find((x) => x.id === id);
  if (!c) return;
  fn(c);
  conversas.save([c, ...todas.filter((x) => x.id !== id)]);
}
const conversasAtivas = new Map();
// Se o app foi fechado no meio de uma resposta, a conversa não fica presa em "respondendo".
app.whenReady().then(() => { try { const t = conversas.all(); if (t.some((c) => c.emAndamento)) conversas.save(t.map((c) => (c.emAndamento ? { ...c, emAndamento: false } : c))); } catch {} });

ipcMain.handle('api', async (_e, nome, ...args) => {
  const fn = API[nome];
  if (!fn) return { __erro: `Função desconhecida: ${nome}` };
  try { return { __ok: await fn(...args) }; } catch (e) { return { __erro: e.message || String(e) }; }
});

// Teste de fumaça: percorre todas as telas, registra erros do console e salva capturas (pasta em AGENTUDO_CAPTURAS).
async function testeFumaca() {
  const erros = [];
  win.webContents.on('console-message', (_e, level, msg) => { if (level >= 2) erros.push(msg); });
  const espera = (ms) => new Promise((r) => setTimeout(r, ms));
  await espera(2500);
  const dir = process.env.AGENTUDO_CAPTURAS;
  for (const rota of ['inicio', 'chat', 'agentes', 'memoria', 'calendario', 'agenda', 'marketing', 'estudio', 'referencias', 'voz', 'publicar', 'skills', 'conexoes', 'config']) {
    win.webContents.send('navegar', rota);
    await espera(1800);
    const txt = await win.webContents.executeJavaScript("document.querySelector('#main').innerText.slice(0, 80).replace(/\\n/g, ' | ')");
    console.log(`TELA ${rota}: ${txt}`);
    if (dir) fs.writeFileSync(path.join(dir, `${rota}.png`), (await win.webContents.capturePage()).toPNG());
  }
  // Teste opcional (AGENTUDO_TESTE_CHAT=1): envia uma mensagem, sai da tela e volta; a resposta tem de aparecer.
  if (process.env.AGENTUDO_TESTE_CHAT) {
    win.webContents.send('navegar', 'chat'); await espera(2000);
    await win.webContents.executeJavaScript("(() => { const t = document.querySelector('.composer-card textarea'); t.value = 'Responda apenas: teste ok'; t.dispatchEvent(new Event('input')); document.querySelector('.enviar-btn').click(); })()");
    await espera(1500);
    win.webContents.send('navegar', 'agenda'); await espera(2500);
    win.webContents.send('navegar', 'chat'); await espera(2500);
    const durante = await win.webContents.executeJavaScript("Boolean(document.querySelector('.msg.ai .typing'))");
    let resposta = '';
    for (let i = 0; i < 60 && !resposta; i++) { await espera(2000); resposta = await win.webContents.executeJavaScript("(() => { const b = [...document.querySelectorAll('.msg.ai .bd')].pop(); return b && !b.querySelector('.typing') ? b.innerText.slice(0, 80) : ''; })()"); }
    console.log(`CHAT_TESTE durante=${durante} resposta=${JSON.stringify(resposta)}`);
    if (dir) fs.writeFileSync(path.join(dir, 'chat-teste.png'), (await win.webContents.capturePage()).toPNG());
  }
  // abre a primeira conversa salva (se houver) para conferir mensagens e arquivos gerados
  win.webContents.send('navegar', 'chat'); await espera(1500);
  const abriu = await win.webContents.executeJavaScript("(() => { const n = document.querySelector('.chat-side .nav'); if (n) { n.click(); return true; } return false; })()");
  if (abriu) { await espera(3500); console.log('CONVERSA texto:', (await win.webContents.executeJavaScript("(document.querySelector('.msgs-in')?.innerText || 'sem msgs').slice(0, 160)")).replace(/\s+/g, ' ')); win.show(); win.focus(); win.webContents.invalidate(); await espera(800); if (dir) fs.writeFileSync(path.join(dir, 'chat-conversa.png'), (await win.webContents.capturePage()).toPNG()); console.log('CONVERSA aberta'); }
  win.webContents.send('navegar', 'config'); await espera(1500);
  for (const aba of ['Inteligência', 'Pastas', 'Sobre']) {
    await win.webContents.executeJavaScript(`[...document.querySelectorAll('.tab')].find((b) => b.textContent === ${JSON.stringify(aba)})?.click()`);
    await espera(2500);
    console.log(`ABA ${aba}: ${await win.webContents.executeJavaScript("document.querySelector('#main').innerText.slice(0, 120).replace(/\\n/g, ' | ')")}`);
    if (dir) fs.writeFileSync(path.join(dir, `config-${aba.slice(0, 5).toLowerCase()}.png`), (await win.webContents.capturePage()).toPNG());
  }
  console.log(erros.length ? `ERROS_CONSOLE: ${erros.join(' || ')}` : 'SEM_ERROS_CONSOLE');
  console.log('AGENTUDO_OK');
  sair = true; app.quit();
}

// ---------------- ciclo de vida ----------------
app.on('second-instance', () => mostrar());
app.on('before-quit', () => { sair = true; });
app.on('window-all-closed', () => { /* continua na bandeja para enviar notificações */ });
app.on('activate', () => mostrar());

app.whenReady().then(() => {
  liberarMicrofone();
  criarJanela();
  criarTray();
  scheduler.iniciar(notificar);
  setTimeout(() => memory.buildIndex(true), 1500);
  try {
    updater.iniciar({ notificar, aoMudar: (st) => { if (win && !win.isDestroyed()) win.webContents.send('atualizacao', st); } });
  } catch (e) { console.error('atualizador:', e.message); }
  if (process.argv.includes('--teste-fumaca')) testeFumaca();
});
