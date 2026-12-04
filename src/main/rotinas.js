// Rotinas automáticas: tarefas que o Agentudo faz sozinho em horários definidos (organizar a semana,
// relatório de métricas, resumo de e-mails, organizar a memória, revisões). Ele faz e avisa; o que
// tiver efeito externo fica na Mesa de aprovação.
const crypto = require('crypto');
const store = require('./store');

const ARQ = 'rotinas.json';
const DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];

// Modelos prontos. Vêm desligados: cada pessoa liga as que quiser.
const MODELOS = [
  { id: 'organizar-semana', nome: 'Organizar a semana', descricao: 'Toda segunda cedo: lê a agenda, prepara as reuniões importantes e propõe blocos de foco.', quando: { freq: 'semanal', dias: [1], hora: '08:00' }, agenteId: null,
    prompt: 'Organize a minha semana (segunda a sexta desta semana) seguindo a skill organizar-agenda: leia a agenda, resolva os conflitos propondo o que mover (editar_evento_agenda), crie as notas de preparação das reuniões importantes, monte os blocos de foco, produção de conteúdo e pausas (criar_evento_agenda), confira o calendário editorial da semana (crie itens ou calendários que faltarem) e defina as 3 prioridades da semana (definir_prioridades_semana). Tudo o que mexe na agenda ou no Início vai para a Mesa de aprovação. Termine com um resumo curto do que ficou pronto.' },
  { id: 'resumo-emails', nome: 'Resumo dos e-mails', descricao: 'Todo dia útil de manhã: o que chegou de importante e o que precisa de resposta.', quando: { freq: 'semanal', dias: [1, 2, 3, 4, 5], hora: '08:15' }, agenteId: null,
    prompt: 'Leia os e-mails não lidos e importantes das últimas 24 horas (Gmail e Outlook, o que estiver conectado). Faça um resumo curto: 1) o que precisa de resposta hoje, 2) o que é só informativo, 3) prazos e compromissos citados. Para os que pedem resposta, escreva rascunhos e coloque cada um na Mesa de aprovação (tipo email). Nunca envie.' },
  { id: 'relatorio-metricas', nome: 'Relatório de métricas', descricao: 'Toda sexta à tarde: o que mais performou na semana e o que repetir.', quando: { freq: 'semanal', dias: [5], hora: '17:00' }, agenteId: 'growth',
    prompt: 'Monte o relatório de métricas da semana com desempenho_semana: os 5 conteúdos que mais performaram e por quê, padrões (formato, tema, gancho, horário), o que repetir e o que evitar, e 5 ideias de pauta derivadas dos vencedores. Salve o relatório na memória (pasta Marketing) e proponha na Mesa (tipo calendario, num pacote) as ideias para a próxima semana.' },
  { id: 'organizar-memoria', nome: 'Organizar a memória', descricao: 'Todo dia à noite: lê o que entrou (reuniões, conversas, arquivos) e atualiza páginas de pessoas, projetos e pendências.', quando: { freq: 'diaria', hora: '19:00' }, especial: 'memoria', agenteId: null,
    prompt: 'Organize a memória: colete as novidades do dia e processe a caixa de entrada com organizar_memoria. Resuma o que mudou.' },
  { id: 'revisao-semanal', nome: 'Revisão semanal (15 min)', descricao: 'Toda sexta: o que entrou na semana, pendências por pessoa e prioridades da próxima.', quando: { freq: 'semanal', dias: [5], hora: '16:30' }, agenteId: null,
    prompt: 'Faça a revisão semanal da memória seguindo a skill revisao-memoria (parte semanal). Salve a revisão como nota (pasta Revisoes) e me traga as 3 prioridades sugeridas para a próxima semana.' },
  { id: 'checagem-mensal', nome: 'Checagem mensal da memória', descricao: 'Dia 1 de cada mês: o que está desatualizado, contraditório ou faltando.', quando: { freq: 'mensal', diaMes: 1, hora: '09:00' }, agenteId: 'metodo',
    prompt: 'Faça a checagem mensal da memória seguindo a skill revisao-memoria (parte mensal): páginas desatualizadas, informações contraditórias, lacunas e pendências antigas. Salve o relatório como nota (pasta Revisoes) e proponha na Mesa as correções de páginas (tipo nota).' },
  { id: 'conferir-previsoes', nome: 'Conferir decisões e previsões', descricao: 'Dia 15 de cada mês: confere o que foi decidido e previsto e o que deu certo.', quando: { freq: 'mensal', diaMes: 15, hora: '09:30' }, agenteId: 'ceo',
    prompt: 'Liste as decisões e previsões com revisão vencida (listar_decisoes). Para cada uma, busque na memória o que aconteceu depois e escreva uma avaliação curta (acertou, errou ou parcial, e o aprendizado). Não marque nada sozinho: coloque cada avaliação na Mesa como texto e me diga quais precisam da minha opinião.' },
  { id: 'revisao-trimestral', nome: 'Revisão trimestral', descricao: 'Início de cada trimestre: metas, decisões que funcionaram e o que arquivar.', quando: { freq: 'trimestral', diaMes: 1, hora: '10:00' }, agenteId: 'ceo',
    prompt: 'Faça a revisão trimestral seguindo a skill revisao-memoria (parte trimestral). Salve como nota (pasta Revisoes) e proponha na Mesa as metas do próximo trimestre (tipo texto).' },
];

