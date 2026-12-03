import { h, icone, api, fmtData, fmtNum, hojeISO, empty, toast } from '../lib.js';

// Painel do dia: reuniões com a preparação, conteúdos de hoje, métricas de ontem, três prioridades,
// o que espera na Mesa de aprovação e o que as rotinas fizeram.
export default async function inicio(el, { ir }) {
  const c = await api('config.get');
  const hora = new Date().getHours();
  const saud = hora < 12 ? 'Bom dia' : hora < 18 ? 'Boa tarde' : 'Boa noite';
  const hoje = hojeISO();

  const perguntar = h('input', { type: 'text', placeholder: 'Pergunte ou peça algo… ex.: “faça 3 Reels deste vídeo para quinta”', onkeydown: (e) => { if (e.key === 'Enter' && e.target.value.trim()) ir('chat', { texto: e.target.value.trim() }); } });
  const faixaMesa = h('div');
  el.append(
    h('div', { class: 'page-head' }, h('div', {}, h('h1', {}, `${saud}${c.nome ? `, ${c.nome}` : ''}`), h('p', { class: 'sub' }, fmtData(hoje, { dateStyle: 'full' }))),
      h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => ir('rotinas') }, icone('rotina'), 'Rotinas'))),
    h('div', { class: 'card', style: { marginBottom: '14px', display: 'flex', gap: '10px', alignItems: 'center' } }, icone('chat'), perguntar, h('button', { class: 'btn pri', onclick: () => perguntar.value.trim() && ir('chat', { texto: perguntar.value.trim() }) }, 'Pedir')),
    faixaMesa,
  );
  const grade = h('div', { class: 'painel-dia' }, h('div', { class: 'card' }, h('p', { class: 'muted' }, 'Montando o seu dia…')));
  el.append(grade);

  let d;
  try { d = await api('painel.dia'); } catch (e) { grade.innerHTML = ''; grade.append(h('div', { class: 'card' }, h('p', { class: 'muted' }, e.message))); return; }
  grade.innerHTML = '';

  if (d.mesa.pendentes) {
    faixaMesa.append(h('button', { class: 'faixa-mesa', onclick: () => ir('mesa') }, icone('mesa'),
      h('span', {}, h('b', {}, `${d.mesa.pendentes} ${d.mesa.pendentes === 1 ? 'item espera' : 'itens esperam'} sua aprovação`), ' — ', d.mesa.itens.map((i) => i.titulo).slice(0, 3).join(' · ')),
      h('span', { class: 'faixa-mesa-cta' }, 'Abrir a Mesa')));
  }

  // ---- prioridades ----
  const prio = h('div', { class: 'card prioridades' });
  function desenharPrioridades(p) {
    prio.innerHTML = '';
    prio.append(h('div', { class: 'row between' }, h('h2', {}, icone('alvo'), 'Três prioridades da semana'),
      h('button', { class: 'btn sm ghost', title: 'O Agentudo sugere com base na memória e na agenda', onclick: () => ir('chat', { texto: 'Com base na minha memória (revisões, pendências e decisões recentes), na agenda e no calendário editorial desta semana, sugira as 3 prioridades da semana em uma frase cada.' }) }, 'Pedir sugestão')));
    const campos = [0, 1, 2].map((i) => h('input', { type: 'text', value: p.itens[i] || '', placeholder: p.anteriores?.[i] ? `Semana passada: ${p.anteriores[i]}` : `Prioridade ${i + 1}` }));
    let t = null;
    const salvar = () => { clearTimeout(t); t = setTimeout(() => api('painel.salvarPrioridades', campos.map((x) => x.value)).then(() => toast('Prioridades salvas')).catch((e) => toast(e.message, 'err')), 700); };
    campos.forEach((x, i) => { x.addEventListener('input', salvar); prio.append(h('div', { class: 'prio-linha' }, h('span', { class: 'prio-n' }, i + 1), x)); });
  }
  desenharPrioridades(d.prioridades);

  // ---- reuniões ----
  const reun = h('div', { class: 'card' }, h('div', { class: 'row between' }, h('h2', {}, icone('reuniao'), 'Reuniões de hoje'), h('button', { class: 'btn sm', onclick: () => ir('agenda') }, 'Agenda')));
  if (!d.reunioes.length) reun.append(empty('agenda', d.avisosAgenda.length ? d.avisosAgenda[0] : 'Nenhuma reunião hoje.'));
  else {
    const semPrep = d.reunioes.filter((e) => !e.preparacao && new Date(e.inicio) > new Date());
    reun.append(h('div', { class: 'list' }, d.reunioes.map((e) => h('div', { class: 'li' },
      h('div', { class: 'grow' }, h('div', { class: 't' }, e.titulo), h('div', { class: 'd' }, `${fmtData(e.inicio, { hour: '2-digit', minute: '2-digit' })}${e.teams ? ' · Teams' : ''}${e.local ? ' · ' + e.local : ''}`)),
      e.preparacao
        ? h('button', { class: 'chip ok-chip', title: 'Abrir a nota de preparação', onclick: () => ir('memoria', { nota: e.preparacao }) }, icone('ok', 14), 'Preparada')
        : h('button', { class: 'btn sm ghost', onclick: () => ir('chat', { texto: `Prepare a reunião "${e.titulo}" de hoje (${fmtData(e.inicio, { hour: '2-digit', minute: '2-digit' })}) seguindo a skill organizar-agenda, passo 3: busque o contexto na memória e salve a nota de preparação.` }) }, 'Preparar'),
      e.link ? h('button', { class: 'btn sm', onclick: () => api('sistema.link', e.link) }, 'Entrar') : null))));
    if (semPrep.length > 1) reun.append(h('button', { class: 'btn sm', style: { marginTop: '10px' }, onclick: () => ir('chat', { texto: `Prepare as reuniões de hoje que ainda não têm nota de preparação (${semPrep.map((e) => e.titulo).join('; ')}), seguindo a skill organizar-agenda, passo 3.` }) }, `Preparar as ${semPrep.length} que faltam`));
  }

  // ---- conteúdos do dia ----
  const cont = h('div', { class: 'card' }, h('div', { class: 'row between' }, h('h2', {}, icone('calendario'), 'Conteúdos de hoje'), h('button', { class: 'btn sm', onclick: () => ir('calendario') }, 'Calendário')));
  if (!d.conteudos.length) cont.append(empty('nota', 'Nada no calendário para hoje.'));
  else cont.append(h('div', { class: 'list' }, d.conteudos.map((i) => h('div', { class: 'li' }, h('span', { class: `chip st-${i.status}` }, i.status),
    h('div', { class: 'grow' }, h('div', { class: 't' }, i.titulo), h('div', { class: 'd' }, `${i.hora ? i.hora + ' · ' : ''}${i.formato} · ${i.canal}${i.calendarioNome ? ' · ' + i.calendarioNome : ''}`))))));

  // ---- métricas de ontem ----
  const met = h('div', { class: 'card' }, h('div', { class: 'row between' }, h('h2', {}, icone('grafico'), 'Métricas de ontem'), h('button', { class: 'btn sm', onclick: () => ir('marketing') }, 'Marketing')));
  const m = d.metricas;
  if (!m || m.vazio || !m.posts) met.append(empty('grafico', 'Sem dados. Conecte suas redes (ou importe um CSV) em Marketing.'));
  else {
    met.append(h('div', { class: 'met-grade' }, [['posts', 'posts'], ['curtidas', 'curtidas'], ['comentarios', 'comentários'], ['salvamentos', 'salvos']].map(([k, l]) => h('div', { class: 'met' }, h('div', { class: 'n' }, fmtNum(m[k] || 0)), h('div', { class: 'l' }, l)))));
    if (m.destaque) met.append(h('p', { class: 'small muted', style: { marginTop: '8px' } }, `Destaque: ${m.destaque.titulo || '(sem título)'} · ${m.destaque.rede} · ${m.destaque.taxa}% de engajamento`));
    if (m.aviso) met.append(h('p', { class: 'small muted' }, m.aviso));
  }

  // ---- rotinas ----
  const rot = h('div', { class: 'card' }, h('div', { class: 'row between' }, h('h2', {}, icone('rotina'), 'O que as rotinas fizeram'), h('button', { class: 'btn sm', onclick: () => ir('rotinas') }, 'Rotinas')));
  if (!d.rotinas.length) rot.append(empty('rotina', 'Nenhuma rotina rodou ainda. Ligue as que quiser em Rotinas (ex.: organizar a semana toda segunda às 8h).'));
  else rot.append(h('div', { class: 'list' }, d.rotinas.map((r) => h('div', { class: 'li click', onclick: () => (r.conversaId ? ir('chat', { conversa: r.conversaId }) : ir('rotinas')) },
    h('div', { class: 'grow' }, h('div', { class: 't' }, r.nome, r.ok ? '' : ' (falhou)'), h('div', { class: 'd' }, `${fmtData(r.em, { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}${r.novosNaMesa ? ` · ${r.novosNaMesa} na Mesa` : ''} · ${String(r.resumo || '').replace(/[#*_`>|]/g, '').slice(0, 110)}`))))));

  grade.append(prio, reun, cont, met, rot);
}
