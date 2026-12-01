import { h, api, on, pageHead, dropZone, barra, novoJob, tentar, toast, input } from '../lib.js';

const VIDEO = [{ name: 'Vídeo', extensions: ['mp4', 'mov', 'm4v', 'mkv', 'webm', 'avi'] }];
const IMAGEM = [{ name: 'Imagem', extensions: ['jpg', 'jpeg', 'png', 'webp', 'heic', 'tif', 'tiff'] }];
const AUDIO = [{ name: 'Áudio', extensions: ['mp3', 'wav', 'm4a', 'aac', 'ogg'] }];

export default async function estudio(el) {
  const presets = await api('media.presets');
  let aba = 'video';
  const tabs = h('div', { class: 'tabs' });
  const corpo = h('div');
  el.append(pageHead('Estúdio', 'Edição rápida por ocasião — escolha o tipo de edição e o Agentudo faz o resto. Os arquivos saem na pasta “Agentudo-editados”, ao lado do original.'), h('div', { style: { marginBottom: '14px' } }, tabs), corpo);
  const desenharTabs = () => { tabs.innerHTML = ''; for (const [k, l] of [['video', '🎬 Vídeo'], ['imagem', '🖼️ Imagem'], ['transcrever', '📝 Transcrever']]) tabs.append(h('button', { class: `tab ${aba === k ? 'on' : ''}`, onclick: () => { aba = k; desenharTabs(); render(); } }, l)); };

  function resultado(r) {
    const arquivos = r.saidas || [r.saida];
    return h('div', { class: 'card flat', style: { marginTop: '14px', borderColor: 'var(--ok)' } }, h('h3', {}, '✅ Pronto!'),
      ...arquivos.map((a) => h('div', { class: 'li' }, h('div', { class: 'grow mono' }, a), h('button', { class: 'btn sm', onclick: () => api('sistema.abrir', a) }, 'Abrir'), h('button', { class: 'btn sm', onclick: () => api('sistema.mostrar', a) }, 'Mostrar na pasta'))),
      r.legenda ? h('p', { class: 'small muted' }, `Legenda (SRT): ${r.legenda}`) : null);
  }

  function editor(tipo) {
    const lista = tipo === 'video' ? presets.video : presets.imagem;
    let arquivo = null; let escolhido = Object.keys(lista)[0];
    const info = h('div', { class: 'small muted', style: { marginTop: '8px' } });
    const grade = h('div', { class: 'grid g3' });
    const opcoes = h('div', { class: 'grid g3', style: { marginTop: '12px' } });
    const status = h('div');
    const campos = {};
    const desenharOpcoes = () => {
      opcoes.innerHTML = '';
      for (const k of Object.keys(campos)) delete campos[k];
      const ops = tipo === 'video' ? lista[escolhido].opcoes : (escolhido === 'marca-dagua' ? ['logo'] : escolhido === 'carrossel-dividir' ? ['slides'] : []);
      const ROT = { inicio: ['Início (s ou mm:ss)', '0'], fim: ['Fim (s ou mm:ss)', '60'], duracao: ['Duração (s)', '15'], velocidade: ['Velocidade', '1.25'], limiarDb: ['Silêncio abaixo de (dB)', '-35'], slides: ['Nº de slides', '3'] };
      for (const o of ops) {
        if (['narracao', 'trilha', 'logo'].includes(o)) {
          const lbl = { narracao: 'Narração (voiceover)', trilha: 'Trilha (opcional)', logo: 'Logo (PNG)' }[o];
          const b = h('button', { class: 'btn', style: { width: '100%' } }, `Escolher ${lbl.toLowerCase()}`);
          b.onclick = async () => { const f = await api('sistema.escolherArquivo', o === 'logo' ? IMAGEM : AUDIO); if (f) { campos[o] = { value: f }; b.textContent = `✓ ${f.split(/[\\/]/).pop()}`; } };
          opcoes.append(h('label', { class: 'f' }, lbl, b));
        } else {
          const i = input('', { placeholder: ROT[o][1] }); campos[o] = i;
          opcoes.append(h('label', { class: 'f' }, ROT[o][0], i));
        }
      }
    };
    const desenharGrade = () => {
      grade.innerHTML = '';
      for (const [id, p] of Object.entries(lista)) grade.append(h('div', { class: `preset ${id === escolhido ? 'on' : ''}`, onclick: () => { escolhido = id; desenharGrade(); desenharOpcoes(); } }, h('div', { class: 't' }, p.nome), h('div', { class: 'd' }, p.ocasiao)));
    };
    const zona = dropZone(tipo === 'video' ? 'Solte seu vídeo' : 'Solte sua imagem', tipo === 'video' ? VIDEO : IMAGEM, (f) => { arquivo = f; info.textContent = `Arquivo: ${f}`; });
    const bar = barra(); bar.style.display = 'none';
    const go = h('button', { class: 'btn pri' }, tipo === 'video' ? '🎬 Editar vídeo' : '🖼️ Editar imagem');
    go.onclick = async () => {
      if (!arquivo) return toast('Escolha um arquivo primeiro', 'err');
      const op = {}; for (const [k, v] of Object.entries(campos)) if (v.value) op[k] = v.value;
      go.disabled = true; status.innerHTML = ''; bar.style.display = 'block'; bar.set(3);
      const job = novoJob();
      const off = on('progresso', (p) => { if (p.job === job) bar.set(p.pct); });
      const r = await tentar(() => (tipo === 'video' ? api('media.video', { arquivo, preset: escolhido, opcoes: op }, job) : api('media.imagem', { arquivo, preset: escolhido, opcoes: op })));
      off(); go.disabled = false; bar.set(100); setTimeout(() => { bar.style.display = 'none'; }, 800);
      if (r) status.append(resultado(r));
    };
    desenharGrade(); desenharOpcoes();
    return h('div', { class: 'stack' }, h('div', { class: 'card' }, zona, info), h('div', { class: 'card' }, h('h2', {}, 'Tipo de edição'), grade, opcoes), h('div', { class: 'row' }, go), bar, status);
  }

  function transcritor() {
    let arquivo = null;
    const info = h('div', { class: 'small muted', style: { marginTop: '8px' } });
    const out = h('div');
    const zona = dropZone('Solte um vídeo ou áudio para transcrever (Whisper)', [...VIDEO, ...AUDIO], (f) => { arquivo = f; info.textContent = f; });
    const btn = h('button', { class: 'btn pri', onclick: async () => {
      if (!arquivo) return toast('Escolha um arquivo', 'err');
      btn.disabled = true; out.innerHTML = ''; out.append(h('div', { class: 'card empty' }, 'Transcrevendo…'));
      const r = await tentar(() => api('media.transcrever', arquivo));
      btn.disabled = false; out.innerHTML = '';
      if (r) {
        const ta = h('textarea', { rows: 14 }); ta.value = r.texto;
        out.append(h('div', { class: 'card' }, h('div', { class: 'row between' }, h('h2', {}, 'Transcrição'), h('div', { class: 'row' },
          h('button', { class: 'btn sm', onclick: () => { navigator.clipboard.writeText(ta.value); toast('Copiado'); } }, '📋 Copiar'),
          h('button', { class: 'btn sm', onclick: async () => { const n = await tentar(() => api('memoria.salvar', { titulo: `Transcrição — ${arquivo.split(/[\\/]/).pop()}`, conteudo: ta.value, pasta: 'Notas', tags: ['transcricao'] })); if (n) toast(`Salvo em ${n.caminho}`); } }, '💾 Memória'))), ta));
      }
    } }, '📝 Transcrever');
    return h('div', { class: 'stack' }, h('div', { class: 'card' }, zona, info, h('p', { class: 'small muted' }, 'Usa a chave da OpenAI (Whisper). Para legenda queimada no vídeo, use o preset “Legenda queimada” na aba Vídeo.')), h('div', { class: 'row' }, btn), out);
  }

  function render() { corpo.innerHTML = ''; corpo.append(aba === 'transcrever' ? transcritor() : editor(aba)); }
  desenharTabs(); render();
}
