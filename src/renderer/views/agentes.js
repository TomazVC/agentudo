import { h, api, pageHead } from '../lib.js';

// Time de agentes por cargo: cada um conhece o negócio pela memória e pelas ferramentas do Agentudo.
export default async function agentes(el, { ir }) {
  const lista = await api('agentes.listar');
  el.append(
    pageHead('Agentes', 'Seu time de especialistas. Todos consultam a memória, a agenda, o calendário e as métricas antes de responder.',
      h('button', { class: 'btn', onclick: () => ir('config', { aba: 'agentes' }) }, 'Configurar agentes')),
    h('div', { class: 'agentes-grid' }, lista.map((a) => h('div', { class: 'card agente-card' },
      h('div', { class: 'row', style: { gap: '10px', flexWrap: 'nowrap' } }, h('div', { class: 'agente-ini' }, (a.nome || '?').slice(0, 1).toUpperCase()),
        h('div', {}, h('div', { style: { fontWeight: 800 } }, a.nome), h('div', { class: 'cargo' }, a.cargo))),
      h('p', { class: 'small muted', style: { margin: '4px 0 8px', flex: 1 } }, a.descricao || ''),
      h('div', { class: 'row' }, h('button', { class: 'btn pri sm', onclick: () => ir('chat', { agente: a.id }) }, 'Conversar'))))),
  );
}
