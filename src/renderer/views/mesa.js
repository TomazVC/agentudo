import { h, api, on, icone, toast, modal, md, pageHead, empty, fmtData } from '../lib.js';

// Mesa de aprovação: tudo o que os agentes e as rotinas prepararam, com aprovar, ajustar ou descartar.
const TIPO_IC = { post: 'publicar', email: 'email', evento: 'agenda', nota: 'nota', calendario: 'calendario', regra: 'lampada', skill: 'skills', texto: 'nota', decisao: 'alvo', pacote: 'mesa', whatsapp: 'chat', evento_editar: 'agenda', evento_cancelar: 'agenda', calendario_editorial: 'calendario', prioridades: 'alvo' };
const ext = (f) => String(f).split('.').pop().toLowerCase();
const ehImagem = (f) => ['jpg', 'jpeg', 'png', 'webp', 'gif'].includes(ext(f));
const ehVideo = (f) => ['mp4', 'mov', 'webm', 'm4v'].includes(ext(f));
const url = (f) => `file:///${String(f).replace(/\\/g, '/').replace(/^\/+/, '')}`;
const nome = (f) => String(f).split(/[\\/]/).pop();

// Campos de texto editáveis por tipo (o resto aparece só para leitura).
const EDITAVEIS = { post: ['legenda', 'titulo', 'descricao'], email: ['para', 'assunto', 'corpo'], evento: ['titulo', 'inicio', 'fim', 'descricao'], nota: ['titulo', 'conteudo'], calendario: ['titulo', 'data', 'hora', 'legenda', 'roteiro'], regra: ['texto'], skill: ['nome', 'descricao', 'instrucoes'], texto: ['conteudo'], decisao: ['decisao', 'porque', 'revisarEm'], whatsapp: ['texto'], evento_editar: ['titulo', 'inicio', 'fim', 'local'], calendario_editorial: ['nome', 'canal'] };
const ROTULO = { legenda: 'Legenda', titulo: 'Título', descricao: 'Descrição', para: 'Para', assunto: 'Assunto', corpo: 'Texto', inicio: 'Início', fim: 'Fim', conteudo: 'Conteúdo', data: 'Data', hora: 'Hora', roteiro: 'Roteiro', texto: 'Regra', nome: 'Nome', instrucoes: 'Instruções', decisao: 'Decisão', porque: 'Por quê', revisarEm: 'Revisar em', mensagem: 'Mensagem', local: 'Local', canal: 'Canal' };

