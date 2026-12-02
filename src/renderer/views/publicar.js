import { h, api, pageHead, tentar, toast, input, select, field, modal, confirmar, sw, empty, fmtData } from '../lib.js';

// Rascunho fica guardado enquanto o app estiver aberto (trocar de tela não apaga).
const REDES = { instagram: 'Instagram', linkedin: 'LinkedIn', youtube: 'YouTube' };
const estado = {
  aba: 'instagram',
  sel: { instagram: new Set(), linkedin: new Set(), youtube: new Set() },
  perfis: { instagram: [], linkedin: [], youtube: [] },
  instagram: { tipo: 'imagem', midias: [{ url: '', tipo: 'imagem', alt: '' }], legenda: '', primeiroComentario: '', marcacoes: '', colaboradores: '', localId: '', capaUrl: '', capaSeg: '', compartilharNoFeed: true, audioNome: '', agendarPara: '', avancado: false },
  linkedin: { tipo: 'texto', texto: '', visibilidade: 'PUBLIC', arquivos: [], titulo: '', miniatura: '', artigo: { url: '', titulo: '', descricao: '', miniatura: '' }, enquete: { pergunta: '', opcoes: ['', ''], duracao: 'THREE_DAYS' }, agendarPara: '', avancado: false },
  youtube: { arquivo: '', titulo: '', descricao: '', tags: '', privacidade: 'private', categoria: '22', shorts: false, paraCriancas: false, notificarInscritos: true, conteudoSintetico: false, miniatura: '', playlists: {}, listas: {}, agendarPara: '', avancado: false },
};

