// Modo "entrar com a conta": usa o Claude Code ou o Codex (ChatGPT) instalados e logados neste computador,
// em vez de chave de API. O Agentudo não vê nem guarda a senha/token da conta: o login é do próprio CLI.
// As ferramentas do Agentudo chegam ao CLI por um servidor MCP que repassa as chamadas para o app
// (ponte local em 127.0.0.1 com token), então as confirmações e permissões continuam valendo.
const { spawn, execFileSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const store = require('./store');

const CLIS = {
  'claude-conta': {
    nome: 'Claude Code', bin: 'claude', conta: 'Claude (Pro, Max, Team ou Enterprise)',
    instalar: { win32: 'irm https://claude.ai/install.ps1 | iex', outro: 'curl -fsSL https://claude.ai/install.sh | bash' },
    docs: 'https://docs.claude.com/pt/docs/claude-code/setup',
    extras: () => [path.join(os.homedir(), '.local', 'bin'), path.join(os.homedir(), '.claude', 'local')],
  },
  'chatgpt-conta': {
    nome: 'Codex CLI', bin: 'codex', conta: 'ChatGPT (Plus, Pro, Business ou Enterprise)',
    instalar: { win32: 'npm install -g @openai/codex', outro: 'npm install -g @openai/codex' },
    docs: 'https://developers.openai.com/codex/cli',
    extras: () => [],
  },
};

// ---------- localizar o executável (sem shell) ----------
function procurar(bin, extras) {
  const nomes = process.platform === 'win32' ? [`${bin}.exe`, `${bin}.cmd`, bin] : [bin];
  const pastas = [...(process.env.PATH || '').split(path.delimiter), ...extras,
    ...(process.platform === 'win32' ? [path.join(process.env.APPDATA || '', 'npm')] : ['/usr/local/bin', '/opt/homebrew/bin', path.join(os.homedir(), '.npm-global', 'bin')])];
  for (const d of pastas) for (const n of nomes) {
    const f = path.join(d, n);
    try { if (d && fs.statSync(f).isFile()) return f; } catch {}
  }
  return null;
}

// Converte o atalho .cmd do npm em "node script.js" para não depender do cmd.exe (aspas e limite de tamanho).
function comando(modo) {
  const c = CLIS[modo];
  const f = procurar(c.bin, c.extras());
  if (!f) return null;
  if (f.endsWith('.cmd')) {
    const txt = fs.readFileSync(f, 'utf8');
    const m = txt.match(/"%dp0%\\([^"]+\.js)"/);
    if (m) {
      const dir = path.dirname(f);
      const nodeLocal = path.join(dir, 'node.exe');
      return { cmd: fs.existsSync(nodeLocal) ? nodeLocal : 'node', pre: [path.join(dir, m[1])] };
    }
  }
  return { cmd: f, pre: [] };
}

function logado(modo, cmd) {
  if (modo === 'chatgpt-conta') {
    try { execFileSync(cmd.cmd, [...cmd.pre, 'login', 'status'], { stdio: 'pipe', timeout: 15000, windowsHide: true }); return true; } catch { return false; }
  }
  // Claude Code: `claude auth status` devolve JSON com loggedIn (sai com código 1 quando não está logado).
  let out = '';
  try { out = execFileSync(cmd.cmd, [...cmd.pre, 'auth', 'status', '--json'], { stdio: 'pipe', timeout: 15000, windowsHide: true }).toString(); } catch (e) { out = String(e.stdout || ''); }
  try { return Boolean(JSON.parse(out).loggedIn); } catch {}
  return fs.existsSync(path.join(os.homedir(), '.claude', '.credentials.json')) ? true : null;
}

function status() {
  const out = {};
  for (const [modo, c] of Object.entries(CLIS)) {
    const cmd = comando(modo);
    out[modo] = {
      nome: c.nome, conta: c.conta, docs: c.docs,
      instalado: Boolean(cmd), logado: cmd ? logado(modo, cmd) : false,
      comandoInstalar: c.instalar[process.platform === 'win32' ? 'win32' : 'outro'],
    };
  }
  return out;
}