export default async function mesa(el, { ir }) {
  let aba = 'pendentes';
  let tipos = {};
  try { tipos = await api('mesa.tipos'); } catch {}
  let agentes = [];
  try { agentes = await api('agentes.listar'); } catch {}
  const nomeAgente = (id) => agentes.find((a) => a.id === id)?.nome;

  const abas = h('div', { class: 'tabs' });
  const lista = h('div', { class: 'mesa-lista' });
  el.append(pageHead('Mesa de aprovação', 'Tudo o que os agentes e as rotinas prepararam. Você aprova, pede ajuste ou descarta: vira editor em vez de executor.', abas), lista);

  function desenharAbas() {
    abas.innerHTML = '';
    for (const [id, t] of [['pendentes', 'Esperando você'], ['historico', 'Histórico']]) abas.append(h('button', { class: `tab ${aba === id ? 'on' : ''}`, onclick: () => { aba = id; desenharAbas(); carregar(); } }, t));
  }

  function previaArquivos(arqs = []) {
    const fs = [].concat(arqs || []).filter((x) => typeof x === 'string');
    if (!fs.length) return null;
    return h('div', { class: 'mesa-arquivos' }, fs.slice(0, 12).map((f) => h('button', { class: 'msg-anexo', title: f, onclick: () => api('sistema.abrir', f) },
      ehImagem(f) ? h('img', { src: url(f), alt: nome(f) }) : ehVideo(f) ? h('video', { src: url(f), muted: true, preload: 'metadata' }) : h('div', { class: 'ma-ic' }, icone('nota')),
      h('span', {}, nome(f)))));
  }

  function resumoDados(tipo, d = {}) {
    const linhas = [];
    if (tipo === 'post') {
      linhas.push(`${d.rede || ''}${d.tipo ? ' · ' + d.tipo : ''}${d.perfis?.length ? ' · perfis: ' + [].concat(d.perfis).join(', ') : ''}`);
      if (d.agendarPara) linhas.push(`Agendar para ${fmtData(d.agendarPara, { dateStyle: 'short', timeStyle: 'short' })}`);
    }
    if (tipo === 'evento' && d.onde) linhas.push(`Agenda: ${d.onde === 'outlook' ? 'Outlook' : 'Google'}${d.teams ? ' · com Teams' : ''}`);
    if (tipo === 'email' && d.origem) linhas.push(`Conta: ${d.origem === 'outlook' ? 'Outlook' : 'Gmail'}`);
    if (tipo === 'calendario') linhas.push([d.calendario, d.canal, d.formato, d.status].filter(Boolean).join(' · '));
    if (tipo === 'nota' && d.pasta) linhas.push(`Pasta: ${d.pasta}`);
    return linhas.filter(Boolean).map((l) => h('div', { class: 'small muted' }, l));
  }

  function editor(tipo, d, campos) {
    const box = h('div', { class: 'mesa-campos' });
    for (const k of EDITAVEIS[tipo] || []) {
      if (d[k] === undefined || d[k] === null || typeof d[k] === 'object') continue;
      const v = String(d[k]);
      const longo = v.length > 70 || ['corpo', 'conteudo', 'legenda', 'instrucoes', 'roteiro', 'texto', 'porque', 'descricao'].includes(k);
      const inp = longo ? h('textarea', { rows: Math.min(14, Math.max(3, Math.ceil(v.length / 90) + v.split('\n').length)) }, v) : h('input', { type: 'text', value: v });
      inp.value = v;
      campos[k] = inp;
      box.append(h('label', { class: 'mesa-campo' }, h('span', {}, tipo === 'whatsapp' && k === 'texto' ? 'Mensagem' : (ROTULO[k] || k)), inp));
    }
    return box;
  }

  function cartao(it) {
    const campos = {};
    const d = it.dados || {};
    const pend = it.status === 'pendente';
    const cab = h('div', { class: 'row between', style: { flexWrap: 'nowrap', alignItems: 'flex-start' } },
      h('div', { class: 'row', style: { flexWrap: 'nowrap', gap: '10px', alignItems: 'flex-start' } }, h('div', { class: 'mesa-ic' }, icone(TIPO_IC[it.tipo] || 'nota')),
        h('div', {}, h('div', { class: 'mesa-titulo' }, it.titulo),
          h('div', { class: 'small muted' }, [tipos[it.tipo] || it.tipo, nomeAgente(it.agenteId), it.origem === 'rotina' ? 'rotina automática' : it.origem === 'aprendizado' ? 'aprendido com você' : null, fmtData(it.criadoEm, { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })].filter(Boolean).join(' · ')))),
      h('span', { class: `chip mesa-st-${it.status}` }, { pendente: 'esperando', ajustando: 'ajustando…', executando: 'executando…', aprovado: 'aprovado', descartado: 'descartado', substituido: 'substituído' }[it.status] || it.status));
    const corpo = h('div', { class: 'mesa-corpo' });
    if (it.resumo) corpo.append(h('div', { class: 'mesa-resumo' }, md(it.resumo)));
    corpo.append(...resumoDados(it.tipo, d));
    if (it.tipo === 'pacote') {
      corpo.append(h('div', { class: 'mesa-pacote' }, (d.itens || []).map((s) => h('div', { class: 'mesa-sub' },
        h('div', { class: 'row', style: { gap: '8px', flexWrap: 'nowrap' } }, icone(TIPO_IC[s.tipo] || 'nota', 16), h('b', {}, s.titulo || tipos[s.tipo] || s.tipo), h('span', { class: 'small muted' }, tipos[s.tipo] || s.tipo)),
        ...resumoDados(s.tipo, s.dados || {}),
        s.dados?.legenda || s.dados?.corpo || s.dados?.conteudo ? h('div', { class: 'small mesa-trecho' }, String(s.dados.legenda || s.dados.corpo || s.dados.conteudo).slice(0, 400)) : null,
        previaArquivos(s.dados?.arquivos || s.dados?.arquivo)))));
    } else if (pend) corpo.append(editor(it.tipo, d, campos));
    else {
      const txt = d.legenda || d.corpo || d.conteudo || d.texto || d.instrucoes;
      if (txt) corpo.append(h('div', { class: 'small mesa-trecho' }, String(txt).slice(0, 600)));
    }
    corpo.append(previaArquivos(d.arquivos || d.arquivo));
    if (it.erroExecucao) corpo.append(h('div', { class: 'mesa-erro' }, `Última tentativa falhou: ${it.erroExecucao}`));
    if (it.status === 'aprovado' && it.resultado?.caminho) corpo.append(h('div', { class: 'small muted' }, `Salvo em ${it.resultado.caminho}`));
    if (it.status === 'aprovado' && it.resultado?.itens) corpo.append(h('div', { class: 'small muted' }, it.resultado.itens.map((x) => `${x.ok ? 'feito' : 'falhou'}: ${x.titulo}${x.erro ? ` (${x.erro})` : ''}`).join(' · ')));

    const card = h('div', { class: `card mesa-item ${pend ? '' : 'mesa-feito'}` }, cab, corpo);
    if (pend) {
      const aprovarBtn = h('button', { class: 'btn pri sm', onclick: async () => {
        const editados = {};
        for (const [k, inp] of Object.entries(campos)) if (inp.value !== String(d[k])) editados[k] = inp.value;
        aprovarBtn.disabled = true; aprovarBtn.textContent = 'Executando…';
        try {
          const r = await api('mesa.aprovar', it.id, Object.keys(editados).length ? editados : undefined);
          const falhas = r.resultado?.itens?.filter((x) => !x.ok) || [];
          toast(falhas.length ? `Aprovado, mas ${falhas.length} parte(s) falharam. Veja no histórico.` : (r.resultado?.mensagem || 'Aprovado e feito.'), falhas.length ? 'err' : 'ok');
          carregar();
        } catch (e) { toast(e.message, 'err'); aprovarBtn.disabled = false; aprovarBtn.textContent = 'Aprovar'; }
      } }, icone('ok', 16), 'Aprovar');
      card.append(h('div', { class: 'row mesa-acoes' }, aprovarBtn,
        h('button', { class: 'btn sm', onclick: () => pedirAjuste(it) }, 'Ajustar'),
        h('button', { class: 'btn sm ghost', onclick: async () => { await api('mesa.descartar', it.id); toast('Descartado'); carregar(); } }, 'Descartar'),
        it.conversaId ? h('button', { class: 'btn sm ghost', onclick: () => ir('chat', { conversa: it.conversaId }) }, 'Ver conversa') : null));
    }
    return card;
  }

  function pedirAjuste(it) {
    modal((fechar) => {
      const ta = h('textarea', { rows: 4, placeholder: 'Ex.: deixe a legenda mais curta e termine com uma pergunta; mude o horário para 18h.' });
      setTimeout(() => ta.focus(), 50);
      return [h('h2', {}, 'O que ajustar?'), h('p', { class: 'muted small' }, `“${it.titulo}” volta para o agente com o seu pedido. A nova versão aparece aqui na Mesa.`), ta,
        h('div', { class: 'row', style: { justifyContent: 'flex-end', marginTop: '10px' } }, h('button', { class: 'btn', onclick: fechar }, 'Cancelar'),
          h('button', { class: 'btn pri', onclick: async () => { try { await api('mesa.ajustar', it.id, ta.value); fechar(); toast('Pedido enviado. Aviso quando a nova versão chegar.'); carregar(); } catch (e) { toast(e.message, 'err'); } } }, 'Pedir ajuste'))];
    });
  }

  async function carregar() {
    const itens = await api('mesa.listar', { status: aba === 'pendentes' ? 'pendente' : 'historico' });
    lista.innerHTML = '';
    if (!itens.length) {
      lista.append(h('div', { class: 'card' }, empty('mesa', aba === 'pendentes' ? 'Nada esperando você. Quando um agente ou uma rotina preparar posts, e-mails, eventos ou notas, eles aparecem aqui.' : 'Nada no histórico ainda.')));
      return;
    }
    if (aba === 'pendentes' && itens.filter((i) => i.status === 'pendente').length > 1) {
      lista.append(h('div', { class: 'row', style: { justifyContent: 'flex-end', marginBottom: '8px' } }, h('span', { class: 'small muted' }, `${itens.length} itens`)));
    }
    lista.append(...itens.slice(0, 120).map(cartao));
  }

  desenharAbas();
  await carregar();
  const off = on('mesa', () => { if (aba === 'pendentes') carregar(); });
  return () => off();
}
