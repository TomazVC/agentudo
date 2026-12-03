// Caixinha do atalho global: pedir algo ao Agentudo por cima de qualquer janela.
import { h, icone, api, on, md, toast } from './lib.js';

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
const MARGEM = 12; // espaço em volta do cartão (sombra) — igual ao padding do body em rapido.css
const PLACEHOLDER = 'Peça algo ao Agentudo…';
const MANTER_MS = 3 * 60 * 1000; // ao reabrir, a última resposta continua na caixa por alguns minutos

const EXT_IMAGEM = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'heic'];
const EXT_VIDEO = ['mp4', 'mov', 'm4v', 'webm', 'mkv', 'avi'];
const tipoDe = (f) => { const e = f.split('.').pop().toLowerCase(); return EXT_IMAGEM.includes(e) ? 'imagem' : EXT_VIDEO.includes(e) ? 'video' : 'documento'; };
const nomeDe = (f) => f.split(/[\\/]/).pop();
const urlArquivo = (f) => `file:///${f.replace(/\\/g, '/').replace(/^\/+/, '')}`.replace(/#/g, '%23');
const svg = (corpo, t = 18, w = 2) => h('span', { class: 'icone', html: `<svg width="${t}" height="${t}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${corpo}</svg>` });
const SVG_CLIPE = '<path d="M20 11.5 12.2 19.3a5 5 0 0 1-7.1-7.1l8.1-8.1a3.3 3.3 0 0 1 4.7 4.7l-8 8a1.7 1.7 0 0 1-2.4-2.4l7.3-7.3"/>';
const SVG_ENVIAR = '<path d="M12 19V5M6 11l6-6 6 6"/>';
const SVG_TELA = '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>';

let conversaId = null;
let trabalhando = false;
let ultimaResposta = 0;
let captura = null;
let incluirTela = false;
let anexos = [];
let escolhendo = false;
let pendente = null; // { id, ferramentas, corpo }

// ---------- estrutura ----------
const raiz = document.getElementById('rapido');
const btnContinuar = h('button', { class: 'btn sm', title: 'Abrir esta conversa na janela do Agentudo', onclick: () => conversaId && api('rapido.abrirNoApp', conversaId) }, 'Continuar no Agentudo');
const btnNova = h('button', { class: 'btn sm ghost', title: 'Começar outro pedido', onclick: () => novaConversa() }, 'Nova conversa');
const btnFechar = h('button', { class: 'rap-x', title: 'Fechar (Esc)', 'aria-label': 'Fechar', onclick: () => fechar() }, '×');
const topo = h('div', { class: 'rap-topo' },
  h('div', { class: 'rap-marca' }, h('span', { class: 'rap-logo' }, icone('memoria', 15)), h('span', {}, 'Agentudo')),
  h('div', { class: 'rap-topo-acoes' }, btnNova, btnContinuar, btnFechar));
const convIn = h('div', { class: 'rap-conversa-in' });
const conversa = h('div', { class: 'rap-conversa' }, convIn);
const chips = h('div', { class: 'rap-anexos' });
const ta = h('textarea', { rows: 1, placeholder: PLACEHOLDER, 'aria-label': 'Pedido para o Agentudo' });
const miniatura = h('img', { alt: '' });
const btnTela = h('button', { class: 'rap-tela', type: 'button', title: 'Mandar junto uma captura do que estava na tela', onclick: () => alternarTela() },
  miniatura, svg(SVG_TELA, 15, 1.8), h('span', {}, 'Incluir a tela'));
const btnAnexar = h('button', { class: 'rap-cbtn', type: 'button', title: 'Anexar arquivos (ou arraste para cá)', onclick: () => escolherArquivos() }, svg(SVG_CLIPE, 17, 1.8));
const btnVoz = h('button', { class: 'rap-cbtn', type: 'button', title: 'Falar em vez de digitar', onclick: () => (gravador ? pararGravacao() : gravar()) }, icone('voz', 17));
const btnEnviar = h('button', { class: 'rap-enviar', type: 'button', title: 'Enviar (Enter)', onclick: () => enviar() }, svg(SVG_ENVIAR, 18, 2.2));
const dica = h('span', { class: 'rap-dica' }, 'Enter envia · Shift+Enter quebra a linha · Esc fecha');
const composer = h('div', { class: 'rap-composer' }, chips, ta,
  h('div', { class: 'rap-rodape' }, h('div', { class: 'rap-esq' }, btnTela, btnAnexar, btnVoz), h('div', { class: 'rap-dir' }, dica, btnEnviar)));
raiz.append(topo, conversa, composer);

// ---------- tamanho da janela acompanha o conteúdo ----------
let medindo = false;
function medir() {
  if (medindo) return;
  medindo = true;
  requestAnimationFrame(() => {
    medindo = false;
    const desejada = raiz.offsetHeight - conversa.clientHeight + (conversa.hidden ? 0 : convIn.offsetHeight) + MARGEM * 2;
    api('rapido.redimensionar', Math.ceil(desejada)).catch(() => {});
  });
}
const obs = new ResizeObserver(medir);
for (const el of [convIn, composer, topo]) obs.observe(el);
const rolarParaFim = () => { conversa.scrollTop = conversa.scrollHeight; };

function atualizarTopo() {
  btnContinuar.hidden = !conversaId;
  btnNova.hidden = !conversaId || trabalhando;
  conversa.hidden = !convIn.childNodes.length;
  btnEnviar.disabled = trabalhando;
  medir();
}

// ---------- tema ----------
async function aplicarTema() {
  try {
    const c = await api('config.get');
    const escuro = c.tema === 'escuro' || (c.tema === 'sistema' && matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.dataset.theme = escuro ? 'escuro' : 'claro';
  } catch {}
}

// ---------- captura da tela ----------
function desenharTela() {
  btnTela.classList.toggle('on', incluirTela && Boolean(captura));
  btnTela.disabled = !captura;
  btnTela.setAttribute('aria-pressed', String(incluirTela && Boolean(captura)));
  btnTela.title = captura ? (incluirTela ? 'A captura da tela vai junto (clique para tirar)' : 'Mandar junto uma captura do que estava na tela') : 'Não consegui capturar a tela desta vez';
  miniatura.hidden = !captura;
  if (captura) miniatura.src = urlArquivo(captura);
}
function alternarTela() { if (!captura) return; incluirTela = !incluirTela; desenharTela(); ta.focus(); }

// ---------- anexos ----------
function adicionarAnexos(lista) {
  const antes = anexos.length;
  anexos = [...new Set([...anexos, ...lista.filter(Boolean)])];
  if (anexos.length > MAX_ANEXOS) { anexos = anexos.slice(0, MAX_ANEXOS); toast(`Limite de ${MAX_ANEXOS} arquivos por pedido.`, 'err'); }
  if (anexos.length !== antes) desenharAnexos();
  ta.focus();
}
function desenharAnexos() {
  chips.innerHTML = '';
  for (const f of anexos) {
    const t = tipoDe(f);
    chips.append(h('div', { class: 'rap-anexo', title: f },
      t === 'imagem' ? h('img', { src: urlArquivo(f), alt: '' }) : h('span', { class: 'rap-anexo-ic' }, icone(t === 'video' ? 'filme' : 'nota', 14)),
      h('span', { class: 'rap-anexo-nome' }, nomeDe(f)),
      h('button', { class: 'rap-anexo-x', title: 'Remover', 'aria-label': `Remover ${nomeDe(f)}`, onclick: () => { anexos = anexos.filter((x) => x !== f); desenharAnexos(); } }, '×')));
  }
  chips.hidden = !anexos.length;
  medir();
}
async function escolherArquivos() {
  escolhendo = true;
  try { const l = await api('rapido.escolherArquivos'); if (l?.length) adicionarAnexos(l); } catch (e) { toast(e.message, 'err'); } finally { escolhendo = false; }
}
document.addEventListener('dragover', (e) => { e.preventDefault(); raiz.classList.add('arrastando'); });
document.addEventListener('dragleave', (e) => { if (!e.relatedTarget) raiz.classList.remove('arrastando'); });
document.addEventListener('drop', (e) => {
  e.preventDefault(); raiz.classList.remove('arrastando');
  adicionarAnexos([...(e.dataTransfer?.files || [])].map((f) => window.agentudo.caminhoDoArquivo(f)).filter(Boolean));
});

// ---------- voz ----------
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
        ta.value = (ta.value ? `${ta.value.trim()} ` : '') + (r?.texto || '');
        ajustar(); ta.focus();
      } catch (er) { toast(er.message, 'err'); }
      finally { btnVoz.disabled = false; btnVoz.classList.remove('ocupado'); ta.placeholder = PLACEHOLDER; }
    };
    gravador.start();
    btnVoz.classList.add('gravando'); btnVoz.title = 'Parar e transformar em texto';
    ta.placeholder = 'Ouvindo… clique no microfone de novo para terminar.';
  } catch (er) { gravador = null; toast(`Não consegui usar o microfone: ${er.message}`, 'err'); }
}
function pararGravacao() { try { gravador?.stop(); } catch {} btnVoz.title = 'Falar em vez de digitar'; }

