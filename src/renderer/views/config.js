import { h, api, pageHead, sw, opt, field, input, select, tentar, toast } from '../lib.js';
import { aplicarTema } from '../app.js';

export default async function config(el, { params }) {
  let aba = params?.aba || 'geral';
  const tabs = h('div', { class: 'tabs' });
  const corpo = h('div', { class: 'card' });
  el.append(pageHead('Configurações', 'Tudo simples: cada opção explica o que faz.'), h('div', { style: { marginBottom: '14px' } }, tabs), corpo);
  const ABAS = [['geral', 'Geral'], ['ia', 'Inteligência'], ['memoria', 'Memória'], ['notificacoes', 'Notificações'], ['permissoes', 'Permissões'], ['voz', 'Voz'], ['sobre', 'Sobre']];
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
    } else if (aba === 'ia') {
      const prov = select([['claude', 'Claude (Anthropic)'], ['openai', 'ChatGPT (OpenAI)']], c.provider, { style: { width: '220px' }, onchange: (e) => set({ provider: e.target.value }) });
      const mc = input(c.modeloClaude); mc.addEventListener('change', () => set({ modeloClaude: mc.value.trim() }));
      const mo = input(c.modeloOpenai); mo.addEventListener('change', () => set({ modeloOpenai: mo.value.trim() }));
      corpo.append(
        opt('Cérebro preferido', 'Qual IA conversa com você. Se só um estiver conectado, uso ele.', prov),
        chave('anthropicKey', 'Chave do Claude', c.segredos.anthropicKey, 'console.anthropic.com › API Keys'),
        opt('Modelo do Claude', 'Ex.: claude-sonnet-5-5 (rápido) ou claude-opus-5-5 (mais capaz).', h('div', { style: { width: '260px' } }, mc)),
        chave('openaiKey', 'Chave do ChatGPT (OpenAI)', c.segredos.openaiKey, 'platform.openai.com › API keys — também usada para transcrição (Whisper).'),
        opt('Modelo do ChatGPT', 'Ex.: gpt-5 ou gpt-5-mini.', h('div', { style: { width: '260px' } }, mo)),
        opt('Testar conexão', 'Envia uma mensagem curta para conferir.', h('button', { class: 'btn', onclick: async () => { const r = await tentar(() => api('ia.testar')); if (r) toast(`Funcionando com ${r.provedor === 'claude' ? 'Claude' : 'ChatGPT'} ✓`); } }, 'Testar')),
      );
    } else if (aba === 'memoria') {
      const st = await api('memoria.stats');
      const vp = input(c.vaultPath);
      const pn = input(c.pastaNotas);
      corpo.append(
        opt('Vault THE-Memory', st.disponivel ? `Conectado · ${st.notas} notas indexadas` : 'Pasta não encontrada', h('div', { class: 'row', style: { width: '460px', flexWrap: 'nowrap' } }, vp,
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
        P('registrarCheckpoints', 'Registrar checkpoints na THE-Memory', 'Grava em Codex/Sessoes conforme o protocolo (com confirmação).'),
        P('claudeDesktop', 'Conexão com o Claude Desktop / Claude Code', 'Permite que o Claude consulte o Agentudo via MCP.'),
      );
    } else if (aba === 'voz') {
      corpo.append(chave('elevenlabsKey', 'Chave da ElevenLabs', c.segredos.elevenlabsKey, 'elevenlabs.io › Profile › API Keys. Necessária para clonar sua voz (plano Starter ou superior).'),
        h('p', { class: 'small muted' }, 'Sem ElevenLabs, o Agentudo usa vozes prontas da OpenAI (sem clonagem).'));
    } else {
      corpo.append(
        h('div', { style: { fontSize: '40px' } }, '🧠'), h('h2', {}, `Agentudo ${c.versao}`),
        h('p', { class: 'muted' }, 'Seu segundo cérebro no desktop. Código aberto em github.com/TomazVC/agentudo.'),
        h('div', { class: 'row' }, h('button', { class: 'btn pri', onclick: async () => { const r = await tentar(() => api('sistema.atualizar')); if (r) toast(r.mensagem); } }, 'Procurar atualizações'),
          h('button', { class: 'btn', onclick: () => api('sistema.link', 'https://github.com/TomazVC/agentudo/releases') }, 'Ver versões no GitHub')),
      );
    }
  }
  desenharTabs(); render();
  void field;
}
