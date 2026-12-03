// Trabalho em equipe: vários agentes por cargo dividem um objetivo grande e entregam um plano único.
// Fluxo: o líder divide o trabalho (JSON) -> cada agente faz a sua parte, em ordem de dependência ->
// o líder consolida um plano com cronograma e custos, salva na memória e põe o pacote na Mesa de aprovação.
// Tudo fica gravado como UMA conversa (origem 'equipe') para a tela Conversar mostrar.
const crypto = require('crypto');

const emExecucao = new Set(); // ids de conversas de equipe rodando agora (trava contra recursão)
const agora = () => new Date().toISOString();
const hojeISO = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(new Date());
const normTxt = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

// ---------- funções puras (testadas em scripts/check.js) ----------

// Extrai o primeiro objeto/lista JSON de um texto de LLM (com cercas ```json, texto antes/depois, vírgulas sobrando).
function extrairJson(texto) {
  const s = String(texto || '');
  const candidatos = [];
  const cerca = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (cerca) candidatos.push(cerca[1]);
  candidatos.push(s);
  for (const c of candidatos) {
    for (let i = 0; i < c.length; i++) {
      if (c[i] !== '{' && c[i] !== '[') continue;
      const fim = fecharBloco(c, i);
      if (fim < 0) continue;
      const bruto = c.slice(i, fim + 1);
      for (const tentativa of [bruto, bruto.replace(/,\s*([}\]])/g, '$1')]) {
        try { return JSON.parse(tentativa); } catch {}
      }
    }
  }
  return null;
}
// Índice do fechamento do bloco que abre em `ini` (respeitando strings), ou -1.
function fecharBloco(s, ini) {
  const pilha = [];
  let str = false, esc = false;
  for (let i = ini; i < s.length; i++) {
    const ch = s[i];
    if (str) { if (esc) esc = false; else if (ch === '\\') esc = true; else if (ch === '"') str = false; continue; }
    if (ch === '"') str = true;
    else if (ch === '{' || ch === '[') pilha.push(ch === '{' ? '}' : ']');
    else if (ch === '}' || ch === ']') { if (pilha.pop() !== ch) return -1; if (!pilha.length) return i; }
  }
  return -1;
}

const GENERICAS = new Set(['head', 'de', 'do', 'da', 'e', 'em', 'lider', 'especialista', 'suporte', 'fundador', 'dev']);
// Acha o id de um agente a partir de id, nome ou cargo citados pelo LLM.
function resolverAgente(ref, agentes) {
  const r = normTxt(ref);
  if (!r) return null;
  const exato = agentes.find((a) => normTxt(a.id) === r || normTxt(a.nome) === r);
  if (exato) return exato.id;
  const palavras = (x) => normTxt(x).split(/[^a-z0-9]+/).filter((p) => p.length > 1 && !GENERICAS.has(p));
  const pr = palavras(ref);
  const porNome = agentes.find((a) => pr.includes(normTxt(a.nome)) || pr.includes(normTxt(a.id)));
  if (porNome) return porNome.id;
  let melhor = null, pontos = 0;
  for (const a of agentes) {
    const n = palavras(a.cargo).filter((p) => pr.includes(p)).length;
    if (n > pontos) { melhor = a.id; pontos = n; }
  }
  return melhor;
}

/**
 * Normaliza a divisão de trabalho devolvida pelo líder.
 * Aceita {tarefas:[...]}, {divisao:[...]}, lista direta ou objeto por agente ({copy:{tarefa,...}}).
 * Garante uma tarefa por agente escolhido, dependências válidas e sem auto-dependência.
 * @returns {{estrategia:string, tarefas:Array<{agenteId,tarefa,entregavel,dependeDe:string[]}>}}
 */
