import { h, icone, api, fmtData, fmtNum, hojeISO, empty } from '../lib.js';

export default async function inicio(el, { ir }) {
  const c = await api('config.get');
  const hora = new Date().getHours();
  const saud = hora < 12 ? 'Bom dia' : hora < 18 ? 'Boa tarde' : 'Boa noite';
  const hoje = hojeISO();
  const fimSemana = new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10);

  const perguntar = h('input', { type: 'text', placeholder: 'Pergunte ou peça algo… ex.: “planeje meus conteúdos da semana”', onkeydown: (e) => { if (e.key === 'Enter' && e.target.value.trim()) ir('chat', { texto: e.target.value.trim() }); } });

  el.append(
    h('div', { class: 'page-head' }, h('div', {}, h('h1', {}, `${saud}${c.nome ? `, ${c.nome}` : ''}`), h('p', { class: 'sub' }, fmtData(hoje, { dateStyle: 'full' })))),
    h('div', { class: 'card', style: { marginBottom: '16px', display: 'flex', gap: '10px', alignItems: 'center' } }, icone('chat'), perguntar, h('button', { class: 'btn pri', onclick: () => perguntar.value.trim() && ir('chat', { texto: perguntar.value.trim() }) }, 'Perguntar')),
  );

  const stats = h('div', { class: 'grid g4', style: { marginBottom: '16px' } });
  const cols = h('div', { class: 'grid g2' });
  el.append(stats, cols);

  const [mem, itens, ultima, agenda, refs] = await Promise.all([
    api('memoria.stats').catch(() => ({})),
    api('editorial.listar', { de: hoje, ate: fimSemana }).catch(() => []),
    api('marketing.ultima').catch(() => null),
    api('agenda.eventos', { de: new Date().toISOString(), ate: new Date(Date.now() + 2 * 864e5).toISOString() }).catch(() => ({ eventos: [] })),
    api('media.referencias').catch(() => []),
  ]);

  const stat = (n, l, rota) => h('div', { class: 'card stat click', onclick: () => ir(rota) }, h('div', { class: 'n' }, n), h('div', { class: 'l' }, l));
  stats.append(
    stat(fmtNum(mem.notas || 0), mem.disponivel ? 'notas na memória' : 'memória não conectada', 'memoria'),
    stat(itens.length, 'conteúdos nos próximos 7 dias', 'calendario'),
    stat(agenda.eventos?.length || 0, 'compromissos nas próximas 48h', 'agenda'),
    stat(refs.length, 'referências estudadas', 'referencias'),
  );

  const cal = h('div', { class: 'card' }, h('div', { class: 'row between' }, h('h2', {}, 'Esta semana'), h('button', { class: 'btn sm', onclick: () => ir('calendario') }, 'Abrir calendário')));
  if (!itens.length) cal.append(empty('nota', 'Nada planejado. Peça: “monte meu calendário editorial da semana”.'));
  else cal.append(h('div', { class: 'list' }, itens.slice(0, 7).map((i) => h('div', { class: 'li' }, h('span', { class: `chip st-${i.status}` }, i.status), h('div', { class: 'grow' }, h('div', { class: 't' }, i.titulo), h('div', { class: 'd' }, `${fmtData(i.data, { weekday: 'short', day: '2-digit', month: 'short' })}${i.hora ? ' · ' + i.hora : ''} · ${i.formato} · ${i.canal}`))))));

  const ag = h('div', { class: 'card' }, h('div', { class: 'row between' }, h('h2', {}, 'Próximos compromissos'), h('button', { class: 'btn sm', onclick: () => ir('agenda') }, 'Ver agenda')));
  if (!agenda.eventos?.length) ag.append(empty('agenda', agenda.avisos?.length ? 'Conecte Google ou Microsoft 365 em Conexões para ver sua agenda.' : 'Agenda livre nas próximas 48h.'));
  else ag.append(h('div', { class: 'list' }, agenda.eventos.slice(0, 6).map((e) => h('div', { class: 'li' }, h('div', { class: 'grow' }, h('div', { class: 't' }, e.titulo), h('div', { class: 'd' }, `${fmtData(e.inicio, { weekday: 'short', hour: '2-digit', minute: '2-digit' })} · ${e.origem}${e.teams ? ' · Teams' : ''}`)), e.link ? h('button', { class: 'btn sm', onclick: () => api('sistema.link', e.link) }, 'Abrir') : null))));

  const mk = h('div', { class: 'card' }, h('div', { class: 'row between' }, h('h2', {}, 'Top da semana'), h('button', { class: 'btn sm', onclick: () => ir('marketing') }, 'Marketing')));
  if (!ultima?.topGeral?.length) mk.append(empty('grafico', 'Conecte suas redes (ou importe um CSV) e atualize em Marketing.'));
  else mk.append(ultima.topGeral.slice(0, 5).map((p, i) => h('div', { class: 'rank' }, h('div', { class: 'pos' }, i + 1), h('div', {}, h('div', { style: { fontWeight: 700 } }, p.titulo || '(sem título)'), h('div', { class: 'kpis' }, `${p.rede} · ${p.formato}`, `${fmtNum(p.curtidas)} curtidas`, `${fmtNum(p.comentarios)} coment.`, `${fmtNum(p.salvamentos)} salvos`)), h('span', { class: 'pill' }, `${p.taxa}%`))));

  const atalhos = h('div', { class: 'card' }, h('h2', {}, 'Atalhos'), h('div', { class: 'grid g2' },
    [['nota', 'Nova nota', 'memoria'], ['estudio', 'Editar vídeo ou imagem', 'chat', 'Anexei um arquivo (botão +). Edite assim: '], ['referencias', 'Estudar referência', 'referencias'], ['voz', 'Gerar voiceover', 'voz'], ['nota', 'Escrever roteiro', 'chat', 'Use a skill roteiro e me ajude a escrever um roteiro de Reels sobre '], ['publicar', 'Publicar', 'publicar']]
      .map(([i, t, r, txt]) => h('button', { class: 'btn', style: { justifyContent: 'flex-start' }, onclick: () => ir(r, txt ? { rascunho: txt } : undefined) }, icone(i), t))));

  cols.append(cal, ag, mk, atalhos);
}
