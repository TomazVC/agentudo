import { h, icone, api, on, md, toast, select, tentar, modal } from '../lib.js';

const NOMES = {
  buscar_memoria: 'buscando na memória', ler_nota: 'lendo nota', listar_notas: 'listando notas', salvar_nota: 'salvando nota', registrar_checkpoint: 'registrando checkpoint',
  usar_skill: 'carregando skill', listar_calendario: 'lendo calendário', adicionar_ao_calendario: 'adicionando ao calendário', atualizar_item_calendario: 'atualizando calendário', remover_item_calendario: 'removendo item', listar_calendarios_editoriais: 'lendo calendários',
  listar_eventos_agenda: 'lendo agenda', criar_evento_agenda: 'criando evento', listar_emails: 'lendo e-mails', enviar_email: 'enviando e-mail', listar_chats_teams: 'lendo Teams',
  listar_reunioes: 'listando reuniões', ler_reuniao: 'lendo reunião', consultar_granola: 'consultando o Granola', buscar_drive: 'buscando no Drive', desempenho_semana: 'analisando desempenho', listar_referencias: 'lendo referências',
  editar_video: 'editando vídeo', editar_imagem: 'editando imagem', montar_colagem: 'montando colagem',
  ler_documento: 'lendo documento', salvar_documento: 'salvando documento', ver_imagem: 'olhando imagem',
  aplicar_preset_video: 'editando vídeo', aplicar_preset_imagem: 'editando imagem', gerar_voz: 'gerando voz', transcrever: 'transcrevendo', publicar: 'publicando', listar_perfis_publicacao: 'lendo perfis', enviar_notificacao: 'notificando',
};