function normalizarDivisao(obj, agentes, objetivo = '') {
  const ids = agentes.map((a) => a.id);
  let lista = [];
  let estrategia = '';
  if (Array.isArray(obj)) lista = obj;
  else if (obj && typeof obj === 'object') {
    estrategia = String(obj.estrategia || obj.estratégia || obj.resumo || '');
    lista = obj.tarefas || obj.divisao || obj.divisão || obj.agentes || obj.trabalho || null;
    if (!Array.isArray(lista)) lista = Object.entries(obj).filter(([k, v]) => v && typeof v === 'object' && resolverAgente(k, agentes)).map(([k, v]) => ({ agente: k, ...v }));
  }
  const porAgente = new Map();
  for (const it of lista) {
    if (!it || typeof it !== 'object') continue;
    const id = resolverAgente(it.agenteId || it.agente || it.id || it.nome || it.responsavel || it.responsável, agentes);
    if (!id || porAgente.has(id)) continue;
    const deps = [].concat(it.dependeDe || it.depende_de || it.dependencias || it.dependências || it.dependencies || [])
      .map((d) => resolverAgente(typeof d === 'object' && d ? d.agente || d.id : d, agentes)).filter((d) => d && d !== id);
    porAgente.set(id, {
      agenteId: id,
      tarefa: String(it.tarefa || it.task || it.descricao || it.descrição || '').trim(),
      entregavel: String(it.entregavel || it.entregável || it.entrega || it.deliverable || '').trim(),
      dependeDe: [...new Set(deps)],
    });
  }
  const tarefas = ids.map((id) => {
    const t = porAgente.get(id);
    const a = agentes.find((x) => x.id === id);
    return {
      agenteId: id,
      tarefa: t?.tarefa || `Contribuir para "${objetivo}" com a visão de ${a.cargo || a.nome}.`,
      entregavel: t?.entregavel || 'Plano da sua área com ações, prazos e custos estimados.',
      dependeDe: (t?.dependeDe || []).filter((d) => ids.includes(d)),
    };
  });
  return { estrategia, tarefas };
}

// Ordena por dependência (Kahn estável). Ciclos são quebrados mantendo a ordem original.
function ordenarPorDependencia(tarefas) {
  const ids = new Set(tarefas.map((t) => t.agenteId));
  const feitos = new Set();
  const saida = [];
  let resto = [...tarefas];
  while (resto.length) {
    const pronta = resto.find((t) => (t.dependeDe || []).every((d) => !ids.has(d) || feitos.has(d))) || resto[0];
    saida.push(pronta); feitos.add(pronta.agenteId);
    resto = resto.filter((t) => t !== pronta);
  }
  return saida;
}

// Sugestão por palavras-chave (sem LLM). Sempre inclui a CEO quando existir.
const REGRAS = [
  ['growth', /trafego|anuncio|ads|midia|funil|lead|conversao|aquisicao|campanha|lancamento|lancar|venda|vender|crescimento|growth|meta|google|orcamento/],
  ['copy', /conteudo|copy|post|reels|carrossel|roteiro|legenda|calendario|editorial|instagram|linkedin|tiktok|youtube|email|e-mail|lancamento|lancar|marca|posicionamento|pagina|landing/],
  ['cs', /cliente|onboarding|suporte|retencao|churn|nps|atendimento|renovacao|satisfacao|comunidade/],
  ['cto', /sistema|app|aplicativo|software|automacao|integracao|api|site|plataforma|tecnico|tecnologia|dados|seguranca|desenvolv/],
  ['metodo', /metodo|metodologia|processo|ia\b|inteligencia artificial|agente|treinamento|curso|aula|mentoria|manual|skill|prompt/],
];
function sugerirPorPalavras(objetivo, agentes) {
  const t = normTxt(objetivo);
  const ids = new Set(agentes.map((a) => a.id));
  const out = [];
  if (ids.has('ceo')) out.push('ceo');
  for (const [id, re] of REGRAS) if (ids.has(id) && re.test(t)) out.push(id);
  if (out.length < 3) for (const id of ['growth', 'copy']) if (ids.has(id) && !out.includes(id)) out.push(id);
  return [...new Set(out)];
}

// ---------- fluxo ----------

const agentesLib = () => require('./agentes');
const motor = () => require('./motor');

function rotulo(a) { return a ? `${a.nome} (${a.cargo})` : 'Agente'; }

function contextoMemoria(objetivo) {
  try {
    return require('./memory').search(objetivo, 6).map((r) => `- ${r.titulo} (${r.caminho}): ${r.trecho}`).join('\n');
  } catch { return ''; }
}

