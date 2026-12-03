// Notificações: lembretes do calendário editorial, compromissos da agenda e resumo do dia.
const store = require('./store');
const editorial = require('./editorial');

let timer = null;
const avisados = new Set();

function hojeSP() { return new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(new Date()); }
function horaSP() { return new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date()); }

async function tick(notificar) {
  const s = store.getSettings();
  if (!s.notificacoes.ativas) return;
  const hoje = hojeSP();
  const agora = Date.now();
  const antecedencia = (s.notificacoes.antecedenciaMin || 30) * 60_000;

  // calendário editorial
  if (s.notificacoes.calendarioEditorial) {
    for (const it of editorial.list({ de: hoje, ate: hoje })) {
      if (!it.notificar || it.notificado || it.status === 'publicado') continue;
      const quando = it.hora ? new Date(`${it.data}T${it.hora}:00-03:00`).getTime() : null;
      if (quando === null || quando - agora <= antecedencia) {
        notificar(`Conteúdo de hoje: ${it.titulo}`, `${it.calendarioNome ? it.calendarioNome + ' · ' : ''}${it.formato} · ${it.canal}${it.hora ? ` às ${it.hora}` : ''} — status: ${it.status}`, { rota: 'calendario' });
        editorial.markNotified(it.id);
      }
    }
  }

  // agenda (Google/Outlook)
  if (s.notificacoes.agenda) {
    try {
      const { eventosAgenda } = require('./tools');
      const { eventos } = await eventosAgenda({ de: new Date(agora).toISOString(), ate: new Date(agora + antecedencia + 60_000).toISOString() });
      for (const e of eventos) {
        const key = `${e.origem}:${e.id}:${e.inicio}`;
        if (avisados.has(key)) continue;
        avisados.add(key);
        notificar(`Em breve: ${e.titulo}`, `${new Date(e.inicio).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}${e.teams ? ' · Teams' : ''}${e.local ? ' · ' + e.local : ''}`, { rota: 'agenda', link: e.link });
      }
    } catch { /* sem agenda conectada */ }
  }

  // resumo diário
  const estado = store.readJson('agendador.json', {});
  if (s.notificacoes.resumoDiario && horaSP() >= s.notificacoes.resumoDiario && estado.ultimoResumo !== hoje) {
    store.writeJson('agendador.json', { ...estado, ultimoResumo: hoje });
    const itens = editorial.list({ de: hoje, ate: hoje });
    notificar('Bom dia! Seu resumo do Agentudo', itens.length ? `${itens.length} conteúdo(s) no calendário hoje: ${itens.map((i) => (i.calendarioNome ? `${i.titulo} (${i.calendarioNome})` : i.titulo)).slice(0, 3).join(', ')}` : 'Nenhum conteúdo agendado para hoje. Que tal planejar a semana?', { rota: 'inicio' });
  }
}

function iniciar(notificar) {
  parar();
  const run = () => { require('./publicacao').verificarAgendados(notificar).catch(() => {}); tick(notificar).catch(() => {}); require('./rotinas').verificar().catch((e) => console.error('rotinas:', e.message)); };
  setTimeout(run, 10_000);
  timer = setInterval(run, 60_000);
}
function parar() { if (timer) clearInterval(timer); timer = null; }

module.exports = { iniciar, parar };