function ler() {
  let l = store.readJson(ARQ, null);
  if (!Array.isArray(l)) { l = MODELOS.map((m) => ({ ...structuredClone(m), modelo: m.id, ativa: false })); store.writeJson(ARQ, l); }
  return l;
}
const gravar = (l) => store.writeJson(ARQ, l);

// Hora e data em São Paulo.
function agoraSP(d = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short', hour12: false }).formatToParts(d).map((x) => [x.type, x.value]));
  const dias = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return { data: `${p.year}-${p.month}-${p.day}`, hora: `${p.hour === '24' ? '00' : p.hour}:${p.minute}`, dia: dias[p.weekday], diaMes: Number(p.day), mes: Number(p.month) };
}

// Chave do período (para rodar uma vez por dia/semana/mês/trimestre).
function periodo(r, a) {
  if (r.quando.freq === 'mensal') return a.data.slice(0, 7);
  if (r.quando.freq === 'trimestral') return `${a.data.slice(0, 4)}-T${Math.ceil(a.mes / 3)}`;
  return a.data;
}

// Está na hora? Roda no horário ou depois dele no mesmo dia (se o computador estava desligado na hora, roda quando ligar).
function devida(r, a = agoraSP()) {
  if (!r.ativa || r.rodando) return false;
  const q = r.quando || {};
  if (a.hora < (q.hora || '08:00')) return false;
  if (r.ultimoPeriodo === periodo(r, a)) return false;
  if (q.freq === 'semanal' && !(q.dias || []).includes(a.dia)) return false;
  if (q.freq === 'mensal' && a.diaMes !== (q.diaMes || 1)) return false;
  if (q.freq === 'trimestral' && !(a.diaMes === (q.diaMes || 1) && [1, 4, 7, 10].includes(a.mes))) return false;
  return true;
}

function descreverQuando(q = {}) {
  const h = q.hora || '08:00';
  if (q.freq === 'diaria') return `Todo dia às ${h}`;
  if (q.freq === 'semanal') {
    const d = [...(q.dias || [])].sort();
    if (d.join() === '1,2,3,4,5') return `Dias úteis às ${h}`;
    return `Toda ${d.map((x) => DIAS[x]).join(', ')} às ${h}`;
  }
  if (q.freq === 'mensal') return `Todo dia ${q.diaMes || 1} do mês às ${h}`;
  if (q.freq === 'trimestral') return `Dia ${q.diaMes || 1} de jan, abr, jul e out às ${h}`;
  return h;
}

