import { h, api, pageHead, modal, field, input, select, tentar, toast, hojeISO, confirmar } from '../lib.js';

const ROT = { ideia: 'Ideia', roteiro: 'Roteiro', producao: 'Produção', edicao: 'Edição', agendado: 'Agendado', publicado: 'Publicado' };

export default async function calendario(el, { ir }) {
  const op = await api('editorial.opcoes');
  let modo = 'mes';
  let ref = new Date(); ref.setDate(1);
  const corpo = h('div');
  const tabs = h('div', { class: 'tabs' });
  const titulo = h('h2', { style: { margin: 0 } });
  el.append(
    pageHead('Calendário editorial', 'Planeje, acompanhe o status e receba lembretes do que vai ao ar.',
      h('button', { class: 'btn', onclick: () => ir('chat', { rascunho: 'Use a skill calendario-editorial e planeje meus conteúdos da próxima semana (3 Reels, 2 carrosséis e 2 posts de LinkedIn), adicionando ao calendário.' }) }, '✨ Planejar com IA'),
      h('button', { class: 'btn pri', onclick: () => editar({ data: hojeISO() }) }, '＋ Novo conteúdo')),
    h('div', { class: 'row between', style: { marginBottom: '14px' } },
      h('div', { class: 'row' }, h('button', { class: 'btn sm', onclick: () => { ref.setMonth(ref.getMonth() - 1); render(); } }, '‹'), titulo, h('button', { class: 'btn sm', onclick: () => { ref.setMonth(ref.getMonth() + 1); render(); } }, '›'), h('button', { class: 'btn sm ghost', onclick: () => { ref = new Date(); ref.setDate(1); render(); } }, 'Hoje')),
      tabs),
    corpo,
  );

  const desenharTabs = () => { tabs.innerHTML = ''; for (const [k, l] of [['mes', 'Mês'], ['quadro', 'Quadro'], ['lista', 'Lista']]) tabs.append(h('button', { class: `tab ${modo === k ? 'on' : ''}`, onclick: () => { modo = k; desenharTabs(); render(); } }, l)); };

  async function render() {
    titulo.textContent = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' }).format(ref).replace(/^./, (c) => c.toUpperCase());
    const ini = new Date(ref); ini.setDate(1 - ((ini.getDay() + 6) % 7));
    const fim = new Date(ini); fim.setDate(ini.getDate() + 41);
    const iso = (d) => new Intl.DateTimeFormat('sv-SE').format(d);
    const itens = await api('editorial.listar', modo === 'mes' ? { de: iso(ini), ate: iso(fim) } : { de: iso(ref), ate: iso(new Date(ref.getFullYear(), ref.getMonth() + 1, 0)) });
    corpo.innerHTML = '';
    if (modo === 'mes') {
      const g = h('div', { class: 'cal' }, ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'].map((d) => h('div', { class: 'dow' }, d)));
      const hoje = hojeISO();
      for (let i = 0; i < 42; i++) {
        const d = new Date(ini); d.setDate(ini.getDate() + i);
        const di = iso(d);
        const dia = h('div', { class: `day ${d.getMonth() !== ref.getMonth() ? 'out' : ''} ${di === hoje ? 'today' : ''}`, onclick: (e) => { if (e.target === dia || e.target.classList.contains('num')) editar({ data: di }); } }, h('div', { class: 'num' }, d.getDate()));
        for (const it of itens.filter((x) => x.data === di)) dia.append(h('div', { class: `chip st-${it.status}`, draggable: true, title: `${it.titulo} · ${it.formato} · ${it.canal}`, onclick: () => editar(it), ondragstart: (e) => e.dataTransfer.setData('id', it.id) }, `${it.hora ? it.hora + ' ' : ''}${it.titulo}`));
        dia.addEventListener('dragover', (e) => e.preventDefault());
        dia.addEventListener('drop', async (e) => { const id = e.dataTransfer.getData('id'); if (id) { await tentar(() => api('editorial.atualizar', id, { data: di })); render(); } });
        g.append(dia);
      }
      corpo.append(g);
    } else if (modo === 'quadro') {
      const k = h('div', { class: 'kanban' });
      for (const s of op.status) {
        const col = h('div', { class: 'kcol' }, h('h3', {}, `${ROT[s]} · ${itens.filter((i) => i.status === s).length}`));
        col.addEventListener('dragover', (e) => e.preventDefault());
        col.addEventListener('drop', async (e) => { const id = e.dataTransfer.getData('id'); if (id) { await tentar(() => api('editorial.atualizar', id, { status: s })); render(); } });
        for (const it of itens.filter((i) => i.status === s)) {
          const card = h('div', { class: 'kcard', draggable: true, onclick: () => editar(it) }, h('div', { style: { fontWeight: 700 } }, it.titulo), h('div', { class: 'small muted' }, `${new Date(it.data + 'T12:00').toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })} · ${it.formato} · ${it.canal}`));
          card.addEventListener('dragstart', (e) => e.dataTransfer.setData('id', it.id));
          col.append(card);
        }
        k.append(col);
      }
      corpo.append(k);
    } else {
      const c = h('div', { class: 'card' });
      if (!itens.length) c.append(h('div', { class: 'empty' }, 'Nenhum conteúdo neste mês.'));
      for (const it of itens) c.append(h('div', { class: 'li', style: { cursor: 'pointer' }, onclick: () => editar(it) }, h('span', { class: `chip st-${it.status}` }, ROT[it.status]), h('div', { class: 'grow' }, h('div', { class: 't' }, it.titulo), h('div', { class: 'd' }, `${new Date(it.data + 'T12:00').toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: 'short' })}${it.hora ? ' · ' + it.hora : ''} · ${it.formato} · ${it.canal}${it.pilar ? ' · ' + it.pilar : ''}`))));
      corpo.append(c);
    }
  }

  function editar(it) {
    const novo = !it.id;
    const f = {
      titulo: input(it.titulo, { placeholder: 'Ex.: 3 erros que travam sua produtividade' }),
      data: h('input', { type: 'date', value: it.data || hojeISO() }),
      hora: h('input', { type: 'time', value: it.hora || '' }),
      canal: select(op.canais, it.canal || 'instagram'),
      formato: select(op.formatos, it.formato || 'reels'),
      status: select(op.status.map((s) => [s, ROT[s]]), it.status || 'ideia'),
      pilar: input(it.pilar, { placeholder: 'Ex.: educação, bastidores, prova social' }),
      responsavel: input(it.responsavel),
      roteiro: h('textarea', { rows: 5, value: it.roteiro || '' }),
      legenda: h('textarea', { rows: 4, value: it.legenda || '' }),
      notas: h('textarea', { rows: 3, value: it.notas || '' }),
      notificar: h('input', { type: 'checkbox', checked: it.notificar !== false }),
    };
    f.roteiro.value = it.roteiro || ''; f.legenda.value = it.legenda || ''; f.notas.value = it.notas || '';
    modal((fechar) => [
      h('h2', {}, novo ? '＋ Novo conteúdo' : '✏️ Editar conteúdo'),
      h('div', { class: 'stack' }, field('Título', f.titulo),
        h('div', { class: 'grid g3' }, field('Data', f.data), field('Hora', f.hora), field('Status', f.status)),
        h('div', { class: 'grid g3' }, field('Canal', f.canal), field('Formato', f.formato), field('Pilar', f.pilar)),
        field('Responsável', f.responsavel), field('Roteiro', f.roteiro), field('Legenda', f.legenda), field('Notas', f.notas),
        h('label', { class: 'row' }, f.notificar, 'Me lembrar com notificação')),
      h('div', { class: 'row between', style: { marginTop: '16px' } },
        h('div', { class: 'row' },
          !novo ? h('button', { class: 'btn danger', onclick: async () => { if (await confirmar('Remover este conteúdo do calendário?')) { await tentar(() => api('editorial.remover', it.id)); fechar(); render(); } } }, 'Remover') : null,
          !novo ? h('button', { class: 'btn', onclick: async () => { const r = await tentar(() => api('editorial.enviarParaAgenda', it.id, 'google')); if (r) toast('Enviado ao Google Agenda'); } }, '→ Google Agenda') : null,
          !novo ? h('button', { class: 'btn', onclick: async () => { const r = await tentar(() => api('editorial.enviarParaAgenda', it.id, 'outlook')); if (r) toast('Enviado ao Outlook'); } }, '→ Outlook') : null,
          !novo ? h('button', { class: 'btn', onclick: () => { fechar(); ir('chat', { rascunho: `Use as skills roteiro e copywriter para escrever o roteiro e a legenda do conteúdo "${it.titulo}" (${it.formato} para ${it.canal}, id ${it.id}) e atualize o item no calendário.` }); } }, '✨ Roteiro com IA') : null),
        h('div', { class: 'row' }, h('button', { class: 'btn', onclick: fechar }, 'Cancelar'),
          h('button', { class: 'btn pri', onclick: async () => {
            const d = { titulo: f.titulo.value.trim(), data: f.data.value, hora: f.hora.value, canal: f.canal.value, formato: f.formato.value, status: f.status.value, pilar: f.pilar.value, responsavel: f.responsavel.value, roteiro: f.roteiro.value, legenda: f.legenda.value, notas: f.notas.value, notificar: f.notificar.checked };
            if (!d.titulo) return toast('Dê um título', 'err');
            const r = await tentar(() => (novo ? api('editorial.adicionar', d) : api('editorial.atualizar', it.id, d)));
            if (r) { fechar(); render(); }
          } }, 'Salvar'))),
    ], { largo: true });
  }

  desenharTabs();
  render();
}
