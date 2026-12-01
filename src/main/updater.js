// Atualização dentro do app: procura versões novas no GitHub Releases, baixa em segundo plano
// e instala por cima da versão atual (sem desinstalar). Seus dados e chaves ficam onde estão.
const { app } = require('electron');

const RELEASES = 'https://github.com/TomazVC/agentudo/releases/latest';
let estado = { estado: 'parado', versaoAtual: app.getVersion() };
let avisar = () => {};
let autoUpdater = null;

function definir(novo) {
  estado = { ...estado, ...novo, versaoAtual: app.getVersion() };
  avisar(estado);
}

// No macOS a troca automática exige app assinado pela Apple; lá o app avisa e abre a página de download.
const suportaInstalar = () => process.platform !== 'darwin';

function iniciar({ aoMudar, notificar }) {
  avisar = aoMudar;
  if (!app.isPackaged) { definir({ estado: 'dev' }); return; }
  ({ autoUpdater } = require('electron-updater'));
  autoUpdater.autoDownload = suportaInstalar();
  autoUpdater.autoInstallOnAppQuit = true; // se você não reiniciar agora, instala ao sair do app
  autoUpdater.on('checking-for-update', () => definir({ estado: 'procurando', erro: null }));
  autoUpdater.on('update-not-available', () => definir({ estado: 'atualizado', verificadoEm: new Date().toISOString() }));
  autoUpdater.on('update-available', (i) => definir({ estado: suportaInstalar() ? 'baixando' : 'disponivel', nova: i.version, notas: limparNotas(i.releaseNotes), progresso: 0 }));
  autoUpdater.on('download-progress', (p) => definir({ estado: 'baixando', progresso: Math.round(p.percent || 0) }));
  autoUpdater.on('update-downloaded', (i) => {
    definir({ estado: 'pronta', nova: i.version, progresso: 100 });
    notificar('Atualização pronta', `A versão ${i.version} do Agentudo foi baixada. Clique em "Reiniciar e atualizar" quando quiser.`, { rota: 'config' });
  });
  autoUpdater.on('error', (e) => definir({ estado: 'erro', erro: String(e?.message || e).split('\n')[0].slice(0, 200) }));
  procurar();
  setInterval(procurar, 4 * 60 * 60 * 1000); // a cada 4 horas
}

function limparNotas(n) {
  const txt = Array.isArray(n) ? n.map((x) => x.note).join('\n') : String(n || '');
  return txt.replace(/<[^>]+>/g, '').trim().slice(0, 1500);
}

async function procurar(forcar = false) {
  if (!autoUpdater) return estado;
  if (!forcar && ['baixando', 'pronta'].includes(estado.estado)) return estado;
  if (forcar && estado.estado === 'baixando') return estado; // já está baixando: não começa outro download
  try { await autoUpdater.checkForUpdates(); } catch (e) { definir({ estado: 'erro', erro: String(e?.message || e).slice(0, 200) }); }
  return estado;
}

function instalar(antesDeSair) {
  if (!suportaInstalar() || estado.estado !== 'pronta') return { abrir: RELEASES };
  antesDeSair();
  // isSilent = true: troca sem perguntas; isForceRunAfter = true: abre o app de novo já atualizado.
  setImmediate(() => autoUpdater.quitAndInstall(true, true));
  return { ok: true };
}

module.exports = { iniciar, procurar, instalar, estadoAtual: () => estado, RELEASES };
