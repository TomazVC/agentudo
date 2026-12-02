#!/usr/bin/env node
// Servidor MCP (stdio) do Agentudo: permite que o Claude Desktop / Claude Code consultem o segundo cérebro.
// Executado pelo próprio Agentudo.exe com ELECTRON_RUN_AS_NODE=1 e AGENTUDO_DATA apontando para os dados do app.
const readline = require('readline');
const memory = require('../main/memory');
const editorial = require('../main/editorial');
const store = require('../main/store');
const skills = require('../main/skills');

const S = (props, required = []) => ({ type: 'object', properties: props, required });
const TOOLS = [
  { name: 'buscar_memoria', description: 'Busca no segundo cérebro do Agentudo (memória + notas).', inputSchema: S({ consulta: { type: 'string' }, limite: { type: 'number' } }, ['consulta']), run: (a) => memory.search(a.consulta, a.limite || 8) },
  { name: 'ler_nota', description: 'Lê uma nota pelo caminho relativo.', inputSchema: S({ caminho: { type: 'string' } }, ['caminho']), run: (a) => memory.readNote(a.caminho) || 'Nota não encontrada.' },
  { name: 'listar_notas', description: 'Lista notas recentes de uma pasta.', inputSchema: S({ pasta: { type: 'string' }, limite: { type: 'number' } }), run: (a) => memory.listNotes(a) },
  { name: 'salvar_nota', description: 'Salva nota na pasta do Agentudo no vault.', inputSchema: S({ titulo: { type: 'string' }, conteudo: { type: 'string' }, pasta: { type: 'string' } }, ['titulo', 'conteudo']), run: (a) => memory.saveNote(a) },
  { name: 'listar_calendario_editorial', description: 'Lista itens do calendário editorial do Agentudo.', inputSchema: S({ de: { type: 'string' }, ate: { type: 'string' }, status: { type: 'string' }, calendario: { type: 'string', description: 'nome ou id do calendário' }, calendarios: { type: 'array', items: { type: 'string' } } }), run: (a) => editorial.list(a) },
  { name: 'listar_calendarios_editoriais', description: 'Lista os calendários editoriais do Agentudo (id, nome, cor, canal).', inputSchema: S({}), run: () => editorial.calendarios() },
  { name: 'adicionar_ao_calendario_editorial', description: 'Adiciona item ao calendário editorial.', inputSchema: S({ titulo: { type: 'string' }, data: { type: 'string', description: 'AAAA-MM-DD' }, calendario: { type: 'string', description: 'nome ou id do calendário (ex.: LinkedIn da empresa)' }, hora: { type: 'string' }, canal: { type: 'string' }, formato: { type: 'string' }, status: { type: 'string' }, notas: { type: 'string' } }, ['titulo', 'data']), run: (a) => editorial.add(a) },
  { name: 'atualizar_item_calendario_editorial', description: 'Atualiza item do calendário editorial.', inputSchema: S({ id: { type: 'string' }, campos: { type: 'object' } }, ['id', 'campos']), run: (a) => editorial.update(a.id, a.campos) },
  { name: 'listar_referencias_video', description: 'Lista análises de vídeos de referência aprendidas.', inputSchema: S({ limite: { type: 'number' } }), run: (a) => store.readJson('referencias.json', []).slice(0, a.limite || 10) },
  { name: 'listar_skills_agentudo', description: 'Lista as skills do Agentudo.', inputSchema: S({}), run: () => skills.listar().map((s) => ({ nome: s.nome, descricao: s.descricao })) },
  { name: 'ler_skill_agentudo', description: 'Lê as instruções de uma skill do Agentudo.', inputSchema: S({ nome: { type: 'string' } }, ['nome']), run: (a) => skills.ler(a.nome).instrucoes },
];

function send(msg) { process.stdout.write(JSON.stringify(msg) + '\n'); }

// Modo ponte: quando o próprio Agentudo chama o Claude Code / Codex logados na conta, todas as ferramentas
// do app são repassadas para ele (com as mesmas confirmações e permissões).
const PONTE = process.env.AGENTUDO_PONTE;
async function ponte(caminho, corpo) {
  const r = await fetch(PONTE + caminho, { method: 'POST', headers: { authorization: `Bearer ${process.env.AGENTUDO_PONTE_TOKEN}`, 'content-type': 'application/json' }, body: JSON.stringify(corpo || {}) });
  if (!r.ok) throw new Error(`Agentudo recusou a chamada (${r.status}).`);
  return r.json();
}

function permitido() { return Boolean(PONTE) || store.getSettings().permissoes.claudeDesktop; }

const rl = readline.createInterface({ input: process.stdin });
rl.on('line', async (line) => {
  let req; try { req = JSON.parse(line); } catch { return; }
  const { id, method, params } = req;
  if (id === undefined) return; // notificações
  try {
    if (method === 'initialize') return send({ jsonrpc: '2.0', id, result: { protocolVersion: params?.protocolVersion || '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'agentudo', version: '1.0.0' }, instructions: 'Segundo cérebro do usuário (Agentudo). Use buscar_memoria antes de responder sobre projetos e histórico.' } });
    if (method === 'ping') return send({ jsonrpc: '2.0', id, result: {} });
    if (method === 'tools/list' && PONTE) return send({ jsonrpc: '2.0', id, result: { tools: (await ponte('/ferramentas')).map((t) => ({ name: t.name, description: t.description, inputSchema: t.parameters })) } });
    if (method === 'tools/call' && PONTE) {
      const r = await ponte('/executar', { nome: params.name, args: params.arguments || {} });
      return send({ jsonrpc: '2.0', id, result: { isError: Boolean(r?.erro), content: [{ type: 'text', text: JSON.stringify(r, null, 2).slice(0, 100000) }] } });
    }
    if (method === 'tools/list') return send({ jsonrpc: '2.0', id, result: { tools: permitido() ? TOOLS.map(({ run, ...t }) => t) : [] } });
    if (method === 'tools/call') {
      if (!permitido()) throw new Error('Conexão com o Claude desativada no Agentudo (Configurações > Permissões).');
      const t = TOOLS.find((x) => x.name === params.name);
      if (!t) throw new Error('Ferramenta desconhecida.');
      const r = await t.run(params.arguments || {});
      return send({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: typeof r === 'string' ? r : JSON.stringify(r, null, 2) }] } });
    }
    send({ jsonrpc: '2.0', id, error: { code: -32601, message: 'Método não suportado' } });
  } catch (e) {
    if (method === 'tools/call') send({ jsonrpc: '2.0', id, result: { isError: true, content: [{ type: 'text', text: e.message }] } });
    else send({ jsonrpc: '2.0', id, error: { code: -32000, message: e.message } });
  }
});
