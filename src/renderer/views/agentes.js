import { h, api, pageHead, modal, toast, fmtData } from '../lib.js';

// Time de agentes por cargo: cada um conhece o negócio pela memória e pelas ferramentas do Agentudo.
export default async function agentes(el, { ir }) {
  const lista = await api('agentes.listar');
  const recentes = await api('equipe.recentes').catch(() => []);
  const nomeDe = (id) => lista.find((a) => a.id === id)?.nome || id;

  el.append(
    pageHead('Agentes', 'Seu time de especialistas. Todos consultam a memória, a agenda, o calendário e as métricas antes de responder.',
      h('button', { class: 'btn', onclick: () => ir('config', { aba: 'agentes' }) }, 'Configurar agentes')),
    h('div', { class: 'card equipe-cta' },
      h('div', { class: 'equipe-cta-txt' },
        h('h2', {}, 'Trabalhar em equipe'),
        h('p', { class: 'muted small' }, 'Para objetivos grandes, como lançar um produto: o líder divide o trabalho, cada agente faz a sua parte e você recebe um plano único com cronograma e custos. O calendário vai para a Mesa de aprovação.'),
        h('div', { class: 'equipe-avatares' }, lista.slice(0, 6).map((a) => h('div', { class: 'agente-ini', title: `${a.nome}, ${a.cargo}` }, (a.nome || '?').slice(0, 1).toUpperCase())))),
      h('button', { class: 'btn pri', onclick: () => abrirModal(lista, ir) }, 'Montar um time')),
    recentes.length ? h('div', { class: 'equipe-recentes' },
      h('h3', {}, 'Trabalhos em equipe recentes'),
      recentes.map((r) => h('div', { class: 'equipe-recente', onclick: () => ir('chat', { conversa: r.id }) },
        h('div', { class: 'equipe-recente-tit' }, r.titulo.replace(/^Equipe:\s*/, '')),
        h('div', { class: 'small muted' }, (r.equipe || []).map(nomeDe).join(', ')),
        h('span', { class: `equipe-status ${r.emAndamento ? 'on' : ''}` }, r.emAndamento ? 'Em andamento' : fmtData(r.atualizadoEm, { dateStyle: 'short', timeStyle: 'short' }))))) : null,
    h('div', { class: 'agentes-grid' }, lista.map((a) => h('div', { class: 'card agente-card' },
      h('div', { class: 'row', style: { gap: '10px', flexWrap: 'nowrap' } }, h('div', { class: 'agente-ini' }, (a.nome || '?').slice(0, 1).toUpperCase()),
        h('div', {}, h('div', { style: { fontWeight: 800 } }, a.nome), h('div', { class: 'cargo' }, a.cargo))),
      h('p', { class: 'small muted', style: { margin: '4px 0 8px', flex: 1 } }, a.descricao || ''),
      h('div', { class: 'row' }, h('button', { class: 'btn pri sm', onclick: () => ir('chat', { agente: a.id }) }, 'Conversar'))))),
  );
}

function abrirModal(lista, ir) {
  const marcados = new Set(lista.filter((a) => ['ceo', 'growth', 'copy'].includes(a.id)).map((a) => a.id));
  let tocouManual = false;
  let timer = null;
  let pedido = 0;

  const ta = h('textarea', { placeholder: 'Ex.: lançar o produto X em março, com orçamento de até R$ 5 mil', rows: 4 });
  const status = h('span', { class: 'small muted' });
  const caixas = h('div', { class: 'equipe-escolha' });
  const lider = h('select', {}, lista.map((a) => h('option', { value: a.id, selected: a.id === 'ceo' }, `${a.nome} (${a.cargo})`)));

  const desenharCaixas = () => {
    caixas.innerHTML = '';
    caixas.append(...lista.map((a) => h('label', { class: `equipe-op ${marcados.has(a.id) ? 'on' : ''}` },
      h('input', { type: 'checkbox', checked: marcados.has(a.id), onchange: (e) => { tocouManual = true; if (e.target.checked) marcados.add(a.id); else marcados.delete(a.id); desenharCaixas(); } }),
      h('div', { class: 'agente-ini' }, (a.nome || '?').slice(0, 1).toUpperCase()),
      h('div', {}, h('div', { style: { fontWeight: 800 } }, a.nome), h('div', { class: 'small muted' }, a.cargo)))));
  };

  const sugerir = async (forcar = false) => {
    const objetivo = ta.value.trim();
    if (!objetivo || (tocouManual && !forcar)) return;
    const meu = ++pedido;
    status.textContent = 'Sugerindo o time...';
    try {
      const r = await api('equipe.sugerir', objetivo);
      if (meu !== pedido || (tocouManual && !forcar)) return;
      if (r?.agentes?.length) { marcados.clear(); r.agentes.forEach((id) => marcados.add(id)); }
      if (r?.liderId && lista.some((a) => a.id === r.liderId)) lider.value = r.liderId;
      if (forcar) tocouManual = false;
      desenharCaixas();
      status.textContent = 'Time sugerido. Ajuste se quiser.';
    } catch (e) { if (meu === pedido) status.textContent = `Não consegui sugerir: ${e.message}`; }
  };
  ta.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => sugerir(false), 1200); });

  desenharCaixas();
  modal((fechar) => {
    const comecar = h('button', { class: 'btn pri', onclick: async () => {
      const objetivo = ta.value.trim();
      if (!objetivo) { toast('Descreva o objetivo do time.', 'err'); ta.focus(); return; }
      if (!marcados.size) { toast('Escolha pelo menos um agente.', 'err'); return; }
      comecar.disabled = true;
      try {
        const { conversaId } = await api('equipe.iniciar', { objetivo, agentes: [...marcados], liderId: lider.value });
        clearTimeout(timer);
        fechar();
        toast('O time começou a trabalhar. Acompanhe na conversa.');
        ir('chat', { conversa: conversaId });
      } catch (e) { toast(e.message, 'err'); comecar.disabled = false; }
    } }, 'Começar');
    return [
      h('h2', {}, 'Trabalhar em equipe'),
      h('p', { class: 'muted small' }, 'Descreva o objetivo. O líder divide o trabalho, cada agente entrega a sua parte e o líder junta tudo num plano com cronograma, custos e próximos passos.'),
      h('label', { class: 'f' }, 'Objetivo', ta),
      h('div', { class: 'row between', style: { marginTop: '14px' } },
        h('strong', { class: 'small' }, 'Quem participa'),
        h('div', { class: 'row' }, status, h('button', { class: 'btn sm', onclick: () => sugerir(true) }, 'Sugerir time'))),
      caixas,
      h('label', { class: 'f', style: { marginTop: '14px' } }, 'Quem lidera', lider),
      h('div', { class: 'row', style: { justifyContent: 'flex-end', marginTop: '16px' } },
        h('button', { class: 'btn', onclick: () => { clearTimeout(timer); fechar(); } }, 'Cancelar'), comecar),
    ];
  }, { largo: true });
  setTimeout(() => ta.focus(), 30);
}
