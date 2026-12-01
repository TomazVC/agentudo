import { h, api, pageHead, empty, fmtNum, fmtData, md, tentar, toast, select } from '../lib.js';

export default async function marketing(el, { ir }) {
  let dados = await api('marketing.ultima');
  const dias = select([['7', 'Últimos 7 dias'], ['14', 'Últimos 14 dias'], ['30', 'Últimos 30 dias']], '7', { style: { width: 'auto' } });
  const corpo = h('div');
  const insights = h('div');
  el.append(
    pageHead('Marketing', 'O que mais performou: vídeos, carrosséis e posts de Instagram, Facebook, LinkedIn, YouTube e Metricool.',
      dias,
      h('button', { class: 'btn', onclick: importar }, 'Importar CSV'),
      h('button', { class: 'btn pri', onclick: atualizar }, '↻ Atualizar')),
    corpo, insights);

  async function atualizar() {
    corpo.innerHTML = ''; corpo.append(h('div', { class: 'card empty' }, 'Buscando dados nas redes…'));
    const r = await tentar(() => api('marketing.semana', Number(dias.value)));
    if (r) dados = r;
    render();
  }

  async function importar() {
    const f = await api('sistema.escolherArquivo', [{ name: 'Planilha CSV', extensions: ['csv'] }]);
    if (!f) return;
    const r = await tentar(() => api('marketing.importarCsv', f));
    if (r) { toast(`${r.importados} posts importados`); atualizar(); }
  }

  function ranking(titulo, lista, vazio) {
    return h('div', { class: 'card' }, h('h2', {}, titulo), lista?.length ? lista.map((p, i) => h('div', { class: 'rank' },
      h('div', { class: 'pos' }, i + 1),
      h('div', { style: { minWidth: 0 } }, h('div', { style: { fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, p.titulo || '(sem título)'),
        h('div', { class: 'kpis' }, `${p.rede} · ${p.formato} · ${fmtData(p.data, { day: '2-digit', month: 'short' })}`, p.visualizacoes ? `${fmtNum(p.visualizacoes)} views` : null, p.alcance ? `${fmtNum(p.alcance)} alcance` : null, `${fmtNum(p.curtidas)} curtidas`, `${fmtNum(p.comentarios)} coment.`, p.salvamentos ? `${fmtNum(p.salvamentos)} salvos` : null, p.compartilhamentos ? `${fmtNum(p.compartilhamentos)} compart.` : null)),
      h('div', { class: 'row' }, h('span', { class: 'pill' }, `${p.taxa}%`), p.link ? h('button', { class: 'btn sm ghost', onclick: () => api('sistema.link', p.link) }, '↗') : null))) : h('p', { class: 'muted small' }, vazio));
  }

  function render() {
    corpo.innerHTML = '';
    if (!dados) {
      corpo.append(h('div', { class: 'card' }, empty('grafico', 'Ainda não há dados. Conecte Instagram/Meta, LinkedIn, YouTube ou Metricool em Conexões — ou importe um CSV exportado do Appfy, mLabs, Reportei ou planilha.',
        h('div', { class: 'row', style: { justifyContent: 'center' } }, h('button', { class: 'btn', onclick: () => ir('conexoes') }, 'Conectar redes'), h('button', { class: 'btn pri', onclick: atualizar }, 'Buscar agora')))));
      return;
    }
    const avisos = Object.entries(dados.avisos || {});
    corpo.append(
      h('p', { class: 'small muted' }, `Atualizado ${fmtData(dados.geradoEm, { dateStyle: 'short', timeStyle: 'short' })} · ${dados.total} conteúdos analisados · taxa = (curtidas + comentários + 2×salvos + 2×compartilhamentos) ÷ alcance`),
      h('div', { class: 'grid g2', style: { marginBottom: '16px' } },
        ranking('Vídeos que mais performaram', dados.topVideos, 'Nenhum vídeo no período.'),
        ranking('Carrosséis que mais performaram', dados.topCarrosseis, 'Nenhum carrossel no período.'),
        ranking('Top geral', dados.topGeral, 'Sem dados.'),
        ranking('Maior taxa de engajamento', dados.maiorTaxa, 'Sem dados de alcance.')),
      avisos.length ? h('details', { class: 'card flat', style: { marginBottom: '16px' } }, h('summary', {}, `Fontes não disponíveis (${avisos.length})`), h('ul', { class: 'small muted' }, avisos.map(([k, v]) => h('li', {}, `${k}: ${v}`)))) : null,
      h('div', { class: 'row' },
        h('button', { class: 'btn pri', onclick: gerarInsights }, 'Por que performaram? (insights)'),
        h('button', { class: 'btn', onclick: () => ir('chat', { texto: 'Use a skill marketing-semanal: analise o desempenho_semana, gere o relatório da semana e salve os aprendizados na memória.' }) }, 'Relatório completo no chat'),
        h('button', { class: 'btn', onclick: () => ir('chat', { texto: 'Com base nos conteúdos que mais performaram esta semana (desempenho_semana), planeje 5 conteúdos derivados para a próxima semana e adicione ao calendário editorial como ideia.' }) }, 'Pautas para a próxima semana')),
    );
  }

  async function gerarInsights() {
    insights.innerHTML = '';
    const c = h('div', { class: 'card', style: { marginTop: '16px' } }, h('div', { class: 'typing' }, h('i'), h('i'), h('i')));
    insights.append(c);
    const r = await tentar(() => api('marketing.insights'));
    c.innerHTML = '';
    if (r) c.append(h('div', { class: 'row between' }, h('h2', {}, 'Insights da semana'), h('button', { class: 'btn sm', onclick: async () => { const n = await tentar(() => api('memoria.salvar', { titulo: `Insights de marketing — semana ${new Date().toLocaleDateString('pt-BR')}`, conteudo: r, pasta: 'Marketing', tags: ['marketing', 'desempenho'] })); if (n) toast(`Salvo em ${n.caminho}`); } }, 'Salvar na memória')), md(r));
  }

  render();
}
