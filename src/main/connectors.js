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

module.exports = { status, conectarClaudeDesktop, desconectarClaudeDesktop, adicionarMcpCatalogo };
