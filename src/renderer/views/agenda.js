import { h, icone, api, pageHead, empty, fmtData, md, modal, tentar, toast } from '../lib.js';

export default async function agenda(el, { ir }) {
  const st = await api('conexoes.status');
  const tabs = h('div', { class: 'tabs' });
  const corpo = h('div');
  let aba = 'agenda';
  el.append(
    pageHead('Agenda e reuniões', 'Google Agenda, Outlook, Teams, Gmail e Granola num lugar só.',
      h('button', { class: 'btn', onclick: () => ir('chat', { texto: 'Resuma minha agenda de hoje e amanhã e me diga como me preparar para cada compromisso, consultando a memória.' }) }, 'Preparar meu dia'),
      h('button', { class: 'btn', onclick: () => ir('conexoes') }, 'Conexões')),
    h('div', { style: { marginBottom: '14px' } }, tabs), corpo);

  const abas = [['agenda', 'Agenda'], ['reunioes', 'Reuniões'], ['emails', 'E-mails'], ['teams', 'Teams']];
  const desenharTabs = () => { tabs.innerHTML = ''; for (const [k, l] of abas) tabs.append(h('button', { class: `tab ${aba === k ? 'on' : ''}`, onclick: () => { aba = k; desenharTabs(); render(); } }, l)); };

  async function render() {
    corpo.innerHTML = '';
    const card = h('div', { class: 'card' }, h('div', { class: 'empty' }, 'Carregando…'));
    corpo.append(card);
    const set = (...n) => { card.innerHTML = ''; card.append(...n); };
    try {
      if (aba === 'agenda') {
        if (!st.google && !st.microsoft) return set(empty('conexoes', 'Conecte o Google ou o Microsoft 365 para ver sua agenda.', h('button', { class: 'btn pri', onclick: () => ir('conexoes') }, 'Conectar')));
        const r = await api('agenda.eventos', { de: new Date(new Date().setHours(0, 0, 0, 0)).toISOString(), ate: new Date(Date.now() + 14 * 864e5).toISOString() });
        if (!r.eventos.length) return set(empty('agenda', 'Nenhum compromisso nos próximos 14 dias.'));
        let dia = '';
        const nodes = [];
        for (const e of r.eventos) {
          const d = fmtData(e.inicio, { weekday: 'long', day: '2-digit', month: 'long' });
          if (d !== dia) { dia = d; nodes.push(h('h3', { style: { marginTop: nodes.length ? '16px' : 0 } }, d)); }
          nodes.push(h('div', { class: 'li' }, h('span', { class: 'pill' }, e.inicio?.length > 10 ? fmtData(e.inicio, { hour: '2-digit', minute: '2-digit' }) : 'dia todo'),
            h('div', { class: 'grow' }, h('div', { class: 't' }, e.titulo), h('div', { class: 'd' }, [e.origem, e.teams ? 'Teams' : '', e.local].filter(Boolean).join(' · '))),
            h('button', { class: 'btn sm', onclick: () => ir('chat', { texto: `Me prepare para o compromisso "${e.titulo}" em ${e.inicio}. Busque na memória tudo relacionado (pessoas, projeto, decisões e pendências).` }) }, 'Preparar'),
            e.link ? h('button', { class: 'btn sm', onclick: () => api('sistema.link', e.link) }, 'Abrir') : null));
        }
        set(...nodes, r.avisos.length ? h('p', { class: 'small muted' }, r.avisos.join(' · ')) : null);
      } else if (aba === 'reunioes') {
        const r = await api('granola.listar');
        const nodes = [h('div', { class: 'row between' }, h('h2', {}, 'Granola'), h('span', { class: `pill ${r.granolaLocal ? 'ok' : ''}` }, r.granolaLocal ? 'app Granola detectado' : 'Granola não detectado neste PC'))];
        if (r.reunioes.length) nodes.push(...r.reunioes.map((m) => h('div', { class: 'li' }, h('div', { class: 'grow' }, h('div', { class: 't' }, m.titulo), h('div', { class: 'd' }, `${fmtData(m.data)} · ${m.resumo.replace(/\s+/g, ' ').slice(0, 120)}`)),
          h('button', { class: 'btn sm', onclick: () => ver(m.id) }, 'Ver'),
          h('button', { class: 'btn sm', onclick: async () => { const s = await tentar(() => api('granola.salvarNoVault', m.id)); if (s) toast(`Salvo em ${s.caminho}`); } }, 'Memória'),
          h('button', { class: 'btn sm', onclick: () => ir('chat', { texto: `Use a skill reuniao-granola-teams. Leia a reunião ${m.id} (ler_reuniao) e extraia decisões, pendências com responsáveis e prazos; sugira itens para a agenda.` }) }, 'Ações'))));
        else nodes.push(h('p', { class: 'muted small' }, 'Sem reuniões no cache local do Granola. O Granola também pode ser ligado ao Claude Desktop via Skills > Catálogo > Granola (MCP).'));
        nodes.push(h('hr'), h('h2', {}, 'Reuniões no THE-Memory'));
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
    } catch (e) { set(h('p', { class: 'muted' }, e.message)); }
  }

  async function ver(id) {
    const r = await tentar(() => api('granola.ler', id));
    if (r) modal((f) => [h('div', { class: 'row between' }, h('h2', {}, r.titulo || 'Reunião'), h('button', { class: 'btn sm', onclick: f }, 'Fechar')), md(String(r.texto || '').replace(/^---[\s\S]*?---\n/, ''))], { largo: true });
  }

  desenharTabs();
  render();
}