// Abre uma janela de terminal visível rodando o programa, na pasta indicada.
// No Windows a linha de comando é montada à mão (windowsVerbatimArguments): o Node escaparia as aspas
// com barra invertida, que o cmd.exe não entende (era o erro "O Windows não pode encontrar '-'").
function abrirTerminal(titulo, programa, args, cwd = os.homedir()) {
  const q = (a) => (/[\s"&|<>^()]/.test(a) ? `"${String(a).replace(/"/g, '')}"` : a);
  const linha = [programa, ...args].map(q).join(' ');
  if (process.platform === 'win32') {
    // `cmd /k ""prog" "arg""`: o par de aspas externo é removido pelo cmd e o resto fica intacto.
    const tit = titulo.replace(/["&|<>^]/g, '');
    spawn('cmd.exe', ['/d', '/c', `start "${tit}" /D "${cwd}" cmd.exe /k "${linha}"`], { detached: true, stdio: 'ignore', windowsHide: true, windowsVerbatimArguments: true, cwd }).unref();
  } else if (process.platform === 'darwin') {
    const sh = `cd '${cwd.replace(/'/g, '')}' && ${linha}`;
    spawn('osascript', ['-e', `tell application "Terminal" to do script "${sh.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`, '-e', 'tell application "Terminal" to activate'], { detached: true, stdio: 'ignore' }).unref();
  } else {
    spawn('x-terminal-emulator', ['-e', 'bash', '-lc', `cd '${cwd.replace(/'/g, '')}' && ${linha}; exec bash`], { detached: true, stdio: 'ignore' }).unref();
  }
}

// Abre um terminal com o login do CLI (o navegador abre para você entrar na conta).
function abrirLogin(modo) {
  const cmd = comando(modo);
  if (!cmd) throw new Error(`${CLIS[modo].nome} não está instalado. Instale primeiro.`);
  const args = modo === 'chatgpt-conta' ? ['login'] : ['auth', 'login', '--claudeai'];
  abrirTerminal(`Agentudo - entrar no ${CLIS[modo].nome}`, cmd.cmd, [...cmd.pre, ...args]);
  return {
    mensagem: modo === 'chatgpt-conta'
      ? 'Abri um terminal: entre com sua conta do ChatGPT no navegador que abrir, depois volte aqui e clique em Testar.'
      : 'Abri um terminal: entre com sua conta do Claude no navegador que abrir, depois volte aqui e clique em Testar.',
  };
}

// ---------- ponte local: o servidor MCP chama as ferramentas do app ----------
function abrirPonte(onEvent) {
  const tools = require('./tools');
  const token = crypto.randomBytes(24).toString('hex');
  const srv = http.createServer((req, res) => {
    if (req.headers.authorization !== `Bearer ${token}`) { res.writeHead(403); return res.end(); }
    let corpo = '';
    req.on('data', (d) => { corpo += d; if (corpo.length > 5e6) req.destroy(); });
    req.on('end', async () => {
      let r;
      try {
        if (req.url === '/ferramentas') r = tools.definicoes();
        else {
          const { nome, args } = JSON.parse(corpo || '{}');
          onEvent({ tipo: 'ferramenta', nome, entrada: args });
          r = await tools.executar(nome, args || {});
          onEvent({ tipo: 'ferramenta-ok', nome, erro: r?.erro || null, arquivos: tools.arquivosGerados(r) });
        }
      } catch (e) { r = { erro: e.message }; }
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(r ?? null));
    });
  });
  return new Promise((ok) => srv.listen(0, '127.0.0.1', () => ok({ url: `http://127.0.0.1:${srv.address().port}`, token, fechar: () => srv.close() })));
}

function entradaMcp(ponte) {
  return {
    command: process.execPath,
    args: [path.join(__dirname, '..', 'mcp', 'server.js')],
    env: { ELECTRON_RUN_AS_NODE: '1', AGENTUDO_DATA: store.DATA_DIR, AGENTUDO_PONTE: ponte.url, AGENTUDO_PONTE_TOKEN: ponte.token },
  };
}

function rodar(cmd, args, entrada, { cwd, timeoutMs = 15 * 60 * 1000 } = {}) {
  return new Promise((ok, falha) => {
    const env = { ...process.env };
    delete env.ELECTRON_RUN_AS_NODE;
    const p = spawn(cmd.cmd, [...cmd.pre, ...args], { cwd, windowsHide: true, env });
    let out = '', err = '';
    const t = setTimeout(() => { p.kill(); falha(new Error('A IA demorou demais para responder (tempo esgotado).')); }, timeoutMs);
    p.stdout.on('data', (d) => { out += d; });
    p.stderr.on('data', (d) => { err += d; });
    p.on('error', (e) => { clearTimeout(t); falha(e); });
    p.on('close', (code) => { clearTimeout(t); code === 0 ? ok(out) : falha(new Error((err || out).trim().split('\n').slice(-4).join(' ').slice(0, 500) || `saiu com código ${code}`)); });
    p.stdin.end(entrada);
  });
}

function pastaTrabalho() {
  const d = path.join(store.DATA_DIR, 'ia-conta');
  fs.mkdirSync(d, { recursive: true });
  return d;
}

/**
 * Envia um pedido ao CLI logado. Com `ferramentas`, o CLI usa as ferramentas do Agentudo pela ponte.
 * @returns {Promise<string>} resposta final em texto
 */