function preparar({ objetivo, agentes: ids = [], liderId } = {}) {
  objetivo = String(objetivo || '').trim();
  if (!objetivo) throw new Error('Descreva o objetivo do time.');
  const todos = agentesLib().listar();
  let escolhidos = [...new Set(ids || [])].filter((id) => todos.some((a) => a.id === id));
  if (!escolhidos.length) escolhidos = sugerirPorPalavras(objetivo, todos);
  const lider = todos.find((a) => a.id === liderId) || todos.find((a) => a.id === 'ceo') || todos.find((a) => a.id === escolhidos[0]) || todos[0];
  if (!lider) throw new Error('Nenhum agente configurado.');
  const equipe = [...new Set([lider.id, ...escolhidos])];
  return { objetivo, lider, equipe, membros: escolhidos.map((id) => todos.find((a) => a.id === id)), todos };
}

function criarConversa({ objetivo, lider, equipe }) {
  const c = {
    id: crypto.randomUUID(), titulo: `Equipe: ${objetivo.split('\n')[0]}`.slice(0, 70), agenteId: lider.id, origem: 'equipe', equipe,
    mensagens: [{ role: 'user', content: objetivo, em: agora() }], criadoEm: agora(), atualizadoEm: agora(), emAndamento: true,
  };
  motor().salvarConversa(c);
  return c;
}

function adicionarMensagem(conversaId, msg) {
  motor().atualizarConversa(conversaId, (x) => { x.mensagens.push({ em: agora(), ...msg }); x.atualizadoEm = agora(); });
}

function progresso(conversaId, agente, etapa) {
  motor().emitir('chat-evento', { id: conversaId, tipo: 'ferramenta', nome: 'equipe', entrada: { agente: agente?.nome || '', etapa } });
}

function promptDivisao({ objetivo, lider, membros, memoria }) {
  return `Você lidera um time de agentes num objetivo grande. Hoje é ${hojeISO()}.

Objetivo: ${objetivo}

Time disponível (use exatamente estes ids):
${membros.map((a) => `- id "${a.id}": ${a.nome}, ${a.cargo}. ${a.descricao || ''}`).join('\n')}

${memoria ? `Contexto encontrado na memória do usuário:\n${memoria}\n` : 'Nada relevante encontrado na memória; registre as suposições.\n'}
Divida o trabalho: cada agente do time recebe UMA tarefa clara, o entregável esperado e de quem depende (ids). Evite ciclos de dependência. Você (${lider.nome}) depois consolida tudo num plano único com cronograma e custos.

Responda SOMENTE com JSON, sem texto fora dele, neste formato:
{"estrategia": "2 a 4 frases com a estratégia geral", "tarefas": [{"agente": "id", "tarefa": "...", "entregavel": "...", "dependeDe": ["id"]}]}`;
}

function promptTrabalho({ objetivo, agente, tarefa, entregas, estrategia }) {
  return `Trabalho em equipe. Hoje é ${hojeISO()}.

Objetivo do time: ${objetivo}
${estrategia ? `Estratégia definida pela liderança: ${estrategia}\n` : ''}
Sua tarefa (${agente.nome}, ${agente.cargo}): ${tarefa.tarefa}
Entregável esperado: ${tarefa.entregavel}

${entregas.length ? `Entregas dos colegas de que você depende:\n\n${entregas.map((e) => `## ${rotulo(e.agente)}\n${e.texto.slice(0, 12000)}`).join('\n\n')}\n` : ''}
Consulte a memória se precisar. Entregue o resultado completo em Markdown, com ações, datas (AAAA-MM-DD), custos estimados em R$ com as premissas, e o que ficou como suposição. Não publique, não envie e não crie eventos: o líder vai consolidar e a liberação passa pela Mesa de aprovação. Não chame reunir_agentes.`;
}

