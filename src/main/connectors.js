// Conexão do Agentudo com o Claude Desktop / Claude Code (MCP) e conectores MCP de terceiros do catálogo.
const fs = require('fs');
const os = require('os');
const path = require('path');
const store = require('./store');

function claudeConfigPath() {
  if (process.platform === 'win32') return path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'Claude', 'claude_desktop_config.json');
  if (process.platform === 'darwin') return path.join(os.homedir(), 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json');
  return path.join(os.homedir(), '.config', 'Claude', 'claude_desktop_config.json');
}

function serverEntry() {
  return {
    command: process.execPath,
    args: [path.join(__dirname, '..', 'mcp', 'server.js')],
    env: { ELECTRON_RUN_AS_NODE: '1', AGENTUDO_DATA: store.DATA_DIR },
  };
}

function lerConfig() {
  const f = claudeConfigPath();
  try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return {}; }
}

function salvarConfig(cfg) {
  const f = claudeConfigPath();
  fs.mkdirSync(path.dirname(f), { recursive: true });
  if (fs.existsSync(f)) fs.copyFileSync(f, f + `.backup-agentudo-${Date.now()}`);
  fs.writeFileSync(f, JSON.stringify(cfg, null, 2), 'utf8');
}

function status() {
  const cfg = lerConfig();
  return {
    arquivo: claudeConfigPath(),
    agentudoConectado: Boolean(cfg.mcpServers?.agentudo),
    conectores: Object.keys(cfg.mcpServers || {}),
    comandoClaudeCode: `claude mcp add agentudo --scope user -e ELECTRON_RUN_AS_NODE=1 -e AGENTUDO_DATA="${store.DATA_DIR}" -- "${process.execPath}" "${serverEntry().args[0]}"`,
  };
}

function conectarClaudeDesktop() {
  store.setSettings({ permissoes: { claudeDesktop: true } });
  const cfg = lerConfig();
  cfg.mcpServers = { ...(cfg.mcpServers || {}), agentudo: serverEntry() };
  salvarConfig(cfg);
  return { ...status(), mensagem: 'Pronto! Feche e abra o Claude Desktop para ele enxergar o Agentudo.' };
}

function desconectarClaudeDesktop() {
  store.setSettings({ permissoes: { claudeDesktop: false } });
  const cfg = lerConfig();
  if (cfg.mcpServers?.agentudo) { delete cfg.mcpServers.agentudo; salvarConfig(cfg); }
  return status();
}

// Adiciona um MCP do catálogo (ex.: Granola, Metricool, Playwright, Context7) ao Claude Desktop.
function adicionarMcpCatalogo(item, env = {}) {
  if (!item?.mcp?.command) throw new Error('Este item não tem conector MCP.');
  const cfg = lerConfig();
  cfg.mcpServers = { ...(cfg.mcpServers || {}), [item.id]: { command: item.mcp.command, args: item.mcp.args || [], ...(Object.keys(env).length ? { env } : {}) } };
  salvarConfig(cfg);
  return status();
}

// Fecha e abre de novo o Claude Desktop para ele carregar os conectores MCP novos.
// Fecha só o app de desktop (e o que roda dentro dele), não o Claude Code do terminal.
function reiniciarClaudeDesktop() {
  const { execFileSync, spawn } = require('child_process');
  if (process.platform === 'win32') {
    const ps = String.raw`
$ErrorActionPreference = 'SilentlyContinue'
$alvo = Get-Process -Name Claude | Where-Object { $_.Path -like '*\WindowsApps\Claude_*' -or $_.Path -like '*\AnthropicClaude\*' }
$caminho = ($alvo | Select-Object -First 1).Path
$alvo | Stop-Process -Force
Start-Sleep -Seconds 3
$pkg = Get-AppxPackage -Name Claude
if ($pkg) {
  $id = @((Get-AppxPackageManifest $pkg).Package.Applications.Application.Id)[0]
  Start-Process "shell:AppsFolder\$($pkg.PackageFamilyName)!$id"
} elseif ($caminho) { Start-Process $caminho }
elseif (Test-Path "$env:LOCALAPPDATA\AnthropicClaude\claude.exe") { Start-Process "$env:LOCALAPPDATA\AnthropicClaude\claude.exe" }
else { exit 3 }`;
    try { execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { stdio: 'pipe', timeout: 30000, windowsHide: true }); }
    catch (e) { if (e.status === 3) throw new Error('Não encontrei o Claude Desktop instalado. Abra o Claude manualmente.'); throw e; }
  } else if (process.platform === 'darwin') {
    try { execFileSync('osascript', ['-e', 'quit app "Claude"'], { stdio: 'pipe', timeout: 15000 }); } catch {}
    setTimeout(() => spawn('open', ['-a', 'Claude'], { detached: true, stdio: 'ignore' }).unref(), 2500);
  } else {
    throw new Error('Feche e abra o Claude Desktop manualmente.');
  }
  return { mensagem: 'Reiniciei o Claude Desktop. Os conectores novos (como o Granola) já devem aparecer; na primeira vez o Granola pede login no navegador.' };
}

module.exports = { status, conectarClaudeDesktop, desconectarClaudeDesktop, adicionarMcpCatalogo, reiniciarClaudeDesktop };
