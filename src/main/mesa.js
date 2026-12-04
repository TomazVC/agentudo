// Mesa de aprovação: tudo o que os agentes e as rotinas prepararam (posts, e-mails, eventos, rascunhos de WhatsApp, notas,
// regras, itens do calendário) espera aqui até o usuário aprovar, pedir ajuste ou descartar.
// Aprovar na Mesa é a confirmação: o item é executado na hora.
const crypto = require('crypto');
const store = require('./store');

const ARQ = 'mesa.json';
const TIPOS = {
  post: 'Post', email: 'E-mail', evento: 'Evento na agenda', nota: 'Nota na memória', calendario: 'Calendário editorial',
  regra: 'Regra aprendida', skill: 'Skill sua', texto: 'Texto / plano', decisao: 'Decisão', pacote: 'Pacote',
};

const ler = () => store.readJson(ARQ, []);
const gravar = (l) => store.writeJson(ARQ, l.slice(0, 500));
let aoMudar = () => {};
function configurar({ notificar } = {}) { if (notificar) aoMudar = notificar; }

function propor({ tipo, titulo, resumo = '', dados = {}, origem = 'conversa', agenteId = null, conversaId = null, substitui = null }) {
  if (!TIPOS[tipo]) throw new Error(`Tipo inválido. Use: ${Object.keys(TIPOS).join(', ')}.`);
  if (!titulo) throw new Error('Dê um título ao item.');
  if (tipo === 'pacote' && !Array.isArray(dados.itens)) throw new Error('Um pacote precisa de dados.itens (lista de {tipo, titulo, dados}).');
  const lista = ler();
  const item = { id: crypto.randomUUID(), tipo, titulo: String(titulo).slice(0, 160), resumo: String(resumo || '').slice(0, 4000), dados, origem, agenteId, conversaId, status: 'pendente', criadoEm: new Date().toISOString() };
  if (substitui) {
    const antigo = lista.find((x) => x.id === substitui);
    if (antigo) { antigo.status = 'substituido'; antigo.atualizadoEm = item.criadoEm; item.conversaId = item.conversaId || antigo.conversaId; }
  }
  lista.unshift(item);
  gravar(lista);
  aoMudar(item);
  return { ok: true, id: item.id, mensagem: 'Item colocado na Mesa de aprovação. O usuário aprova, ajusta ou descarta por lá.' };
}

function listar({ status = 'pendente' } = {}) {
  const l = ler();
  return status === 'todos' ? l : l.filter((x) => (status === 'historico' ? !['pendente', 'ajustando'].includes(x.status) : ['pendente', 'ajustando'].includes(x.status)));
}
function pendentes() { return ler().filter((x) => x.status === 'pendente').length; }

function mudar(id, patch) {
  const l = ler();
  const it = l.find((x) => x.id === id);
  if (!it) throw new Error('Item não encontrado na Mesa.');
  Object.assign(it, patch, { atualizadoEm: new Date().toISOString() });
  gravar(l);
  return it;
}

// ---- execução por tipo ----
const executores = {
  async nota(d) { return require('./memory').saveNote({ titulo: d.titulo, conteudo: d.conteudo || '', pasta: d.pasta || 'Notas', tags: d.tags || [] }); },
  async email(d) { return (d.origem === 'outlook' ? require('./integrations/microsoft') : require('./integrations/google')).sendEmail(d); },
  async evento(d) { return (d.onde === 'outlook' ? require('./integrations/microsoft') : require('./integrations/google')).createEvent(d); },
  async calendario(d) { const ed = require('./editorial'); return d.id ? ed.update(d.id, d.campos || d) : ed.add(d); },
  async post(d) { return require('./publicacao').publicar(d, { confirmar: async () => true }); },
  async regra(d) { return require('./aprendizado').salvarRegra(d); },
  async skill(d) { return require('./aprendizado').salvarSkill(d); },
  async decisao(d) { return require('./decisoes').registrar(d); },
  async texto(d) { if (d.salvarNaMemoria) return require('./memory').saveNote({ titulo: d.titulo || 'Plano', conteudo: d.conteudo || '', pasta: d.pasta || 'Planos' }); return { ok: true }; },
};
function registrarExecutor(tipo, fn, rotulo) { executores[tipo] = fn; if (rotulo) TIPOS[tipo] = rotulo; }

async function executarItem(tipo, dados) {
  if (tipo === 'pacote') {
    const out = [];
    for (const sub of dados.itens || []) {
      try { out.push({ titulo: sub.titulo, ok: true, resultado: await executarItem(sub.tipo, sub.dados || {}) }); } catch (e) { out.push({ titulo: sub.titulo, ok: false, erro: e.message }); }
    }
    const falhas = out.filter((x) => !x.ok);
    if (falhas.length === out.length && out.length) throw new Error(falhas.map((f) => `${f.titulo}: ${f.erro}`).join(' · '));
    return { itens: out };
  }
  const fn = executores[tipo];
  if (!fn) throw new Error(`Não sei executar itens do tipo ${tipo}.`);
  const r = await fn(dados || {});
  if (r && r.erro) throw new Error(r.erro);
  return r;
}

