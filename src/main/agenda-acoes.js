// Editar a agenda pelo chat: mover, mudar horário, renomear e cancelar eventos no Google e no Outlook,
// ou só numa agenda do próprio Agentudo. Eventos com convidados nunca mudam direto: passam pela
// confirmação (na conversa) ou pela Mesa de aprovação (nas rotinas).
// Também: calendários editoriais e as três prioridades da semana pelo chat.
const crypto = require('crypto');
const store = require('./store');

// ---------------- configuração ----------------
// destino: 'conta' = mexe de verdade no Google/Outlook; 'agentudo' = só na agenda do Agentudo.
function config() {
  const c = store.readJson('agenda-config.json', {});
  return { destino: c.destino === 'agentudo' ? 'agentudo' : 'conta', contaPadrao: c.contaPadrao === 'outlook' ? 'outlook' : 'google' };
}
function definirConfig(patch = {}) {
  const c = { ...config(), ...patch };
  if (!['conta', 'agentudo'].includes(c.destino)) throw new Error('Destino inválido.');
  store.writeJson('agenda-config.json', c);
  return config();
}

// ---------------- agenda do Agentudo (local) ----------------
const lerLocal = () => store.readJson('agenda-local.json', []);
const gravarLocal = (l) => store.writeJson('agenda-local.json', l);
function hora(iso, nome) { const d = new Date(iso); if (isNaN(d)) throw new Error(`${nome} inválido: use ISO 8601 com fuso, ex.: 2026-12-07T09:00:00-03:00.`); return d; }

function listarLocal({ de, ate } = {}) {
  const a = de ? new Date(de).getTime() : -Infinity; const b = ate ? new Date(ate).getTime() : Infinity;
  return lerLocal().filter((e) => new Date(e.fim || e.inicio).getTime() >= a && new Date(e.inicio).getTime() <= b)
    .map((e) => ({ ...e, origem: 'agentudo', convidados: 0, organizador: true }))
    .sort((x, y) => String(x.inicio).localeCompare(String(y.inicio)));
}
function criarLocal({ titulo, inicio, fim, descricao = '', local = '' }) {
  if (!titulo) throw new Error('Dê um título ao evento.');
  const ini = hora(inicio, 'Início');
  const f = fim ? hora(fim, 'Fim') : new Date(ini.getTime() + 30 * 60_000);
  const ev = { id: `ag-${crypto.randomUUID()}`, titulo: String(titulo), inicio: ini.toISOString(), fim: f.toISOString(), descricao, local, criadoEm: new Date().toISOString() };
  const l = lerLocal(); l.push(ev); gravarLocal(l);
  return { ok: true, id: ev.id, origem: 'agentudo', mensagem: 'Evento criado na agenda do Agentudo.' };
}
function editarLocal(id, { titulo, inicio, fim, descricao, local } = {}) {
  const l = lerLocal(); const e = l.find((x) => x.id === id);
  if (!e) throw new Error('Evento não encontrado na agenda do Agentudo.');
  const dur = new Date(e.fim) - new Date(e.inicio);
  if (titulo !== undefined) e.titulo = titulo;
  if (descricao !== undefined) e.descricao = descricao;
  if (local !== undefined) e.local = local;
  if (inicio) { const ini = hora(inicio, 'Início'); e.inicio = ini.toISOString(); e.fim = (fim ? hora(fim, 'Fim') : new Date(ini.getTime() + dur)).toISOString(); } else if (fim) e.fim = hora(fim, 'Fim').toISOString();
  gravarLocal(l);
  return { ok: true, evento: { ...e, origem: 'agentudo' } };
}
function removerLocal(id) {
  const l = lerLocal();
  if (!l.some((x) => x.id === id)) throw new Error('Evento não encontrado na agenda do Agentudo.');
  gravarLocal(l.filter((x) => x.id !== id));
  return { ok: true, mensagem: 'Evento removido da agenda do Agentudo.' };
}

// ---------------- roteamento por origem ----------------
function integracao(origem) {
  if (origem === 'outlook') return require('./integrations/microsoft');
  if (origem === 'google') return require('./integrations/google');
  throw new Error('Informe a origem do evento: google, outlook ou agentudo (vem em listar_eventos_agenda).');
}
function origemDe(a) {
  const o = String(a.origem || a.onde || '').toLowerCase();
  if (o) return o === 'gmail' ? 'google' : o;
  if (String(a.id || '').startsWith('ag-')) return 'agentudo';
  return '';
}

