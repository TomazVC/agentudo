import { h, api, on, pageHead, dropZone, barra, novoJob, tentar, md, modal, empty, fmtData, toast } from '../lib.js';

export default async function referencias(el, { ir }) {
  let arquivo = null;
  const info = h('div', { class: 'small muted', style: { marginTop: '8px' } });
  const contexto = h('textarea', { rows: 2, placeholder: 'Opcional: o que você quer aprender com essa referência? (ex.: “o gancho”, “o ritmo de cortes”, “como ele vende sem parecer venda”)' });
  const bar = barra(); bar.style.display = 'none';
  const etapa = h('div', { class: 'small muted' });
  const resultado = h('div');
  const lista = h('div', { class: 'list' });

  const btn = h('button', { class: 'btn pri' }, '🔍 Assistir e aprender');
  btn.onclick = async () => {
    if (!arquivo) return toast('Escolha o vídeo de referência', 'err');
    btn.disabled = true; resultado.innerHTML = ''; bar.style.display = 'block'; bar.set(2);
    const job = novoJob();
    const ETAPAS = [[5, 'Lendo o vídeo…'], [30, 'Detectando cortes e ritmo…'], [50, 'Transcrevendo o áudio…'], [70, 'Assistindo os quadros e entendendo a estrutura…'], [92, 'Salvando o aprendizado na memória…']];
    const off = on('progresso', (p) => { if (p.job !== job) return; bar.set(p.pct); const e = ETAPAS.filter(([v]) => p.pct >= v).pop(); if (e) etapa.textContent = e[1]; });
    const r = await tentar(() => api('media.analisarReferencia', { arquivo, contexto: contexto.value }, job));
    off(); btn.disabled = false; bar.style.display = 'none'; etapa.textContent = '';
    if (r) { mostrar(r, resultado); carregar(); }
  };

  el.append(
    pageHead('Referências', 'Envie um vídeo de referência: o Agentudo assiste, entende o gancho, a estrutura, o ritmo de edição e o áudio — e guarda um playbook replicável na memória.'),
    h('div', { class: 'grid g2', style: { alignItems: 'start' } },
      h('div', { class: 'stack' },
        h('div', { class: 'card' }, dropZone('Solte o vídeo de referência (Reels, TikTok, YouTube baixado…)', [{ name: 'Vídeo', extensions: ['mp4', 'mov', 'm4v', 'webm', 'mkv'] }], (f) => { arquivo = f; info.textContent = f; }), info, h('div', { style: { height: '10px' } }), contexto),
        h('div', { class: 'row' }, btn), bar, etapa, resultado),
      h('div', { class: 'card' }, h('div', { class: 'row between' }, h('h2', {}, '📚 Biblioteca de referências'), h('button', { class: 'btn sm', onclick: () => ir('chat', { rascunho: 'Use a skill referencias e o que aprendi em listar_referencias para criar um roteiro de Reels sobre ' }) }, '✨ Usar no roteiro')), lista)),
  );

  function mostrar(r, alvo) {
    alvo.innerHTML = '';
    alvo.append(h('div', { class: 'card', style: { marginTop: '14px' } },
      h('div', { class: 'row between' }, h('h2', {}, r.titulo), h('div', { class: 'row' }, h('span', { class: 'pill' }, `${Math.round(r.duracao)} s`), h('span', { class: 'pill' }, `${r.cortesPorMinuto} cortes/min`))),
      r.nota ? h('p', { class: 'small muted' }, `Salvo na memória: ${r.nota}`) : null,
      md(r.analise),
      h('div', { class: 'row', style: { marginTop: '10px' } }, h('button', { class: 'btn', onclick: () => ir('chat', { rascunho: `Aplique o playbook da referência "${r.titulo}" (veja listar_referencias) para criar um roteiro sobre ` }) }, '✍️ Criar roteiro com este playbook'))));
  }

  async function carregar() {
    const refs = await api('media.referencias');
    lista.innerHTML = '';
    if (!refs.length) { lista.append(empty('🎞️', 'Nenhuma referência estudada ainda.')); return; }
    for (const r of refs) lista.append(h('div', { class: 'li', style: { cursor: 'pointer' }, onclick: () => modal((f) => { const box = h('div'); mostrar(r, box); return [h('div', { class: 'row', style: { justifyContent: 'flex-end' } }, h('button', { class: 'btn sm', onclick: f }, 'Fechar')), box]; }, { largo: true }) },
      h('span', {}, '🎞️'), h('div', { class: 'grow' }, h('div', { class: 't' }, r.titulo), h('div', { class: 'd' }, `${fmtData(r.em)} · ${Math.round(r.duracao)} s · ${r.cortesPorMinuto} cortes/min`))));
  }
  carregar();
}