async function perguntar(modo, { prompt, imagens = [], ferramentas = false, onEvent = () => {} }) {
  const cmd = comando(modo);
  if (!cmd) throw new Error(`${CLIS[modo].nome} não está instalado. Veja Configurações > Inteligência.`);
  const dir = pastaTrabalho();
  const id = crypto.randomBytes(6).toString('hex');
  const arquivosImg = imagens.map((b, i) => { const f = path.join(dir, `img-${id}-${i}.jpg`); fs.writeFileSync(f, Buffer.from(b, 'base64')); return f; });
  const temp = [...arquivosImg];
  const ponte = ferramentas ? await abrirPonte(onEvent) : null;
  try {
    if (modo === 'claude-conta') {
      const args = ['-p', '--output-format', 'json', '--strict-mcp-config'];
      const permitir = [];
      if (ponte) {
        const cfg = path.join(dir, `mcp-${id}.json`);
        fs.writeFileSync(cfg, JSON.stringify({ mcpServers: { agentudo: entradaMcp(ponte) } }));
        temp.push(cfg);
        args.push('--mcp-config', cfg);
        permitir.push('mcp__agentudo');
      }
      if (arquivosImg.length) permitir.push('Read');
      if (permitir.length) args.push('--allowedTools', permitir.join(','));
      const texto = arquivosImg.length ? `${prompt}\n\nImagens para analisar (leia com a ferramenta Read):\n${arquivosImg.join('\n')}` : prompt;
      const out = await rodar(cmd, args, texto, { cwd: dir });
      let j; try { j = JSON.parse(out.trim().split('\n').pop()); } catch { return out.trim(); }
      if (j.is_error) throw new Error(`Claude: ${j.result || j.subtype || 'erro'}`);
      return String(j.result || '').trim();
    }
    // Codex (conta do ChatGPT)
    const saida = path.join(dir, `resp-${id}.txt`);
    temp.push(saida);
    const args = ['exec', '--skip-git-repo-check', '--ephemeral', '-s', 'read-only', '-C', dir, '-o', saida, '-c', 'approval_policy="never"'];
    if (ponte) {
      const e = entradaMcp(ponte);
      const lit = (s) => `'${String(s).replace(/'/g, '')}'`; // string literal TOML (sem escapes)
      args.push('-c', `mcp_servers.agentudo.command=${lit(e.command)}`,
        '-c', `mcp_servers.agentudo.args=[${e.args.map(lit).join(',')}]`,
        '-c', `mcp_servers.agentudo.env={${Object.entries(e.env).map(([k, v]) => `${k}=${lit(v)}`).join(',')}}`,
        '-c', 'mcp_servers.agentudo.default_tools_approval_mode="approve"', '-c', 'mcp_servers.agentudo.startup_timeout_sec=30', '-c', 'mcp_servers.agentudo.tool_timeout_sec=600');
    }
    for (const f of arquivosImg) args.push('-i', f);
    args.push('-');
    await rodar(cmd, args, prompt, { cwd: dir });
    return fs.readFileSync(saida, 'utf8').trim();
  } finally {
    ponte?.fechar();
    for (const f of temp) fs.rm(f, { force: true }, () => {});
  }
}

// Junta o histórico da conversa num único pedido (o CLI roda uma vez por mensagem).
function montarPedido(system, historico) {
  const linhas = historico.slice(0, -1).map((m) => `${m.role === 'user' ? 'Usuário' : 'Agentudo'}: ${typeof m.content === 'string' ? m.content : JSON.stringify(m.content)}`);
  const ultima = historico[historico.length - 1];
  return [
    '<instrucoes_do_agentudo>', system,
    'Use as ferramentas do servidor MCP "agentudo" (memória, calendário, agenda, marketing, mídia, voz, publicação e skills). Não use arquivos locais nem comandos de terminal.',
    '</instrucoes_do_agentudo>',
    linhas.length ? `\n<conversa_ate_agora>\n${linhas.join('\n\n').slice(-60000)}\n</conversa_ate_agora>` : '',
    `\nMensagem atual do usuário:\n${typeof ultima?.content === 'string' ? ultima.content : JSON.stringify(ultima?.content)}`,
  ].join('\n');
}

function pastaProjetos() {
  const d = store.getSettings().pastas?.projetos || path.join(os.homedir(), 'Documents', 'Agentudo', 'Projetos');
  fs.mkdirSync(d, { recursive: true });
  return d;
}

// Skills que dependem de scripts próprios (ex.: video-edit) rodam melhor no Claude Code.
// Copia a skill para ~/.claude/skills e abre o Claude Code num terminal, na pasta de trabalho escolhida.
// Tudo acontece à vista: o Claude Code pede sua permissão antes de rodar comandos.
function rodarSkillNoClaudeCode(nome, pasta) {
  const cmd = comando('claude-conta');
  if (!cmd) throw new Error('O Claude Code não está instalado. Veja Configurações > Inteligência > Conta do Claude.');
  const s = require('./skills').listar().find((k) => k.nome === nome);
  if (!s?.arquivo) throw new Error(`Skill ${nome} não encontrada.`);
  const origem = path.dirname(s.arquivo);
  const destino = path.join(os.homedir(), '.claude', 'skills', nome);
  if (!fs.existsSync(destino)) fs.cpSync(origem, destino, { recursive: true });
  const cwd = pasta || pastaProjetos();
  fs.mkdirSync(cwd, { recursive: true });
  abrirTerminal(`Agentudo - ${nome}`, cmd.cmd, [...cmd.pre, `/${nome}`], cwd);
  return { pasta: cwd, copiada: destino, mensagem: `Abri o Claude Code com /${nome} em ${cwd}. Coloque seus arquivos nessa pasta e siga as instruções no terminal.` };
}

module.exports = { CLIS, status, abrirLogin, abrirTerminal, perguntar, montarPedido, comando, rodarSkillNoClaudeCode, pastaProjetos };
