import { h, icone, api, on, pageHead, sw, opt, field, input, select, tentar, toast } from '../lib.js';
import { aplicarTema } from '../app.js';
import { cartoesContas } from './ia-contas.js';
import { eventoParaAcelerador, mostrarAcelerador } from '../acelerador.js';

export default async function config(el, { params }) {
  let aba = params?.aba || 'geral';
  const tabs = h('div', { class: 'tabs' });
  const corpo = h('div', { class: 'card' });
  el.append(pageHead('Configurações', 'Tudo simples: cada opção explica o que faz.'), h('div', { style: { marginBottom: '14px' } }, tabs), corpo);
  const ABAS = [['geral', 'Geral'], ['ia', 'Inteligência'], ['pastas', 'Pastas'], ['agentes', 'Agentes'], ['memoria', 'Memória'], ['notificacoes', 'Notificações'], ['permissoes', 'Permissões'], ['voz', 'Voz'], ['sobre', 'Sobre']];
  const desenharTabs = () => { tabs.innerHTML = ''; for (const [k, l] of ABAS) tabs.append(h('button', { class: `tab ${aba === k ? 'on' : ''}`, onclick: () => { aba = k; desenharTabs(); render(); } }, l)); };
  const set = async (patch) => { await tentar(() => api('config.set', patch)); };

  function chave(nomeK, label, tem, ajuda) {
    const i = h('input', { type: 'password', placeholder: tem ? '•••••••• salva — cole outra para trocar' : 'Cole a chave aqui' });
    return h('div', { class: 'opt' }, h('div', { style: { flex: 1 } }, h('div', { class: 't' }, label, ' ', h('span', { class: `pill ${tem ? 'ok' : ''}` }, tem ? 'conectado' : 'não conectado')), h('div', { class: 'd' }, ajuda), h('div', { class: 'row', style: { marginTop: '8px', flexWrap: 'nowrap' } }, i,
      h('button', { class: 'btn', onclick: async () => { if (!i.value.trim()) return; await tentar(() => api('segredo.set', nomeK, i.value.trim()), 'Chave salva'); render(); } }, 'Salvar'),
      tem ? h('button', { class: 'btn danger', onclick: async () => { await api('segredo.set', nomeK, ''); toast('Chave removida'); render(); } }, 'Remover') : null)));
  }

  async function render() {
    const c = await api('config.get');
    corpo.innerHTML = '';
    if (aba === 'geral') {
      const nome = input(c.nome, { placeholder: 'Seu nome' });
      nome.addEventListener('change', () => set({ nome: nome.value.trim() }));
      const tema = select([['sistema', 'Igual ao sistema'], ['claro', 'Claro'], ['escuro', 'Escuro']], c.tema, { style: { width: '200px' }, onchange: async (e) => { await set({ tema: e.target.value }); aplicarTema(); } });
      corpo.append(
        opt('Seu nome', 'Como o Agentudo chama você.', h('div', { style: { width: '260px' } }, nome)),
        opt('Tema', 'Cores neutras, claras ou escuras.', tema),
        opt('Abrir com o computador', 'O Agentudo inicia minimizado na bandeja para enviar lembretes.', sw(c.iniciarComSistema, (v) => set({ iniciarComSistema: v }))),
        opt('Pasta de dados', 'Onde ficam configurações, calendário e conversas (sem nuvem).', h('button', { class: 'btn sm', onclick: () => api('sistema.abrir', c.dados) }, 'Abrir pasta')),
      );
      corpo.append(await secaoAtalho(c.plataforma));
    } else if (aba === 'ia') {
      const MODOS = [['claude-conta', 'Conta do Claude (sem chave)'], ['chatgpt-conta', 'Conta do ChatGPT (sem chave)'], ['claude', 'Chave de API do Claude'], ['openai', 'Chave de API do ChatGPT']];
      let atual = c.provider;
      const prov = select(MODOS, c.provider, { style: { width: '260px' }, onchange: async (e) => { atual = e.target.value; await set({ provider: atual }); render(); } });
      const mc = input(c.modeloClaude); mc.addEventListener('change', () => set({ modeloClaude: mc.value.trim() }));
      const mo = input(c.modeloOpenai); mo.addEventListener('change', () => set({ modeloOpenai: mo.value.trim() }));
      corpo.append(
        opt('Como o Agentudo pensa', 'Entre com a sua conta do Claude ou do ChatGPT, ou use uma chave de API.', prov),
        h('h3', { style: { margin: '18px 0 4px' } }, 'Entrar com a conta'),
        h('p', { class: 'small muted', style: { marginTop: 0 } }, 'Usa a assinatura que você já paga. Funciona por meio do app oficial de linha de comando de cada empresa, instalado neste computador.'),
        await cartoesContas({ atual: () => atual, escolher: async (m) => { atual = m; prov.value = m; await set({ provider: m }); } }),
        opt('Modo avançado', 'A IA pode usar o terminal e arquivos na pasta de projetos, como o Claude Code (vale para "Entrar com a conta"). A pasta fica em Configurações › Pastas › Projetos.', sw(c.ia?.modoAvancado, (v) => set({ ia: { modoAvancado: v } }))),
        h('details', { style: { marginTop: '18px' }, open: c.provider === 'claude' || c.provider === 'openai' },
          h('summary', { style: { fontWeight: 700, cursor: 'pointer' } }, 'Usar chave de API'),
          chave('anthropicKey', 'Chave do Claude', c.segredos.anthropicKey, 'console.anthropic.com › API Keys'),
          opt('Modelo do Claude', 'Ex.: claude-sonnet-5-5 (rápido) ou claude-opus-5-5 (mais capaz).', h('div', { style: { width: '260px' } }, mc)),
          chave('openaiKey', 'Chave do ChatGPT (OpenAI)', c.segredos.openaiKey, 'platform.openai.com › API keys. Opcional para transcrição: sem chave, o Agentudo transcreve no próprio computador.'),
          opt('Modelo do ChatGPT', 'Ex.: gpt-5 ou gpt-5-mini.', h('div', { style: { width: '260px' } }, mo))),
        opt('Testar conexão', 'Envia uma mensagem curta para conferir.', h('button', { class: 'btn', onclick: async () => { const r = await tentar(() => api('ia.testar')); if (r) toast(`Funcionando: ${(MODOS.find(([k]) => k === r.provedor) || [0, r.provedor])[1]}`); } }, 'Testar')),
      );
    } else if (aba === 'agentes') {
      const lista = await api('agentes.listar');
      const editor = (a) => {
        const nome = input(a.nome || '', { placeholder: 'Nome (ex.: Helena)' });
        const cargo = input(a.cargo || '', { placeholder: 'Cargo (ex.: CEO)' });
        const desc = input(a.descricao || '', { placeholder: 'Em uma frase: no que ajuda' });
        const prompt = h('textarea', { rows: 9, placeholder: 'Como ele pensa e trabalha, o que entrega, regras.' });
        prompt.value = a.prompt || '';
        return h('details', { class: 'card flat', style: { marginBottom: '10px' }, open: !a.id },
          h('summary', { style: { cursor: 'pointer', fontWeight: 800 } }, a.id ? `${a.nome} · ${a.cargo}` : 'Novo agente'),
          h('div', { class: 'stack', style: { marginTop: '10px' } },
            h('div', { class: 'grid g2' }, field('Nome', nome), field('Cargo', cargo)),
            field('Descrição curta', desc),
            field('Prompt (instruções do agente)', prompt, 'Todos os agentes já recebem o contexto do negócio (memória) e as ferramentas do Agentudo.'),
            h('div', { class: 'row' },
              h('button', { class: 'btn pri sm', onclick: async () => { const r = await tentar(() => api('agentes.salvar', { id: a.id, nome: nome.value, cargo: cargo.value, descricao: desc.value, prompt: prompt.value }), 'Agente salvo'); if (r) render(); } }, 'Salvar'),
              a.id ? h('button', { class: 'btn sm', onclick: async () => { await tentar(() => api('agentes.restaurar', a.id), 'Padrão restaurado'); render(); } }, 'Restaurar padrão') : null,
              a.id ? h('button', { class: 'btn sm danger', onclick: async () => { await tentar(() => api('agentes.remover', a.id), 'Agente removido'); render(); } }, 'Remover') : null)));
      };
      corpo.append(
        h('p', { class: 'small muted', style: { marginTop: 0 } }, 'Configure o nome e o prompt de cada agente. Eles aparecem em Agentes e no seletor "Falando com" da conversa.'),
        ...lista.map(editor), editor({}),
        h('div', { class: 'row', style: { marginTop: '6px' } }, h('button', { class: 'btn sm ghost', onclick: async () => { await tentar(() => api('agentes.restaurar'), 'Agentes padrão restaurados'); render(); } }, 'Restaurar todos os agentes padrão')),
      );
    } else if (aba === 'pastas') {
      const projPadrao = await api('pastas.padraoProjetos');
      const P = c.pastas || {};
      const linha = (k, titulo, desc, padrao) => {
        const atual = P[k] || '';
        return opt(titulo, desc, h('div', { style: { width: '460px' } },
          h('div', { class: 'small', style: { marginBottom: '6px', wordBreak: 'break-all', fontWeight: 600 } }, atual || padrao),
          h('div', { class: 'row' },
            h('button', { class: 'btn sm', onclick: async () => { const pasta = await api('sistema.escolherPasta'); if (pasta) { await set({ pastas: { [k]: pasta } }); toast('Pasta salva'); render(); } } }, 'Escolher pasta'),
            atual ? h('button', { class: 'btn sm', onclick: () => api('sistema.abrir', atual) }, 'Abrir') : null,
            atual ? h('button', { class: 'btn sm ghost', onclick: async () => { await set({ pastas: { [k]: '' } }); render(); } }, 'Voltar ao padrão') : null)));
      };
      corpo.append(
        h('p', { class: 'small muted', style: { marginTop: 0 } }, 'Escolha onde o Agentudo salva o que ele gera. Sem escolha, ele usa o padrão mostrado.'),
        linha('video', 'Vídeos editados e legendas', 'Resultados do Estúdio (Reels, cortes, GIFs, legendas .srt).', 'Padrão: pasta “Agentudo-editados” ao lado do vídeo original'),
        linha('imagem', 'Imagens editadas', 'Posts, stories, carrosséis, thumbnails e marcas d’água.', 'Padrão: pasta “Agentudo-editados” ao lado da imagem original'),
        linha('voz', 'Narrações (voz)', 'Áudios gerados na tela Voz.', 'Padrão: Documentos/Agentudo/Voz'),
        linha('documentos', 'Documentos editados', 'Versões novas dos documentos que o agente edita na conversa.', 'Padrão: a mesma pasta do documento original'),
        linha('projetos', 'Projetos do Claude Code', 'Pasta de trabalho quando uma skill roda no Claude Code (ex.: video-edit).', projPadrao),
      );
    } else if (aba === 'memoria') {
      const st = await api('memoria.stats');
      const vp = input(c.vaultPath);
      const pn = input(c.pastaNotas);
      corpo.append(
        opt('Pasta de memória', st.disponivel ? `Conectado · ${st.notas} notas indexadas` : 'Pasta não encontrada', h('div', { class: 'row', style: { width: '460px', flexWrap: 'nowrap' } }, vp,
          h('button', { class: 'btn', onclick: async () => { const p = await api('sistema.escolherPasta'); if (p) vp.value = p; } }, 'Escolher'),
          h('button', { class: 'btn pri', onclick: async () => { await set({ vaultPath: vp.value.trim() }); await api('memoria.reindex'); toast('Memória conectada'); render(); } }, 'Salvar'))),
        opt('Pasta das notas do Agentudo', 'Subpasta do vault onde salvo notas, roteiros e referências.', h('div', { style: { width: '220px' } }, pn)),
        opt('Permitir salvar na memória', 'Quando desligado, só leio o vault.', sw(c.memoriaEscrita, (v) => set({ memoriaEscrita: v }))),
        h('p', { class: 'small muted' }, 'Sigo o PROTOCOLO.md do vault: leitura seletiva, nada de senhas/tokens, checkpoints em Codex/Sessoes com agente, projeto, fontes, fatos, decisões, hipóteses e pendências separados.'),
      );
      pn.addEventListener('change', () => set({ pastaNotas: pn.value.trim() || 'Agentudo' }));
    } else if (aba === 'notificacoes') {
      const n = c.notificacoes;
      const ant = select([['10', '10 min antes'], ['15', '15 min antes'], ['30', '30 min antes'], ['60', '1 hora antes']], String(n.antecedenciaMin), { style: { width: '180px' }, onchange: (e) => set({ notificacoes: { antecedenciaMin: Number(e.target.value) } }) });
      const hr = h('input', { type: 'time', value: n.resumoDiario || '', style: { width: '140px' }, onchange: (e) => set({ notificacoes: { resumoDiario: e.target.value } }) });
      corpo.append(
        opt('Notificações', 'Ligar ou desligar todos os avisos.', sw(n.ativas, (v) => set({ notificacoes: { ativas: v } }))),
        opt('Calendário editorial', 'Avisar no dia (e antes do horário) de cada conteúdo.', sw(n.calendarioEditorial, (v) => set({ notificacoes: { calendarioEditorial: v } }))),
        opt('Compromissos da agenda', 'Avisar antes de reuniões do Google/Outlook/Teams.', sw(n.agenda, (v) => set({ notificacoes: { agenda: v } }))),
        opt('Antecedência', 'Quanto tempo antes avisar.', ant),
        opt('Resumo diário', 'Horário do “bom dia” com o que tem para hoje.', hr),
        opt('Testar', 'Mostra uma notificação agora.', h('button', { class: 'btn', onclick: () => api('sistema.notificacaoTeste') }, 'Enviar teste')),
      );
    } else if (aba === 'permissoes') {
      const p = c.permissoes;
      const P = (k, t, d) => opt(t, d, sw(p[k], (v) => set({ permissoes: { [k]: v } })));
      corpo.append(
        h('p', { class: 'small muted' }, 'Mesmo com a permissão ligada, ações externas pedem sua confirmação na hora.'),
        P('editarCalendarioEditorial', 'Editar o calendário editorial', 'O agente pode criar, mover e atualizar conteúdos.'),
        P('criarEventosAgenda', 'Criar eventos na agenda', 'Google Agenda e Outlook (com confirmação).'),
        P('enviarEmails', 'Enviar e-mails', 'Gmail e Outlook (com confirmação).'),
        P('publicarRedes', 'Publicar nas redes', 'Instagram, Facebook, LinkedIn e YouTube (com confirmação).'),
        P('registrarCheckpoints', 'Registrar checkpoints na memória', 'Grava um resumo da sessão na pasta de memória (com confirmação).'),
        P('claudeDesktop', 'Conexão com o Claude Desktop / Claude Code', 'Permite que o Claude consulte o Agentudo via MCP.'),
      );
    } else if (aba === 'voz') {
      corpo.append(chave('elevenlabsKey', 'Chave da ElevenLabs', c.segredos.elevenlabsKey, 'elevenlabs.io › Profile › API Keys. Necessária para clonar sua voz (plano Starter ou superior).'),
        h('p', { class: 'small muted' }, 'Sem ElevenLabs, o Agentudo usa vozes prontas da OpenAI (sem clonagem).'));
    } else {
      corpo.append(
        h('div', { class: 'big' }, icone('memoria', 36)), h('h2', {}, `Agentudo ${c.versao}`),
        h('p', { class: 'muted' }, 'Seu segundo cérebro no desktop. Código aberto em github.com/TomazVC/agentudo.'),
        await painelAtualizacao(),
        h('div', { class: 'row', style: { marginTop: '10px' } }, h('button', { class: 'btn ghost', onclick: () => api('sistema.link', 'https://github.com/TomazVC/agentudo/releases') }, 'Ver versões no GitHub')),
      );
    }
  }
  // Atalho global: abre a caixinha do Agentudo por cima de qualquer janela.
  async function secaoAtalho(plataforma) {
    const box = h('div', { style: { marginTop: '18px' } });
    let gravando = null;
    const desenhar = async (st) => {
      if (!st) st = await api('atalho.config').catch(() => null);
      box.innerHTML = '';
      if (!st) { box.append(h('p', { class: 'small muted' }, 'Atalho global indisponível nesta versão.')); return; }
      const status = !st.ativo ? h('span', { class: 'pill' }, 'desligado') : st.registrado ? h('span', { class: 'pill ok' }, 'funcionando') : h('span', { class: 'pill err' }, 'em uso por outro programa');
      const campo = input(mostrarAcelerador(st.tecla, plataforma), { readOnly: true, style: { width: '220px' }, title: st.tecla });
      const btnGravar = h('button', { class: 'btn sm', onclick: () => iniciarGravacao(campo, btnGravar) }, 'Gravar atalho');
      box.append(
        h('h3', { style: { margin: '0 0 4px' } }, 'Atalho global'),
        opt('Abrir o Agentudo de qualquer lugar', 'Um atalho de teclado abre uma caixinha por cima de qualquer janela para pedir algo, com a tela e arquivos junto.', sw(st.ativo, async (v) => desenhar(await tentar(() => api('atalho.definir', { ativo: v }))))),
        opt(h('span', {}, 'Combinação de teclas ', status), 'Clique em "Gravar atalho" e pressione a combinação (Esc cancela).', h('div', { class: 'row', style: { flexWrap: 'nowrap' } }, campo, btnGravar)),
      );
    };
    const iniciarGravacao = (campo, btn) => {
      if (gravando) return;
      campo.value = 'Pressione as teclas…'; btn.textContent = 'Gravando…'; btn.disabled = true;
      gravando = async (e) => {
        if (!box.isConnected) return parar();
        e.preventDefault(); e.stopPropagation();
        if (e.key === 'Escape') { parar(); return desenhar(); }
        const tecla = eventoParaAcelerador(e, plataforma);
        if (!tecla) return; // só modificadores até agora
        parar();
        const r = await tentar(() => api('atalho.definir', { tecla, ativo: true }), `Atalho definido: ${mostrarAcelerador(tecla, plataforma)}`);
        desenhar(r || undefined);
      };
      const parar = () => { document.removeEventListener('keydown', gravando, true); gravando = null; };
      document.addEventListener('keydown', gravando, true);
    };
    await desenhar();
    return box;
  }
  async function painelAtualizacao() {
    const box = h('div', { class: 'card flat', style: { marginTop: '12px' } });
    const desenhar = (st) => {
      box.innerHTML = '';
      const TXT = {
        dev: 'Atualizações funcionam só no app instalado.',
        parado: 'Ainda não procurei atualizações.',
        procurando: 'Procurando versão nova…',
        atualizado: 'Você está na versão mais recente.',
        disponivel: `A versão ${st.nova} está disponível.`,
        baixando: `Baixando a versão ${st.nova || ''}… ${st.progresso || 0}%`,
        pronta: `A versão ${st.nova} está pronta para instalar.`,
        erro: `Não consegui verificar agora: ${st.erro || 'erro desconhecido'}`,
      };
      box.append(h('div', {},
        h('h3', { style: { margin: '0 0 4px' } }, 'Atualizações'),
        h('p', { class: 'small muted', style: { margin: '0 0 10px' } }, 'O Agentudo procura versões novas sozinho, baixa em segundo plano e instala por cima da atual. Não precisa desinstalar nada; seus dados e conexões continuam.'),
        h('div', { style: { fontWeight: 700 } }, TXT[st.estado] || st.estado),
        st.estado === 'baixando' ? h('div', { class: 'progress', style: { marginTop: '8px' } }, h('div', { style: { width: `${st.progresso || 0}%` } })) : null,
        h('div', { class: 'row', style: { marginTop: '10px' } },
          st.estado === 'pronta' || st.estado === 'disponivel'
            ? h('button', { class: 'btn pri', onclick: () => api('atualizacao.instalar') }, st.estado === 'pronta' ? 'Reiniciar e atualizar' : 'Baixar a versão nova')
            : h('button', { class: 'btn', disabled: ['dev', 'procurando', 'baixando'].includes(st.estado), onclick: async () => desenhar(await api('atualizacao.procurar')) }, 'Procurar agora')),
      ));
    };
    desenhar(await api('atualizacao.estado'));
    const parar = on('atualizacao', (st) => { if (!box.isConnected) return parar(); desenhar(st); });
    return box;
  }
  desenharTabs(); render();
  void field;
}