function promptConsolidar({ objetivo, lider, estrategia, entregas }) {
  return `Você é ${lider.nome} e lidera este trabalho em equipe. Hoje é ${hojeISO()}.

Objetivo: ${objetivo}
${estrategia ? `Estratégia combinada: ${estrategia}\n` : ''}
Entregas do time:

${entregas.map((e) => `## ${rotulo(e.agente)}\n${e.texto.slice(0, 15000)}`).join('\n\n')}

Consolide UM plano único em Markdown com exatamente estas seções:
# Objetivo
# Estratégia
# Quem faz o quê
# Cronograma (tabela: data AAAA-MM-DD | ação | responsável | canal)
# Orçamento/custos (tabela: item | estimativa em R$ | premissa; com total)
# Riscos
# Métricas de sucesso
# Próximos passos

Depois:
1. Salve o plano na memória com salvar_nota (pasta "Planos", título curto com o nome do objetivo).
2. Coloque na Mesa de aprovação UM único pacote com propor_para_aprovacao: tipo "pacote", titulo do plano, resumo curto e dados.itens = lista de {tipo, titulo, dados}, onde tipo é "calendario" (dados de adicionar_ao_calendario: titulo, data AAAA-MM-DD, formato, rede, legenda/roteiro quando houver), "evento" (titulo, inicio, fim em ISO, descricao) ou "texto" (conteudo). Inclua os itens do cronograma, posts e eventos.
3. Não chame reunir_agentes. Termine respondendo com o plano completo em Markdown.`;
}

async function rodar(prep, conversaId) {
  const llm = require('./llm');
  const { objetivo, lider, membros } = prep;
  emExecucao.add(conversaId);
  const repassar = (ev) => motor().emitir('chat-evento', { id: conversaId, ...ev });
  try {
    // 1. líder divide o trabalho
    progresso(conversaId, lider, 'dividindo o trabalho');
    const memoria = contextoMemoria(objetivo);
    const bruto = await llm.completar({
      prompt: promptDivisao({ objetivo, lider, membros, memoria }),
      system: `${agentesLib().persona(lider.id)}Responda apenas com JSON válido, em português do Brasil.`,
    });
    const divisao = normalizarDivisao(extrairJson(bruto), membros, objetivo);
    const ordem = ordenarPorDependencia(divisao.tarefas);
    const nomeDe = (id) => membros.find((a) => a.id === id)?.nome || id;
    adicionarMensagem(conversaId, {
      role: 'assistant', autor: lider.id, etapa: 'divisao',
      content: `## Divisão do trabalho\n\n${divisao.estrategia ? `${divisao.estrategia}\n\n` : ''}${ordem.map((t, i) => `${i + 1}. **${rotulo(membros.find((a) => a.id === t.agenteId))}**: ${t.tarefa}\n   - Entregável: ${t.entregavel}${t.dependeDe.length ? `\n   - Depende de: ${t.dependeDe.map(nomeDe).join(', ')}` : ''}`).join('\n')}`,
    });

    // 2. cada agente trabalha, em ordem de dependência
    const entregas = new Map();
    for (const t of ordem) {
      const agente = membros.find((a) => a.id === t.agenteId);
      progresso(conversaId, agente, 'trabalhando');
      const deps = t.dependeDe.filter((d) => entregas.has(d)).map((d) => entregas.get(d));
      let texto;
      try {
        texto = await llm.conversar([{ role: 'user', content: promptTrabalho({ objetivo, agente, tarefa: t, entregas: deps, estrategia: divisao.estrategia }) }],
          repassar, { agenteId: agente.id, automatico: true, conversaId });
      } catch (e) { texto = `Não consegui concluir esta parte: ${e.message}`; }
      texto = String(texto || '').trim() || 'Sem entrega.';
      entregas.set(agente.id, { agente, texto });
      adicionarMensagem(conversaId, { role: 'assistant', autor: agente.id, etapa: 'entrega', content: texto });
      motor().emitir('chat-evento', { id: conversaId, tipo: 'ferramenta-ok', nome: 'equipe', erro: null });
    }

    // 3. líder consolida
    progresso(conversaId, lider, 'consolidando o plano');
    const plano = String(await llm.conversar([{ role: 'user', content: promptConsolidar({ objetivo, lider, estrategia: divisao.estrategia, entregas: [...entregas.values()] }) }],
      repassar, { agenteId: lider.id, automatico: true, conversaId }) || '').trim();
    motor().atualizarConversa(conversaId, (x) => { x.mensagens.push({ role: 'assistant', autor: lider.id, etapa: 'plano', content: plano, em: agora() }); x.emAndamento = false; x.atualizadoEm = agora(); });
    motor().emitir('chat-concluido', { id: conversaId, resposta: plano });
    return { conversaId, plano };
  } catch (e) {
    motor().atualizarConversa(conversaId, (x) => { x.mensagens.push({ role: 'assistant', autor: lider.id, content: `O trabalho em equipe parou: ${e.message}`, erro: true, em: agora() }); x.emAndamento = false; x.atualizadoEm = agora(); });
    motor().emitir('chat-concluido', { id: conversaId, erro: e.message });
    throw e;
  } finally { emExecucao.delete(conversaId); }
}