const MAX_ANEXOS = 30;
const EXT = {
  imagem: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'heic'],
  video: ['mp4', 'mov', 'm4v', 'webm', 'mkv', 'avi'],
  documento: ['docx', 'pdf', 'md', 'txt', 'csv', 'json', 'html'],
};
const tipoDe = (f) => { const e = f.split('.').pop().toLowerCase(); return Object.keys(EXT).find((k) => EXT[k].includes(e)) || 'documento'; };
const nomeDe = (f) => f.split(/[\\/]/).pop();
const urlArquivo = (f) => `file:///${f.replace(/\\/g, '/').replace(/^\/+/, '')}`.replace(/#/g, '%23');

// Rascunho: o que foi escrito e anexado e ainda não foi enviado sobrevive a trocar de tela.
const CHAVE = 'agentudo.chat.rascunho';
const lerRascunho = () => { try { return JSON.parse(localStorage.getItem(CHAVE) || 'null') || {}; } catch { return {}; } };
const salvarRascunho = (r) => { try { localStorage.setItem(CHAVE, JSON.stringify(r)); } catch {} };

export default async function chat(main, { params, ir }) {
  const cfg = await api('config.get');
  const agentes = await api('agentes.listar').catch(() => []);
  const rasc = lerRascunho();
  let conversaId = rasc.conversaId || null;
  let agenteId = params?.agente ?? rasc.agenteId ?? null;
  let anexos = Array.isArray(rasc.anexos) ? rasc.anexos.slice(0, MAX_ANEXOS) : [];
  let enviando = false;
  let pastaSaida = '';
  try { pastaSaida = localStorage.getItem('agentudo.chat.pastaSaida') || ''; } catch {}
  let ladoAberto = true;
  try { ladoAberto = localStorage.getItem('agentudo.chat.lado') !== '0'; } catch {}

  // ---------- estrutura ----------
  const lado = h('div', { class: 'chat-side' });
  const msgsIn = h('div', { class: 'msgs-in' });
  const msgs = h('div', { class: 'msgs' }, msgsIn);
  const ta = h('textarea', { rows: 1, placeholder: 'Escreva sua mensagem…' });
  const enviarBtn = h('button', { class: 'enviar-btn', title: 'Enviar (Enter)', onclick: () => enviar() },
    h('span', { html: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5M6 11l6-6 6 6"/></svg>' }));

  const IAS = [['claude-conta', 'Claude (conta)'], ['chatgpt-conta', 'ChatGPT (conta)'], ['claude', 'Claude (chave)'], ['openai', 'ChatGPT (chave)']];
  const ia = select(IAS, cfg.provider, { class: 'ia-select', title: 'Qual IA responde', onchange: async (e) => { await tentar(() => api('config.set', { provider: e.target.value })); toast(`Respondendo com ${IAS.find(([k]) => k === e.target.value)[1]}`); } });

  const quem = select([['', 'Agentudo'], ...agentes.map((a) => [a.id, `${a.nome} · ${a.cargo}`])], agenteId || '', {
    class: 'quem-select', title: 'Com quem você está falando',
    onchange: (e) => { agenteId = e.target.value || null; conversaId = null; guardar(); vazio(); desenharLado(); },
  });

  const chips = h('div', { class: 'anexos' });
  const chipPasta = h('div', { class: 'chip-pasta' });
  const desenharPasta = () => {
    chipPasta.innerHTML = '';
    chipPasta.style.display = pastaSaida ? 'flex' : 'none';
    if (!pastaSaida) return;
    chipPasta.append(icone('pasta', 14), h('span', { title: pastaSaida }, `Salvar resultados em: ${nomeDe(pastaSaida)}`),
      h('button', { class: 'anexo-x', title: 'Voltar à pasta padrão', onclick: () => definirPasta('') }, '×'));
  };
  const definirPasta = (p) => { pastaSaida = p || ''; try { localStorage.setItem('agentudo.chat.pastaSaida', pastaSaida); } catch {} desenharPasta(); };
  const btnMais = h('button', { class: 'cbtn', title: 'Anexar arquivos e escolher a pasta dos resultados', onclick: (e) => abrirMenuMais(e) }, h('span', { html: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>' }));
  const btnVoz = h('button', { class: 'cbtn', title: 'Falar em vez de digitar', onclick: () => (gravador ? pararGravacao() : gravar()) }, icone('voz', 17));
  const caixa = h('div', { class: 'composer-card' }, chipPasta, chips, ta,
    h('div', { class: 'composer-rodape' }, h('div', { class: 'row', style: { gap: '4px' } }, btnMais, btnVoz), h('div', { class: 'row', style: { gap: '8px' } }, ia, enviarBtn)));

  const toggleLado = h('button', { class: 'cbtn', title: 'Mostrar ou esconder as conversas', onclick: () => { ladoAberto = !ladoAberto; try { localStorage.setItem('agentudo.chat.lado', ladoAberto ? '1' : '0'); } catch {} raiz.classList.toggle('sem-lado', !ladoAberto); } },
    h('span', { html: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="3.5" y="4.5" width="17" height="15" rx="3"/><path d="M9 4.5v15"/></svg>' }));
  const btnGuardar = h('button', { class: 'btn ghost sm', style: { marginLeft: 'auto' }, title: 'Na próxima organização da memória, esta conversa vira nota e atualiza pessoas, projetos e pendências', onclick: async () => {
    if (!conversaId) { toast('Envie uma mensagem primeiro.', 'err'); return; }
    try { await api('memoria.marcarConversa', conversaId); toast('Esta conversa entra na memória na próxima organização.'); } catch (e) { toast(e.message, 'err'); }
  } }, icone('memoria', 15), 'Guardar na memória');
  const topo = h('div', { class: 'chat-topo' }, toggleLado, h('span', { class: 'small muted' }, 'Falando com'), quem, btnGuardar);
  const raiz = h('div', { class: `chat chat2 ${ladoAberto ? '' : 'sem-lado'}` }, lado, h('div', { class: 'chat-main' }, topo, msgs, h('div', { class: 'composer' }, caixa)));
  main.append(raiz);

  const guardar = () => salvarRascunho({ texto: ta.value, anexos, agenteId, conversaId });
  const ajustar = () => { ta.style.height = 'auto'; ta.style.height = Math.min(240, ta.scrollHeight) + 'px'; };
  ta.addEventListener('input', () => { ajustar(); guardar(); });
  ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); enviar(); } });
  // arrastar arquivos para a caixa
  caixa.addEventListener('dragover', (e) => { e.preventDefault(); caixa.classList.add('arrastando'); });
  caixa.addEventListener('dragleave', () => caixa.classList.remove('arrastando'));
  caixa.addEventListener('drop', (e) => {
    e.preventDefault(); caixa.classList.remove('arrastando');
    adicionarAnexos([...e.dataTransfer.files].map((f) => window.agentudo.caminhoDoArquivo(f)).filter(Boolean));
  });

  // ---------- anexos ----------
  function adicionarAnexos(lista) {
    const antes = anexos.length;
    anexos = [...new Set([...anexos, ...lista])];
    if (anexos.length > MAX_ANEXOS) { anexos = anexos.slice(0, MAX_ANEXOS); toast(`Limite de ${MAX_ANEXOS} arquivos por mensagem.`, 'err'); }
    if (anexos.length !== antes) { desenharAnexos(); guardar(); ta.focus(); }
  }
  function desenharAnexos() {
    chips.innerHTML = '';
    for (const f of anexos) {
      const t = tipoDe(f);
      const prev = t === 'imagem' ? h('img', { src: urlArquivo(f), alt: '' }) : h('div', { class: 'anexo-ic' }, icone(t === 'video' ? 'filme' : 'nota', 18));
      chips.append(h('div', { class: 'anexo2', title: f }, prev, h('div', { class: 'anexo-nome' }, nomeDe(f)),
        h('button', { class: 'anexo-x', title: 'Remover', onclick: () => { anexos = anexos.filter((x) => x !== f); desenharAnexos(); guardar(); } }, '×')));
    }
    if (anexos.length) chips.append(h('div', { class: 'small muted', style: { alignSelf: 'center' } }, `${anexos.length}/${MAX_ANEXOS}`));
    chips.style.display = anexos.length ? 'flex' : 'none';
  }
  async function escolherArquivos() {
    const fs = await api('sistema.escolherArquivo', [
      { name: 'Arquivos (documentos, fotos e vídeos)', extensions: [...EXT.documento, ...EXT.imagem, ...EXT.video] },
      { name: 'Documentos', extensions: EXT.documento }, { name: 'Fotos', extensions: EXT.imagem }, { name: 'Vídeos', extensions: EXT.video },
    ], true);
    if (fs?.length) adicionarAnexos(fs);
  }

  function abrirMenuMais(e) {
    document.querySelector('.menu-mais')?.remove();
    const r = e.currentTarget.getBoundingClientRect();
    const menu = h('div', { class: 'menu-mais', style: { left: `${r.left}px`, bottom: `${window.innerHeight - r.top + 8}px` } },
      h('button', { onclick: () => { fechar(); escolherArquivos(); } }, icone('nota', 16), h('span', {}, 'Anexar arquivos'), h('small', {}, 'documentos, fotos e vídeos (até 30)')),
      h('button', { onclick: async () => { fechar(); const p = await api('sistema.escolherPasta'); if (p) { definirPasta(p); toast('Os arquivos editados vão para essa pasta.'); } } }, icone('pasta', 16), h('span', {}, 'Pasta dos resultados'), h('small', {}, pastaSaida ? `agora: ${nomeDe(pastaSaida)}` : 'onde salvar vídeos e imagens editados')),
      h('button', { onclick: () => { fechar(); ir('referencias'); } }, icone('referencias', 16), h('span', {}, 'Estudar uma referência'), h('small', {}, 'assistir e aprender com um vídeo ou canal')),
      h('button', { onclick: async () => {
        fechar();
        const fs = anexos.length ? [...anexos] : await api('sistema.escolherArquivo', [], true);
        if (!fs?.length) return;
        try { await api('entrada.jogar', { arquivos: fs }); toast(`${fs.length} arquivo(s) na caixa de entrada da memória. Nada é alterado no original.`); } catch (e) { toast(e.message, 'err'); }
      } }, icone('memoria', 16), h('span', {}, 'Jogar na memória'), h('small', {}, anexos.length ? `os ${anexos.length} anexos vão para a caixa de entrada` : 'qualquer arquivo vai para a caixa de entrada')));
    const fechar = () => { menu.remove(); document.removeEventListener('mousedown', fora); };
    const fora = (ev) => { if (!menu.contains(ev.target)) fechar(); };
    setTimeout(() => document.addEventListener('mousedown', fora), 0);
    document.body.append(menu);
  }

  // ---------- voz: falar em vez de digitar ----------
  let gravador = null; let pedacos = [];
  async function gravar() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      pedacos = [];
      gravador = new MediaRecorder(stream, { mimeType: MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : 'audio/webm' });
      gravador.ondataavailable = (ev) => { if (ev.data.size) pedacos.push(ev.data); };
      gravador.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(pedacos, { type: gravador.mimeType });
        gravador = null;
        btnVoz.classList.remove('gravando'); btnVoz.classList.add('ocupado'); btnVoz.disabled = true;
        ta.placeholder = 'Transcrevendo…';
        try {
          const r = await api('chat.transcreverVoz', new Uint8Array(await blob.arrayBuffer()), blob.type);
          ta.value = (ta.value ? `${ta.value.trim()} ` : '') + r.texto;
          ajustar(); guardar(); ta.focus();
        } catch (er) { toast(er.message, 'err'); }
        finally { btnVoz.disabled = false; btnVoz.classList.remove('ocupado'); ta.placeholder = 'Escreva sua mensagem…'; }
      };
      gravador.start();
      btnVoz.classList.add('gravando'); btnVoz.title = 'Parar e transformar em texto';
      ta.placeholder = 'Ouvindo… clique no microfone de novo para terminar.';
    } catch (er) { gravador = null; toast(`Não consegui usar o microfone: ${er.message}`, 'err'); }
  }
  function pararGravacao() { try { gravador?.stop(); } catch {} btnVoz.title = 'Falar em vez de digitar'; }

  // ---------- conversas ----------
  async function desenharLado() {
    const lista = await api('chat.lista');
    lado.innerHTML = '';
    lado.append(h('button', { class: 'btn pri', style: { width: '100%', marginBottom: '12px' }, onclick: () => { conversaId = null; guardar(); vazio(); desenharLado(); } }, '+ Nova conversa'));
    const nomeAg = (id) => agentes.find((a) => a.id === id)?.nome;
    for (const c of lista) {
      lado.append(h('div', { class: `nav ${c.id === conversaId ? 'on' : ''}`, style: { justifyContent: 'space-between' }, onclick: () => abrir(c.id) },
        h('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, c.agenteId && nomeAg(c.agenteId) ? `${nomeAg(c.agenteId)}: ${c.titulo}` : c.titulo),
        h('button', { class: 'btn ghost sm', title: 'Apagar', onclick: async (ev) => { ev.stopPropagation(); await api('chat.apagar', c.id); if (c.id === conversaId) { conversaId = null; guardar(); vazio(); } desenharLado(); } }, '×')));
    }
  }

  // Arquivos gerados pela edição: prévia, salvar como, abrir e mostrar na pasta.
  function cartoesArquivos(lista) {
    const box = h('div', { class: 'resultados' });
    for (const f of lista || []) {
      const t = /\.(mp3|wav|m4a|ogg)$/i.test(f) ? 'audio' : tipoDe(f);
      const prev = t === 'imagem' ? h('img', { src: urlArquivo(f), alt: nomeDe(f), onclick: () => api('sistema.abrir', f) })
        : t === 'video' ? h('video', { src: urlArquivo(f), controls: true, preload: 'metadata' })
          : t === 'audio' ? h('audio', { src: urlArquivo(f), controls: true }) : h('div', { class: 'res-ic' }, icone('nota', 22));
      box.append(h('div', { class: `resultado res-${t}` }, prev,
        h('div', { class: 'res-pe' }, h('div', { class: 'res-nome', title: f }, nomeDe(f)),
          h('div', { class: 'row', style: { gap: '4px' } },
            h('button', { class: 'btn sm pri', onclick: async () => { const r = await tentar(() => api('arquivo.salvarComo', f)); if (r) toast(`Salvo em ${r.arquivo}`); } }, 'Baixar'),
            h('button', { class: 'btn sm', onclick: () => api('sistema.abrir', f) }, 'Abrir'),
            h('button', { class: 'btn sm ghost', onclick: () => api('sistema.mostrar', f) }, 'Mostrar na pasta')))));
    }
    return box;
  }

  // Anexos da mensagem do usuário: aparecem em cima do texto e abrem ao clicar.
  function anexosDaMensagem(lista) {
    const box = h('div', { class: 'msg-anexos' });
    for (const f of lista) {
      const t = tipoDe(f);
      const abrirPrevia = () => previa(f, t);
      box.append(h('button', { class: `msg-anexo ma-${t}`, title: `${nomeDe(f)} (clique para ver)`, onclick: abrirPrevia },
        t === 'imagem' ? h('img', { src: urlArquivo(f), alt: '' }) : h('div', { class: 'ma-ic' }, icone(t === 'video' ? 'filme' : 'nota', 18)),
        h('span', {}, nomeDe(f))));
    }
    return box;
  }
  function previa(f, t) {
    if (t === 'documento') { api('sistema.abrir', f); return; }
    modal((fechar) => [
      h('div', { class: 'row between' }, h('h2', { style: { margin: 0, fontSize: '16px' } }, nomeDe(f)), h('div', { class: 'row' },
        h('button', { class: 'btn sm', onclick: () => api('sistema.abrir', f) }, 'Abrir no computador'),
        h('button', { class: 'btn sm ghost', onclick: () => api('sistema.mostrar', f) }, 'Mostrar na pasta'),
        h('button', { class: 'btn sm', onclick: fechar }, 'Fechar'))),
      h('div', { class: 'previa-midia' }, t === 'video' ? h('video', { src: urlArquivo(f), controls: true, autoplay: true }) : h('img', { src: urlArquivo(f), alt: nomeDe(f) })),
    ], { largo: true });
  }

  function bolha(role, conteudo, { anexos: lista = [] } = {}) {
    const bd = h('div', { class: 'bd' }, role === 'assistant' ? md(conteudo) : h('div', { style: { whiteSpace: 'pre-wrap' } }, conteudo));
    const m = h('div', { class: `msg ${role === 'assistant' ? 'ai' : 'user'}` }, lista.length ? h('div', { class: 'msg-coluna' }, anexosDaMensagem(lista), bd) : bd);
    msgsIn.append(m);
    msgs.scrollTop = msgs.scrollHeight;
    return bd;
  }

  // Contexto de uma resposta (pergunta, índice e fontes) lido da conversa salva.
  async function contextoDe(resposta) {
    const c = conversaId ? await api('chat.abrir', conversaId).catch(() => null) : null;
    if (!c) return { indice: undefined, pergunta: '', fontes: [] };
    let indice = -1;
    for (let k = c.mensagens.length - 1; k >= 0; k--) if (c.mensagens[k].role === 'assistant' && c.mensagens[k].content === resposta) { indice = k; break; }
    if (indice < 0) indice = c.mensagens.length - 1;
    const anterior = c.mensagens.slice(0, indice).reverse().find((m) => m.role === 'user');
    return { indice, pergunta: anterior ? (anterior.mostrado || anterior.content) : '', fontes: c.mensagens[indice]?.fontes || [], titulo: c.titulo };
  }

  function acoesResposta(bd, resposta, titulo) {
    bd.append(h('div', { class: 'row msg-acoes' },
      h('button', { class: 'btn ghost sm', onclick: () => { navigator.clipboard.writeText(resposta); toast('Copiado'); } }, 'Copiar'),
      h('button', { class: 'btn ghost sm', title: 'Guarda esta resposta em Respostas/, com as fontes, e ela passa a fazer parte da memória', onclick: async () => {
        try {
          const ctx = await contextoDe(resposta);
          let r;
          try { r = await api('memoria.salvarResposta', { pergunta: ctx.pergunta, resposta, fontes: ctx.fontes, titulo: String(ctx.pergunta || titulo).split('\n')[0].slice(0, 70) }); }
          catch (er) { if (!/desconhecida/.test(er.message)) throw er; r = await api('memoria.salvar', { titulo: String(titulo).slice(0, 70), conteudo: resposta, pasta: 'Respostas', tags: ['resposta'] }); }
          toast(`Salvo em ${r.caminho}`);
        } catch (er) { toast(er.message, 'err'); }
      } }, 'Salvar resposta'),
      h('button', { class: 'btn ghost sm', title: 'Ensine o Agentudo a fazer sempre assim (ou a não fazer mais assim)', onclick: () => ensinar(resposta) }, icone('lampada', 15), 'Ensinar')));
  }

  // Aprender com o uso: transforma uma aprovação ou correção em regra ou skill sua.
  function ensinar(resposta) {
    modal((fechar) => {
      let tipo = 'aprovacao';
      const opcoes = h('div', { class: 'row', style: { gap: '6px' } });
      const desenharOpcoes = () => { opcoes.innerHTML = ''; for (const [v, t] of [['aprovacao', 'Ficou do meu jeito'], ['correcao', 'Eu corrigi / quero diferente']]) opcoes.append(h('button', { class: `btn sm ${tipo === v ? 'pri' : ''}`, onclick: () => { tipo = v; desenharOpcoes(); } }, t)); };
      desenharOpcoes();
      const comentario = h('textarea', { rows: 3, placeholder: 'Opcional: o que deve virar padrão? Ex.: legendas sempre em minúsculas, no máximo 6 palavras por linha.' });
      const proposta = h('div', { class: 'aprender-box' });
      const gerar = h('button', { class: 'btn pri', onclick: async () => {
        gerar.disabled = true; gerar.textContent = 'Pensando…';
        try {
          const ctx = await contextoDe(resposta);
          const p = await api('aprendizado.sugerir', { conversaId, indice: ctx.indice, tipo, comentario: comentario.value });
          mostrarProposta(p);
        } catch (e) { toast(e.message, 'err'); }
        gerar.disabled = false; gerar.textContent = 'Gerar de novo';
      } }, 'Sugerir o que aprender');
      function mostrarProposta(p) {
        proposta.innerHTML = '';
        let modo = p.tipo === 'skill' ? 'skill' : 'regra';
        const texto = h('textarea', { rows: 4 }); texto.value = p.texto || '';
        const escopo = h('input', { type: 'text', value: p.escopo || '' });
        const nome = h('input', { type: 'text', value: p.nome || p.escopo || '' });
        const descricao = h('input', { type: 'text', value: p.descricao || '' });
        const instrucoes = h('textarea', { rows: 10 }); instrucoes.value = p.instrucoes || p.texto || '';
        const corpo = h('div');
        const trocar = h('div', { class: 'row', style: { gap: '6px' } });
        const desenhar = () => {
          trocar.innerHTML = ''; corpo.innerHTML = '';
          for (const [v, t] of [['regra', 'Regra (vale em toda conversa)'], ['skill', 'Skill (método com passos)']]) trocar.append(h('button', { class: `btn sm ${modo === v ? 'pri' : ''}`, onclick: () => { modo = v; desenhar(); } }, t));
          if (modo === 'regra') corpo.append(h('label', { class: 'mesa-campo' }, h('span', {}, 'Regra'), texto), h('label', { class: 'mesa-campo' }, h('span', {}, 'Assunto'), escopo));
          else corpo.append(h('label', { class: 'mesa-campo' }, h('span', {}, 'Nome da skill'), nome), h('label', { class: 'mesa-campo' }, h('span', {}, 'Quando usar'), descricao), h('label', { class: 'mesa-campo' }, h('span', {}, 'Instruções'), instrucoes));
        };
        desenhar();
        proposta.append(h('h3', { style: { margin: '10px 0 0' } }, 'Proposta'), p.porque ? h('p', { class: 'small muted' }, p.porque) : null, trocar, corpo,
          h('div', { class: 'row', style: { justifyContent: 'flex-end', marginTop: '10px' } }, h('button', { class: 'btn pri', onclick: async () => {
            try {
              if (modo === 'regra') await api('aprendizado.salvarRegra', { texto: texto.value, escopo: escopo.value });
              else await api('aprendizado.salvarSkill', { nome: nome.value, descricao: descricao.value, instrucoes: instrucoes.value });
              fechar(); toast(modo === 'regra' ? 'Regra salva. Vale a partir da próxima mensagem.' : 'Skill salva. Aparece em Skills > Seu jeito.');
            } catch (e) { toast(e.message, 'err'); }
          } }, 'Salvar')));
      }
      return [h('h2', {}, 'Ensinar o Agentudo'), h('p', { class: 'muted small' }, 'O Agentudo lê esta parte da conversa e propõe uma regra ou uma skill sua. Você revisa antes de salvar.'), opcoes, comentario,
        h('div', { class: 'row', style: { justifyContent: 'flex-end', marginTop: '8px' } }, h('button', { class: 'btn', onclick: fechar }, 'Fechar'), gerar), proposta];
    }, { largo: true });
  }

  function vazio() {
    msgsIn.innerHTML = '';
    const ag = agentes.find((a) => a.id === agenteId);
    msgsIn.append(h('div', { class: 'chat-vazio' }, h('h1', {}, ag ? `Como posso te ajudar? — ${ag.nome}` : 'Como posso te ajudar?')));
  }

  // ---------- resposta em andamento (continua mesmo saindo da tela) ----------
  let pendente = null; // { id, bd, ferramentas }
  function mostrarPendente(id, ferramentasJa = []) {
    const bd = bolha('assistant', '');
    const ferramentas = h('div');
    for (const f of ferramentasJa) ferramentas.append(h('span', { class: 'tool' }, `${NOMES[f.nome] || f.nome}${f.erro ? ' (falhou)' : ''}`));
    bd.innerHTML = ''; bd.append(ferramentas, h('div', { class: 'typing' }, h('i'), h('i'), h('i')));
    pendente = { id, bd, ferramentas };
    enviando = true; enviarBtn.disabled = true;
  }
  const offEvento = on('chat-evento', (ev) => {
    if (!pendente || ev.id !== pendente.id) return;
    if (ev.tipo === 'ferramenta') pendente.ferramentas.append(h('span', { class: 'tool' }, ev.nome === 'equipe' ? `${ev.entrada?.agente || 'Equipe'}: ${ev.entrada?.etapa || 'trabalhando'}` : (NOMES[ev.nome] || ev.nome)));
    if (ev.tipo === 'ferramenta-ok' && ev.erro) pendente.ferramentas.lastChild?.append(' (falhou)');
    msgs.scrollTop = msgs.scrollHeight;
  });
  const offConcluido = on('chat-concluido', (ev) => {
    if (!pendente || ev.id !== pendente.id) { desenharLado(); return; }
    const { bd, ferramentas } = pendente;
    pendente = null; enviando = false; enviarBtn.disabled = false;
    bd.innerHTML = '';
    if (ev.erro) { bd.append(h('div', { class: 'card flat', style: { borderColor: 'var(--err)' } }, h('strong', {}, 'Não consegui responder. '), ev.erro)); return; }
    if (origemAtual === 'equipe') { abrir(ev.id); return; } // a equipe grava várias mensagens: redesenha a conversa inteira
    if (ferramentas.childNodes.length) bd.append(ferramentas);
    bd.append(md(ev.resposta));
    if (ev.arquivos?.length) bd.append(cartoesArquivos(ev.arquivos));
    acoesResposta(bd, ev.resposta, 'Conversa');
    msgs.scrollTop = msgs.scrollHeight;
    desenharLado(); ta.focus();
  });

  let origemAtual = null;
  async function abrir(id) {
    const c = await api('chat.abrir', id);
    if (!c) return;
    conversaId = id;
    agenteId = c.agenteId || null; quem.value = agenteId || '';
    guardar();
    msgsIn.innerHTML = '';
    pendente = null; enviando = false; enviarBtn.disabled = false;
    for (const m of c.mensagens) {
      if (m.role === 'user') bolha('user', m.mostrado ?? m.content.replace(/\n\nArquivos anexados[\s\S]*$/, ''), { anexos: m.anexos || [] });
      else {
        const bd = bolha('assistant', m.content);
        const ag = m.autor && agentes.find((a) => a.id === m.autor);
        if (ag) bd.prepend(h('div', { class: 'msg-autor' }, h('span', { class: 'agente-ini' }, ag.nome.slice(0, 1)), `${ag.nome} · ${ag.cargo}`));
        if (m.arquivos?.length) bd.append(cartoesArquivos(m.arquivos));
        if (!m.erro) acoesResposta(bd, m.content, c.titulo);
      }
    }
    origemAtual = c.origem || null;
    const st = await api('chat.estado', id).catch(() => ({}));
    if (st.emAndamento || c.emAndamento) mostrarPendente(id, st.ferramentas || []);
    desenharLado();
  }

  async function enviar() {
    let texto = ta.value.trim();
    if ((!texto && !anexos.length) || enviando) return;
    const mostrado = texto || '(arquivos anexados)';
    const anexosMsg = [...anexos];
    if (anexosMsg.length) {
      const grupo = (t) => anexosMsg.filter((f) => tipoDe(f) === t);
      const partes = [];
      if (grupo('documento').length) partes.push(`Documentos (leia com ler_documento; para editar, salve uma versão nova com salvar_documento e diga onde ficou):\n${grupo('documento').map((f) => `- ${f}`).join('\n')}`);
      if (grupo('imagem').length) partes.push(`Fotos/imagens (olhe com ver_imagem; edite com editar_imagem ou montar_colagem):\n${grupo('imagem').map((f) => `- ${f}`).join('\n')}`);
      if (grupo('video').length) partes.push(`Vídeos (edite com editar_video; legendas e transcrição funcionam sem chave):\n${grupo('video').map((f) => `- ${f}`).join('\n')}`);
      texto = `${texto || 'Veja os arquivos anexados e me diga o que você vê.'}\n\nArquivos anexados (${anexosMsg.length}):\n${partes.join('\n\n')}`;
    }
    if (!conversaId) conversaId = crypto.randomUUID(); // id definido antes: a conversa existe mesmo se você sair da tela
    if (msgsIn.querySelector('.chat-vazio')) msgsIn.innerHTML = '';
    ta.value = ''; ajustar(); anexos = []; desenharAnexos();
    salvarRascunho({ texto: '', anexos: [], agenteId, conversaId });
    bolha('user', mostrado, { anexos: anexosMsg });
    mostrarPendente(conversaId);
    // não espera aqui: o resultado chega pelo evento chat-concluido (inclusive se a tela for trocada)
    api('chat.enviar', conversaId, texto, { agenteId, pastaSaida, anexos: anexosMsg, mostrado, titulo: mostrado }).catch(() => {});
    setTimeout(desenharLado, 400);
  }

  // ---------- início ----------
  if (params?.conversa) { await abrir(params.conversa).catch(() => { conversaId = null; vazio(); }); }
  else if (params?.agente !== undefined || params?.texto) { conversaId = null; vazio(); } // pedido vindo de outra tela abre conversa nova
  else if (conversaId) await abrir(conversaId).catch(() => { conversaId = null; vazio(); });
  else vazio();
  await desenharLado();
  ta.value = rasc.texto || '';
  desenharAnexos();
  desenharPasta();
  if (params?.texto) { ta.value = params.texto; enviar(); }
  else if (params?.rascunho) { ta.value = params.rascunho; guardar(); }
  ajustar(); ta.focus();

  // ao sair da tela, guarda o rascunho e para a gravação
  return () => { guardar(); pararGravacao(); offEvento(); offConcluido(); document.querySelector('.menu-mais')?.remove(); };
}