// Onde criar um evento novo quando o pedido não diz.
function destinoCriacao(onde) {
  if (onde === 'agentudo') return 'agentudo';
  if (onde === 'google' || onde === 'outlook') return onde;
  const c = config();
  if (c.destino === 'agentudo') return 'agentudo';
  const g = require('./integrations/google').connected(); const m = require('./integrations/microsoft').connected();
  if (c.contaPadrao === 'outlook' && m) return 'outlook';
  if (g) return 'google';
  if (m) return 'outlook';
  return 'agentudo'; // nada conectado: fica na agenda do Agentudo
}

function descreverMudanca(atual, a) {
  const fmt = (iso) => new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  const linhas = [];
  if (a.titulo !== undefined && a.titulo !== atual.titulo) linhas.push(`Título: "${atual.titulo}" → "${a.titulo}"`);
  if (a.inicio) linhas.push(`Horário: ${fmt(atual.inicio)} → ${fmt(a.inicio)}${a.fim ? ` até ${fmt(a.fim)}` : ''}`);
  else if (a.fim) linhas.push(`Fim: → ${fmt(a.fim)}`);
  if (a.local !== undefined) linhas.push(`Local: ${a.local || '(vazio)'}`);
  if (a.descricao !== undefined) linhas.push('Descrição atualizada');
  return linhas.join('\n') || 'Sem mudanças';
}

// ---------------- ações (usadas pelas ferramentas, pela Mesa e pela tela) ----------------
async function editarEvento(a, { pedir, automatico, conversaId, agenteId } = {}) {
  const origem = origemDe(a);
  if (!a.id) throw new Error('Informe o id do evento (vem em listar_eventos_agenda).');
  if (origem === 'agentudo') return editarLocal(a.id, a);
  const integ = integracao(origem);
  const atual = await integ.getEvent(a.id);
  const mudanca = descreverMudanca(atual, a);
  if (automatico) {
    return require('./mesa').propor({ tipo: 'evento_editar', titulo: `Mudar: ${atual.titulo}`, resumo: `${mudanca}${atual.convidados ? `\n${atual.convidados} convidado(s) serão avisados.` : ''}${a.motivo ? `\nPor quê: ${a.motivo}` : ''}`, dados: { ...a, origem }, origem: 'rotina', conversaId, agenteId });
  }
  if (atual.convidados || a.sempreConfirmar) {
    const ok = await pedir(`Mudar o evento "${atual.titulo}" (${origem === 'outlook' ? 'Outlook' : 'Google'})?\n\n${mudanca}${atual.convidados ? `\n\n${atual.convidados} convidado(s) vão receber o aviso da mudança.` : ''}`);
    if (!ok) return { erro: 'Usuário não confirmou a mudança.' };
  }
  return integ.updateEvent(a.id, a);
}

async function cancelarEvento(a, { pedir, automatico, conversaId, agenteId } = {}) {
  const origem = origemDe(a);
  if (!a.id) throw new Error('Informe o id do evento (vem em listar_eventos_agenda).');
  if (origem === 'agentudo') return removerLocal(a.id);
  const integ = integracao(origem);
  const atual = await integ.getEvent(a.id);
  const acao = atual.organizador ? (atual.convidados ? `cancelar e avisar ${atual.convidados} convidado(s)` : 'apagar') : 'recusar o convite (o organizador é avisado)';
  if (automatico) return require('./mesa').propor({ tipo: 'evento_cancelar', titulo: `Cancelar: ${atual.titulo}`, resumo: `Ação: ${acao}.${a.motivo ? `\nPor quê: ${a.motivo}` : ''}`, dados: { ...a, origem }, origem: 'rotina', conversaId, agenteId });
  const ok = await pedir(`${acao[0].toUpperCase() + acao.slice(1)}: "${atual.titulo}" em ${new Date(atual.inicio).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}?${a.motivo ? `\n\nMotivo: ${a.motivo}` : ''}`);
  if (!ok) return { erro: 'Usuário não confirmou.' };
  return integ.deleteEvent(a.id, { motivo: a.motivo });
}

async function criarEvento(a, { pedir, automatico, conversaId, agenteId } = {}) {
  const onde = destinoCriacao(a.onde);
  if (onde === 'agentudo') return criarLocal(a);
  if (automatico) return require('./mesa').propor({ tipo: 'evento', titulo: a.titulo, resumo: `${new Date(a.inicio).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })} · ${onde === 'outlook' ? 'Outlook' : 'Google'}${a.descricao ? `\n${a.descricao}` : ''}`, dados: { ...a, onde }, origem: 'rotina', conversaId, agenteId });
  if (!(await pedir(`Criar evento na agenda (${onde === 'outlook' ? 'Outlook' : 'Google'})?\n\n${a.titulo}\n${new Date(a.inicio).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}`))) return { erro: 'Usuário não confirmou.' };
  return integracao(onde).createEvent(a);
}