async function aprovar(id, dadosEditados) {
  const it = ler().find((x) => x.id === id);
  if (!it) throw new Error('Item não encontrado na Mesa.');
  if (it.status !== 'pendente') throw new Error('Este item não está mais pendente.');
  const dados = dadosEditados ? { ...it.dados, ...dadosEditados } : it.dados;
  mudar(id, { status: 'executando', dados });
  try {
    const resultado = await executarItem(it.tipo, dados);
    mudar(id, { status: 'aprovado', resultado });
    try { require('./aprendizado').registrarSinal({ tipo: 'aprovado', item: { tipo: it.tipo, titulo: it.titulo } }); } catch {}
    return { ok: true, resultado };
  } catch (e) {
    mudar(id, { status: 'pendente', erroExecucao: e.message });
    throw e;
  }
}

function descartar(id, motivo = '') { mudar(id, { status: 'descartado', motivo }); return { ok: true }; }

// Ajustar: devolve o item ao agente com a instrução; ele refaz e propõe de novo (substituindo este).
async function ajustar(id, instrucao) {
  const it = ler().find((x) => x.id === id);
  if (!it) throw new Error('Item não encontrado na Mesa.');
  if (!String(instrucao || '').trim()) throw new Error('Diga o que ajustar.');
  mudar(id, { status: 'ajustando', ajuste: instrucao });
  try { require('./aprendizado').registrarSinal({ tipo: 'ajuste', item: { tipo: it.tipo, titulo: it.titulo }, instrucao }); } catch {}
  const texto = `Ajuste este item da Mesa de aprovação conforme o pedido e depois chame propor_para_aprovacao com substitui="${it.id}" (mesmo tipo, dados completos já ajustados). Não execute a ação: só proponha de novo.\n\nPedido de ajuste: ${instrucao}\n\nItem atual (${TIPOS[it.tipo]}): ${it.titulo}\n${it.resumo ? `Resumo: ${it.resumo}\n` : ''}Dados: ${JSON.stringify(it.dados).slice(0, 12000)}`;
  const motor = require('./motor');
  motor.enviar({ id: it.conversaId || undefined, texto, titulo: `Ajuste: ${it.titulo}`, agenteId: it.agenteId, automatico: true, origem: 'mesa', notificarAoFim: 'Ajuste pronto na Mesa de aprovação' })
    .catch((e) => { try { mudar(id, { status: 'pendente', erroExecucao: `Ajuste falhou: ${e.message}` }); } catch {} });
  return { ok: true };
}

const ferramentas = [{
  name: 'propor_para_aprovacao',
  description: 'Coloca algo pronto na Mesa de aprovação para o usuário aprovar, ajustar ou descartar (em vez de executar direto). Use em rotinas automáticas, em entregas com várias peças e sempre que o usuário pedir "deixa pronto para eu aprovar". tipo: post (dados = os mesmos da ferramenta publicar, com agendarPara), email {origem,para,assunto,corpo}, evento {titulo,inicio,fim,descricao,onde,teams}, nota {titulo,conteudo,pasta,tags}, calendario (dados de adicionar_ao_calendario, ou {id,campos} para atualizar), regra {texto,escopo}, skill {nome,descricao,instrucoes}, decisao {decisao,porque,revisarEm}, texto {conteudo, salvarNaMemoria}, pacote {itens:[{tipo,titulo,dados}]} para aprovar várias peças de uma vez. Coloque arquivos gerados em dados.arquivos para aparecer a prévia.',
  parameters: { type: 'object', properties: {
    tipo: { type: 'string', description: Object.keys(TIPOS).join('|') }, titulo: { type: 'string' }, resumo: { type: 'string', description: 'o que é e por quê, em 1-4 linhas' },
    dados: { type: 'object', description: 'dados para executar quando aprovado' }, substitui: { type: 'string', description: 'id do item que esta versão substitui (após um ajuste)' },
  }, required: ['tipo', 'titulo', 'dados'] },
  executar: async (a, ctx = {}) => propor({ ...a, origem: ctx.automatico ? 'rotina' : 'conversa', agenteId: ctx.agenteId || null, conversaId: ctx.conversaId || null }),
}];

const api = {
  'mesa.listar': (o) => listar(o || {}),
  'mesa.pendentes': () => pendentes(),
  'mesa.aprovar': (id, dados) => aprovar(id, dados),
  'mesa.descartar': (id, motivo) => descartar(id, motivo),
  'mesa.ajustar': (id, instrucao) => ajustar(id, instrucao),
  'mesa.tipos': () => TIPOS,
};

module.exports = { configurar, propor, listar, pendentes, aprovar, descartar, ajustar, registrarExecutor, executarItem, TIPOS, ferramentas, api };