// Versão aguardada: devolve o plano final.
async function trabalhar(o = {}) {
  const prep = preparar(o);
  const c = criarConversa(prep);
  return rodar(prep, c.id);
}

// Versão em segundo plano: cria a conversa e devolve o id na hora.
function iniciar(o = {}) {
  const prep = preparar(o);
  const c = criarConversa(prep);
  rodar(prep, c.id).catch(() => {});
  return { conversaId: c.id };
}

async function sugerir(objetivo) {
  const todos = agentesLib().listar();
  const base = sugerirPorPalavras(objetivo, todos);
  if (!String(objetivo || '').trim()) return { agentes: base, liderId: todos.some((a) => a.id === 'ceo') ? 'ceo' : todos[0]?.id };
  try {
    const r = await require('./llm').completar({
      prompt: `Objetivo: ${objetivo}\n\nAgentes:\n${todos.map((a) => `- ${a.id}: ${a.nome}, ${a.cargo}. ${a.descricao || ''}`).join('\n')}\n\nQuais agentes (2 a 5) devem trabalhar juntos nisso e quem lidera? Responda só com JSON: {"agentes": ["id"], "lider": "id"}`,
      system: 'Você monta times. Responda apenas com JSON válido.',
    });
    const j = extrairJson(r) || {};
    const ids = [].concat(j.agentes || []).map((x) => resolverAgente(x, todos)).filter(Boolean);
    const lider = resolverAgente(j.lider, todos);
    if (ids.length) return { agentes: [...new Set(ids)], liderId: lider || (ids.includes('ceo') ? 'ceo' : ids[0]) };
  } catch {}
  return { agentes: base, liderId: base.includes('ceo') ? 'ceo' : base[0] };
}

function recentes(limite = 8) {
  return motor().conversas.all().filter((c) => c.origem === 'equipe')
    .sort((a, b) => String(b.atualizadoEm || b.criadoEm).localeCompare(String(a.atualizadoEm || a.criadoEm)))
    .slice(0, limite)
    .map(({ id, titulo, atualizadoEm, criadoEm, emAndamento, equipe }) => ({ id, titulo, atualizadoEm: atualizadoEm || criadoEm, emAndamento: Boolean(emAndamento) && emExecucao.has(id), equipe: equipe || [] }));
}

const api = {
  'equipe.iniciar': (o) => iniciar(o),
  'equipe.sugerir': (objetivo) => sugerir(objetivo),
  'equipe.recentes': (limite) => recentes(limite),
};

const ferramentas = [{
  name: 'reunir_agentes',
  description: 'Reúne vários agentes (CEO, Growth, Copy, CS, CTO, Metodologia) para trabalharem juntos num objetivo grande e entregarem um plano único com custo e calendário. O líder divide o trabalho, cada agente faz a sua parte e o líder consolida o plano, salva na memória (pasta Planos) e coloca o cronograma na Mesa de aprovação como um pacote. Use para pedidos amplos como "lançar o produto X" ou "plano de crescimento do trimestre". Demora alguns minutos.',
  parameters: { type: 'object', properties: {
    objetivo: { type: 'string', description: 'o objetivo do time, com o contexto que o usuário deu' },
    agentes: { type: 'array', items: { type: 'string' }, description: 'ids dos agentes (ceo, cto, growth, copy, cs, metodo). Vazio = sugestão automática.' },
    liderId: { type: 'string', description: 'id do agente que lidera (padrão: ceo)' },
  }, required: ['objetivo'] },
  executar: async (a = {}, ctx = {}) => {
    if (ctx.conversaId && emExecucao.has(ctx.conversaId)) return { erro: 'reunir_agentes não pode ser chamado de dentro de um trabalho em equipe.' };
    const r = await trabalhar({ objetivo: a.objetivo, agentes: a.agentes, liderId: a.liderId });
    return { conversaId: r.conversaId, plano: String(r.plano || '').slice(0, 20000), mensagem: 'Plano pronto. A conversa completa do time está em Conversar e o cronograma está na Mesa de aprovação.' };
  },
}];

module.exports = { iniciar, trabalhar, sugerir, recentes, api, ferramentas, extrairJson, normalizarDivisao, ordenarPorDependencia, sugerirPorPalavras, resolverAgente, emExecucao };