// ---------- conversa ----------
function bolhaUsuario(texto, lista) {
  convIn.append(h('div', { class: 'rap-msg rap-user' },
    lista.length ? h('div', { class: 'rap-msg-anexos' }, lista.map((f) => h('span', { class: 'rap-msg-anexo', title: f }, icone(tipoDe(f) === 'imagem' ? 'imagem' : tipoDe(f) === 'video' ? 'filme' : 'nota', 13), nomeDe(f)))) : null,
    texto ? h('div', { class: 'rap-user-txt' }, texto) : null));
}

function cartoesArquivos(lista) {
  const box = h('div', { class: 'rap-resultados' });
  for (const f of lista || []) {
    const t = tipoDe(f);
    box.append(h('div', { class: 'rap-resultado' },
      t === 'imagem' ? h('img', { src: urlArquivo(f), alt: '', onclick: () => api('sistema.abrir', f) }) : h('span', { class: 'rap-res-ic' }, icone(t === 'video' ? 'filme' : 'nota', 18)),
      h('div', { class: 'rap-res-nome', title: f }, nomeDe(f)),
      h('button', { class: 'btn sm', onclick: () => api('sistema.abrir', f) }, 'Abrir'),
      h('button', { class: 'btn sm ghost', onclick: () => api('sistema.mostrar', f) }, 'Mostrar na pasta')));
  }
  return box;
}

