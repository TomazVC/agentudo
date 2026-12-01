import { h, api, on, pageHead, sw, md, modal, tentar, toast, empty, novoJob, confirmar, input } from '../lib.js';

const CATS = { conteudo: 'Conteúdo', video: 'Vídeo', imagem: 'Imagem', marketing: 'Marketing', voz: 'Voz', texto: 'Texto', integracao: 'Integrações', produtividade: 'Produtividade', seo: 'SEO', design: 'Design', dados: 'Dados', dev: 'Desenvolvimento', juridico: 'Jurídico', financeiro: 'Financeiro', 'claude-code': 'Do Claude Code', geral: 'Geral', personalizado: 'Personalizado' };

export default async function skills(el, { ir }) {
  let aba = 'minhas';
  const tabs = h('div', { class: 'tabs' });
  const busca = h('input', { type: 'search', placeholder: 'Filtrar skills…', style: { maxWidth: '280px' } });
  const corpo = h('div');
  el.append(pageHead('Skills', 'Habilidades que o Agentudo usa automaticamente quando a tarefa pede. Ative, desative ou instale novas do catálogo.', busca), h('div', { style: { marginBottom: '14px' } }, tabs), corpo);
  const desenharTabs = () => { tabs.innerHTML = ''; for (const [k, l] of [['minhas', 'Minhas skills'], ['catalogo', 'Catálogo (GitHub)']]) tabs.append(h('button', { class: `tab ${aba === k ? 'on' : ''}`, onclick: () => { aba = k; desenharTabs(); render(); } }, l)); };
  busca.addEventListener('input', () => render());

  async function render() {
    corpo.innerHTML = '';
    const q = busca.value.trim().toLowerCase();
    if (aba === 'minhas') {
      const lista = (await api('skills.listar')).filter((s) => !q || (s.nome + s.descricao).toLowerCase().includes(q));
      const grupos = {};
      for (const s of lista) (grupos[s.origem === 'embutida' ? s.categoria : s.origem === 'instalada' ? `pacote:${s.pacote}` : 'claude-code'] ||= []).push(s);
      corpo.append(h('p', { class: 'small muted' }, `${lista.length} skills · ${lista.filter((s) => s.ativa).length} ativas. Também leio as skills instaladas no Claude Code (~/.claude/skills).`));
      for (const [g, itens] of Object.entries(grupos)) {
        const nomeG = g.startsWith('pacote:') ? `${g.slice(7)}` : CATS[g] || g;
        corpo.append(h('h2', { style: { marginTop: '18px' } }, nomeG), h('div', { class: 'grid g2' }, itens.map((s) => h('div', { class: 'card flat' },
          h('div', { class: 'row between', style: { flexWrap: 'nowrap' } }, h('div', { style: { fontWeight: 800 } }, s.nome), sw(s.ativa, (v) => api('skills.alternar', s.nome, v))),
          h('p', { class: 'small muted', style: { margin: '6px 0 8px' } }, s.descricao.slice(0, 220)),
          h('div', { class: 'row' }, h('button', { class: 'btn sm', onclick: () => ver(s.nome) }, 'Ver instruções'), h('button', { class: 'btn sm', onclick: () => ir('chat', { rascunho: `Use a skill ${s.nome} para ` }) }, 'Usar agora'))))));
      }
      if (!lista.length) corpo.append(empty('skills', 'Nenhuma skill encontrada.'));
    } else {
      const cat = (await api('skills.catalogo')).filter((s) => !q || (s.nome + s.descricao + s.id).toLowerCase().includes(q));
      const url = input('', { placeholder: 'https://github.com/dono/repositorio' });
      corpo.append(h('div', { class: 'card', style: { marginBottom: '16px' } }, h('h3', {}, 'Adicionar repositório do GitHub'), h('div', { class: 'row', style: { flexWrap: 'nowrap' } }, url, h('button', { class: 'btn', onclick: async () => { const r = await tentar(() => api('skills.adicionarRepo', url.value)); if (r) { toast(`${r.repo} adicionado ao catálogo`); render(); } } }, 'Adicionar')), h('p', { class: 'small muted' }, 'Instale só repositórios em que você confia. O Agentudo copia apenas as pastas com SKILL.md (instruções em texto) — nenhum script é executado.')));
      corpo.append(h('div', { class: 'grid g2' }, cat.map((s) => {
        const bar = h('div', { class: 'small muted' });
        const acao = s.tipo === 'mcp'
          ? h('button', { class: 'btn sm', onclick: async () => { const r = await tentar(() => api('claude.adicionarMcp', s.id)); if (r) reiniciarClaude('Adicionado ao Claude Desktop.'); } }, 'Ligar no Claude Desktop')
          : s.instalado
            ? h('button', { class: 'btn sm danger', onclick: async () => { if (await confirmar(`Remover o pacote ${s.nome}?`)) { await api('skills.desinstalar', s.id); render(); } } }, 'Remover')
            : h('button', { class: 'btn sm pri', onclick: async (e) => {
              e.target.disabled = true; e.target.textContent = 'Baixando…';
              const job = novoJob(); const off = on('progresso', (p) => { if (p.job === job) bar.textContent = `${p.pct}%`; });
              const r = await tentar(() => api('skills.instalar', s.id, job)); off();
              if (r) toast(r.instaladas ? `${r.instaladas} skill(s) instaladas de ${s.nome}` : r.mensagem);
              render();
            } }, 'Instalar');
        return h('div', { class: 'card flat' },
          h('div', { class: 'row between' }, h('div', { style: { fontWeight: 800 } }, s.nome), h('div', { class: 'row' }, h('span', { class: 'pill' }, CATS[s.categoria] || s.categoria), s.instalado ? h('span', { class: 'pill ok' }, 'instalado') : null, s.verificado === false && s.categoria !== 'personalizado' ? h('span', { class: 'pill warn' }, 'não encontrado') : null)),
          h('p', { class: 'small muted', style: { margin: '6px 0 8px' } }, s.descricao || ''),
          h('div', { class: 'small mono muted' }, s.repo || (s.mcp ? `${s.mcp.command} ${(s.mcp.args || []).join(' ')}` : '')),
          s.nota ? h('div', { class: 'small muted', style: { marginTop: '4px' } }, s.nota) : null,
          h('div', { class: 'row', style: { marginTop: '10px' } }, s.repo || s.tipo === 'mcp' ? acao : null, s.repo && s.mcp ? h('button', { class: 'btn sm', onclick: async () => { const r = await tentar(() => api('claude.adicionarMcp', s.id)); if (r) reiniciarClaude('Conector adicionado ao Claude Desktop.'); } }, 'MCP') : null, s.repo ? h('button', { class: 'btn sm ghost', onclick: () => api('sistema.link', `https://github.com/${s.repo}`) }, 'GitHub ↗') : null, bar));
      })));
    }
  }

  // Oferece reiniciar o Claude Desktop logo depois de ligar um conector.
  function reiniciarClaude(titulo) {
    modal((f) => [h('h2', {}, titulo),
      h('p', { class: 'muted' }, 'O Claude Desktop só carrega conectores novos quando é aberto de novo. Posso fechar e abrir o Claude agora: todas as janelas do Claude Desktop serão fechadas, inclusive conversas em andamento.'),
      h('div', { class: 'row', style: { justifyContent: 'flex-end', marginTop: '12px' } },
        h('button', { class: 'btn', onclick: f }, 'Depois'),
        h('button', { class: 'btn pri', onclick: async () => { f(); const r = await tentar(() => api('claude.reiniciarDesktop')); if (r) toast(r.mensagem); } }, 'Reiniciar o Claude agora'))]);
  }

  async function ver(nome) {
    const s = await tentar(() => api('skills.ler', nome));
    if (s) modal((f) => [h('div', { class: 'row between' }, h('h2', {}, s.nome), h('button', { class: 'btn sm', onclick: f }, 'Fechar')), h('p', { class: 'muted' }, s.descricao),
      h('div', { class: 'card flat', style: { margin: '10px 0' } },
        h('div', { style: { fontWeight: 700 } }, 'Rodar no Claude Code'),
        h('p', { class: 'small muted', style: { margin: '4px 0 10px' } }, 'Para skills que usam scripts próprios (como a video-edit). O Agentudo abre o Claude Code num terminal, já com a skill, na pasta de trabalho que você escolher. Coloque lá os arquivos de entrada; os resultados saem nessa mesma pasta. O Claude Code pede sua permissão antes de rodar cada comando.'),
        h('div', { class: 'row' },
          h('button', { class: 'btn pri sm', onclick: async () => { const r = await tentar(() => api('skills.rodarNoClaudeCode', s.nome)); if (r) toast(r.mensagem); } }, 'Abrir na pasta de projetos'),
          h('button', { class: 'btn sm', onclick: async () => { const pasta = await api('sistema.escolherPasta'); if (!pasta) return; const r = await tentar(() => api('skills.rodarNoClaudeCode', s.nome, pasta)); if (r) toast(r.mensagem); } }, 'Escolher outra pasta'))),
      h('hr'), md(s.instrucoes)], { largo: true });
  }

  desenharTabs(); render();
}
