import { h, icone, api, pageHead, empty, fmtData, md, modal, tentar, toast } from '../lib.js';

export default async function agenda(el, { ir }) {
  let st = await api('conexoes.status');
  const tabs = h('div', { class: 'tabs' });
  const corpo = h('div');
  let aba = 'agenda';
  el.append(
    pageHead('Agenda e reuniões', 'Google Agenda, Outlook, Teams, Gmail e Granola num lugar só.',
      h('button', { class: 'btn pri', title: 'Lê a agenda da semana, cria notas de preparação na memória e propõe blocos de foco e produção (cria na agenda só o que você aprovar)', onclick: () => organizar() }, 'Organizar a agenda'),
      h('button', { class: 'btn', onclick: () => ir('chat', { texto: 'Resuma minha agenda de hoje e amanhã e me diga como me preparar para cada compromisso, consultando a memória.' }) }, 'Preparar meu dia'),
      h('button', { class: 'btn', title: 'Busca de novo a agenda, as reuniões, os e-mails e o Teams', onclick: () => render(true) }, icone('atualizar', 15), ' Atualizar'),
      h('button', { class: 'btn', onclick: () => ir('conexoes') }, 'Conexões')),
    h('div', { style: { marginBottom: '14px' } }, tabs), corpo);

  const abas = [['agenda', 'Agenda'], ['reunioes', 'Reuniões'], ['emails', 'E-mails'], ['teams', 'Teams']];
  const desenharTabs = () => { tabs.innerHTML = ''; for (const [k, l] of abas) tabs.append(h('button', { class: `tab ${aba === k ? 'on' : ''}`, onclick: () => { aba = k; desenharTabs(); render(); } }, l)); };

  // Aviso com botão de reconectar quando a renovação do acesso falha (evita desconectar e conectar na mão).
  const avisoConta = (msg) => {
    const precisaReconectar = /renovar|reconect|AADSTS|invalid_grant|expired|expirad/i.test(msg);
    const conta = /google|gmail/i.test(msg) ? 'google' : 'microsoft';
    return h('div', { class: 'card flat', style: { marginTop: '10px' } }, h('p', { class: 'small', style: { margin: '0 0 8px' } }, msg),
      precisaReconectar ? h('button', { class: 'btn sm pri', onclick: async () => { toast('Abrindo o navegador para entrar de novo…'); const r = await tentar(() => api(`${conta}.conectar`)); if (r) { toast('Conectado de novo'); render(true); } } }, `Entrar de novo (${conta === 'google' ? 'Google' : 'Microsoft'})`) : null);
  };

  const avisoGranola = (msg) => h('div', { class: 'card flat', style: { marginTop: '6px' } }, h('p', { class: 'small', style: { margin: '0 0 8px' } }, msg),
    h('button', { class: 'btn sm pri', onclick: async () => { toast('Abrindo o navegador: entre com a sua conta do Granola.'); const r = await tentar(() => api('granola.conectar')); if (r) { toast('Granola conectado'); render(true); } } }, 'Entrar com Granola'));

  async function render(recarregar = false) {
    if (recarregar) st = await api('conexoes.status');
    corpo.innerHTML = '';
    const card = h('div', { class: 'card' }, h('div', { class: 'empty' }, 'Carregando…'));
    corpo.append(card);
    const set = (...n) => { card.innerHTML = ''; card.append(...n.flat().filter((x) => x !== null && x !== undefined && x !== false)); };
    try {
      if (aba === 'agenda') {
        const cfg = await api('agenda.config');
        const r = await api('agenda.eventos', { de: new Date(new Date().setHours(0, 0, 0, 0)).toISOString(), ate: new Date(Date.now() + 14 * 864e5).toISOString() });
        const topo = barraAgenda(cfg);
        const semConta = !st.google && !st.microsoft ? h('div', { class: 'card flat', style: { marginBottom: '10px' } }, h('p', { class: 'small', style: { margin: '0 0 8px' } }, 'Nenhuma conta de agenda conectada: os eventos ficam só na agenda do Agentudo. Conecte o Google ou o Microsoft 365 para ver e editar a sua agenda de verdade.'), h('button', { class: 'btn sm pri', onclick: () => ir('conexoes') }, 'Conectar')) : null;
        if (!r.eventos.length) return set(topo, semConta, empty('agenda', 'Nenhum compromisso nos próximos 14 dias.'), r.avisos.filter((a) => !/Nenhuma conta/.test(a)).map(avisoConta));
        let dia = '';
        const nodes = [];
        for (const e of r.eventos) {
          const d = fmtData(e.inicio, { weekday: 'long', day: '2-digit', month: 'long' });
          if (d !== dia) { dia = d; nodes.push(h('h3', { style: { marginTop: nodes.length ? '16px' : 0 } }, d)); }
          nodes.push(h('div', { class: 'li' }, h('span', { class: 'pill' }, e.inicio?.length > 10 ? fmtData(e.inicio, { hour: '2-digit', minute: '2-digit' }) : 'dia todo'),
            h('div', { class: 'grow' }, h('div', { class: 't' }, e.titulo), h('div', { class: 'd' }, [ORIGENS[e.origem] || e.origem, e.teams ? 'Teams' : '', e.convidados ? `${e.convidados} convidado(s)` : '', e.organizador === false ? 'convite' : '', e.local].filter(Boolean).join(' · '))),
            h('button', { class: 'btn sm', onclick: () => ir('chat', { texto: `Me prepare para o compromisso "${e.titulo}" em ${e.inicio}. Busque na memória tudo relacionado (pessoas, projeto, decisões e pendências).` }) }, 'Preparar'),
            e.organizador !== false && !e.diaInteiro ? h('button', { class: 'btn sm', title: e.convidados ? 'Os convidados recebem o aviso da mudança' : 'Mover, mudar horário ou renomear', onclick: () => editar(e) }, 'Editar') : null,
            h('button', { class: 'btn sm ghost', onclick: () => cancelar(e) }, e.organizador === false ? 'Recusar' : 'Cancelar'),
            e.link ? h('button', { class: 'btn sm', onclick: () => api('sistema.link', e.link) }, 'Abrir') : null));
        }
        set(topo, semConta, ...nodes, r.avisos.filter((a) => !/Nenhuma conta/.test(a)).map(avisoConta));
      } else if (aba === 'reunioes') {
        const r = await api('granola.listar');
        const nodes = [h('div', { class: 'row between' }, h('h2', {}, 'Granola'), h('span', { class: `pill ${st.granolaMcp ? 'ok' : ''}` }, st.granolaMcp ? 'conta conectada' : 'não conectado'))];
        if (st.granolaMcp) {
          const caixa = h('div', {}, h('p', { class: 'muted small' }, 'Buscando reuniões dos últimos 14 dias…'));
          nodes.push(caixa, h('div', { class: 'row', style: { marginTop: '8px' } },
            h('button', { class: 'btn sm', onclick: () => ir('chat', { texto: 'Use consultar_granola para ver minhas reuniões da última semana e me dê, para cada uma, decisões e pendências com responsáveis e prazos.' }) }, 'Resumo com IA'),
            h('button', { class: 'btn sm', onclick: () => ir('chat', { rascunho: 'Procure nas transcrições do Granola (consultar_granola, search_transcripts) o que foi dito sobre ' }) }, 'Perguntar sobre uma reunião')));
          api('granola.recentes', 14).then((g) => { caixa.innerHTML = ''; caixa.append(md(String(g.texto || '').slice(0, 20000))); }).catch((e) => { caixa.innerHTML = ''; caixa.append(avisoGranola(e.message)); });
        } else if (r.reunioes.length) {
          nodes.push(...r.reunioes.map((m) => h('div', { class: 'li' }, h('div', { class: 'grow' }, h('div', { class: 't' }, m.titulo), h('div', { class: 'd' }, `${fmtData(m.data)} · ${m.resumo.replace(/\s+/g, ' ').slice(0, 120)}`)),
            h('button', { class: 'btn sm', onclick: () => ver(m.id) }, 'Ver'))));
        } else {
          nodes.push(avisoGranola('Entre com a sua conta do Granola para ver notas e transcrições aqui.'));
        }
        nodes.push(h('hr'), h('h2', {}, 'Reuniões na memória'));
        nodes.push(...(r.noVault.length ? r.noVault.map((m) => h('div', { class: 'li', style: { cursor: 'pointer' }, onclick: () => ver(m.id) }, icone('reuniao'), h('div', { class: 'grow' }, h('div', { class: 't' }, m.titulo), h('div', { class: 'd' }, m.id)))) : [h('p', { class: 'muted' }, 'Nenhuma reunião no vault.')]));
        set(...nodes);
      } else if (aba === 'emails') {
        const blocos = [];
        for (const [origem, ok] of [['gmail', st.google], ['outlook', st.microsoft]]) {
          if (!ok) continue;
          const lista = await api('emails.listar', origem).catch((e) => { toast(e.message, 'err'); return []; });
          blocos.push(h('h2', { style: { marginTop: blocos.length ? '18px' : 0 } }, origem === 'gmail' ? 'Gmail' : 'Outlook'), ...lista.map((m) => h('div', { class: 'li' }, h('div', { class: 'grow' }, h('div', { class: 't' }, m.assunto || '(sem assunto)'), h('div', { class: 'd' }, `${m.de} · ${m.resumo || ''}`)), h('span', { class: 'small muted' }, fmtData(m.data, { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })))));
        }
        if (!blocos.length) return set(empty('email', 'Conecte Google (Gmail) ou Microsoft 365 (Outlook).', h('button', { class: 'btn pri', onclick: () => ir('conexoes') }, 'Conectar')));
        set(h('div', { class: 'row', style: { justifyContent: 'flex-end' } }, h('button', { class: 'btn sm', onclick: () => ir('chat', { texto: 'Faça uma triagem dos meus e-mails recentes (Gmail e Outlook): o que é urgente, o que precisa de resposta e rascunhos curtos de resposta. Não envie nada.' }) }, 'Triagem com IA')), ...blocos);
      } else {
        if (!st.microsoft) return set(empty('chat', 'Conecte o Microsoft 365 para ver o Teams.', h('button', { class: 'btn pri', onclick: () => ir('conexoes') }, 'Conectar')));
        const chats = await api('teams.chats');
        set(...(chats.length ? chats.map((c) => h('div', { class: 'li' }, h('span', {}, c.tipo === 'meeting' ? icone('estudio') : icone('chat')), h('div', { class: 'grow' }, h('div', { class: 't' }, c.topico || 'Conversa'), h('div', { class: 'd' }, c.ultima)), h('span', { class: 'small muted' }, fmtData(c.data, { day: '2-digit', month: 'short' })))) : [empty('chat', 'Sem conversas recentes.')]));
      }
    } catch (e) { set(avisoConta(e.message)); }
  }

  const ORIGENS = { google: 'Google', outlook: 'Outlook', agentudo: 'Agentudo' };
  const paraLocal = (iso) => { const d = new Date(iso); if (isNaN(d)) return ''; const p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };
  const paraISO = (v) => (v ? new Date(v).toISOString() : undefined);

  // Onde o Agentudo cria e muda eventos: na conta (Google/Outlook de verdade) ou só na agenda do Agentudo.
  function barraAgenda(cfg) {
    const destino = h('select', { style: { width: 'auto' }, onchange: async () => { await tentar(() => api('agenda.definirConfig', { destino: destino.value })); toast(destino.value === 'conta' ? 'Mudanças vão para o Google/Outlook' : 'Mudanças ficam só no Agentudo'); } },
      [['conta', 'Editar de verdade no Google/Outlook'], ['agentudo', 'Só na agenda do Agentudo']].map(([v, l]) => h('option', { value: v, selected: cfg.destino === v }, l)));
    const conta = h('select', { style: { width: 'auto' }, onchange: () => tentar(() => api('agenda.definirConfig', { contaPadrao: conta.value })) },
      [['google', 'Eventos novos no Google'], ['outlook', 'Eventos novos no Outlook']].map(([v, l]) => h('option', { value: v, selected: cfg.contaPadrao === v }, l)));
    return h('div', { class: 'row', style: { gap: '8px', marginBottom: '12px', flexWrap: 'wrap', alignItems: 'center' } },
      destino, st.google && st.microsoft ? conta : null,
      h('span', { class: 'small muted grow' }, 'Eventos com convidados sempre pedem confirmação.'),
      h('button', { class: 'btn sm pri', onclick: () => editar(null) }, '+ Evento'));
  }

  // Criar (e = null) ou mudar um evento.
  function editar(e) {
    const titulo = h('input', { value: e?.titulo || '', placeholder: 'Título' });
    const ini = h('input', { type: 'datetime-local', value: e ? paraLocal(e.inicio) : '' });
    const fim = h('input', { type: 'datetime-local', value: e ? paraLocal(e.fim) : '' });
    const local = h('input', { value: e?.local || '', placeholder: 'Local (opcional)' });
    modal((f) => [h('h2', {}, e ? 'Mudar evento' : 'Novo evento'),
      e?.convidados ? h('p', { class: 'small muted' }, `${e.convidados} convidado(s) vão receber o aviso da mudança. O app pede confirmação antes.`) : null,
      h('div', { class: 'stack' }, h('label', { class: 'f' }, 'Título', titulo), h('label', { class: 'f' }, 'Início', ini), h('label', { class: 'f' }, 'Fim', fim), h('label', { class: 'f' }, 'Local', local)),
      h('div', { class: 'row', style: { justifyContent: 'flex-end', marginTop: '12px' } }, h('button', { class: 'btn', onclick: f }, 'Fechar'),
        h('button', { class: 'btn pri', onclick: async () => {
          if (!titulo.value.trim() || !ini.value) return toast('Preencha título e início', 'err');
          let r;
          if (e) {
            const mud = { id: e.id, origem: e.origem };
            if (titulo.value !== e.titulo) mud.titulo = titulo.value;
            if (ini.value !== paraLocal(e.inicio)) mud.inicio = paraISO(ini.value);
            if (fim.value && fim.value !== paraLocal(e.fim)) mud.fim = paraISO(fim.value);
            if (local.value !== (e.local || '')) mud.local = local.value;
            r = await tentar(() => api('agenda.editarEvento', mud));
          } else r = await tentar(() => api('agenda.criarEvento', { titulo: titulo.value.trim(), inicio: paraISO(ini.value), fim: paraISO(fim.value), local: local.value }));
          if (!r) return;
          if (r.erro) return toast(r.erro, 'err');
          f(); toast(e ? 'Evento atualizado' : 'Evento criado'); render(true);
        } }, e ? 'Salvar' : 'Criar'))]);
  }

  async function cancelar(e) {
    const r = await tentar(() => api('agenda.cancelarEvento', { id: e.id, origem: e.origem }));
    if (!r) return;
    if (r.erro) return toast(r.erro, 'err');
    toast(r.mensagem || 'Feito'); render(true);
  }

  // Organiza um período inteiro com a skill organizar-agenda (notas de preparação + blocos, com confirmação).
  function organizar() {
    const per = h('select', {}, [['esta semana', 'Esta semana'], ['a próxima semana', 'Próxima semana'], ['hoje e amanhã', 'Hoje e amanhã'], ['as próximas duas semanas', 'Próximas 2 semanas'], ['este mês', 'Este mês']].map(([v, l]) => h('option', { value: v }, l)));
    const prio = h('textarea', { rows: 3, placeholder: 'Opcional: suas prioridades (ex.: fechar proposta X, gravar 3 Reels, preparar a apresentação de quinta)' });
    modal((f) => [h('h2', {}, 'Organizar a agenda'),
      h('p', { class: 'muted small' }, 'O Agentudo lê seus compromissos, resolve conflitos, cria uma nota de preparação para cada reunião importante, propõe blocos de foco, produção de conteúdo e pausas, confere o calendário editorial e define as 3 prioridades da semana. Nada muda na agenda sem você aprovar.'),
      h('div', { class: 'stack' }, h('label', { class: 'f' }, 'Período', per), h('label', { class: 'f' }, 'Prioridades', prio)),
      h('div', { class: 'row', style: { justifyContent: 'flex-end', marginTop: '12px' } }, h('button', { class: 'btn', onclick: f }, 'Cancelar'),
        h('button', { class: 'btn pri', onclick: () => { f(); ir('chat', { texto: `Use a skill organizar-agenda e organize ${per.value}.${prio.value.trim() ? ` Minhas prioridades: ${prio.value.trim()}` : ''} Resolva os conflitos, crie as notas de preparação das reuniões importantes, confira o calendário editorial e defina as 3 prioridades da semana. Me mostre a proposta de blocos e mudanças antes de mexer na agenda.` }); } }, 'Organizar'))]);
  }

  async function ver(id) {
    const r = await tentar(() => api('granola.ler', id));
    if (r) modal((f) => [h('div', { class: 'row between' }, h('h2', {}, r.titulo || 'Reunião'), h('button', { class: 'btn sm', onclick: f }, 'Fechar')), md(String(r.texto || '').replace(/^---[\s\S]*?---\n/, ''))], { largo: true });
  }

  desenharTabs();
  render();
}
