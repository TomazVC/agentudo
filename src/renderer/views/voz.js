import { h, icone, api, pageHead, dropZone, tentar, toast, input, select, empty, fmtData, confirmar } from '../lib.js';

export default async function voz(el, { ir }) {
  const [estilos, cfg] = await Promise.all([api('voz.estilos'), api('config.get')]);
  const perfisBox = h('div', { class: 'list' });
  const player = h('div');

  // aprender voz
  let amostras = [];
  const nome = input('', { placeholder: 'Ex.: Minha voz — narração' });
  const infoAm = h('div', { class: 'small muted' });
  const estilosSel = Object.entries(estilos).map(([k, e]) => { const c = h('input', { type: 'checkbox', checked: true, value: k }); return h('label', { class: 'row small' }, c, e.nome); });
  const btnAprender = h('button', { class: 'btn pri' }, 'Aprender minha voz');
  btnAprender.onclick = async () => {
    if (!amostras.length) return toast('Envie ao menos uma amostra de áudio', 'err');
    btnAprender.disabled = true; btnAprender.textContent = 'Aprendendo…';
    const est = estilosSel.map((l) => l.querySelector('input')).filter((i) => i.checked).map((i) => i.value);
    const r = await tentar(() => api('voz.aprender', { nome: nome.value || 'Minha voz', amostras, estilos: est }));
    btnAprender.disabled = false; btnAprender.textContent = 'Aprender minha voz';
    if (r) { toast(`Voz aprendida (qualidade ${r.qualidade})`); carregar(); }
  };

  // gerar
  const texto = h('textarea', { rows: 8, placeholder: 'Cole o roteiro da narração. Use [pausa 1s] para pausas.' });
  const estilo = select(Object.entries(estilos).map(([k, e]) => [k, e.nome]), 'narracao-documental');
  const perfil = select([], '');
  const btnGerar = h('button', { class: 'btn pri' }, 'Gerar voiceover');
  btnGerar.onclick = async () => {
    if (!texto.value.trim()) return toast('Escreva o texto', 'err');
    btnGerar.disabled = true; btnGerar.textContent = 'Gerando…';
    const r = await tentar(() => api('voz.gerar', { texto: texto.value, estilo: estilo.value, perfilId: perfil.value || undefined }));
    btnGerar.disabled = false; btnGerar.textContent = 'Gerar voiceover';
    if (r) {
      player.innerHTML = '';
      player.append(h('div', { class: 'card flat', style: { marginTop: '12px' } }, h('div', { class: 'small muted' }, `${r.voz} · ${r.estilo}`), h('audio', { controls: true, src: 'file:///' + r.arquivo.replace(/\\/g, '/'), style: { width: '100%', marginTop: '8px' } }),
        h('div', { class: 'row', style: { marginTop: '8px' } }, h('button', { class: 'btn sm', onclick: () => api('sistema.mostrar', r.arquivo) }, 'Mostrar na pasta'), h('button', { class: 'btn sm', onclick: () => ir('chat', { rascunho: `Use a narração ${r.arquivo} no meu vídeo (anexe o vídeo pelo botão +) com trilha de fundo baixa: ` }) }, 'Usar num vídeo'))));
    }
  };

  el.append(
    pageHead('Voz', 'O Agentudo aprende a sua voz e narra seus roteiros no estilo certo para cada conteúdo.',
      h('button', { class: 'btn', onclick: () => ir('chat', { rascunho: 'Use a skill voiceover e reescreva este roteiro para ser falado (ritmo, pausas e ênfases): ' }) }, 'Preparar texto para narração')),
    !cfg.segredos.elevenlabsKey ? h('div', { class: 'card flat', style: { marginBottom: '16px' } }, h('strong', {}, 'Para clonar sua voz, conecte a ElevenLabs '), h('span', { class: 'muted' }, 'em Configurações > Voz. Sem ela, uso vozes prontas da OpenAI.'), ' ', h('button', { class: 'btn sm', onclick: () => ir('config', { aba: 'voz' }) }, 'Configurar')) : null,
    h('div', { class: 'grid g2', style: { alignItems: 'start' } },
      h('div', { class: 'card' }, h('h2', {}, 'Gerar narração'), h('div', { class: 'stack' }, texto, h('div', { class: 'grid g2' }, h('label', { class: 'f' }, 'Estilo', estilo), h('label', { class: 'f' }, 'Voz', perfil)), h('div', { class: 'row' }, btnGerar)), player),
      h('div', { class: 'stack' },
        h('div', { class: 'card' }, h('h2', {}, 'Ensinar minha voz'),
          h('p', { class: 'small muted' }, 'Envie de 1 a 5 áudios limpos (1 a 3 minutos no total), falando naturalmente, sem música nem eco.'),
          h('div', { class: 'stack' }, field2('Nome da voz', nome),
            dropZone('Amostras de áudio (mp3, wav, m4a)', [{ name: 'Áudio', extensions: ['mp3', 'wav', 'm4a', 'aac', 'ogg', 'flac'] }], (fs) => { amostras = Array.isArray(fs) ? fs : [fs]; infoAm.textContent = `${amostras.length} amostra(s) selecionada(s)`; }, { multi: true }), infoAm,
            h('div', { class: 'small', style: { fontWeight: 700 } }, 'Estilos em que essa voz será usada'), h('div', { class: 'grid g2' }, estilosSel), h('div', { class: 'row' }, btnAprender))),
        h('div', { class: 'card' }, h('h2', {}, 'Vozes aprendidas'), perfisBox))),
  );

  function field2(l, i) { return h('label', { class: 'f' }, l, i); }

  async function carregar() {
    const [ps, c] = await Promise.all([api('voz.perfis'), api('config.get')]);
    perfil.innerHTML = '';
    perfil.append(h('option', { value: '' }, ps.length ? 'Voz padrão' : 'Voz pronta (OpenAI)'), ...ps.map((p) => h('option', { value: p.id }, p.nome)));
    perfisBox.innerHTML = '';
    if (!ps.length) { perfisBox.append(empty('voz', 'Nenhuma voz aprendida ainda.')); return; }
    for (const p of ps) perfisBox.append(h('div', { class: 'li' }, icone('voz'), h('div', { class: 'grow' }, h('div', { class: 't' }, p.nome, c.voz.vozPadrao === p.id ? h('span', { class: 'pill ok', style: { marginLeft: '6px' } }, 'padrão') : null), h('div', { class: 'd' }, `${p.segundosAmostra} s de amostra · qualidade ${p.qualidade} · ${fmtData(p.criadoEm)}`)),
      h('button', { class: 'btn sm', onclick: async () => { await api('config.set', { voz: { vozPadrao: p.id } }); toast('Voz padrão definida'); carregar(); } }, 'Padrão'),
      h('button', { class: 'btn sm danger', onclick: async () => { if (await confirmar(`Remover a voz "${p.nome}" do Agentudo?`)) { await api('voz.remover', p.id); carregar(); } } }, 'Remover')));
  }
  carregar();
}