let avisar = () => {};
let emitir = () => {};

function mudar(id, patch) {
  const l = ler();
  const r = l.find((x) => x.id === id);
  if (!r) throw new Error('Rotina não encontrada.');
  Object.assign(r, patch);
  gravar(l);
  return r;
}

async function executar(id, { manual = false } = {}) {
  const r = ler().find((x) => x.id === id);
  if (!r) throw new Error('Rotina não encontrada.');
  if (r.rodando && !manual) return { ok: false };
  const a = agoraSP();
  mudar(id, { rodando: true, ultimoPeriodo: periodo(r, a), ultimaExecucao: new Date().toISOString() });
  emitir('rotina', { id, rodando: true });
  const mesa = require('./mesa');
  const antes = mesa.pendentes();
  let resultado;
  try {
    if (r.especial === 'memoria') {
      let mo = null;
      try { mo = require('./memoria-org'); } catch {}
      if (mo?.rotinaDiaria) resultado = { ok: true, resumo: String(await mo.rotinaDiaria({ forcar: manual })) };
    }
    if (!resultado) {
      const [dd, mm] = [a.data.slice(8, 10), a.data.slice(5, 7)];
      const res = await require('./motor').enviar({ texto: r.prompt, titulo: `Rotina: ${r.nome} — ${dd}/${mm}`, agenteId: r.agenteId || null, automatico: true, origem: 'rotina' });
      resultado = { ok: true, conversaId: res.id, resumo: String(res.resposta || '') };
    }
  } catch (e) { resultado = { ok: false, resumo: e.message }; }
  const novos = mesa.pendentes() - antes;
  const final = { ...resultado, resumo: resultado.resumo.slice(0, 1500), novosNaMesa: Math.max(0, novos), em: new Date().toISOString() };
  mudar(id, { rodando: false, ultimoResultado: final });
  emitir('rotina', { id, rodando: false, resultado: final });
  const corpo = resultado.ok
    ? `${novos > 0 ? `${novos} item(ns) esperando aprovação. ` : ''}${final.resumo.replace(/[#*_`>|]/g, '').replace(/\s+/g, ' ').slice(0, 160)}`
    : `Não deu certo: ${final.resumo.slice(0, 140)}`;
  avisar(`${resultado.ok ? 'Rotina concluída' : 'Rotina falhou'}: ${r.nome}`, corpo, novos > 0 ? { rota: 'mesa' } : (final.conversaId ? { rota: 'chat', conversa: final.conversaId } : { rota: 'rotinas' }));
  return final;
}

// Chamado pelo agendador a cada minuto. Uma rotina por vez, para não sobrecarregar.
let ocupado = false;
async function verificar(notificar, emissor) {
  if (notificar) avisar = notificar;
  if (emissor) emitir = emissor;
  if (ocupado) return;
  const a = agoraSP();
  const proxima = ler().find((r) => devida(r, a));
  if (!proxima) return;
  ocupado = true;
  try { await executar(proxima.id); } finally { ocupado = false; }
}

function configurar({ notificar, emissor }) {
  if (notificar) avisar = notificar; if (emissor) emitir = emissor;
  // se o app fechou no meio de uma rotina, ela não fica presa em "rodando"
  const l = ler(); if (l.some((r) => r.rodando)) gravar(l.map((r) => ({ ...r, rodando: false })));
}

function validar(r) {
  if (!r.nome?.trim()) throw new Error('Dê um nome à rotina.');
  if (!r.prompt?.trim() && r.especial !== 'memoria') throw new Error('Escreva o que a rotina deve fazer.');
  const q = r.quando || {};
  if (!['diaria', 'semanal', 'mensal', 'trimestral'].includes(q.freq)) throw new Error('Frequência inválida.');
  if (!/^\d{2}:\d{2}$/.test(q.hora || '')) throw new Error('Hora no formato HH:MM.');
  if (q.freq === 'semanal' && !(q.dias || []).length) throw new Error('Escolha pelo menos um dia da semana.');
  if (['mensal', 'trimestral'].includes(q.freq)) q.diaMes = Math.min(28, Math.max(1, Number(q.diaMes) || 1));
  return r;
}

function salvar(r) {
  const l = ler();
  validar(r);
  const campos = { nome: r.nome.trim(), descricao: r.descricao || '', prompt: r.prompt || '', agenteId: r.agenteId || null, quando: r.quando, ativa: r.ativa !== false };
  const ex = r.id && l.find((x) => x.id === r.id);
  if (ex) Object.assign(ex, campos);
  else l.push({ id: crypto.randomUUID(), ...campos, criadoEm: new Date().toISOString() });
  gravar(l);
  return { ok: true, id: ex ? ex.id : l[l.length - 1].id };
}
function remover(id) { gravar(ler().filter((x) => x.id !== id)); return { ok: true }; }
function alternar(id, ativa) { mudar(id, { ativa: Boolean(ativa) }); return { ok: true }; }
function listar() { return ler().map((r) => ({ ...r, quandoTexto: descreverQuando(r.quando) })); }
// Recoloca um modelo que a pessoa apagou.
function restaurarModelo(modeloId) {
  const m = MODELOS.find((x) => x.id === modeloId);
  if (!m) throw new Error('Modelo não encontrado.');
  const l = ler();
  if (l.some((x) => x.modelo === m.id)) return { ok: true };
  l.push({ ...structuredClone(m), modelo: m.id, ativa: true });
  gravar(l);
  return { ok: true };
}

const ferramentas = [
  { name: 'criar_rotina', description: 'Cria uma rotina automática (o Agentudo faz sozinho no horário e avisa; ações externas ficam na Mesa de aprovação). Ex.: "toda segunda às 8h organize minha semana". freq: diaria|semanal|mensal|trimestral; dias: 0=domingo..6=sábado (semanal); diaMes (mensal).',
    parameters: { type: 'object', properties: { nome: { type: 'string' }, prompt: { type: 'string', description: 'o que fazer, escrito como um pedido completo' }, freq: { type: 'string' }, dias: { type: 'array', items: { type: 'number' } }, diaMes: { type: 'number' }, hora: { type: 'string', description: 'HH:MM' }, agenteId: { type: 'string', description: 'agente que executa (opcional)' } }, required: ['nome', 'prompt', 'freq', 'hora'] },
    executar: async (a) => { const r = salvar({ nome: a.nome, prompt: a.prompt, agenteId: a.agenteId, quando: { freq: a.freq, dias: a.dias, diaMes: a.diaMes, hora: a.hora }, ativa: true }); return { ...r, quando: descreverQuando({ freq: a.freq, dias: a.dias, diaMes: a.diaMes, hora: a.hora }), mensagem: 'Rotina criada e ligada. Dá para editar em Rotinas.' }; } },
  { name: 'listar_rotinas', description: 'Lista as rotinas automáticas (nome, quando, se está ligada, última execução).', parameters: { type: 'object', properties: {} },
    executar: async () => ({ rotinas: listar().map(({ id, nome, quandoTexto, ativa, ultimaExecucao }) => ({ id, nome, quando: quandoTexto, ativa, ultimaExecucao })) }) },
];

const api = {
  'rotinas.listar': () => listar(),
  'rotinas.salvar': (r) => salvar(r),
  'rotinas.remover': (id) => remover(id),
  'rotinas.alternar': (id, a) => alternar(id, a),
  'rotinas.executarAgora': (id) => { executar(id, { manual: true }).catch(() => {}); return { ok: true }; },
  'rotinas.modelos': () => MODELOS.map(({ id, nome, descricao, quando }) => ({ id, nome, descricao, quandoTexto: descreverQuando(quando) })),
  'rotinas.restaurarModelo': (id) => restaurarModelo(id),
};

module.exports = { MODELOS, listar, salvar, remover, alternar, executar, verificar, configurar, devida, agoraSP, descreverQuando, ferramentas, api };
