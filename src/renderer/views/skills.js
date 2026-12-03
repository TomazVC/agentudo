import { h, api, on, pageHead, sw, md, modal, tentar, toast, empty, novoJob, confirmar, input } from '../lib.js';

const CATS = { conteudo: 'Conteúdo', video: 'Vídeo', imagem: 'Imagem', marketing: 'Marketing', voz: 'Voz', texto: 'Texto', integracao: 'Integrações', produtividade: 'Produtividade', seo: 'SEO', design: 'Design', dados: 'Dados', dev: 'Desenvolvimento', juridico: 'Jurídico', financeiro: 'Financeiro', 'claude-code': 'Do Claude Code', geral: 'Geral', personalizado: 'Personalizado' };

export default async function skills(el, { ir }) {
  let aba = 'minhas';
  const tabs = h('div', { class: 'tabs' });
  const busca = h('input', { type: 'search', placeholder: 'Filtrar skills…', style: { maxWidth: '280px' } });
  const corpo = h('div');
  const cfg = (await tentar(() => api('config.get'))) || {};
  const copiarAuto = h('label', { class: 'rs-opcao', title: 'Copia cada pacote instalado para a pasta de skills do Claude Code e do Claude Desktop. Pastas que já existem lá não são substituídas.' },
    sw(cfg.skills?.copiarParaClaude, async (v) => { const r = await tentar(() => api('config.set', { skills: { copiarParaClaude: v } })); if (r) toast(v ? 'Novas instalações também vão para ~/.claude/skills' : 'Novas instalações ficam só no Agentudo'); }),
    h('span', { class: 'small' }, 'Ao instalar, salvar também em ~/.claude/skills'));
  el.append(pageHead('Skills', 'Habilidades que o Agentudo usa automaticamente quando a tarefa pede. Ative, desative ou instale novas do catálogo.', copiarAuto, busca), h('div', { style: { marginBottom: '14px' } }, tabs), corpo);
  const desenharTabs = () => { tabs.innerHTML = ''; for (const [k, l] of [['minhas', 'Minhas skills'], ['jeito', 'Seu jeito'], ['catalogo', 'Catálogo (GitHub)']]) tabs.append(h('button', { class: `tab ${aba === k ? 'on' : ''}`, onclick: () => { aba = k; desenharTabs(); render(); } }, l)); };
  busca.addEventListener('input', () => render());

  // Redesenha sem pular para o topo: guarda e restaura a rolagem da área principal.
  async function render() {
    const rolagem = document.getElementById('main');
    const topo = rolagem ? rolagem.scrollTop : 0;
    corpo.style.minHeight = `${corpo.offsetHeight}px`; // evita o "pulo" enquanto a lista é refeita
    try { await desenhar(); } finally {
      corpo.style.minHeight = '';
      if (rolagem) rolagem.scrollTop = topo;
    }
  }

  // Seu jeito: regras e skills que o Agentudo aprendeu com você (botão "Ensinar" nas respostas e na Mesa).
  async function desenharJeito(q) {
    const [regras, pessoais] = await Promise.all([api('aprendizado.regras'), api('aprendizado.skills')]);
    const filtra = (t) => !q || String(t).toLowerCase().includes(q);
    const novaRegra = () => editarRegra({});
    corpo.append(h('p', { class: 'small muted' }, 'O que o Agentudo aprendeu com você. As regras ativas valem em todas as conversas e têm prioridade sobre as skills genéricas. Para ensinar, use "Ensinar" embaixo de uma resposta.'));
    const cardR = h('div', { class: 'card', style: { marginBottom: '14px' } }, h('div', { class: 'row between' }, h('h2', {}, `Regras (${regras.length})`), h('button', { class: 'btn sm', onclick: novaRegra }, 'Nova regra')));
    const rs = regras.filter((r) => filtra(r.texto + r.escopo));
    if (!rs.length) cardR.append(empty('lampada', 'Nenhuma regra ainda. Ex.: "Em legendas de Reels, no máximo 6 palavras por linha, tudo em minúsculas."'));
    else cardR.append(h('div', { class: 'list' }, rs.map((r) => h('div', { class: 'li' },
      h('div', { class: 'grow' }, h('div', { class: 't', style: { whiteSpace: 'pre-wrap', fontWeight: 600 } }, r.texto), h('div', { class: 'd' }, [r.escopo, r.origem === 'usuario' ? null : r.origem].filter(Boolean).join(' · '))),
      sw(r.ativa, async (v) => { await api('aprendizado.alternarRegra', r.id, v); toast(v ? 'Regra ativa' : 'Regra pausada'); }),
      h('button', { class: 'btn sm ghost', onclick: () => editarRegra(r) }, 'Editar'),
      h('button', { class: 'btn sm ghost', onclick: async () => { if (await confirmar('Apagar esta regra?')) { await api('aprendizado.removerRegra', r.id); render(); } } }, 'Apagar')))));
    const cardS = h('div', { class: 'card' }, h('div', { class: 'row between' }, h('h2', {}, `Suas skills (${pessoais.length})`), h('button', { class: 'btn sm', onclick: () => editarSkill({}) }, 'Nova skill')));
    const ss = pessoais.filter((x) => filtra(x.nome + x.descricao));
    if (!ss.length) cardS.append(empty('skills', 'Nenhuma skill sua ainda. Quando um método seu se repete (ex.: seu jeito de legendar Reels), o Agentudo propõe guardar.'));
    else cardS.append(h('div', { class: 'list' }, ss.map((x) => h('div', { class: 'li' },
      h('div', { class: 'grow' }, h('div', { class: 't' }, x.nome), h('div', { class: 'd' }, x.descricao)),
      h('button', { class: 'btn sm ghost', onclick: () => editarSkill(x) }, 'Editar'),
      h('button', { class: 'btn sm ghost', onclick: async () => { if (await confirmar(`Apagar a skill “${x.nome}”?`)) { await api('aprendizado.removerSkill', x.nome); render(); } } }, 'Apagar')))));
    corpo.append(cardR, cardS);
  }
  function editarRegra(r) {
    modal((fechar) => {
      const texto = h('textarea', { rows: 4 }); texto.value = r.texto || '';
      const escopo = input(r.escopo || '', { placeholder: 'assunto (ex.: legendas de Reels)' });
      return [h('h2', {}, r.id ? 'Editar regra' : 'Nova regra'), texto, h('div', { style: { marginTop: '8px' } }, escopo),
        h('div', { class: 'row', style: { justifyContent: 'flex-end', marginTop: '10px' } }, h('button', { class: 'btn', onclick: fechar }, 'Cancelar'),
          h('button', { class: 'btn pri', onclick: async () => { const ok = await tentar(() => api('aprendizado.salvarRegra', { id: r.id, texto: texto.value, escopo: escopo.value }), 'Regra salva'); if (ok) { fechar(); render(); } } }, 'Salvar'))];
    });
  }
  function editarSkill(x) {
    modal((fechar) => {
      const nome = input(x.nome || '', { placeholder: 'Nome (ex.: Legendar Reels do meu jeito)', disabled: Boolean(x.nome) });
      const desc = input(x.descricao || '', { placeholder: 'Quando usar' });
      const ins = h('textarea', { rows: 14 }); ins.value = x.instrucoes || '';
      return [h('h2', {}, x.nome ? 'Editar skill' : 'Nova skill'), nome, h('div', { style: { margin: '8px 0' } }, desc), ins,
        h('div', { class: 'row', style: { justifyContent: 'flex-end', marginTop: '10px' } }, h('button', { class: 'btn', onclick: fechar }, 'Cancelar'),
          h('button', { class: 'btn pri', onclick: async () => { const ok = await tentar(() => api('aprendizado.salvarSkill', { nome: nome.value, descricao: desc.value, instrucoes: ins.value }), 'Skill salva'); if (ok) { fechar(); render(); } } }, 'Salvar'))];
    }, { largo: true });
  }

  async function desenhar() {
    corpo.innerHTML = '';
    const q = busca.value.trim().toLowerCase();
    if (aba === 'jeito') { await desenharJeito(q); return; }
    if (aba === 'minhas') {
      const lista = (await api('skills.listar')).filter((s) => !q || (s.nome + s.descricao).toLowerCase().includes(q));
      const grupos = {};
      for (const s of lista) (grupos[s.origem === 'embutida' ? s.categoria : s.origem === 'instalada' ? `pacote:${s.pacote}` : 'claude-code'] ||= []).push(s);
      corpo.append(h('p', { class: 'small muted' }, `${lista.length} skills · ${lista.filter((s) => s.ativa).length} ativas. Também leio as skills instaladas no Claude Code (~/.claude/skills).`));
      for (const [g, itens] of Object.entries(grupos)) {
        const pacote = g.startsWith('pacote:') ? g.slice(7) : null;
        const nomeG = pacote || CATS[g] || g;
        corpo.append(
          h('div', { class: 'row between rs-grupo' }, h('h2', {}, nomeG), h('div', { class: 'row' }, h('button', { class: 'btn sm ghost', onclick: async () => { const ativar = itens.some((x) => !x.ativa); for (const x of itens) await api('skills.alternar', x.nome, ativar); toast(ativar ? `Bloco ${nomeG} ativado` : `Bloco ${nomeG} desativado`); render(); } }, itens.some((x) => !x.ativa) ? 'Ativar o bloco' : 'Desativar o bloco'), pacote ? h('button', { class: 'btn sm', onclick: () => salvarNoComputador({ pacote }, `o pacote ${pacote}`) }, 'Salvar pacote no computador') : null)),
          h('div', { class: 'grid g2' }, itens.map((s) => h('div', { class: 'card flat' },
            h('div', { class: 'row between', style: { flexWrap: 'nowrap' } }, h('div', { style: { fontWeight: 800 } }, s.nome), sw(s.ativa, (v) => api('skills.alternar', s.nome, v))),
            h('p', { class: 'small muted', style: { margin: '6px 0 8px' } }, s.descricao.slice(0, 220)),
            h('div', { class: 'row' }, h('button', { class: 'btn sm', onclick: () => ver(s.nome) }, 'Ver instruções'), h('button', { class: 'btn sm', onclick: () => ir('chat', { rascunho: `Use a skill ${s.nome} para ` }) }, 'Usar agora'),
              s.origem !== 'claude' ? h('button', { class: 'btn sm ghost', onclick: () => salvarNoComputador({ nome: s.nome }, `a skill ${s.nome}`) }, 'Salvar no computador') : null)))));
      }
      if (!lista.length) corpo.append(empty('skills', 'Nenhuma skill encontrada.'));
    } else {
      const cat = (await api('skills.catalogo')).filter((s) => !q || (s.nome + s.descricao + s.id).toLowerCase().includes(q));
      const url = input('', { placeholder: 'https://github.com/dono/repositorio' });
      corpo.append(h('div', { class: 'card', style: { marginBottom: '16px' } }, h('h3', {}, 'Adicionar repositório do GitHub'), h('div', { class: 'row', style: { flexWrap: 'nowrap' } }, url, h('button', { class: 'btn', onclick: async () => { const r = await tentar(() => api('skills.adicionarRepo', url.value)); if (r) { toast(`${r.repo} adicionado ao catálogo`); render(); } } }, 'Adicionar')), h('p', { class: 'small muted' }, 'Instale só repositórios em que você confia. O Agentudo copia apenas as pastas com SKILL.md (instruções em texto) — nenhum script é executado.')));
      const instalaveis = (lista) => lista.filter((x) => x.repo && x.tipo !== 'mcp' && !x.instalado && x.verificado !== false);
      const todos = instalaveis(cat);
      corpo.append(h('div', { class: 'card flat rs-lote', style: { marginBottom: '16px' } },
        h('div', { class: 'row between' }, h('div', {}, h('div', { style: { fontWeight: 800 } }, 'Instalar tudo de uma vez'),
          h('div', { class: 'small muted' }, todos.length ? `${todos.length} pacote(s) ainda não instalados${q ? ' (no filtro atual)' : ''}. Alguns são grandes (centenas de skills); o download pode levar alguns minutos.` : 'Todos os pacotes disponíveis já estão instalados.')),
          todos.length ? h('button', { class: 'btn pri', onclick: () => instalarLote(todos, q ? 'os pacotes do filtro' : 'o catálogo inteiro') }, `Instalar todos (${todos.length})`) : null)));
      const grupos = {};
      for (const it of cat) (grupos[it.categoria || 'geral'] ||= []).push(it);
      for (const [g, itens] of Object.entries(grupos).sort((x, y) => (CATS[x[0]] || x[0]).localeCompare(CATS[y[0]] || y[0]))) {
        const faltam = instalaveis(itens);
        corpo.append(h('div', { class: 'row between rs-grupo' }, h('h2', {}, CATS[g] || g),
          faltam.length ? h('button', { class: 'btn sm', onclick: () => instalarLote(faltam, `o bloco ${CATS[g] || g}`) }, `Instalar o bloco (${faltam.length})`) : h('span', { class: 'pill ok' }, 'bloco instalado')));
        corpo.append(h('div', { class: 'grid g2' }, itens.map((s) => cartaoCatalogo(s))));
      }
    }
  }

  function cartaoCatalogo(s) {
    const bar = h('div', { class: 'small muted' });
    const acao = s.tipo === 'mcp'
      ? h('button', { class: 'btn sm', onclick: async () => { const r = await tentar(() => api('claude.adicionarMcp', s.id)); if (r) reiniciarClaude('Adicionado ao Claude Desktop.'); } }, 'Ligar no Claude Desktop')
      : s.instalado
        ? h('button', { class: 'btn sm danger', onclick: async () => { if (await confirmar(`Remover o pacote ${s.nome}?`)) { await api('skills.desinstalar', s.id); render(); } } }, 'Remover')
        : h('button', { class: 'btn sm pri', onclick: async (e) => {
          e.target.disabled = true; e.target.textContent = 'Baixando…';
          const r = await instalarUm(s, bar);
          if (r) toast(r.instaladas ? `${r.instaladas} skill(s) instaladas de ${s.nome}` : r.mensagem);
          if (r?.copia) toast(resumoCopia(r.copia));
          if (r?.copiaErro) toast(`Não consegui salvar em ~/.claude/skills: ${r.copiaErro}`, 'err');
          render();
        } }, 'Instalar');
    return h('div', { class: 'card flat' },
      h('div', { class: 'row between' }, h('div', { style: { fontWeight: 800 } }, s.nome), h('div', { class: 'row' }, h('span', { class: 'pill' }, CATS[s.categoria] || s.categoria), s.instalado ? h('span', { class: 'pill ok' }, 'instalado') : null, s.verificado === false && s.categoria !== 'personalizado' ? h('span', { class: 'pill warn' }, 'não encontrado') : null)),
      h('p', { class: 'small muted', style: { margin: '6px 0 8px' } }, s.descricao || ''),
      h('div', { class: 'small mono muted' }, s.repo || (s.mcp ? `${s.mcp.command} ${(s.mcp.args || []).join(' ')}` : '')),
      s.nota ? h('div', { class: 'small muted', style: { marginTop: '4px' } }, s.nota) : null,
      h('div', { class: 'row', style: { marginTop: '10px' } }, s.repo || s.tipo === 'mcp' ? acao : null, s.repo && s.mcp ? h('button', { class: 'btn sm', onclick: async () => { const r = await tentar(() => api('claude.adicionarMcp', s.id)); if (r) reiniciarClaude('Conector adicionado ao Claude Desktop.'); } }, 'MCP') : null, s.repo ? h('button', { class: 'btn sm ghost', onclick: () => api('sistema.link', `https://github.com/${s.repo}`) }, 'GitHub') : null, bar));
  }

  async function instalarUm(s, bar) {
    const job = novoJob();
    const off = on('progresso', (p) => { if (p.job === job && bar) bar.textContent = `${p.pct}%`; });
    try { return await tentar(() => api('skills.instalar', s.id, job)); } finally { off(); }
  }

  // Instala vários pacotes em sequência, mostrando o andamento; falhas não interrompem o resto.
  async function instalarLote(lista, rotulo) {
    if (!(await confirmar(`Instalar ${lista.length} pacote(s) (${rotulo})? Os downloads acontecem um de cada vez e podem levar alguns minutos.`))) return;
    const status = h('div', { class: 'small' }, 'Preparando…');
    const barra = h('div', { class: 'progress' }, h('div', { style: { width: '0%' } }));
    const fechar = modal(() => [h('h2', {}, 'Instalando skills'), status, h('div', { style: { height: '10px' } }), barra, h('p', { class: 'small muted' }, 'Você pode continuar usando o app; esta janela fecha sozinha no fim.')]);
    let ok = 0; let total = 0; const falhas = [];
    for (const [i, s] of lista.entries()) {
      status.textContent = `${i + 1} de ${lista.length}: ${s.nome}`;
      barra.firstChild.style.width = `${Math.round((i / lista.length) * 100)}%`;
      try {
        const r = await api('skills.instalar', s.id, novoJob());
        ok++; total += r?.instaladas || 0;
      } catch (e) { falhas.push(`${s.nome}: ${e.message}`); }
    }
    barra.firstChild.style.width = '100%';
    fechar();
    toast(`${ok} de ${lista.length} pacote(s) instalados (${total} skills).${falhas.length ? ` ${falhas.length} falharam.` : ''}`, falhas.length ? 'err' : 'ok');
    if (falhas.length) modal((f) => [h('h2', {}, 'Alguns pacotes não instalaram'), h('ul', {}, falhas.map((x) => h('li', { class: 'small' }, x))), h('div', { class: 'row', style: { justifyContent: 'flex-end' } }, h('button', { class: 'btn', onclick: f }, 'Fechar'))]);
    render();
  }

  function resumoCopia(c) {
    const partes = [];
    if (c.copiadas.length) partes.push(`${c.copiadas.length} skill(s) salvas em ${c.destino}`);
    if (c.existentes.length) partes.push(`${c.existentes.length} já existiam e não foram alteradas (${c.existentes.join(', ')})`);
    if (c.ignoradas?.length) partes.push(`${c.ignoradas.length} ignorada(s)`);
    return partes.join('. ') || 'Nada para copiar.';
  }

  // Copia uma skill ou um pacote instalado para ~/.claude/skills ou para outra pasta escolhida.
  // Nunca substitui uma pasta existente sem perguntar.
  function salvarNoComputador(alvo, rotulo) {
    const copiar = async (destino) => {
      const r = await tentar(() => api('skills.salvarNoComputador', { ...alvo, destino }));
      if (!r) return;
      if (r.existentes.length && await confirmar(`Já existe no destino uma pasta com o mesmo nome: ${r.existentes.join(', ')}. Substituir pela versão do Agentudo? O conteúdo atual dessa pasta será apagado.`)) {
        const r2 = await tentar(() => api('skills.salvarNoComputador', { ...alvo, destino, substituir: true }));
        if (r2) toast(resumoCopia(r2));
        return;
      }
      toast(resumoCopia(r));
    };
    modal((f) => [h('h2', {}, 'Salvar no computador'),
      h('p', { class: 'muted' }, `Copia ${rotulo} para uma pasta do computador. Na pasta do Claude (~/.claude/skills), o Claude Code e o Claude Desktop passam a usar a skill também. A cópia no Agentudo continua igual.`),
      h('div', { class: 'row', style: { justifyContent: 'flex-end', marginTop: '12px' } },
        h('button', { class: 'btn', onclick: f }, 'Cancelar'),
        h('button', { class: 'btn', onclick: async () => { const pasta = await api('sistema.escolherPasta'); if (!pasta) return; f(); copiar(pasta); } }, 'Escolher outra pasta'),
        h('button', { class: 'btn pri', onclick: () => { f(); copiar(undefined); } }, 'Salvar em ~/.claude/skills'))]);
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
