// Painel do dia: reuniões de hoje (com a preparação, se existir), conteúdos do dia, métricas de ontem,
// as três prioridades da semana, o que espera na Mesa e as rotinas recentes.
const store = require('./store');

function hojeSP() { return new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(new Date()); }
function norm(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }
function palavras(s) { return norm(s).split(/[^a-z0-9]+/).filter((w) => w.length > 3); }

// Semana ISO (AAAA-Www) para as prioridades.
function semanaISO(d = new Date()) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const dia = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - dia);
  const ini = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return `${t.getUTCFullYear()}-W${String(Math.ceil(((t - ini) / 864e5 + 1) / 7)).padStart(2, '0')}`;
}

function prioridades() {
  const p = store.readJson('prioridades.json', {});
  const sem = semanaISO();
  return { semana: sem, itens: p.semana === sem ? p.itens || [] : [], anteriores: p.semana !== sem ? p.itens || [] : [] };
}
function salvarPrioridades(itens) {
  const lista = (itens || []).map((x) => String(x || '').trim()).filter(Boolean).slice(0, 3);
  store.writeJson('prioridades.json', { semana: semanaISO(), itens: lista, atualizadoEm: new Date().toISOString() });
  return prioridades();
}

// Nota de preparação: o organizar-agenda salva em <pasta>/Agenda com título "AAAA-MM-DD HHhMM — <reunião>".
function preparacaoDe(evento, notasAgenda) {
  const data = String(evento.inicio || '').slice(0, 10);
  const alvo = palavras(evento.titulo);
  let melhor = null; let pts = 0;
  for (const n of notasAgenda) {
    const t = norm(n.titulo);
    if (!t.includes(data) && !n.caminho.includes(data)) continue;
    const p = alvo.filter((w) => t.includes(w)).length;
    if (p > pts) { pts = p; melhor = n; }
  }
  return melhor && pts >= Math.min(2, alvo.length || 1) ? melhor.caminho : null;
}

function comTempo(promessa, ms, padrao) { return Promise.race([promessa, new Promise((r) => setTimeout(() => r(padrao), ms))]); }

async function metricasOntem() {
  const ult = store.readJson('desempenho-ultima.json', null);
  const recente = ult?.geradoEm && Date.now() - new Date(ult.geradoEm).getTime() < 36 * 3600e3;
  let d = recente ? ult : null;
  if (!d) {
    try { d = await comTempo(require('./integrations/social').semana({ dias: 1 }), 9000, null); } catch { d = null; }
  }
  if (!d) return ult ? { aviso: 'Sem dados de ontem; mostrando a última atualização.', ...resumoMetricas(ult) } : { vazio: true };
  return resumoMetricas(d);
}
function resumoMetricas(d) {
  const itens = d.itens || [];
  const soma = (k) => itens.reduce((a, x) => a + (Number(x[k]) || 0), 0);
  return { posts: itens.length, curtidas: soma('curtidas'), comentarios: soma('comentarios'), salvamentos: soma('salvamentos'), alcance: soma('alcance'), destaque: (d.topGeral || [])[0] || null, geradoEm: d.geradoEm || null, redes: d.redes || null };
}

async function dia() {
  const hoje = hojeSP();
  const memory = require('./memory');
  const pasta = store.getSettings().pastaNotas || 'Agentudo';
  const inicio = new Date(`${hoje}T00:00:00-03:00`).toISOString();
  const fim = new Date(`${hoje}T23:59:59-03:00`).toISOString();
  const [agenda, metricas] = await Promise.all([
    comTempo(require('./tools').eventosAgenda({ de: inicio, ate: fim }), 12000, { eventos: [], avisos: ['A agenda demorou para responder.'] }).catch((e) => ({ eventos: [], avisos: [e.message] })),
    metricasOntem().catch(() => ({ vazio: true })),
  ]);
  let notasAgenda = [];
  try { notasAgenda = memory.listNotes({ pasta: `${pasta}/Agenda`, limite: 200 }); } catch {}
  const reunioes = (agenda.eventos || []).map((e) => ({ ...e, preparacao: preparacaoDe(e, notasAgenda) }));
  let conteudos = [];
  try { conteudos = require('./editorial').list({ de: hoje, ate: hoje }); } catch {}
  const mesa = require('./mesa');
  let rotinas = [];
  try { rotinas = require('./rotinas').listar().filter((r) => r.ultimoResultado).sort((a, b) => String(b.ultimoResultado.em).localeCompare(String(a.ultimoResultado.em))).slice(0, 4).map((r) => ({ id: r.id, nome: r.nome, ...r.ultimoResultado, resumo: String(r.ultimoResultado.resumo || '').slice(0, 200) })); } catch {}
  return { hoje, reunioes, avisosAgenda: agenda.avisos || [], conteudos, metricas, prioridades: prioridades(), mesa: { pendentes: mesa.pendentes(), itens: mesa.listar().slice(0, 4).map(({ id, tipo, titulo }) => ({ id, tipo, titulo })) }, rotinas };
}

const api = {
  'painel.dia': () => dia(),
  'painel.prioridades': () => prioridades(),
  'painel.salvarPrioridades': (itens) => salvarPrioridades(itens),
};

module.exports = { dia, prioridades, salvarPrioridades, semanaISO, preparacaoDe, api };
