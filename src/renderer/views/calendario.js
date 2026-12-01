import { h, api, pageHead, modal, field, input, select, tentar, toast, hojeISO, confirmar } from '../lib.js';

const ROT = { ideia: 'Ideia', roteiro: 'Roteiro', producao: 'Produção', edicao: 'Edição', agendado: 'Agendado', publicado: 'Publicado' };
const CORES_PADRAO = ['#8fa8c8', '#c49a8c', '#93b59a', '#c9b37e', '#a79cc6', '#86b8b3', '#c79fb6', '#a5a097'];
const CHAVE_FILTRO = 'agentudo.calendario.filtro';
const CHAVE_MODO = 'agentudo.calendario.modo';

const lerLocal = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const gravarLocal = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* sem armazenamento */ } };
const iso = (d) => new Intl.DateTimeFormat('sv-SE').format(d);
const dataCurta = (di, o = { day: '2-digit', month: 'short' }) => new Date(di + 'T12:00').toLocaleDateString('pt-BR', o);

export default async function calendario(el, { ir }) {
  const op = await api('editorial.opcoes');
  const CORES = op.cores || CORES_PADRAO;
  let cals = [];
  let modo = ['mes', 'quadro', 'lista'].includes(lerLocal(CHAVE_MODO)) ? lerLocal(CHAVE_MODO) : 'mes';
  let filtro = lerLocal(CHAVE_FILTRO); // null = todos; senão array de ids visíveis
  let ref = new Date(); ref.setDate(1);
  let geracao = 0;
  let ajustar = null; // reajusta os chips do mês ao tamanho disponível

  el.classList.add('pagina-cal');
  const corpo = h('div', { class: 'cal-corpo' });
  const tabs = h('div', { class: 'tabs' });
  const titulo = h('h2', { class: 'cal-titulo' });
  const chips = h('div', { class: 'cal-filtro' });

  el.append(
    pageHead('Calendário editorial', null,
      h('button', { class: 'btn sm', onclick: planejarComIA }, 'Planejar com IA'),
      h('button', { class: 'btn sm', onclick: gerenciar }, 'Calendários'),
      h('button', { class: 'btn sm pri', onclick: () => editar({ data: hojeISO() }) }, '+ Novo conteúdo')),
    h('div', { class: 'cal-barra' },
      h('div', { class: 'row cal-nav' },
        h('button', { class: 'btn sm', title: 'Mês anterior', onclick: () => { ref.setMonth(ref.getMonth() - 1); render(); } }, '‹'),
        titulo,
        h('button', { class: 'btn sm', title: 'Próximo mês', onclick: () => { ref.setMonth(ref.getMonth() + 1); render(); } }, '›'),
        h('button', { class: 'btn sm ghost', onclick: () => { ref = new Date(); ref.setDate(1); render(); } }, 'Hoje')),
      chips,
      tabs),
    corpo,
  );

  const calDe = (id) => cals.find((c) => c.id === id);
  const corDe = (it) => calDe(it.calendarioId)?.cor || it.calendarioCor || 'var(--line)';
  const nomeDe = (it) => calDe(it.calendarioId)?.nome || it.calendarioNome || '';
  const visiveis = () => (filtro ? cals.filter((c) => filtro.includes(c.id)) : cals);
  const ponto = (cor) => h('span', { class: 'cal-ponto', style: { background: cor } });

  async function carregarCalendarios() {
    try { cals = await api('editorial.calendarios'); } catch { cals = []; }
    if (filtro) {
      filtro = filtro.filter((id) => cals.some((c) => c.id === id));
      if (!filtro.length || filtro.length === cals.length) filtro = null;
      gravarLocal(CHAVE_FILTRO, filtro);
    }
    desenharFiltro();
  }

  function desenharFiltro() {
    chips.innerHTML = '';
    if (!cals.length) return;
    const todos = !filtro;
    chips.append(h('button', { class: `cal-toggle ${todos ? 'on' : ''}`, onclick: () => { filtro = null; gravarLocal(CHAVE_FILTRO, null); desenharFiltro(); render(); } }, 'Todos'));
    for (const c of cals) {
      const on = !todos && filtro.includes(c.id);
      chips.append(h('button', {
        class: `cal-toggle ${on ? 'on' : ''}`, title: todos ? `Mostrar só ${c.nome}` : (on ? `Ocultar ${c.nome}` : `Mostrar também ${c.nome}`),
        onclick: () => {
          if (todos) filtro = [c.id];
          else if (on) filtro = filtro.filter((x) => x !== c.id);
          else filtro = [...filtro, c.id];
          if (!filtro.length || filtro.length === cals.length) filtro = null;
          gravarLocal(CHAVE_FILTRO, filtro); desenharFiltro(); render();
        },
      }, ponto(c.cor), c.nome));
    }
  }

  const desenharTabs = () => {
    tabs.innerHTML = '';
    for (const [k, l] of [['mes', 'Mês'], ['quadro', 'Quadro'], ['lista', 'Lista']]) tabs.append(h('button', { class: `tab ${modo === k ? 'on' : ''}`, onclick: () => { modo = k; gravarLocal(CHAVE_MODO, k); desenharTabs(); render(); } }, l));
  };

  function planejarComIA() {
    const alvo = visiveis();
    const nomes = alvo.map((c) => `"${c.nome}"`).join(', ');
    let rascunho;
    if (!cals.length) rascunho = 'Use a skill calendario-editorial e planeje meus conteúdos da próxima semana (3 Reels, 2 carrosséis e 2 posts de LinkedIn), adicionando ao calendário.';
    else if (filtro && alvo.length === 1) rascunho = `Use a skill calendario-editorial e planeje os conteúdos da próxima semana do calendário ${nomes}${alvo[0].canal ? ` (canal ${alvo[0].canal})` : ''}, adicionando cada item ao calendário editorial com calendario = ${nomes}.`;
    else if (filtro) rascunho = `Use a skill calendario-editorial e planeje os conteúdos da próxima semana para os calendários ${nomes}, adicionando cada item ao calendário editorial com o campo calendario certo.`;
    else rascunho = `Use a skill calendario-editorial e planeje meus conteúdos da próxima semana, distribuindo entre os calendários ${nomes} e adicionando cada item ao calendário editorial com o campo calendario certo.`;
    ir('chat', { rascunho });
  }

  async function mover(id, patch) { await tentar(() => api('editorial.atualizar', id, patch)); render(); }
  const arrastavel = (node, it) => { node.draggable = true; node.addEventListener('dragstart', (e) => { e.dataTransfer.setData('id', it.id); e.dataTransfer.effectAllowed = 'move'; }); return node; };
  const alvoDrop = (node, patch) => {
    node.addEventListener('dragover', (e) => { e.preventDefault(); node.classList.add('drop-on'); });
    node.addEventListener('dragleave', (e) => { if (!node.contains(e.relatedTarget)) node.classList.remove('drop-on'); });
    node.addEventListener('drop', (e) => { e.preventDefault(); node.classList.remove('drop-on'); const id = e.dataTransfer.getData('id'); if (id) mover(id, patch); });
  };

  function chipItem(it) {
    return arrastavel(h('div', {
      class: `chip cal-chip st-${it.status}`, style: { borderLeftColor: corDe(it) },
      title: `${it.titulo} · ${nomeDe(it)} · ${it.formato} · ${it.canal} · ${ROT[it.status] || it.status}`,
      onclick: (e) => { e.stopPropagation(); editar(it); },
    }, `${it.hora ? it.hora + ' ' : ''}${it.titulo}`), it);
  }

  function linhaItem(it, aoAbrir) {
    return h('div', { class: 'li cal-li', style: { cursor: 'pointer', borderLeftColor: corDe(it) }, onclick: aoAbrir },
      h('span', { class: `chip st-${it.status}` }, ROT[it.status] || it.status),
      h('div', { class: 'grow' }, h('div', { class: 't' }, it.titulo),
        h('div', { class: 'd' }, ponto(corDe(it)), ` ${nomeDe(it)} · ${dataCurta(it.data, { weekday: 'short', day: '2-digit', month: 'short' })}${it.hora ? ' · ' + it.hora : ''} · ${it.formato} · ${it.canal}${it.pilar ? ' · ' + it.pilar : ''}`)));
  }

  function verDia(di, doDia) {
    modal((fechar) => [
      h('h2', {}, dataCurta(di, { weekday: 'long', day: '2-digit', month: 'long' }).replace(/^./, (c) => c.toUpperCase())),
      h('div', { class: 'card flat', style: { padding: '4px 14px' } }, doDia.map((it) => linhaItem(it, () => { fechar(); editar(it); }))),
      h('div', { class: 'row', style: { justifyContent: 'flex-end', marginTop: '14px' } },
        h('button', { class: 'btn', onclick: fechar }, 'Fechar'),
        h('button', { class: 'btn pri', onclick: () => { fechar(); editar({ data: di }); } }, '+ Novo conteúdo neste dia')),
    ]);
  }

  async function render() {
    const minha = ++geracao;
    ajustar = null;
    titulo.textContent = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' }).format(ref).replace(/^./, (c) => c.toUpperCase());
    const ini = new Date(ref); ini.setDate(1 - ((ini.getDay() + 6) % 7));
    const ultimo = new Date(ref.getFullYear(), ref.getMonth() + 1, 0);
    const semanas = Math.ceil((((ref.getDay() + 6) % 7) + ultimo.getDate()) / 7);
    const fim = new Date(ini); fim.setDate(ini.getDate() + semanas * 7 - 1);
    const faixa = modo === 'mes' ? { de: iso(ini), ate: iso(fim) } : { de: iso(ref), ate: iso(ultimo) };
    const filtroIds = filtro ? [...filtro] : null;
    let itens = await api('editorial.listar', filtroIds ? { ...faixa, calendarios: filtroIds } : faixa);
    if (minha !== geracao) return;
    if (filtroIds) itens = itens.filter((i) => filtroIds.includes(i.calendarioId));
    corpo.innerHTML = '';

    if (modo === 'mes') {
      const g = h('div', { class: 'cal cal-mes', style: { gridTemplateRows: `auto repeat(${semanas}, minmax(0, 1fr))` } }, ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'].map((d) => h('div', { class: 'dow' }, d)));
      const hoje = hojeISO();
      const dias = [];
      for (let i = 0; i < semanas * 7; i++) {
        const d = new Date(ini); d.setDate(ini.getDate() + i);
        const di = iso(d);
        const doDia = itens.filter((x) => x.data === di);
        const caixa = h('div', { class: 'cal-itens' });
        const dia = h('div', { class: `day ${d.getMonth() !== ref.getMonth() ? 'out' : ''} ${di === hoje ? 'today' : ''}`, title: 'Clique para adicionar neste dia', onclick: (e) => { if (e.target === dia || e.target === caixa || e.target.classList.contains('num')) editar({ data: di }); } },
          h('div', { class: 'num' }, d.getDate()), caixa);
        alvoDrop(dia, { data: di });
        dias.push({ caixa, doDia, di });
        g.append(dia);
      }
      corpo.append(g);
      // Mostra quantos chips couberem e um "+N" que abre a lista do dia.
      ajustar = () => {
        for (const { caixa, doDia, di } of dias) {
          caixa.innerHTML = '';
          if (!doDia.length) continue;
          const els = doDia.map(chipItem);
          caixa.append(...els);
          const cabe = () => caixa.scrollHeight <= caixa.clientHeight + 1;
          if (cabe()) continue;
          const mais = h('button', { class: 'cal-mais', title: 'Ver todos os conteúdos do dia', onclick: (e) => { e.stopPropagation(); verDia(di, doDia); } });
          let n = els.length;
          while (n > 0) {
            n--; els[n].remove();
            mais.textContent = `+${doDia.length - n} mais`;
            caixa.append(mais);
            if (cabe()) break;
            mais.remove();
          }
          if (!mais.isConnected) { caixa.innerHTML = ''; mais.textContent = `${doDia.length} itens`; caixa.append(mais); }
        }
      };
      requestAnimationFrame(() => { if (minha === geracao && ajustar) ajustar(); });
    } else if (modo === 'quadro') {
      const k = h('div', { class: 'kanban cal-kanban' });
      for (const s of op.status) {
        const doStatus = itens.filter((i) => i.status === s);
        const lista = h('div', { class: 'kcol-lista' });
        const col = h('div', { class: 'kcol' }, h('h3', {}, `${ROT[s]} · ${doStatus.length}`), lista);
        alvoDrop(col, { status: s });
        for (const it of doStatus) {
          lista.append(arrastavel(h('div', { class: 'kcard', style: { borderLeftColor: corDe(it) }, onclick: () => editar(it) },
            h('div', { style: { fontWeight: 700 } }, it.titulo),
            h('div', { class: 'small muted' }, `${dataCurta(it.data)} · ${it.formato} · ${it.canal}`),
            h('div', { class: 'small muted cal-nome' }, ponto(corDe(it)), nomeDe(it))), it));
        }
        k.append(col);
      }
      corpo.append(k);
    } else {
      const c = h('div', { class: 'card cal-lista' });
      if (!itens.length) c.append(h('div', { class: 'empty' }, filtro ? 'Nenhum conteúdo neste mês nos calendários selecionados.' : 'Nenhum conteúdo neste mês.'));
      for (const it of itens) c.append(linhaItem(it, () => editar(it)));
      corpo.append(c);
    }
  }

  const obs = new ResizeObserver(() => { if (ajustar) ajustar(); });
  obs.observe(corpo);

  function editar(it) {
    const novo = !it.id;
    const unico = filtro && filtro.length === 1 ? filtro[0] : null;
    const calInicial = it.calendarioId || unico || cals[0]?.id || '';
    const f = {
      titulo: input(it.titulo, { placeholder: 'Ex.: 3 erros que travam sua produtividade' }),
      calendario: select(cals.map((c) => [c.id, c.nome]), calInicial),
      data: h('input', { type: 'date', value: it.data || hojeISO() }),
      hora: h('input', { type: 'time', value: it.hora || '' }),
      canal: select(op.canais, it.canal || calDe(calInicial)?.canal || 'instagram'),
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
    let canalTocado = Boolean(it.canal);
    f.canal.addEventListener('change', () => { canalTocado = true; });
    f.calendario.addEventListener('change', () => { const c = calDe(f.calendario.value); if (!canalTocado && c?.canal) f.canal.value = c.canal; });
    modal((fechar) => [
      h('h2', {}, novo ? '+ Novo conteúdo' : 'Editar conteúdo'),
      h('div', { class: 'stack' },
        cals.length ? h('div', { class: 'grid g2' }, field('Título', f.titulo), field('Calendário', f.calendario)) : field('Título', f.titulo),
        h('div', { class: 'grid g3' }, field('Data', f.data), field('Hora', f.hora), field('Status', f.status)),
        h('div', { class: 'grid g3' }, field('Canal', f.canal), field('Formato', f.formato), field('Pilar', f.pilar)),
        field('Responsável', f.responsavel), field('Roteiro', f.roteiro), field('Legenda', f.legenda), field('Notas', f.notas),
        h('label', { class: 'row' }, f.notificar, 'Me lembrar com notificação')),
      h('div', { class: 'row between', style: { marginTop: '16px' } },
        h('div', { class: 'row' },
          !novo ? h('button', { class: 'btn danger', onclick: async () => { if (await confirmar('Remover este conteúdo do calendário?')) { await tentar(() => api('editorial.remover', it.id)); fechar(); render(); } } }, 'Remover') : null,
          !novo ? h('button', { class: 'btn', onclick: async () => { const r = await tentar(() => api('editorial.enviarParaAgenda', it.id, 'google')); if (r) toast('Enviado ao Google Agenda'); } }, '→ Google Agenda') : null,
          !novo ? h('button', { class: 'btn', onclick: async () => { const r = await tentar(() => api('editorial.enviarParaAgenda', it.id, 'outlook')); if (r) toast('Enviado ao Outlook'); } }, '→ Outlook') : null,
          !novo ? h('button', { class: 'btn', onclick: () => { fechar(); ir('chat', { rascunho: `Use as skills roteiro e copywriter para escrever o roteiro e a legenda do conteúdo "${it.titulo}" (${it.formato} para ${it.canal}${nomeDe(it) ? `, calendário "${nomeDe(it)}"` : ''}, id ${it.id}) e atualize o item no calendário.` }); } }, 'Roteiro com IA') : null),
        h('div', { class: 'row' }, h('button', { class: 'btn', onclick: fechar }, 'Cancelar'),
          h('button', { class: 'btn pri', onclick: async () => {
            const d = { titulo: f.titulo.value.trim(), data: f.data.value, hora: f.hora.value, canal: f.canal.value, formato: f.formato.value, status: f.status.value, pilar: f.pilar.value, responsavel: f.responsavel.value, roteiro: f.roteiro.value, legenda: f.legenda.value, notas: f.notas.value, notificar: f.notificar.checked };
            if (cals.length && f.calendario.value) d.calendarioId = f.calendario.value;
            if (!d.titulo) return toast('Dê um título', 'err');
            const r = await tentar(() => (novo ? api('editorial.adicionar', d) : api('editorial.atualizar', it.id, d)));
            if (r) { fechar(); render(); }
          } }, 'Salvar'))),
    ], { largo: true });
  }

  // ----- gerenciar calendários -----
  function seletorCor(valor, aoMudar) {
    const box = h('div', { class: 'cal-cores' });
    const desenhar = () => {
      box.innerHTML = '';
      for (const cor of CORES) box.append(h('button', { class: `cal-cor ${cor === valor ? 'on' : ''}`, title: cor, style: { background: cor }, onclick: (e) => { e.preventDefault(); valor = cor; desenhar(); aoMudar(cor); } }));
    };
    desenhar();
    return box;
  }

  function gerenciar() {
    let fecharLista = null;
    const lista = h('div', { class: 'stack' });
    const canais = [['', 'Sem canal fixo'], ...op.canais.map((c) => [c, c])];

    const desenharLista = () => {
      lista.innerHTML = '';
      if (!cals.length) lista.append(h('div', { class: 'empty' }, 'Nenhum calendário ainda.'));
      for (const c of cals) {
        let cor = c.cor;
        const nome = input(c.nome);
        const canal = select(canais, c.canal || '');
        const prev = ponto(cor);
        lista.append(h('div', { class: 'cal-ger' },
          h('div', { class: 'cal-ger-linha' }, prev, nome, canal),
          h('div', { class: 'row between' },
            seletorCor(cor, (k) => { cor = k; prev.style.background = k; }),
            h('div', { class: 'row' },
              h('button', { class: 'btn sm danger', onclick: () => excluir(c) }, 'Excluir'),
              h('button', { class: 'btn sm pri', onclick: async () => {
                if (!nome.value.trim()) return toast('Dê um nome ao calendário', 'err');
                const r = await tentar(() => api('editorial.salvarCalendario', { id: c.id, nome: nome.value.trim(), cor, canal: canal.value }), 'Calendário salvo');
                if (r) { await carregarCalendarios(); desenharLista(); render(); }
              } }, 'Salvar')))));
      }
    };

    const novoNome = input('', { placeholder: 'Ex.: YouTube THE' });
    const novoCanal = select(canais, '');
    let novaCor = CORES.find((k) => !cals.some((c) => c.cor === k)) || CORES[0];

    async function excluir(c) {
      let qtd = 0;
      try { qtd = (await api('editorial.listar', { calendarios: [c.id] })).filter((i) => i.calendarioId === c.id).length; } catch { /* segue */ }
      if (cals.length <= 1) return toast('Mantenha ao menos um calendário.', 'err');
      if (!qtd) {
        if (!(await confirmar(`Excluir o calendário "${c.nome}"? Ele não tem conteúdos.`))) return;
        const r = await tentar(() => api('editorial.removerCalendario', c.id, {}), 'Calendário excluído');
        if (r) { await carregarCalendarios(); desenharLista(); render(); }
        return;
      }
      const outros = cals.filter((x) => x.id !== c.id);
      const destino = select(outros.map((x) => [x.id, x.nome]), outros[0].id);
      modal((fechar) => [
        h('h2', {}, `Excluir "${c.nome}"`),
        h('p', { class: 'muted' }, `Este calendário tem ${qtd} conteúdo(s). O que fazer com eles?`),
        field('Mover para', destino),
        h('div', { class: 'row between', style: { marginTop: '16px' } },
          h('button', { class: 'btn danger', onclick: async () => {
            if (!(await confirmar(`Apagar o calendário "${c.nome}" e os ${qtd} conteúdo(s) dele? Isso não pode ser desfeito.`))) return;
            const r = await tentar(() => api('editorial.removerCalendario', c.id, {}), 'Calendário e conteúdos apagados');
            if (r) { fechar(); await carregarCalendarios(); desenharLista(); render(); }
          } }, 'Apagar os conteúdos também'),
          h('div', { class: 'row' },
            h('button', { class: 'btn', onclick: fechar }, 'Cancelar'),
            h('button', { class: 'btn pri', onclick: async () => {
              const r = await tentar(() => api('editorial.removerCalendario', c.id, { moverPara: destino.value }), 'Conteúdos movidos e calendário excluído');
              if (r) { fechar(); await carregarCalendarios(); desenharLista(); render(); }
            } }, 'Mover e excluir'))),
      ]);
    }

    desenharLista();
    fecharLista = modal((fechar) => [
      h('h2', {}, 'Calendários'),
      h('p', { class: 'muted small', style: { marginTop: 0 } }, 'Cada conteúdo pertence a um calendário. Renomeie, troque a cor ou o canal padrão.'),
      lista,
      h('div', { class: 'cal-ger novo' },
        h('div', { style: { fontWeight: 800 } }, 'Novo calendário'),
        h('div', { class: 'cal-ger-linha sem-ponto' }, novoNome, novoCanal),
        h('div', { class: 'row between' },
          seletorCor(novaCor, (k) => { novaCor = k; }),
          h('button', { class: 'btn sm pri', onclick: async () => {
            if (!novoNome.value.trim()) return toast('Dê um nome ao calendário', 'err');
            const r = await tentar(() => api('editorial.salvarCalendario', { nome: novoNome.value.trim(), cor: novaCor, canal: novoCanal.value }), 'Calendário criado');
            if (r) { novoNome.value = ''; await carregarCalendarios(); desenharLista(); render(); }
          } }, '+ Criar'))),
      h('div', { class: 'row', style: { justifyContent: 'flex-end', marginTop: '14px' } }, h('button', { class: 'btn', onclick: fechar }, 'Fechar')),
    ], { largo: true });
    void fecharLista;
  }

  desenharTabs();
  await carregarCalendarios();
  render();
  return () => { obs.disconnect(); ajustar = null; geracao++; };
}
