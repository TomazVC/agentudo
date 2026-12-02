import { h, icone, api, pageHead, modal, field, input, select, tentar, empty, fmtData, md, toast } from '../lib.js';

export default async function memoria(el, { ir }) {
  const st = await api('memoria.stats');
  const busca = h('input', { type: 'search', placeholder: 'Buscar no segundo cérebro… (projetos, pessoas, decisões, reuniões)' });
  const res = h('div', { class: 'list' });
  const tabs = h('div', { class: 'tabs' });
  let aba = 'recentes';

  el.append(
    pageHead('Memória', st.disponivel ? `Memória conectada · ${st.notas} notas · ${st.reunioes} reuniões · ${st.sessoes} sessões` : 'Pasta de memória não encontrada — ajuste em Configurações.',
      h('button', { class: 'btn', onclick: async () => { await tentar(() => api('memoria.reindex'), 'Memória reindexada'); ir('memoria'); } }, '↻ Reindexar'),
      h('button', { class: 'btn', onclick: () => checkpoint() }, 'Checkpoint'),
      h('button', { class: 'btn pri', onclick: () => novaNota() }, '+ Nova nota')),
    h('div', { class: 'card', style: { marginBottom: '16px' } }, busca),
    h('div', { class: 'row between', style: { marginBottom: '10px' } }, tabs),
    h('div', { class: 'card' }, res),
  );

  const abas = [['recentes', 'Recentes'], ['agentudo', 'Minhas notas'], ['reunioes', 'Reuniões'], ['sessoes', 'Sessões'], ['base', 'Contexto base']];
  const desenharTabs = () => { tabs.innerHTML = ''; for (const [k, l] of abas) tabs.append(h('button', { class: `tab ${aba === k ? 'on' : ''}`, onclick: () => { aba = k; busca.value = ''; desenharTabs(); carregar(); } }, l)); };

  function linha(n) {
    return h('div', { class: 'li', style: { cursor: 'pointer' }, onclick: () => abrir(n.caminho) },
      h('span', {}, n.caminho.startsWith('Reunioes') ? icone('reuniao') : n.caminho.startsWith('Codex/Sessoes') ? icone('pino') : icone('nota')),
      h('div', { class: 'grow' }, h('div', { class: 't' }, n.titulo), h('div', { class: 'd' }, n.trecho || n.caminho)),
      h('span', { class: 'small muted' }, fmtData(n.modificado)));
  }

  async function carregar() {
    res.innerHTML = '';
    if (!st.disponivel) { res.append(empty('memoria', 'Aponte o caminho do vault em Configurações > Memória.', h('button', { class: 'btn', onclick: () => ir('config') }, 'Abrir configurações'))); return; }
    const q = busca.value.trim();
    let lista;
    if (q) lista = await api('memoria.buscar', q, 30);
    else if (aba === 'base') lista = ['CONTEXTO.md', 'PROTOCOLO.md', 'INDICE.md', 'DECISOES.md', 'APRENDIZADOS.md', 'INTEGRACOES.md'].map((c) => ({ caminho: c, titulo: c.replace('.md', '') }));
    else {
      const c = await api('config.get');
      const pasta = { recentes: '', agentudo: (c.pastaNotas || 'Agentudo') + '/', reunioes: 'Reunioes/', sessoes: 'Codex/Sessoes/' }[aba];
      lista = await api('memoria.listar', { pasta, limite: 80 });
    }
    if (!lista.length) res.append(empty('referencias', q ? 'Nada encontrado para essa busca.' : 'Nenhuma nota aqui ainda.'));
    else res.append(...lista.map(linha));
  }

  let t;
  busca.addEventListener('input', () => { clearTimeout(t); t = setTimeout(carregar, 250); });

  async function abrir(caminho) {
    const texto = await api('memoria.ler', caminho);
    modal((fechar) => [
      h('div', { class: 'row between' }, h('div', { class: 'mono muted' }, caminho), h('div', { class: 'row' },
        h('button', { class: 'btn sm', onclick: () => api('memoria.abrirNoObsidian', caminho) }, 'Abrir no Obsidian'),
        h('button', { class: 'btn sm', onclick: () => { fechar(); ir('chat', { texto: `Leia a nota "${caminho}" (use ler_nota) e me dê um resumo com pontos de ação.` }); } }, 'Resumir'),
        h('button', { class: 'btn sm', onclick: fechar }, 'Fechar'))),
      h('hr'), md((texto || 'Nota vazia.').replace(/^---[\s\S]*?---\n/, '')),
    ], { largo: true });
  }

  function novaNota() {
    const titulo = input('', { placeholder: 'Título' });
    const pasta = select(['Notas', 'Ideias', 'Roteiros', 'Referencias', 'Marketing', 'Reunioes', 'Diario'], 'Notas');
    const tags = input('', { placeholder: 'ex.: conteudo, linkedin' });
    const conteudo = h('textarea', { rows: 12, placeholder: 'Escreva em Markdown…' });
    modal((fechar) => [h('h2', {}, 'Nova nota'), h('div', { class: 'stack' }, field('Título', titulo), h('div', { class: 'grid g2' }, field('Pasta', pasta), field('Tags', tags, 'separadas por vírgula')), field('Conteúdo', conteudo)),
      h('div', { class: 'row', style: { justifyContent: 'flex-end', marginTop: '14px' } }, h('button', { class: 'btn', onclick: fechar }, 'Cancelar'),
        h('button', { class: 'btn pri', onclick: async () => { const r = await tentar(() => api('memoria.salvar', { titulo: titulo.value || 'Nota', conteudo: conteudo.value, pasta: pasta.value, tags: tags.value.split(',').map((s) => s.trim()).filter(Boolean) })); if (r) { toast(`Salvo em ${r.caminho}`); fechar(); carregar(); } } }, 'Salvar'))]);
  }

  function checkpoint() {
    const campos = { titulo: input('', { placeholder: 'Ex.: Planejamento de conteúdo de dezembro' }), projeto: input('Agentudo — segundo cérebro') };
    const areas = Object.fromEntries(['aprendido', 'alterado', 'decisoes', 'hipoteses', 'pendencias', 'referencias'].map((k) => [k, h('textarea', { rows: 3, placeholder: 'Um item por linha' })]));
    const rot = { aprendido: 'Aprendido / fatos confirmados', alterado: 'Alterado e verificado', decisoes: 'Decisões', hipoteses: 'Hipóteses', pendencias: 'Pendências', referencias: 'Referências' };
    modal((fechar) => [h('h2', {}, 'Registrar checkpoint na memória'), h('p', { class: 'muted small' }, 'Grava um resumo da sessão na pasta de memória e atualiza o índice, se houver. Nunca inclua senhas ou tokens.'),
      h('div', { class: 'stack' }, field('Título', campos.titulo), field('Projeto', campos.projeto), ...Object.entries(areas).map(([k, a]) => field(rot[k], a))),
      h('div', { class: 'row', style: { justifyContent: 'flex-end', marginTop: '14px' } }, h('button', { class: 'btn', onclick: fechar }, 'Cancelar'),
        h('button', { class: 'btn pri', onclick: async () => {
          const d = { titulo: campos.titulo.value, projeto: campos.projeto.value, fontes: 'registro manual no Agentudo' };
          for (const [k, a] of Object.entries(areas)) d[k] = a.value.split('\n').map((s) => s.trim()).filter(Boolean);
          const r = await tentar(() => api('memoria.checkpoint', d)); if (r) { toast(`Checkpoint salvo: ${r.caminho}`); fechar(); }
        } }, 'Registrar'))], { largo: true });
  }

  desenharTabs();
  carregar();
}