// Executores da Mesa: aprovar já é a confirmação.
try {
  const mesa = require('./mesa');
  mesa.registrarExecutor('evento_editar', (d) => (origemDe(d) === 'agentudo' ? editarLocal(d.id, d) : integracao(origemDe(d)).updateEvent(d.id, d)), 'Mudança na agenda');
  mesa.registrarExecutor('evento_cancelar', (d) => (origemDe(d) === 'agentudo' ? removerLocal(d.id) : integracao(origemDe(d)).deleteEvent(d.id, { motivo: d.motivo })), 'Cancelar evento');
  mesa.registrarExecutor('evento', (d) => { const onde = destinoCriacao(d.onde); return onde === 'agentudo' ? criarLocal(d) : integracao(onde).createEvent(d); }, 'Evento na agenda');
  mesa.registrarExecutor('calendario_editorial', (d) => require('./editorial').salvarCalendario(d), 'Calendário editorial novo');
  mesa.registrarExecutor('prioridades', (d) => require('./painel').salvarPrioridades(d.itens), 'Prioridades da semana');
} catch (e) { console.error('agenda-acoes/mesa:', e.message); }

// ---------------- conflitos ----------------
function conflitos(eventos) {
  const ev = eventos.filter((e) => !e.diaInteiro && e.inicio && e.fim).map((e) => ({ ...e, a: new Date(e.inicio).getTime(), b: new Date(e.fim).getTime() })).sort((x, y) => x.a - y.a);
  const out = [];
  for (let i = 0; i < ev.length; i++) for (let j = i + 1; j < ev.length && ev[j].a < ev[i].b; j++) out.push({ a: { id: ev[i].id, origem: ev[i].origem, titulo: ev[i].titulo, inicio: ev[i].inicio, convidados: ev[i].convidados || 0 }, b: { id: ev[j].id, origem: ev[j].origem, titulo: ev[j].titulo, inicio: ev[j].inicio, convidados: ev[j].convidados || 0 } });
  return out;
}

// ---------------- ferramentas ----------------
const S = (props, required = []) => ({ type: 'object', properties: props, required });
const str = (description) => ({ type: 'string', description });
const ctxPedir = (ctx) => ({ pedir: require('./tools').confirmar, automatico: ctx.automatico, conversaId: ctx.conversaId, agenteId: ctx.agenteId });

