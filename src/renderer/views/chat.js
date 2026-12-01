import { h, icone, api, on, md, toast, fmtData, select, tentar } from '../lib.js';

const NOMES = {
  buscar_memoria: 'buscando na memória', ler_nota: 'lendo nota', listar_notas: 'listando notas', salvar_nota: 'salvando nota', registrar_checkpoint: 'registrando checkpoint',
  usar_skill: 'carregando skill', listar_calendario: 'lendo calendário', adicionar_ao_calendario: 'adicionando ao calendário', atualizar_item_calendario: 'atualizando calendário', remover_item_calendario: 'removendo item',
  listar_eventos_agenda: 'lendo agenda', criar_evento_agenda: 'criando evento', listar_emails: 'lendo e-mails', enviar_email: 'enviando e-mail', listar_chats_teams: 'lendo Teams',
  listar_reunioes: 'listando reuniões', ler_reuniao: 'lendo reunião', buscar_drive: 'buscando no Drive', desempenho_semana: 'analisando desempenho', listar_referencias: 'lendo referências',
  ler_documento: 'lendo documento', salvar_documento: 'salvando documento', consultar_granola: 'consultando o Granola',
  aplicar_preset_video: 'editando vídeo', aplicar_preset_imagem: 'editando imagem', gerar_voz: 'gerando voz', transcrever: 'transcrevendo', publicar: 'publicando', enviar_notificacao: 'notificando',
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

  // Qual IA responde (muda a mesma opção de Configurações > Inteligência).
  const cfg = await api('config.get');
  const IAS = [['claude-conta', 'Claude (conta)'], ['chatgpt-conta', 'ChatGPT (conta)'], ['claude', 'Claude (chave de API)'], ['openai', 'ChatGPT (chave de API)']];
  const ia = select(IAS, cfg.provider, { class: 'ia-select', title: 'Qual IA responde', onchange: async (e) => { await tentar(() => api('config.set', { provider: e.target.value })); toast(`Agora quem responde é: ${IAS.find(([k]) => k === e.target.value)[1]}`); } });

  // Documentos anexados (o agente lê com ler_documento e salva versões novas com salvar_documento).
  let anexos = [];
  const chips = h('div', { class: 'anexos' });
  const desenharAnexos = () => {
    chips.innerHTML = '';
    for (const f of anexos) chips.append(h('span', { class: 'anexo' }, icone('nota', 14), f.split(/[\\/]/).pop(), h('button', { class: 'btn ghost sm', title: 'Remover', onclick: () => { anexos = anexos.filter((x) => x !== f); desenharAnexos(); } }, '×')));
    chips.style.display = anexos.length ? 'flex' : 'none';
  };
  const btnAnexar = h('button', { class: 'btn ghost sm', title: 'Anexar documentos para o agente ler ou editar (Word, PDF, Markdown, texto, CSV)', onclick: async () => {
    const fs = await api('sistema.escolherArquivo', [{ name: 'Documentos', extensions: ['docx', 'pdf', 'md', 'txt', 'csv', 'json', 'html'] }], true);
    if (fs?.length) { anexos = [...new Set([...anexos, ...fs])]; desenharAnexos(); ta.focus(); }
  } }, icone('nota', 15), ' Anexar documento');

  // Mensagem de voz: grava no microfone, transcreve e coloca o texto na caixa para você revisar e enviar.
  let gravador = null; let pedacos = [];
  const btnVoz = h('button', { class: 'btn ghost sm', title: 'Gravar mensagem de voz', onclick: () => (gravador ? pararGravacao() : gravar()) }, icone('voz', 15), ' Gravar voz');
  async function gravar() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      pedacos = [];
      gravador = new MediaRecorder(stream, { mimeType: MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : 'audio/webm' });
      gravador.ondataavailable = (e) => { if (e.data.size) pedacos.push(e.data); };
      gravador.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(pedacos, { type: gravador.mimeType });
        gravador = null;
        btnVoz.classList.remove('gravando'); btnVoz.lastChild.textContent = ' Transcrevendo…'; btnVoz.disabled = true;
        try {
          const r = await api('chat.transcreverVoz', new Uint8Array(await blob.arrayBuffer()), blob.type);
          ta.value = (ta.value ? `${ta.value.trim()} ` : '') + r.texto;
          ta.dispatchEvent(new Event('input')); ta.focus();
          toast('Áudio transcrito: revise e aperte Enter para enviar.');
        } catch (e) { toast(e.message, 'err'); }
        finally { btnVoz.disabled = false; btnVoz.lastChild.textContent = ' Gravar voz'; }
      };
      gravador.start();
      btnVoz.classList.add('gravando'); btnVoz.lastChild.textContent = ' Parar e transcrever';
    } catch (e) { gravador = null; toast(`Não consegui usar o microfone: ${e.message}`, 'err'); }
  }
  function pararGravacao() { try { gravador?.stop(); } catch {} }

  const barra = h('div', { class: 'composer-barra' }, h('span', { class: 'small muted' }, 'IA:'), ia, btnAnexar, btnVoz);
  main.append(h('div', { class: 'chat' }, lado, h('div', { class: 'chat-main' }, msgs, h('div', { class: 'composer' }, h('div', { class: 'composer-box' }, barra, chips, h('div', { class: 'composer-in' }, ta, btn))))));
  desenharAnexos();

  ta.addEventListener('input', () => { ta.style.height = 'auto'; ta.style.height = Math.min(220, ta.scrollHeight) + 'px'; });
  ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); enviar(); } });

  async function desenharLado() {
    const lista = await api('chat.lista');
    lado.innerHTML = '';
    lado.append(h('button', { class: 'btn pri', style: { width: '100%', marginBottom: '12px' }, onclick: () => { conversaId = null; vazio(); desenharLado(); } }, '+ Nova conversa'));
    for (const c of lista) {
      lado.append(h('div', { class: `nav ${c.id === conversaId ? 'on' : ''}`, style: { justifyContent: 'space-between' }, onclick: () => abrir(c.id) },
        h('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, c.titulo),
        h('button', { class: 'btn ghost sm', title: 'Apagar', onclick: async (e) => { e.stopPropagation(); await api('chat.apagar', c.id); if (c.id === conversaId) { conversaId = null; vazio(); } desenharLado(); } }, '×')));
    }
  }

  function bolha(role, conteudo) {
    const bd = h('div', { class: 'bd' }, role === 'assistant' ? md(conteudo) : h('div', { style: { whiteSpace: 'pre-wrap' } }, conteudo));
    const m = h('div', { class: `msg ${role === 'assistant' ? 'ai' : 'user'}` }, h('div', { class: 'av' }, role === 'assistant' ? icone('memoria') : icone('pessoa')), bd);
    msgsIn.append(m);
    msgs.scrollTop = msgs.scrollHeight;
    return bd;
  }

  function vazio() {
    msgsIn.innerHTML = '';
    msgsIn.append(h('div', { class: 'empty', style: { paddingTop: '12vh' } },
      h('div', { class: 'big' }, icone('memoria', 36)), h('h1', {}, 'Como posso ajudar?'),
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
    let texto = ta.value.trim();
    if ((!texto && !anexos.length) || enviando) return;
    if (anexos.length) {
      texto = `${texto || 'Leia os documentos anexados e me diga o que você vê.'}\n\nDocumentos anexados (leia com ler_documento; se eu pedir edição, salve a nova versão com salvar_documento e me diga onde ficou):\n${anexos.map((f) => `- ${f}`).join('\n')}`;
      anexos = []; desenharAnexos();
    }
    enviando = true; btn.disabled = true;
    if (!conversaId && msgsIn.querySelector('.empty')) msgsIn.innerHTML = '';
    ta.value = ''; ta.style.height = 'auto';
    bolha('user', texto);
    const bd = bolha('assistant', '');
    const ferramentas = h('div');
    bd.innerHTML = ''; bd.append(ferramentas, h('div', { class: 'typing' }, h('i'), h('i'), h('i')));
    const off = on('chat-evento', (ev) => {
      if (ev.tipo === 'ferramenta') ferramentas.append(h('span', { class: 'tool' }, NOMES[ev.nome] || ev.nome));
      if (ev.tipo === 'ferramenta-ok' && ev.erro) ferramentas.lastChild?.append(' (falhou)');
      msgs.scrollTop = msgs.scrollHeight;
    });
    try {
      const r = await api('chat.enviar', conversaId, texto);
      conversaId = r.id;
      bd.innerHTML = '';
      if (ferramentas.childNodes.length) bd.append(ferramentas);
      bd.append(md(r.resposta));
      bd.append(h('div', { class: 'row', style: { marginTop: '6px' } },
        h('button', { class: 'btn ghost sm', onclick: () => { navigator.clipboard.writeText(r.resposta); toast('Copiado'); } }, 'Copiar'),
        h('button', { class: 'btn ghost sm', onclick: async () => { try { const n = await api('memoria.salvar', { titulo: texto.slice(0, 70), conteudo: r.resposta, pasta: 'Notas', tags: ['conversa'] }); toast(`Salvo em ${n.caminho}`); } catch (e) { toast(e.message, 'err'); } } }, 'Salvar na memória')));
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

