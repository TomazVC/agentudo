import { h, icone, api, on, pageHead, dropZone, barra, novoJob, tentar, md, modal, empty, fmtData, toast, confirmar, input, select } from '../lib.js';

export default async function referencias(el, { ir }) {
  let arquivo = null;
  let pastas = [];
  let filtro = 'todas'; // 'todas' | 'sem' | id da pasta
  const info = h('div', { class: 'small muted', style: { marginTop: '8px' } });
  const contexto = h('textarea', { rows: 2, placeholder: 'Opcional: o que você quer aprender com essa referência? (ex.: “o gancho”, “o ritmo de cortes”, “como ele vende sem parecer venda”)' });
  const bar = barra(); bar.style.display = 'none';
  const etapa = h('div', { class: 'small muted' });
  const resultado = h('div');
  const barraPastas = h('div', { class: 'rs-pastas' });
  const acoesPasta = h('div', { class: 'row rs-acoes-pasta' });
  const lista = h('div', { class: 'list' });
  const pastaNova = h('div', { class: 'row', style: { flexWrap: 'nowrap' } });
  let pastaEscolhida = '';

  const btn = h('button', { class: 'btn pri' }, 'Assistir e aprender');
  btn.onclick = async () => {
    if (!arquivo) return toast('Escolha o vídeo de referência', 'err');
    btn.disabled = true; resultado.innerHTML = ''; bar.style.display = 'block'; bar.set(2);
    const job = novoJob();
    const ETAPAS = [[5, 'Lendo o vídeo…'], [30, 'Detectando cortes e ritmo…'], [50, 'Transcrevendo o áudio…'], [70, 'Assistindo os quadros e entendendo a estrutura…'], [92, 'Salvando o aprendizado na memória…']];
    const off = on('progresso', (p) => { if (p.job !== job) return; bar.set(p.pct); const e = ETAPAS.filter(([v]) => p.pct >= v).pop(); if (e) etapa.textContent = e[1]; });
    const r = await tentar(() => api('media.analisarReferencia', { arquivo, contexto: contexto.value }, job));
    off(); btn.disabled = false; bar.style.display = 'none'; etapa.textContent = '';
    if (r) {
      if (pastaEscolhida && r.id) await tentar(() => api('referencias.mover', r.id, pastaEscolhida));
      mostrar(r, resultado); carregar();
    }
  };

  el.append(
    pageHead('Referências', 'Envie um vídeo de referência: o Agentudo assiste, entende o gancho, a estrutura, o ritmo de edição e o áudio — e guarda um playbook replicável na memória.'),
    h('div', { class: 'grid g2', style: { alignItems: 'start' } },
      h('div', { class: 'stack' },
        h('div', { class: 'card' }, dropZone('Solte o vídeo de referência (Reels, TikTok, YouTube baixado…)', [{ name: 'Vídeo', extensions: ['mp4', 'mov', 'm4v', 'webm', 'mkv'] }], (f) => { arquivo = f; info.textContent = f; }), info, h('div', { style: { height: '10px' } }), contexto,
          h('div', { style: { height: '10px' } }), h('div', { class: 'f' }, h('span', {}, 'Guardar na pasta'), pastaNova)),
        h('div', { class: 'row' }, btn), bar, etapa, resultado),
      h('div', { class: 'card' },
        h('div', { class: 'row between' }, h('h2', {}, 'Biblioteca de referências'), h('div', { class: 'row' },
          h('button', { class: 'btn sm', onclick: () => novaPasta() }, 'Nova pasta'),
          h('button', { class: 'btn sm', onclick: () => ir('chat', { rascunho: 'Use a skill referencias e o que aprendi em listar_referencias para criar um roteiro de Reels sobre ' }) }, 'Usar no roteiro'))),
        barraPastas, acoesPasta, lista)),
  );

  function mostrar(r, alvo) {
    alvo.innerHTML = '';
    alvo.append(h('div', { class: 'card', style: { marginTop: '14px' } },
      h('div', { class: 'row between' }, h('h2', {}, r.titulo), h('div', { class: 'row' }, h('span', { class: 'pill' }, `${Math.round(r.duracao)} s`), h('span', { class: 'pill' }, `${r.cortesPorMinuto} cortes/min`))),
      r.nota ? h('p', { class: 'small muted' }, `Salvo na memória: ${r.nota}`) : null,
      md(r.analise),
      h('div', { class: 'row', style: { marginTop: '10px' } }, h('button', { class: 'btn', onclick: () => ir('chat', { rascunho: `Aplique o playbook da referência "${r.titulo}" (veja listar_referencias) para criar um roteiro sobre ` }) }, 'Criar roteiro com este playbook'))));
  }

  // Caixa simples para digitar o nome de uma pasta.
  function pedirNome(titulo, inicial = '') {
    return new Promise((res) => {
      const campo = input(inicial, { placeholder: 'Ex.: Reels da marca, Concorrentes, Ganchos', maxlength: 60 });
      let feito = false;
      const ok = (f) => { const v = campo.value.trim(); if (!v) return toast('Dê um nome para a pasta', 'err'); feito = true; f(); res(v); };
      modal((f) => {
        campo.addEventListener('keydown', (e) => { if (e.key === 'Enter') ok(f); });
        setTimeout(() => campo.focus(), 0);
        return [h('h2', {}, titulo), campo,
          h('div', { class: 'row', style: { justifyContent: 'flex-end', marginTop: '12px' } },
            h('button', { class: 'btn', onclick: () => { f(); if (!feito) res(null); } }, 'Cancelar'),
            h('button', { class: 'btn pri', onclick: () => ok(f) }, 'Salvar'))];
      });
    });
  }

  async function novaPasta() {
    const nome = await pedirNome('Nova pasta');
    if (!nome) return null;
    const p = await tentar(() => api('referencias.criarPasta', nome));
    if (p) { toast(`Pasta "${p.nome}" criada`); await carregar(); }
    return p;
  }

  async function renomear(p) {
    const nome = await pedirNome('Renomear pasta', p.nome);
    if (!nome || nome === p.nome) return;
    if (await tentar(() => api('referencias.renomearPasta', p.id, nome))) carregar();
  }

  async function excluir(p) {
    if (!(await confirmar(`Excluir a pasta "${p.nome}"? As referências dela não são apagadas: voltam para "Sem pasta".`))) return;
    if (await tentar(() => api('referencias.excluirPasta', p.id))) { filtro = 'todas'; carregar(); }
  }

  function opcoesPasta() { return [['', 'Sem pasta'], ...pastas.map((p) => [p.id, p.nome])]; }

  function desenharEscolhaNova() {
    if (pastaEscolhida && !pastas.some((p) => p.id === pastaEscolhida)) pastaEscolhida = '';
    const s = select(opcoesPasta(), pastaEscolhida, { onchange: (e) => { pastaEscolhida = e.target.value; } });
    pastaNova.innerHTML = '';
    pastaNova.append(s, h('button', { class: 'btn sm', onclick: async () => { const p = await novaPasta(); if (p) { pastaEscolhida = p.id; desenharEscolhaNova(); } } }, 'Nova pasta'));
  }

  async function carregar() {
    const [refs, ps] = await Promise.all([api('referencias.listar'), api('referencias.pastas')]);
    pastas = ps;
    if (filtro !== 'todas' && filtro !== 'sem' && !pastas.some((p) => p.id === filtro)) filtro = 'todas';
    desenharEscolhaNova();

    barraPastas.innerHTML = '';
    const semPasta = refs.filter((r) => !r.pastaId).length;
    const botao = (id, rotulo, n) => h('button', { class: `rs-pasta ${filtro === id ? 'on' : ''}`, onclick: () => { filtro = id; carregar(); } }, rotulo, h('span', { class: 'rs-n' }, String(n)));
    barraPastas.append(botao('todas', 'Todas', refs.length), botao('sem', 'Sem pasta', semPasta), ...pastas.map((p) => botao(p.id, p.nome, refs.filter((r) => r.pastaId === p.id).length)));

    acoesPasta.innerHTML = '';
    const atual = pastas.find((p) => p.id === filtro);
    if (atual) acoesPasta.append(h('button', { class: 'btn sm ghost', onclick: () => renomear(atual) }, 'Renomear pasta'), h('button', { class: 'btn sm ghost danger', onclick: () => excluir(atual) }, 'Excluir pasta'));

    const visiveis = refs.filter((r) => filtro === 'todas' || (filtro === 'sem' ? !r.pastaId : r.pastaId === filtro));
    lista.innerHTML = '';
    if (!refs.length) { lista.append(empty('filme', 'Nenhuma referência estudada ainda.')); return; }
    if (!visiveis.length) { lista.append(empty('filme', 'Nenhuma referência nesta pasta.')); return; }
    for (const r of visiveis) {
      const mov = select(opcoesPasta(), r.pastaId || '', {
        class: 'rs-mover', title: 'Mover para pasta',
        onclick: (e) => e.stopPropagation(),
        onchange: async (e) => { if (await tentar(() => api('referencias.mover', r.id, e.target.value || null))) carregar(); },
      });
      lista.append(h('div', { class: 'li', style: { cursor: 'pointer' }, onclick: () => modal((f) => { const box = h('div'); mostrar(r, box); return [h('div', { class: 'row', style: { justifyContent: 'flex-end' } }, h('button', { class: 'btn sm', onclick: f }, 'Fechar')), box]; }, { largo: true }) },
        icone('filme'), h('div', { class: 'grow' }, h('div', { class: 't' }, r.titulo), h('div', { class: 'd' }, `${fmtData(r.em)} · ${Math.round(r.duracao)} s · ${r.cortesPorMinuto} cortes/min`)), mov));
    }
  }
  carregar();
}