const ferramentas = [
  { name: 'editar_evento_agenda', description: 'Muda um evento existente: mover/mudar horário (inicio e, opcional, fim; sem fim mantém a duração), renomear (titulo), local ou descrição. origem e id vêm de listar_eventos_agenda (google, outlook ou agentudo). Eventos com convidados sempre pedem confirmação (e os convidados recebem o aviso); só quem organiza pode mudar. Em rotinas vai para a Mesa de aprovação.',
    parameters: S({ id: str('id do evento'), origem: str('google|outlook|agentudo'), titulo: str('novo título'), inicio: str('novo início ISO 8601 com fuso'), fim: str('novo fim ISO 8601'), local: str('novo local'), descricao: str('nova descrição'), motivo: str('por que mudar (aparece na confirmação)') }, ['id', 'origem']),
    executar: (a, ctx = {}) => editarEvento(a, ctxPedir(ctx)) },
  { name: 'cancelar_evento_agenda', description: 'Cancela um evento: se você organiza, apaga (e avisa os convidados); se é convite de outra pessoa, recusa. Sempre pede confirmação; em rotinas vai para a Mesa.',
    parameters: S({ id: str('id do evento'), origem: str('google|outlook|agentudo'), motivo: str('motivo (vai para os convidados no Outlook)') }, ['id', 'origem']),
    executar: (a, ctx = {}) => cancelarEvento(a, ctxPedir(ctx)) },
  { name: 'conflitos_agenda', description: 'Lista os conflitos (eventos sobrepostos) num período, com quantos convidados cada um tem. Use ao organizar a agenda.',
    parameters: S({ de: str('ISO inicial'), ate: str('ISO final') }, ['de', 'ate']),
    executar: async (a) => { const r = await require('./tools').eventosAgenda(a); return { conflitos: conflitos(r.eventos), avisos: r.avisos }; } },
  { name: 'configuracao_agenda', description: 'Mostra onde o Agentudo cria e muda eventos: "conta" (Google/Outlook de verdade) ou "agentudo" (só na agenda do Agentudo), e a conta padrão.',
    parameters: S({}), executar: async () => ({ ...config(), contas: { google: require('./integrations/google').connected(), outlook: require('./integrations/microsoft').connected() } }) },

  // calendário editorial
  { name: 'criar_calendario_editorial', description: 'Cria um calendário editorial novo (ex.: "Instagram da marca", "LinkedIn do CEO"). Use quando o conteúdo pedido não couber em nenhum calendário existente (veja listar_calendarios_editoriais). Em rotinas vai para a Mesa.',
    parameters: S({ nome: str('nome'), canal: str('instagram|linkedin|youtube|tiktok|blog|email'), cor: str('cor em hexadecimal (opcional)'), descricao: str('para que serve') }, ['nome']),
    executar: async (a, ctx = {}) => (ctx.automatico ? require('./mesa').propor({ tipo: 'calendario_editorial', titulo: `Novo calendário: ${a.nome}`, resumo: a.descricao || '', dados: a, origem: 'rotina', conversaId: ctx.conversaId }) : require('./editorial').salvarCalendario(a)) },
  { name: 'editar_calendario_editorial', description: 'Renomeia ou muda cor/canal/descrição de um calendário editorial (id ou nome atual).',
    parameters: S({ calendario: str('id ou nome atual'), nome: str('novo nome'), canal: str('canal'), cor: str('cor'), descricao: str('descrição') }, ['calendario']),
    executar: async (a) => { const ed = require('./editorial'); const c = ed.calendarios().find((x) => x.id === a.calendario) || ed.calendarios().find((x) => x.nome.toLowerCase() === String(a.calendario).toLowerCase()); if (!c) return { erro: 'Calendário não encontrado.' }; return ed.salvarCalendario({ id: c.id, nome: a.nome, canal: a.canal, cor: a.cor, descricao: a.descricao }); } },
  { name: 'remover_calendario_editorial', description: 'Remove um calendário editorial (pede confirmação). Os itens dele vão para outro calendário (moverPara) ou são apagados.',
    parameters: S({ calendario: str('id ou nome'), moverPara: str('id ou nome do calendário que recebe os itens') }, ['calendario']),
    executar: async (a, ctx = {}) => {
      if (ctx.automatico) return { erro: 'Em rotinas não removo calendários. Sugira na resposta.' };
      const ed = require('./editorial'); const c = ed.calendarios().find((x) => x.id === a.calendario) || ed.calendarios().find((x) => x.nome.toLowerCase() === String(a.calendario).toLowerCase());
      if (!c) return { erro: 'Calendário não encontrado.' };
      if (!(await require('./tools').confirmar(`Remover o calendário editorial "${c.nome}"?${a.moverPara ? `\nOs itens vão para "${a.moverPara}".` : '\nOs itens dele serão apagados.'}`))) return { erro: 'Usuário não confirmou.' };
      return ed.removerCalendario(c.id, { moverPara: a.moverPara });
    } },

  // prioridades da semana (painel do dia)
  { name: 'ver_prioridades_semana', description: 'Mostra as três prioridades da semana que aparecem no painel do Início (e as da semana passada).',
    parameters: S({}), executar: async () => require('./painel').prioridades() },
  { name: 'definir_prioridades_semana', description: 'Define as três prioridades da semana no painel do Início (frases curtas e concretas). Em rotinas vai para a Mesa.',
    parameters: S({ itens: { type: 'array', items: { type: 'string' }, description: 'até 3 prioridades' } }, ['itens']),
    executar: async (a, ctx = {}) => (ctx.automatico ? require('./mesa').propor({ tipo: 'prioridades', titulo: 'Prioridades da semana', resumo: (a.itens || []).map((x, i) => `${i + 1}. ${x}`).join('\n'), dados: { itens: a.itens }, origem: 'rotina', conversaId: ctx.conversaId }) : require('./painel').salvarPrioridades(a.itens)) },
];

const api = {
  'agenda.config': () => config(),
  'agenda.definirConfig': (p) => definirConfig(p),
  'agenda.editarEvento': (a) => editarEvento(a, { pedir: require('./tools').confirmar }),
  'agenda.cancelarEvento': (a) => cancelarEvento(a, { pedir: require('./tools').confirmar }),
  'agenda.criarEvento': (a) => criarEvento(a, { pedir: require('./tools').confirmar }),
};

module.exports = { config, definirConfig, listarLocal, criarLocal, editarLocal, removerLocal, editarEvento, cancelarEvento, criarEvento, destinoCriacao, conflitos, ferramentas, api };