function ajustar() { ta.style.height = 'auto'; ta.style.height = `${Math.min(160, ta.scrollHeight)}px`; medir(); }

async function enviar() {
  const texto = ta.value.trim();
  const comTela = incluirTela && Boolean(captura);
  if (trabalhando || (!texto && !anexos.length && !comTela)) return;
  if (gravador) pararGravacao();
  const lista = [...(comTela ? [captura] : []), ...anexos];
  const id = conversaId || crypto.randomUUID();
  const ferramentas = h('div', { class: 'rap-ferramentas' });
  const corpo = h('div', { class: 'rap-resposta-corpo' }, h('div', { class: 'typing' }, h('i'), h('i'), h('i')));
  bolhaUsuario(texto, lista);
  convIn.append(h('div', { class: 'rap-msg rap-ai' }, ferramentas, corpo));
  pendente = { id, ferramentas, corpo };
  conversaId = id; trabalhando = true;
  const envio = { texto, anexos: [...anexos], incluirTela: comTela, conversa: id };
  ta.value = ''; anexos = []; incluirTela = false;
  desenharAnexos(); desenharTela(); ajustar(); atualizarTopo(); rolarParaFim();
  try { await api('rapido.enviar', envio); } catch (e) { concluir({ id, erro: e.message }); }
}

function concluir(ev) {
  if (!pendente || ev.id !== pendente.id) return;
  const { corpo, ferramentas } = pendente;
  pendente = null; trabalhando = false; ultimaResposta = Date.now();
  corpo.innerHTML = '';
  if (!ferramentas.childNodes.length) ferramentas.remove();
  if (ev.erro) corpo.append(h('div', { class: 'rap-erro' }, h('strong', {}, 'Não consegui responder. '), ev.erro));
  else {
    corpo.append(md(ev.resposta));
    if (ev.arquivos?.length) corpo.append(cartoesArquivos(ev.arquivos));
    corpo.append(h('div', { class: 'rap-acoes' },
      h('button', { class: 'btn sm ghost', onclick: () => { navigator.clipboard.writeText(ev.resposta || ''); toast('Copiado'); } }, 'Copiar')));
  }
  atualizarTopo(); rolarParaFim(); ta.focus();
}

on('rapido-evento', (ev) => {
  if (ev?.canal === 'blur') return aoPerderFoco();
  if (!pendente || ev.id !== pendente.id) return;
  if (ev.canal === 'chat-evento') {
    if (ev.tipo === 'ferramenta') pendente.ferramentas.append(h('span', { class: 'tool' }, NOMES[ev.nome] || ev.nome));
    if (ev.tipo === 'ferramenta-ok' && ev.erro) pendente.ferramentas.lastChild?.append(' (falhou)');
    rolarParaFim(); medir();
  } else if (ev.canal === 'chat-concluido') concluir(ev);
});

function novaConversa() {
  if (trabalhando) return;
  conversaId = null; convIn.innerHTML = ''; ultimaResposta = 0;
  atualizarTopo(); ta.focus();
}

// ---------- abrir, fechar e foco ----------
const temRascunho = () => Boolean(ta.value.trim() || anexos.length);
function fechar() { if (gravador) pararGravacao(); api('rapido.fechar').catch(() => {}); }
function aoPerderFoco() {
  // com rascunho, gravação ou resposta em andamento, a caixa fica (dá para arrastar arquivos de outra janela)
  if (escolhendo || gravador || trabalhando || temRascunho()) return;
  fechar();
}

on('rapido-captura', async ({ caminho } = {}) => {
  aplicarTema();
  captura = caminho || null;
  incluirTela = false;
  desenharTela();
  if (!trabalhando && !temRascunho() && conversaId && Date.now() - ultimaResposta > MANTER_MS) novaConversa();
  ta.focus();
  medir();
});

ta.addEventListener('input', ajustar);
ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); enviar(); } });
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  e.preventDefault();
  if (gravador) pararGravacao(); else fechar();
});

aplicarTema();
api('rapido.captura').then((c) => { captura = c || null; desenharTela(); }).catch(() => desenharTela());
chips.hidden = true;
atualizarTopo();
ta.focus();