const ehVideo = (s) => /\.(mp4|mov|m4v|webm)(\?|#|$)/i.test(String(s || ''));
const nomeArq = (c) => String(c || '').split(/[\\/]/).pop();
const hashtags = (t) => (String(t || '').match(/(^|\s)#[\p{L}\p{N}_]+/gu) || []).length;
const agoraLocal = () => { const d = new Date(Date.now() + 2 * 60_000); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };

function ligar(obj, k, attrs = {}, aoMudar) {
  return input(obj[k], { ...attrs, oninput: (e) => { obj[k] = e.target.value; if (aoMudar) aoMudar(); } });
}
function area(obj, k, rows, placeholder, aoMudar) {
  const t = h('textarea', { rows, placeholder, oninput: (e) => { obj[k] = e.target.value; if (aoMudar) aoMudar(); } });
  t.value = obj[k] || '';
  return t;
}
function contador(texto) { return h('div', { class: 'pub-contador' }, texto); }
function marcarContador(el, txt, excedeu) { el.textContent = txt; el.classList.toggle('err', excedeu); }
async function escolher(filtros, multi = false) { return api('sistema.escolherArquivo', filtros, multi); }
function linhaSw(titulo, desc, valor, onchange) {
  return h('div', { class: 'pub-sw' }, h('div', {}, h('div', { class: 't' }, titulo), desc ? h('div', { class: 'small muted' }, desc) : null), sw(valor, onchange));
}

export default async function publicar(el, { ir }) {
  const cfg = await api('config.get');
  const tabs = h('div', { class: 'tabs' });
  const corpo = h('div', { class: 'stack' });

  el.append(
    pageHead('Publicar', 'Publique ou agende em um ou mais perfis. Sempre pedimos confirmação antes de postar.',
      h('button', { class: 'btn', onclick: () => ir('chat', { rascunho: `Use as skills copywriter e humanizer e escreva a legenda para um post${REDES[estado.aba] ? ` de ${REDES[estado.aba]}` : ''} sobre ` }) }, 'Escrever legenda com IA')),
    !cfg.permissoes.publicarRedes ? h('div', { class: 'card flat', style: { marginBottom: '16px', borderColor: 'var(--warn)' } }, h('strong', {}, 'Publicação desligada. '), h('span', { class: 'muted' }, 'Ative em Configurações > Permissões > “Publicar nas redes”.'), ' ', h('button', { class: 'btn sm', onclick: () => ir('config', { aba: 'permissoes' }) }, 'Abrir permissões')) : null,
    h('div', { style: { marginBottom: '14px' } }, tabs),
    corpo);

  const desenharTabs = () => {
    tabs.innerHTML = '';
    for (const [k, l] of [['instagram', 'Instagram'], ['linkedin', 'LinkedIn'], ['youtube', 'YouTube'], ['agendados', 'Agendados']]) {
      tabs.append(h('button', { class: `tab ${estado.aba === k ? 'on' : ''}`, onclick: () => { estado.aba = k; desenharTabs(); render(); } }, l));
    }
  };

  async function render() {
    corpo.innerHTML = '';
    if (estado.aba === 'agendados') { const box = h('div', { class: 'card' }); corpo.append(box); await abaAgendados(box); return; }
    const rede = estado.aba;
    const perfisBox = h('div', { class: 'card' });
    const formBox = h('div', { class: 'card stack' });
    corpo.append(perfisBox, formBox);
    await desenharPerfis(rede, perfisBox, () => { if (rede === 'youtube') desenharForm(rede, formBox); });
    desenharForm(rede, formBox);
  }

  // ---------- perfis ----------
  async function desenharPerfis(rede, box, aoMudarSelecao) {
    const redesenhar = () => desenharPerfis(rede, box, aoMudarSelecao);
    const lista = (await tentar(() => api('publicacao.perfis', rede))) || [];
    estado.perfis[rede] = lista;
    const sel = estado.sel[rede];
    for (const id of [...sel]) if (!lista.some((p) => p.id === id)) sel.delete(id);
    if (lista.length === 1 && !sel.size) sel.add(lista[0].id);
    box.innerHTML = '';
    box.append(h('div', { class: 'row between', style: { marginBottom: '8px' } },
      h('h3', { style: { margin: 0 } }, 'Publicar em'),
      h('button', { class: 'btn sm', onclick: () => formPerfil(rede, null, redesenhar) }, 'Adicionar perfil')));
    if (!lista.length) {
      box.append(h('p', { class: 'small muted', style: { margin: 0 } }, `Nenhum perfil do ${REDES[rede]} ainda. Adicione um (ex.: “${REDES[rede]} pessoal”, “${REDES[rede]} da empresa”).`));
      return;
    }
    if (lista.length > 1) box.append(h('p', { class: 'small muted', style: { margin: '0 0 6px' } }, 'Marque um ou mais perfis. O mesmo post vai para cada um.'));
    for (const p of lista) {
      const detalhe = rede === 'instagram' ? (p.usuario ? `@${p.usuario}` : `ID ${p.igUserId}`)
        : rede === 'linkedin' ? `${p.usuario ? `${p.usuario} · ` : ''}${p.autorUrn.includes(':organization:') ? 'Página de empresa' : 'Perfil pessoal'}`
          : (p.canalTitulo ? `Canal: ${p.canalTitulo}` : 'Canal não conectado');
      const marcado = h('input', { type: 'checkbox', checked: sel.has(p.id), onchange: (e) => { if (e.target.checked) sel.add(p.id); else sel.delete(p.id); if (aoMudarSelecao) aoMudarSelecao(); } });
      const acoes = [];
      if (rede === 'youtube') acoes.push(h('button', { class: `btn sm ${p.conectado ? '' : 'pri'}`, onclick: () => conectarYoutube(p.id, redesenhar) }, p.conectado ? 'Trocar conta' : 'Entrar com Google'));
      if (p.conectado) acoes.push(h('button', { class: 'btn sm ghost', onclick: async () => { const r = await tentar(() => api('publicacao.testarPerfil', p.id)); if (r) { toast(r.descricao, r.ok ? 'ok' : 'err'); redesenhar(); } } }, 'Testar'));
      acoes.push(h('button', { class: 'btn sm ghost', onclick: () => formPerfil(rede, p, redesenhar) }, 'Editar'));
      acoes.push(h('button', { class: 'btn sm ghost danger', onclick: async () => { if (!(await confirmar(`Remover o perfil “${p.nome}”? O token salvo dele também será apagado.`))) return; if (await tentar(() => api('publicacao.removerPerfil', p.id), 'Perfil removido')) redesenhar(); } }, 'Remover'));
      box.append(h('div', { class: 'pub-perfil' },
        h('label', { class: 'pub-perfil-nome' }, marcado, h('span', {}, h('b', {}, p.nome), h('span', { class: 'small muted' }, ` · ${detalhe}`))),
        h('span', { class: `pill ${p.conectado ? 'ok' : 'warn'}` }, p.conectado ? 'Pronto' : (rede === 'youtube' ? 'Falta entrar' : 'Sem token')),
        h('div', { class: 'row', style: { gap: '4px' } }, ...acoes)));
    }
  }

  async function conectarYoutube(id, depois) {
    toast('Abrindo o navegador: entre com a conta do canal e escolha o canal.');
    const r = await tentar(() => api('publicacao.conectarYoutube', id));
    if (r) { toast(`Conectado: ${r.canalTitulo || r.nome}`); depois(); }
  }

  function formPerfil(rede, p, depois) {
    modal((fechar) => {
      const nome = input(p?.nome || '', { placeholder: `${REDES[rede]} da marca` });
      const campos = [field('Nome do perfil', nome, 'só para você reconhecer')];
      let ig = null, urn = null, tok = null;
      if (rede !== 'youtube') tok = h('input', { type: 'password', placeholder: p?.conectado ? 'já salvo (deixe vazio para manter)' : (rede === 'instagram' ? 'token de longa duração da Meta' : 'access token do LinkedIn') });
      if (rede === 'instagram') {
        ig = input(p?.igUserId || '', { placeholder: '17841400000000000' });
        campos.push(field('ID da conta profissional do Instagram', ig), field('Token de acesso', tok));
      } else if (rede === 'linkedin') {
        urn = input(p?.autorUrn || '', { placeholder: 'urn:li:organization:123456 ou urn:li:person:AbC123' });
        campos.push(field('Autor (URN)', urn, 'página de empresa ou perfil pessoal'), field('Token de acesso', tok));
      } else {
        campos.push(h('p', { class: 'small muted', style: { margin: 0 } }, 'Usa as credenciais do Google de Conexões > Google. Depois de salvar, entre com a conta dona do canal (contas de marca: escolha o canal na tela do Google).'));
      }
      const passos = {
        instagram: ['A conta do Instagram precisa ser profissional e ligada a uma Página do Facebook.', 'Em developers.facebook.com, use um app do tipo Empresa com a Instagram Graph API.', 'No Explorador da Graph API gere um token com instagram_basic, instagram_content_publish, instagram_manage_comments, pages_show_list e business_management; troque por um token de longa duração.', 'O ID da conta aparece em GET me/accounts?fields=instagram_business_account.'],
        linkedin: ['Em linkedin.com/developers, use um app com “Share on LinkedIn” (perfil pessoal) e “Community Management API” (páginas).', 'Gere o token com w_member_social e/ou w_organization_social (e openid, profile para o teste).', 'Perfil pessoal: urn:li:person:<id> (o “sub” de /v2/userinfo). Página: urn:li:organization:<número da página>.', 'Cada perfil pode usar um token diferente.'],
        youtube: ['Em Conexões > Google, salve o Client ID e o Client secret.', 'No Google Cloud, ative a YouTube Data API v3 e adicione as contas como usuários de teste.', 'Crie um perfil para cada canal e clique em “Entrar com Google” nele.'],
      }[rede];
      const salvar = async (conectar) => {
        const r = await tentar(() => api('publicacao.salvarPerfil', { id: p?.id, rede, nome: nome.value.trim(), igUserId: ig?.value.trim(), autorUrn: urn?.value.trim(), token: tok?.value.trim() }), 'Perfil salvo');
        if (!r) return;
        fechar();
        if (!p) estado.sel[rede].add(r.id);
        if (conectar) await conectarYoutube(r.id, depois); else depois();
      };
      return [
        h('h2', {}, p ? `Editar perfil do ${REDES[rede]}` : `Novo perfil do ${REDES[rede]}`),
        h('div', { class: 'stack' }, ...campos),
        h('details', { style: { marginTop: '10px' } }, h('summary', { class: 'small' }, 'Como conseguir esses dados'), h('ol', { class: 'steps' }, passos.map((x) => h('li', {}, x)))),
        h('div', { class: 'row', style: { justifyContent: 'flex-end', marginTop: '14px' } },
          h('button', { class: 'btn', onclick: fechar }, 'Cancelar'),
          rede === 'youtube' && !p?.conectado ? h('button', { class: 'btn', onclick: () => salvar(false) }, 'Só salvar') : null,
          h('button', { class: 'btn pri', onclick: () => salvar(rede === 'youtube' && !p?.conectado) }, rede === 'youtube' && !p?.conectado ? 'Salvar e entrar com Google' : 'Salvar')),
      ];
    });
  }

  // ---------- formulários ----------
  function desenharForm(rede, box) {
    box.innerHTML = '';
    const redesenhar = () => desenharForm(rede, box);
    if (rede === 'instagram') formInstagram(box, redesenhar);
    else if (rede === 'linkedin') formLinkedin(box, redesenhar);
    else formYoutube(box, redesenhar);
  }

  function rodape(rede, s, montar) {
    const go = h('button', { class: 'btn pri' });
    const atualizar = () => { go.textContent = s.agendarPara ? 'Agendar' : 'Publicar agora'; };
    const quando = h('input', { type: 'datetime-local', value: s.agendarPara, min: agoraLocal(), oninput: (e) => { s.agendarPara = e.target.value; atualizar(); } });
    const limparData = h('button', { class: 'btn sm ghost', onclick: () => { s.agendarPara = ''; quando.value = ''; atualizar(); } }, 'Limpar');
    atualizar();
    go.onclick = async () => {
      let dados;
      try { dados = { ...montar(), rede, perfis: [...estado.sel[rede]] }; } catch (e) { return toast(e.message, 'err'); }
      if (!dados.perfis.length) return toast('Marque pelo menos um perfil.', 'err');
      if (s.agendarPara) dados.agendarPara = new Date(s.agendarPara).toISOString();
      go.disabled = true; go.textContent = s.agendarPara && rede !== 'youtube' ? 'Agendando…' : 'Enviando…';
      const r = await tentar(() => api('publicacao.publicar', dados));
      go.disabled = false; atualizar();
      mostrarResultado(r);
    };
    return h('div', { class: 'pub-rodape' },
      h('div', { class: 'row' }, h('span', { class: 'small', style: { fontWeight: 700 } }, 'Agendar para'), quando, limparData),
      h('p', { class: 'small muted', style: { margin: '6px 0 10px' } }, rede === 'youtube'
        ? 'Com data marcada, o vídeo sobe agora como privado e o próprio YouTube publica no horário.'
        : 'Vazio = publica agora. Agendado: o Agentudo publica no horário se estiver aberto (pode ficar na bandeja).'),
      h('div', { class: 'row' }, go));
  }

  function mostrarResultado(r) {
    if (!r) return;
    if (r.erro) return toast(r.erro, 'err');
    if (r.agendado) { toast(r.mensagem || 'Agendado'); return; }
    const res = r.resultados || [];
    if (r.ok) toast(res.length > 1 ? `Publicado em ${res.length} perfis` : 'Publicado');
    if (!r.ok || res.some((x) => x.avisos?.length) || res.some((x) => x.link)) {
      modal((f) => [
        h('h2', {}, r.ok ? 'Publicado' : r.status === 'parcial' ? 'Publicado em parte' : 'Não publicado'),
        h('div', { class: 'stack' }, res.map((x) => h('div', { class: 'pub-res' },
          h('div', { class: 'row between' }, h('b', {}, x.nome), h('span', { class: `pill ${x.ok ? 'ok' : 'err'}` }, x.ok ? 'Enviado' : 'Erro')),
          x.erro ? h('div', { class: 'small', style: { color: 'var(--err)' } }, x.erro) : null,
          ...(x.avisos || []).map((a) => h('div', { class: 'small muted' }, a)),
          x.link ? h('button', { class: 'btn sm', onclick: () => api('sistema.link', x.link) }, 'Abrir post') : null))),
        h('div', { class: 'row', style: { justifyContent: 'flex-end', marginTop: '14px' } }, h('button', { class: 'btn pri', onclick: f }, 'Fechar')),
      ]);
    }
  }

  // Instagram
  function formInstagram(box, redesenhar) {
    const s = estado.instagram;
    const ajustar = () => {
      if (s.tipo === 'carrossel') { while (s.midias.length < 2) s.midias.push({ url: '', tipo: 'imagem', alt: '' }); s.midias = s.midias.slice(0, 10); }
      else { s.midias = s.midias.slice(0, 1); if (!s.midias.length) s.midias.push({ url: '', tipo: 'imagem', alt: '' }); }
      if (s.tipo === 'reels') s.midias[0].tipo = 'video';
      if (s.tipo === 'imagem') s.midias[0].tipo = 'imagem';
    };
    ajustar();
    box.append(field('Formato', select([['imagem', 'Imagem no feed'], ['carrossel', 'Carrossel (2 a 10)'], ['reels', 'Reels'], ['story', 'Story']], s.tipo, { onchange: (e) => { s.tipo = e.target.value; ajustar(); redesenhar(); } })));

    const midias = h('div', { class: 'stack' });
    s.midias.forEach((m, i) => {
      const escolheTipo = s.tipo === 'carrossel' || s.tipo === 'story';
      const url = input(m.url, { placeholder: s.tipo === 'reels' || m.tipo === 'video' ? 'https://... link público do vídeo (MP4)' : 'https://... link público da imagem (JPG)', style: { flex: 1, minWidth: '220px' }, oninput: (e) => { m.url = e.target.value.trim(); }, onchange: () => { if (escolheTipo && ehVideo(m.url) !== (m.tipo === 'video')) { m.tipo = ehVideo(m.url) ? 'video' : 'imagem'; redesenhar(); } } });
      const item = h('div', { class: 'pub-midia' },
        h('div', { class: 'row' },
          s.tipo === 'carrossel' ? h('span', { class: 'small muted', style: { width: '18px' } }, `${i + 1}.`) : null,
          url,
          escolheTipo ? select([['imagem', 'Imagem'], ['video', 'Vídeo']], m.tipo, { onchange: (e) => { m.tipo = e.target.value; redesenhar(); } }) : null,
          h('button', { class: 'btn sm', onclick: async () => { const f = await escolher([{ name: 'Mídia', extensions: ['jpg', 'jpeg', 'mp4', 'mov'] }]); if (f) { m.arquivo = f; if (escolheTipo) m.tipo = ehVideo(f) ? 'video' : 'imagem'; redesenhar(); } } }, 'Arquivo do computador'),
          s.tipo === 'carrossel' && s.midias.length > 2 ? h('button', { class: 'btn sm ghost danger', onclick: () => { s.midias.splice(i, 1); redesenhar(); } }, 'Tirar') : null),
        m.tipo === 'imagem' && s.tipo !== 'story' ? input(m.alt || '', { placeholder: 'Texto alternativo (descreve a imagem para quem usa leitor de tela)', oninput: (e) => { m.alt = e.target.value; } }) : null,
        m.arquivo ? h('div', { class: 'pub-aviso small' },
          h('span', {}, `Arquivo local: ${nomeArq(m.arquivo)}. O Instagram só aceita link público: envie este arquivo para um lugar público (site, CDN, Drive com link público) e cole o link acima.`), ' ',
          h('button', { class: 'btn sm ghost', onclick: () => api('sistema.mostrar', m.arquivo) }, 'Mostrar na pasta'),
          h('button', { class: 'btn sm ghost', onclick: () => { delete m.arquivo; redesenhar(); } }, 'Esquecer')) : null);
      midias.append(item);
    });
    box.append(field(s.tipo === 'carrossel' ? `Itens do carrossel (${s.midias.length}/10)` : 'Mídia', midias, 'o Instagram baixa a mídia por um link público'));
    if (s.tipo === 'carrossel' && s.midias.length < 10) box.append(h('div', {}, h('button', { class: 'btn sm', onclick: () => { s.midias.push({ url: '', tipo: 'imagem', alt: '' }); redesenhar(); } }, 'Adicionar item')));

    if (s.tipo === 'story') {
      box.append(h('p', { class: 'small muted', style: { margin: 0 } }, 'Stories não têm legenda nem comentários pela API. Imagem JPG ou vídeo vertical (até 60 s).'));
    } else {
      const cont = contador('');
      const atualizarCont = () => { const n = s.legenda.length, k = hashtags(s.legenda); marcarContador(cont, `${n} / 2200 caracteres · ${k} / 30 hashtags`, n > 2200 || k > 30); };
      box.append(field('Legenda', h('div', { class: 'stack', style: { gap: '4px' } }, area(s, 'legenda', 7, 'Legenda do post', atualizarCont), cont)));
      atualizarCont();
      box.append(field('Primeiro comentário', ligar(s, 'primeiroComentario', { placeholder: 'Opcional: postado logo depois (ex.: hashtags ou link)' })));
      const avancado = [
        field('Marcar pessoas', area(s, 'marcacoes', 2, s.tipo === 'reels' ? 'um @usuario por linha' : 'um por linha: @usuario x y (x e y de 0 a 1; padrão 0.5 0.5)'), s.tipo === 'carrossel' ? 'vale para a primeira imagem' : null),
        field('Colaboradores', ligar(s, 'colaboradores', { placeholder: '@conta1, @conta2 (até 3)' }), 'recebem convite para ser coautores'),
        field('ID do local', ligar(s, 'localId', { placeholder: 'ID de uma Página com endereço (opcional)' })),
      ];
      if (s.tipo === 'reels') {
        avancado.push(
          field('Capa (link da imagem)', ligar(s, 'capaUrl', { placeholder: 'https://... JPG (opcional)' })),
          field('Ou momento do vídeo para a capa', ligar(s, 'capaSeg', { type: 'number', min: 0, step: 0.1, placeholder: 'segundos, ex.: 2.5' }), 'usado se não houver link de capa'),
          field('Nome do áudio', ligar(s, 'audioNome', { placeholder: 'Opcional: renomeia o áudio original' })),
          linhaSw('Mostrar também no feed', 'Desligado: o Reels aparece só na aba Reels.', s.compartilharNoFeed, (v) => { s.compartilharNoFeed = v; }));
      }
      box.append(h('details', { open: s.avancado, ontoggle: (e) => { s.avancado = e.target.open; } }, h('summary', { class: 'small' }, 'Opções avançadas'), h('div', { class: 'stack', style: { marginTop: '10px' } }, ...avancado)));
    }

    box.append(rodape('instagram', s, () => ({
      tipo: s.tipo,
      midias: s.midias.map((m) => ({ url: m.url, tipo: m.tipo, alt: m.alt, arquivo: m.arquivo })),
      legenda: s.tipo === 'story' ? '' : s.legenda,
      primeiroComentario: s.tipo === 'story' ? '' : s.primeiroComentario,
      marcacoes: s.tipo === 'story' ? '' : s.marcacoes,
      colaboradores: s.tipo === 'story' ? '' : s.colaboradores,
      localId: s.tipo === 'story' ? '' : s.localId,
      ...(s.tipo === 'reels' ? { capaUrl: s.capaUrl.trim(), thumbOffset: s.capaSeg === '' ? undefined : Math.round(Number(s.capaSeg) * 1000), audioNome: s.audioNome.trim(), compartilharNoFeed: s.compartilharNoFeed } : {}),
    })));
  }

  // LinkedIn
  function formLinkedin(box, redesenhar) {
    const s = estado.linkedin;
    box.append(field('Formato', select([['texto', 'Só texto'], ['imagem', 'Imagem'], ['imagens', 'Várias imagens (2 a 20)'], ['video', 'Vídeo'], ['documento', 'Documento / carrossel em PDF'], ['artigo', 'Link (artigo)'], ['enquete', 'Enquete']], s.tipo, {
      onchange: (e) => {
        const novo = e.target.value;
        const imgs = ['imagem', 'imagens'];
        if (!(imgs.includes(novo) && imgs.includes(s.tipo))) s.arquivos = [];
        if (novo === 'imagem') s.arquivos = s.arquivos.slice(0, 1);
        s.tipo = novo; redesenhar();
      },
    })));

    const cont = contador('');
    const atualizarCont = () => marcarContador(cont, `${s.texto.length} / 3000 caracteres`, s.texto.length > 3000);
    box.append(field('Texto do post', h('div', { class: 'stack', style: { gap: '4px' } }, area(s, 'texto', 7, 'O que você quer dizer?', atualizarCont), cont)));
    atualizarCont();

    if (s.tipo === 'imagem' || s.tipo === 'imagens') {
      const multi = s.tipo === 'imagens';
      const listaImgs = h('div', { class: 'stack' }, s.arquivos.map((a, i) => h('div', { class: 'pub-midia' },
        h('div', { class: 'row between' }, h('b', { class: 'small' }, nomeArq(a.caminho)), h('button', { class: 'btn sm ghost danger', onclick: () => { s.arquivos.splice(i, 1); redesenhar(); } }, 'Tirar')),
        input(a.alt || '', { placeholder: 'Texto alternativo (descreve a imagem)', oninput: (e) => { a.alt = e.target.value; } }))));
      box.append(field(multi ? `Imagens (${s.arquivos.length}/20)` : 'Imagem', h('div', { class: 'stack' }, listaImgs,
        h('div', {}, h('button', { class: 'btn sm', onclick: async () => {
          const f = await escolher([{ name: 'Imagem', extensions: ['jpg', 'jpeg', 'png', 'gif'] }], multi);
          if (!f) return;
          const novos = [].concat(f).map((caminho) => ({ caminho, alt: '' }));
          s.arquivos = multi ? [...s.arquivos, ...novos].slice(0, 20) : novos.slice(0, 1);
          redesenhar();
        } }, multi ? 'Adicionar imagens' : (s.arquivos.length ? 'Trocar imagem' : 'Escolher imagem'))))));
    }
    if (s.tipo === 'video' || s.tipo === 'documento') {
      const doc = s.tipo === 'documento';
      box.append(field(doc ? 'Documento' : 'Vídeo', h('div', { class: 'row' },
        h('button', { class: 'btn sm', onclick: async () => { const f = await escolher(doc ? [{ name: 'Documento', extensions: ['pdf', 'ppt', 'pptx', 'doc', 'docx'] }] : [{ name: 'Vídeo', extensions: ['mp4'] }]); if (f) { s.arquivos = [{ caminho: f }]; redesenhar(); } } }, s.arquivos.length ? 'Trocar arquivo' : 'Escolher arquivo'),
        s.arquivos[0] ? h('span', { class: 'small' }, nomeArq(s.arquivos[0].caminho)) : h('span', { class: 'small muted' }, doc ? 'PDF, PPT, PPTX, DOC ou DOCX (até 100 MB, 300 páginas)' : 'MP4, de 3 s a 30 min')),
      ), field(doc ? 'Título do documento' : 'Título do vídeo', ligar(s, 'titulo', { placeholder: doc ? 'Aparece no topo do carrossel' : 'Opcional' }), doc ? 'obrigatório' : null));
      if (!doc) {
        box.append(h('details', { open: s.avancado, ontoggle: (e) => { s.avancado = e.target.open; } }, h('summary', { class: 'small' }, 'Opções avançadas'),
          h('div', { class: 'row', style: { marginTop: '10px' } },
            h('button', { class: 'btn sm', onclick: async () => { const f = await escolher([{ name: 'Imagem', extensions: ['jpg', 'jpeg', 'png'] }]); if (f) { s.miniatura = f; redesenhar(); } } }, 'Escolher miniatura'),
            s.miniatura ? h('span', { class: 'small' }, nomeArq(s.miniatura)) : h('span', { class: 'small muted' }, 'Opcional'),
            s.miniatura ? h('button', { class: 'btn sm ghost', onclick: () => { s.miniatura = ''; redesenhar(); } }, 'Tirar') : null)));
      }
    }
    if (s.tipo === 'artigo') {
      const a = s.artigo;
      box.append(
        field('Link', ligar(a, 'url', { placeholder: 'https://...' })),
        field('Título', ligar(a, 'titulo', { placeholder: 'Título do link' })),
        field('Descrição', ligar(a, 'descricao', { placeholder: 'Opcional' })),
        field('Miniatura', h('div', { class: 'row' },
          h('button', { class: 'btn sm', onclick: async () => { const f = await escolher([{ name: 'Imagem', extensions: ['jpg', 'jpeg', 'png'] }]); if (f) { a.miniatura = f; redesenhar(); } } }, 'Escolher imagem'),
          a.miniatura ? h('span', { class: 'small' }, nomeArq(a.miniatura)) : h('span', { class: 'small muted' }, 'Opcional'),
          a.miniatura ? h('button', { class: 'btn sm ghost', onclick: () => { a.miniatura = ''; redesenhar(); } }, 'Tirar') : null)));
    }
    if (s.tipo === 'enquete') {
      const e = s.enquete;
      const contP = contador('');
      const atualizarP = () => marcarContador(contP, `${e.pergunta.length} / 140`, e.pergunta.length > 140);
      box.append(field('Pergunta', h('div', { class: 'stack', style: { gap: '4px' } }, ligar(e, 'pergunta', { placeholder: 'Qual é a sua pergunta?' }, atualizarP), contP)));
      atualizarP();
      const opcoes = h('div', { class: 'stack' }, e.opcoes.map((o, i) => h('div', { class: 'row' },
        input(o, { placeholder: `Opção ${i + 1} (até 30 caracteres)`, maxlength: 30, style: { flex: 1 }, oninput: (ev) => { e.opcoes[i] = ev.target.value; } }),
        e.opcoes.length > 2 ? h('button', { class: 'btn sm ghost danger', onclick: () => { e.opcoes.splice(i, 1); redesenhar(); } }, 'Tirar') : null)));
      box.append(field('Opções (2 a 4)', h('div', { class: 'stack' }, opcoes, e.opcoes.length < 4 ? h('div', {}, h('button', { class: 'btn sm', onclick: () => { e.opcoes.push(''); redesenhar(); } }, 'Adicionar opção')) : null)));
      box.append(field('Duração', select([['ONE_DAY', '1 dia'], ['THREE_DAYS', '3 dias'], ['SEVEN_DAYS', '1 semana'], ['FOURTEEN_DAYS', '2 semanas']], e.duracao, { onchange: (ev) => { e.duracao = ev.target.value; } })));
    }
    box.append(field('Quem pode ver', select([['PUBLIC', 'Qualquer pessoa'], ['CONNECTIONS', 'Só conexões (apenas perfis pessoais)']], s.visibilidade, { onchange: (e) => { s.visibilidade = e.target.value; } })));

    box.append(rodape('linkedin', s, () => {
      const base = { tipo: s.tipo, texto: s.texto, visibilidade: s.visibilidade };
      if (['imagem', 'imagens', 'video', 'documento'].includes(s.tipo)) base.arquivos = s.arquivos;
      if (s.tipo === 'video' || s.tipo === 'documento') base.titulo = s.titulo.trim();
      if (s.tipo === 'video' && s.miniatura) base.miniatura = s.miniatura;
      if (s.tipo === 'artigo') base.artigo = { ...s.artigo };
      if (s.tipo === 'enquete') base.enquete = { pergunta: s.enquete.pergunta.trim(), opcoes: s.enquete.opcoes.map((o) => o.trim()).filter(Boolean), duracao: s.enquete.duracao };
      return base;
    }));
  }

  // YouTube
  function formYoutube(box, redesenhar) {
    const s = estado.youtube;
    box.append(field('Vídeo', h('div', { class: 'row' },
      h('button', { class: 'btn sm', onclick: async () => { const f = await escolher([{ name: 'Vídeo', extensions: ['mp4', 'mov', 'm4v', 'webm', 'avi', 'mkv'] }]); if (f) { s.arquivo = f; if (!s.titulo) s.titulo = nomeArq(f).replace(/\.[^.]+$/, ''); redesenhar(); } } }, s.arquivo ? 'Trocar vídeo' : 'Escolher vídeo'),
      s.arquivo ? h('span', { class: 'small' }, nomeArq(s.arquivo)) : h('span', { class: 'small muted' }, 'Nenhum vídeo escolhido'))));

    const contT = contador(''), contD = contador('');
    const atualizarT = () => marcarContador(contT, `${s.titulo.length} / 100`, s.titulo.length > 100);
    const atualizarD = () => marcarContador(contD, `${s.descricao.length} / 5000`, new TextEncoder().encode(s.descricao).length > 5000);
    box.append(field('Título', h('div', { class: 'stack', style: { gap: '4px' } }, ligar(s, 'titulo', { placeholder: 'Título do vídeo' }, atualizarT), contT)));
    box.append(field('Descrição', h('div', { class: 'stack', style: { gap: '4px' } }, area(s, 'descricao', 6, 'Descrição, links, capítulos…', atualizarD), contD)));
    atualizarT(); atualizarD();
    box.append(field('Tags', ligar(s, 'tags', { placeholder: 'separadas por vírgula' })));
    box.append(h('div', { class: 'pub-duas' },
      field('Visibilidade', select([['public', 'Público'], ['unlisted', 'Não listado'], ['private', 'Privado']], s.privacidade, { onchange: (e) => { s.privacidade = e.target.value; } }), 'com data marcada, sobe privado'),
      field('Categoria', select([['22', 'Pessoas e blogs'], ['27', 'Educação'], ['28', 'Ciência e tecnologia'], ['26', 'Guias e estilo'], ['24', 'Entretenimento'], ['25', 'Notícias e política'], ['23', 'Comédia'], ['10', 'Música'], ['1', 'Filmes e animação'], ['17', 'Esportes'], ['19', 'Viagens e eventos'], ['20', 'Jogos'], ['15', 'Animais'], ['2', 'Autos e veículos'], ['29', 'Sem fins lucrativos e ativismo']], s.categoria, { onchange: (e) => { s.categoria = e.target.value; } }))));
    box.append(linhaSw('É um Shorts', 'Vídeo vertical de até 3 minutos. Colocamos #Shorts na descrição.', s.shorts, (v) => { s.shorts = v; }));

    const sel = [...estado.sel.youtube].map((id) => estado.perfis.youtube.find((p) => p.id === id)).filter(Boolean);
    const playlists = h('div', { class: 'stack' });
    if (!sel.length) playlists.append(h('span', { class: 'small muted' }, 'Marque um canal acima para escolher a playlist.'));
    for (const p of sel) {
      const listas = s.listas[p.id];
      playlists.append(h('div', { class: 'row' },
        h('span', { class: 'small', style: { minWidth: '120px' } }, p.nome),
        listas ? select([['', 'Nenhuma playlist'], ...listas.map((l) => [l.id, l.titulo])], s.playlists[p.id] || '', { onchange: (e) => { s.playlists[p.id] = e.target.value; } })
          : h('button', { class: 'btn sm', disabled: !p.conectado, onclick: async () => { const l = await tentar(() => api('publicacao.playlists', p.id)); if (l) { s.listas[p.id] = l; if (!l.length) toast('Este canal não tem playlists.'); redesenhar(); } } }, 'Carregar playlists')));
    }
    box.append(h('details', { open: s.avancado, ontoggle: (e) => { s.avancado = e.target.open; } }, h('summary', { class: 'small' }, 'Mais opções'),
      h('div', { class: 'stack', style: { marginTop: '10px' } },
        field('Público', select([['nao', 'Não é conteúdo para crianças'], ['sim', 'É conteúdo para crianças']], s.paraCriancas ? 'sim' : 'nao', { onchange: (e) => { s.paraCriancas = e.target.value === 'sim'; } }), 'declaração exigida pelo YouTube'),
        linhaSw('Notificar inscritos', 'Avisar os inscritos quando o vídeo for publicado.', s.notificarInscritos, (v) => { s.notificarInscritos = v; }),
        linhaSw('Conteúdo alterado ou sintético', 'Marque se o vídeo tem cenas realistas geradas ou alteradas por IA.', s.conteudoSintetico, (v) => { s.conteudoSintetico = v; }),
        field('Miniatura personalizada', h('div', { class: 'row' },
          h('button', { class: 'btn sm', onclick: async () => { const f = await escolher([{ name: 'Imagem', extensions: ['jpg', 'jpeg', 'png'] }]); if (f) { s.miniatura = f; redesenhar(); } } }, 'Escolher imagem'),
          s.miniatura ? h('span', { class: 'small' }, nomeArq(s.miniatura)) : h('span', { class: 'small muted' }, 'JPG ou PNG, 1280x720, até 2 MB (canal verificado)'),
          s.miniatura ? h('button', { class: 'btn sm ghost', onclick: () => { s.miniatura = ''; redesenhar(); } }, 'Tirar') : null)),
        field('Playlist', playlists))));

    box.append(rodape('youtube', s, () => {
      if (!s.arquivo) throw new Error('Escolha o vídeo.');
      return { arquivo: s.arquivo, titulo: s.titulo.trim(), descricao: s.descricao, tags: s.tags, privacidade: s.privacidade, categoria: s.categoria, shorts: s.shorts, paraCriancas: s.paraCriancas, notificarInscritos: s.notificarInscritos, conteudoSintetico: s.conteudoSintetico, miniatura: s.miniatura || undefined, playlists: Object.fromEntries(Object.entries(s.playlists).filter(([id, v]) => v && estado.sel.youtube.has(id))) };
    }));
  }

  // ---------- agendados e enviados ----------
  async function abaAgendados(box) {
    const desenhar = () => { box.innerHTML = ''; abaAgendados(box); };
    const l = (await tentar(() => api('publicacao.agendados'))) || [];
    box.append(h('div', { class: 'row between', style: { marginBottom: '8px' } }, h('h3', { style: { margin: 0 } }, 'Agendados e enviados'), h('button', { class: 'btn sm', onclick: desenhar }, 'Atualizar')));
    if (!l.length) { box.append(empty('calendario', 'Nada agendado ou enviado ainda.')); return; }
    const ST = { agendado: ['', 'Agendado'], publicando: ['warn', 'Publicando'], enviado: ['ok', 'Enviado'], parcial: ['warn', 'Em parte'], erro: ['err', 'Erro'], cancelado: ['', 'Cancelado'] };
    for (const it of l) {
      const [cls, rot] = ST[it.status] || ['', it.status];
      const detalhes = (it.resultados || []).length || it.erro;
      box.append(h('div', { class: 'pub-item' },
        h('div', { class: 'row between' },
          h('div', { style: { minWidth: 0, flex: 1 } },
            h('div', {}, h('b', {}, `${REDES[it.rede] || it.rede} · ${it.tipo || ''}`), h('span', { class: 'small muted' }, ` · ${(it.perfisNomes || []).join(', ')}`)),
            it.trecho ? h('div', { class: 'small muted pub-trecho' }, it.trecho) : null),
          h('div', { class: 'row', style: { gap: '6px' } },
            h('span', { class: 'small muted' }, fmtData(it.quando, { dateStyle: 'short', timeStyle: 'short' })),
            h('span', { class: `pill ${cls}` }, rot),
            it.status === 'agendado' ? h('button', { class: 'btn sm', onclick: async () => { if (!(await confirmar('Cancelar esta publicação agendada?'))) return; if (await tentar(() => api('publicacao.cancelarAgendado', it.id), 'Agendamento cancelado')) desenhar(); } }, 'Cancelar') : null,
            !['agendado', 'publicando'].includes(it.status) ? h('button', { class: 'btn sm ghost', onclick: async () => { if (await tentar(() => api('publicacao.removerRegistro', it.id))) desenhar(); } }, 'Remover') : null)),
        detalhes ? h('details', { style: { marginTop: '6px' } }, h('summary', { class: 'small' }, 'Detalhes'),
          h('div', { class: 'stack', style: { marginTop: '6px', gap: '6px' } },
            it.erro ? h('div', { class: 'small', style: { color: 'var(--err)' } }, it.erro) : null,
            ...(it.resultados || []).map((x) => h('div', { class: 'row small' },
              h('b', {}, x.nome), h('span', { class: x.ok ? 'muted' : '' , style: x.ok ? null : { color: 'var(--err)' } }, x.ok ? 'enviado' : x.erro),
              ...(x.avisos || []).map((a) => h('span', { class: 'muted' }, a)),
              x.link ? h('button', { class: 'btn sm ghost', onclick: () => api('sistema.link', x.link) }, 'Abrir post') : null)))) : null));
    }
  }

  desenharTabs();
  await render();
}
