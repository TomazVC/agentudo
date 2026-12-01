import { h, api, on, md, toast, fmtData } from '../lib.js';

const NOMES = {
  buscar_memoria: '🧠 buscando na memória', ler_nota: '📄 lendo nota', listar_notas: '🗂️ listando notas', salvar_nota: '💾 salvando nota', registrar_checkpoint: '📌 registrando checkpoint',
  usar_skill: '✨ carregando skill', listar_calendario: '📅 lendo calendário', adicionar_ao_calendario: '📅 adicionando ao calendário', atualizar_item_calendario: '📅 atualizando calendário', remover_item_calendario: '📅 removendo item',
  listar_eventos_agenda: '🗓️ lendo agenda', criar_evento_agenda: '🗓️ criando evento', listar_emails: '✉️ lendo e-mails', enviar_email: '✉️ enviando e-mail', listar_chats_teams: '💼 lendo Teams',
  listar_reunioes: '🎧 listando reuniões', ler_reuniao: '🎧 lendo reunião', buscar_drive: '📁 buscando no Drive', desempenho_semana: '📈 analisando desempenho', listar_referencias: '🔍 lendo referências',
  aplicar_preset_video: '🎬 editando vídeo', aplicar_preset_imagem: '🖼️ editando imagem', gerar_voz: '🎙️ gerando voz', transcrever: '📝 transcrevendo', publicar: '🚀 publicando', enviar_notificacao: '🔔 notificando',
};

const SUGESTOES = [
  'O que eu decidi recentemente sobre o THE Governance?',
  'Monte meu calendário editorial da próxima semana',
  'Quais conteúdos mais performaram esta semana e por quê?',
  'Escreva um roteiro de Reels com gancho forte sobre produtividade',
  'Resuma minhas reuniões recentes e liste pendências',
  'Humanize este texto: ',
];

export default async function chat(main, { params }) {
  let conversaId = null;
  let enviando = false;
  const lado = h('div', { class: 'chat-side' });
  const msgsIn = h('div', { class: 'msgs-in' });
  const msgs = h('div', { class: 'msgs' }, msgsIn);
  const ta = h('textarea', { rows: 1, placeholder: 'Escreva para o Agentudo…  (Enter envia · Shift+Enter quebra linha)' });
  const btn = h('button', { class: 'btn pri', onclick: () => enviar() }, 'Enviar');
  main.append(h('div', { class: 'chat' }, lado, h('div', { class: 'chat-main' }, msgs, h('div', { class: 'composer' }, h('div', { class: 'composer-in' }, ta, btn)))));

  ta.addEventListener('input', () => { ta.style.height = 'auto'; ta.style.height = Math.min(220, ta.scrollHeight) + 'px'; });
  ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); enviar(); } });

  async function desenharLado() {
    const lista = await api('chat.lista');
    lado.innerHTML = '';
    lado.append(h('button', { class: 'btn pri', style: { width: '100%', marginBottom: '12px' }, onclick: () => { conversaId = null; vazio(); desenharLado(); } }, '＋ Nova conversa'));
    for (const c of lista) {
      lado.append(h('div', { class: `nav ${c.id === conversaId ? 'on' : ''}`, style: { justifyContent: 'space-between' }, onclick: () => abrir(c.id) },
        h('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, c.titulo),
        h('button', { class: 'btn ghost sm', title: 'Apagar', onclick: async (e) => { e.stopPropagation(); await api('chat.apagar', c.id); if (c.id === conversaId) { conversaId = null; vazio(); } desenharLado(); } }, '×')));
    }
  }

  function bolha(role, conteudo) {
    const bd = h('div', { class: 'bd' }, role === 'assistant' ? md(conteudo) : h('div', { style: { whiteSpace: 'pre-wrap' } }, conteudo));
    const m = h('div', { class: `msg ${role === 'assistant' ? 'ai' : 'user'}` }, h('div', { class: 'av' }, role === 'assistant' ? '🧠' : '🙂'), bd);
    msgsIn.append(m);
    msgs.scrollTop = msgs.scrollHeight;
    return bd;
  }

  function vazio() {
    msgsIn.innerHTML = '';
    msgsIn.append(h('div', { class: 'empty', style: { paddingTop: '12vh' } },
      h('div', { class: 'big' }, '🧠'), h('h1', {}, 'Como posso ajudar?'),
      h('p', { class: 'muted' }, 'Consulto sua memória, agenda, calendário editorial, métricas e skills para responder.'),
      h('div', { class: 'sugs' }, SUGESTOES.map((s) => h('button', { class: 'sug', onclick: () => { ta.value = s; ta.focus(); if (!s.endsWith(': ')) enviar(); } }, s)))));
  }

  async function abrir(id) {
    const c = await api('chat.abrir', id);
    if (!c) return;
    conversaId = id;
    msgsIn.innerHTML = '';
    for (const m of c.mensagens) bolha(m.role, m.content);
    desenharLado();
  }

  async function enviar() {
    const texto = ta.value.trim();
    if (!texto || enviando) return;
    enviando = true; btn.disabled = true;
    if (!conversaId && msgsIn.querySelector('.empty')) msgsIn.innerHTML = '';
    ta.value = ''; ta.style.height = 'auto';
    bolha('user', texto);
    const bd = bolha('assistant', '');
    const ferramentas = h('div');
    bd.innerHTML = ''; bd.append(ferramentas, h('div', { class: 'typing' }, h('i'), h('i'), h('i')));
    const off = on('chat-evento', (ev) => {
      if (ev.tipo === 'ferramenta') ferramentas.append(h('span', { class: 'tool' }, NOMES[ev.nome] || ev.nome));
      if (ev.tipo === 'ferramenta-ok' && ev.erro) ferramentas.lastChild?.append(' ⚠️');
      msgs.scrollTop = msgs.scrollHeight;
    });
    try {
      const r = await api('chat.enviar', conversaId, texto);
      conversaId = r.id;
      bd.innerHTML = '';
      if (ferramentas.childNodes.length) bd.append(ferramentas);
      bd.append(md(r.resposta));
      bd.append(h('div', { class: 'row', style: { marginTop: '6px' } },
        h('button', { class: 'btn ghost sm', onclick: () => { navigator.clipboard.writeText(r.resposta); toast('Copiado'); } }, '📋 Copiar'),
        h('button', { class: 'btn ghost sm', onclick: async () => { try { const n = await api('memoria.salvar', { titulo: texto.slice(0, 70), conteudo: r.resposta, pasta: 'Notas', tags: ['conversa'] }); toast(`Salvo em ${n.caminho}`); } catch (e) { toast(e.message, 'err'); } } }, '💾 Salvar na memória')));
      desenharLado();
    } catch (e) {
      bd.innerHTML = '';
      bd.append(h('div', { class: 'card flat', style: { borderColor: 'var(--err)' } }, h('strong', {}, 'Não consegui responder. '), e.message));
    } finally {
      off(); enviando = false; btn.disabled = false; msgs.scrollTop = msgs.scrollHeight; ta.focus();
    }
  }

  vazio();
  await desenharLado();
  if (params?.texto) { ta.value = params.texto; enviar(); }
  else if (params?.rascunho) { ta.value = params.rascunho; ta.focus(); }
  void fmtData;
}
