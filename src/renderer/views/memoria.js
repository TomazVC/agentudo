import { h, icone, api, pageHead, modal, field, input, select, tentar, empty, fmtData, fmtNum, md, toast, confirmar, sw, opt, dropZone } from '../lib.js';

const ABAS = [['notas', 'Notas'], ['entrada', 'Caixa de entrada'], ['painel', 'Painel'], ['decisoes', 'Decisões e previsões'], ['privacidade', 'Privacidade e automação']];
const TIPO_ICONE = { texto: 'nota', pdf: 'nota', documento: 'nota', imagem: 'imagem', audio: 'voz', video: 'filme', link: 'referencias', email: 'email' };
const TIPO_ROTULO = { texto: 'texto', pdf: 'PDF', documento: 'documento', imagem: 'imagem', audio: 'áudio', video: 'vídeo', link: 'link', email: 'e-mail' };
const STATUS_ROTULO = { aberta: 'aberta', revisada: 'revisada', acertou: 'acertou', errou: 'errou', parcial: 'acertou em parte' };

export default async function memoria(el, { ir, params = {} } = {}) {
  params = params || {};
  const st = await api('memoria.stats');
  const abasValidas = ABAS.map(([k]) => k);
  let aba = params.nota ? 'notas' : abasValidas.includes(params.aba) ? params.aba : 'notas';
  const tabs = h('div', { class: 'tabs mem-abas' });
  const corpo = h('div', { class: 'mem-corpo' });

  el.append(
    pageHead('Memória', st.disponivel ? `Memória conectada · ${st.notas} notas · ${st.reunioes} reuniões · ${st.sessoes} sessões` : 'Pasta de memória não encontrada. Ajuste em Configurações.',
      h('button', { class: 'btn', onclick: async () => { await tentar(() => api('memoria.reindex'), 'Memória reindexada'); ir('memoria', { aba }); } }, 'Reindexar'),
      h('button', { class: 'btn', onclick: () => checkpoint() }, 'Checkpoint'),
      h('button', { class: 'btn pri', onclick: () => novaNota() }, '+ Nova nota')),
    h('div', { class: 'mem-topo' }, tabs),
    corpo,
  );

  function desenharTabs() {
    tabs.innerHTML = '';
    for (const [k, l] of ABAS) tabs.append(h('button', { class: `tab ${aba === k ? 'on' : ''}`, onclick: () => { aba = k; desenharTabs(); mostrar(); } }, l));
  }

  async function mostrar() {
    corpo.innerHTML = '';
    const fn = { notas: abaNotas, entrada: abaEntrada, painel: abaPainel, decisoes: abaDecisoes, privacidade: abaPrivacidade }[aba];
    try { await fn(corpo); } catch (e) { corpo.append(h('div', { class: 'card' }, empty('memoria', `Não consegui carregar: ${e.message}`))); }
  }

  // ---------------- leitor de nota (compartilhado) ----------------
  async function abrir(caminho) {
    const texto = await api('memoria.ler', caminho);
    modal((fechar) => [
      h('div', { class: 'row between' }, h('div', { class: 'mono muted' }, caminho), h('div', { class: 'row' },
        h('button', { class: 'btn sm', onclick: () => api('memoria.abrirNoObsidian', caminho) }, 'Abrir no Obsidian'),
        h('button', { class: 'btn sm', onclick: () => { fechar(); ir('chat', { texto: `Leia a nota "${caminho}" (use ler_nota) e me dê um resumo com pontos de ação.` }); } }, 'Resumir'),
        h('button', { class: 'btn sm', onclick: fechar }, 'Fechar'))),
      h('hr'), md((texto || 'Nota não encontrada ou vazia.').replace(/^---[\s\S]*?---\n/, '')),
    ], { largo: true });
  }

  // ---------------- Notas ----------------
  let subAba = 'recentes';
  async function abaNotas(alvo) {
    const busca = h('input', { type: 'search', placeholder: 'Buscar no segundo cérebro (projetos, pessoas, decisões, reuniões)' });
    const res = h('div', { class: 'list' });
    const sub = h('div', { class: 'tabs' });
    alvo.append(h('div', { class: 'card', style: { marginBottom: '16px' } }, busca), h('div', { class: 'row between', style: { marginBottom: '10px' } }, sub), h('div', { class: 'card' }, res));
    const subs = [['recentes', 'Recentes'], ['agentudo', 'Minhas notas'], ['pessoas', 'Pessoas e projetos'], ['respostas', 'Respostas salvas'], ['reunioes', 'Reuniões'], ['sessoes', 'Sessões'], ['base', 'Contexto base']];
    const desenharSub = () => { sub.innerHTML = ''; for (const [k, l] of subs) sub.append(h('button', { class: `tab ${subAba === k ? 'on' : ''}`, onclick: () => { subAba = k; busca.value = ''; desenharSub(); carregar(); } }, l)); };

    function linha(n) {
      return h('div', { class: 'li', style: { cursor: 'pointer' }, onclick: () => abrir(n.caminho) },
        h('span', {}, n.caminho.startsWith('Reunioes') ? icone('reuniao') : n.caminho.startsWith('Codex/Sessoes') ? icone('pino') : /\/Pessoas\//.test(n.caminho) ? icone('pessoa') : icone('nota')),
        h('div', { class: 'grow' }, h('div', { class: 't' }, n.titulo), h('div', { class: 'd' }, n.trecho || n.caminho)),
        h('span', { class: 'small muted' }, fmtData(n.modificado)));
    }

    async function carregar() {
      res.innerHTML = '';
      if (!st.disponivel) { res.append(empty('memoria', 'Aponte o caminho do vault em Configurações > Memória.', h('button', { class: 'btn', onclick: () => ir('config') }, 'Abrir configurações'))); return; }
      const q = busca.value.trim();
      let lista;
      if (q) lista = await api('memoria.buscar', q, 30);
      else if (subAba === 'base') lista = ['CONTEXTO.md', 'PROTOCOLO.md', 'INDICE.md', 'DECISOES.md', 'APRENDIZADOS.md', 'INTEGRACOES.md'].map((c) => ({ caminho: c, titulo: c.replace('.md', '') }));
      else {
        const c = await api('config.get');
        const p = c.pastaNotas || 'Agentudo';
        if (subAba === 'pessoas') {
          lista = [];
          for (const pasta of ['Pessoas', 'Projetos', 'Clientes', 'Assuntos']) lista.push(...(await api('memoria.listar', { pasta: `${p}/${pasta}/`, limite: 80 })));
          lista.sort((a, b) => String(b.modificado).localeCompare(String(a.modificado)));
        } else {
          const pasta = { recentes: '', agentudo: `${p}/`, respostas: `${p}/Respostas/`, reunioes: 'Reunioes/', sessoes: 'Codex/Sessoes/' }[subAba];
          lista = await api('memoria.listar', { pasta, limite: 80 });
        }
      }
      if (!lista.length) res.append(empty('referencias', q ? 'Nada encontrado para essa busca.' : 'Nenhuma nota aqui ainda.'));
      else res.append(...lista.map(linha));
    }

    let t;
    busca.addEventListener('input', () => { clearTimeout(t); t = setTimeout(carregar, 250); });
    desenharSub();
    await carregar();
  }

  // ---------------- Caixa de entrada ----------------
  async function abaEntrada(alvo) {
    const lista = h('div', { class: 'list' });
    const resultado = h('div', { class: 'mem-resultado' });
    const texto = h('textarea', { rows: 4, placeholder: 'Cole aqui um texto, uma anotação, um trecho de conversa...' });
    const link = input('', { placeholder: 'https://...' });
    const titulo = input('', { placeholder: 'Opcional' });

    async function jogar(o, msg) {
      const r = await tentar(() => api('entrada.jogar', o));
      if (!r) return;
      toast(msg || `${r.itens.length} item(ns) na caixa de entrada`);
      if (r.erros?.length) toast(`Não entrou: ${r.erros.map((e) => e.arquivo).join(', ')}`, 'err');
      carregar();
    }

    const zona = dropZone('Jogar na memória: qualquer arquivo (PDF, Word, imagem, áudio, vídeo, e-mail...)', null, (arqs) => jogar({ arquivos: Array.isArray(arqs) ? arqs : [arqs] }), { multi: true });
    zona.classList.add('mem-drop');

    const btnOrg = h('button', { class: 'btn pri', onclick: async () => {
      btnOrg.disabled = true; btnOrg.textContent = 'Organizando...';
      resultado.innerHTML = ''; resultado.append(h('div', { class: 'muted small' }, 'Lendo o material e atualizando as páginas. Isso pode levar alguns minutos.'));
      const r = await tentar(() => api('memoria.organizar'));
      btnOrg.disabled = false; btnOrg.textContent = 'Organizar agora';
      resultado.innerHTML = '';
      if (r) resultado.append(cardResultado(r));
      carregar();
    } }, 'Organizar agora');

    const btnColetar = h('button', { class: 'btn', onclick: async () => {
      btnColetar.disabled = true;
      const r = await tentar(() => api('memoria.coletar'));
      btnColetar.disabled = false;
      if (r) {
        const n = r.reunioes + r.conversas + r.emails;
        toast(n ? `Entraram ${n} novidade(s): ${r.reunioes} reunião(ões), ${r.conversas} conversa(s), ${r.emails} e-mail(s)` : 'Nenhuma novidade nova');
        if (r.avisos?.length) toast(r.avisos.join(' · '), 'err');
        carregar();
      }
    } }, 'Buscar novidades (reuniões, conversas, e-mails)');

    alvo.append(
      h('div', { class: 'card mem-entrada' },
        h('h2', {}, 'Jogar na memória'),
        h('p', { class: 'muted small' }, 'Tudo o que entra aqui fica guardado exatamente como chegou, em Entrada/AAAA-MM-DD, como somente leitura. O organizador lê esse material e cria ou atualiza as páginas de pessoas, projetos, clientes e assuntos, sempre com link para a fonte.'),
        zona,
        h('div', { class: 'grid g2 mem-campos' },
          h('div', { class: 'stack' }, field('Texto', texto)),
          h('div', { class: 'stack' }, field('Link', link, 'a página é lida e guardada junto'), field('Título', titulo),
            h('div', { class: 'row', style: { justifyContent: 'flex-end' } }, h('button', { class: 'btn', onclick: async () => {
              if (!texto.value.trim() && !link.value.trim()) return toast('Escreva um texto ou cole um link.', 'err');
              await jogar({ texto: texto.value, link: link.value, titulo: titulo.value });
              texto.value = ''; link.value = ''; titulo.value = '';
            } }, 'Guardar na caixa de entrada'))))),
      h('div', { class: 'row mem-acoes' }, btnOrg, btnColetar),
      resultado,
      h('div', { class: 'card' }, h('h3', {}, 'O que chegou'), lista),
    );

    async function carregar() {
      lista.innerHTML = '';
      const itens = await api('entrada.listar');
      if (!itens.length) { lista.append(empty('pasta', 'A caixa de entrada está vazia. Arraste arquivos acima ou guarde um texto ou link.')); return; }
      for (const it of itens.slice(0, 150)) {
        const pill = it.status === 'processado' ? h('span', { class: 'pill ok' }, 'processado') : it.status === 'erro' ? h('span', { class: 'pill err', title: it.erro || '' }, 'erro') : h('span', { class: 'pill warn' }, 'aguardando');
        lista.append(h('div', { class: 'li' },
          h('span', {}, icone(TIPO_ICONE[it.tipo] || 'nota')),
          h('div', { class: 'grow', style: { cursor: 'pointer' }, onclick: () => (/\.md$/i.test(it.caminho) ? abrir(it.caminho) : api('sistema.abrir', it.absoluto)) },
            h('div', { class: 't' }, it.titulo || it.caminho),
            h('div', { class: 'd' }, it.erro && !it.processado ? `Erro: ${it.erro}` : it.resumo || `${TIPO_ROTULO[it.tipo] || it.tipo} · ${it.caminho}`)),
          it.status === 'erro' ? h('button', { class: 'btn sm', onclick: async () => { await tentar(() => api('entrada.tentarDeNovo', it.id), 'Vai entrar na próxima organização'); carregar(); } }, 'Tentar de novo') : null,
          h('span', { class: 'small muted' }, fmtData(it.recebidoEm)),
          pill));
      }
    }
    await carregar();
  }

  function cardResultado(r) {
    return h('div', { class: 'card mem-res-card' },
      h('h3', {}, r.processados ? 'Memória organizada' : 'Nada novo para organizar'),
      h('div', { class: 'grid g4' },
        stat(r.processados, 'itens processados'), stat(r.paginasCriadas, 'páginas criadas'), stat(r.paginasAtualizadas, 'páginas atualizadas'), stat(r.pendencias, 'pendências novas')),
      r.restantes ? h('p', { class: 'small muted' }, `Ainda há ${r.restantes} item(ns) aguardando. Clique em Organizar agora de novo para continuar.`) : null,
      r.erros?.length ? h('div', { class: 'mem-erros' }, h('div', { class: 'small' }, 'Com erro:'), ...r.erros.map((e) => h('div', { class: 'small muted' }, `${e.item}: ${e.erro}`))) : null);
  }

  function stat(n, l) { return h('div', { class: 'mem-stat' }, h('div', { class: 'n' }, fmtNum(n)), h('div', { class: 'l' }, l)); }

  // ---------------- Painel ----------------
  async function abaPainel(alvo) {
    const p = await api('memoria.painel');
    if (!p.disponivel) { alvo.append(h('div', { class: 'card' }, empty('memoria', 'Aponte a pasta de memória em Configurações para ver o painel.'))); return; }
    const max = Math.max(1, ...p.semanas.map((s) => Math.max(s.criadas, s.modificadas)));
    const barras = h('div', { class: 'mem-grafico' }, ...p.semanas.map((s) => h('div', { class: 'mem-col', title: `Semana de ${fmtData(s.inicio)}: ${s.criadas} criada(s), ${s.modificadas} modificada(s)` },
      h('div', { class: 'mem-barras' },
        h('div', { class: 'mem-barra criadas', style: { height: `${(s.criadas / max) * 100}%` } }),
        h('div', { class: 'mem-barra modificadas', style: { height: `${(s.modificadas / max) * 100}%` } })),
      h('div', { class: 'mem-rot' }, s.inicio.slice(8, 10) + '/' + s.inicio.slice(5, 7)))));
    const tipos = p.paginasPorTipo;
    alvo.append(
      h('div', { class: 'grid g4 mem-stats' },
        h('div', { class: 'card stat' }, h('div', { class: 'n' }, fmtNum(p.totalNotas)), h('div', { class: 'l' }, 'notas na memória')),
        h('div', { class: 'card stat' }, h('div', { class: 'n' }, fmtNum(p.totalPaginas)), h('div', { class: 'l' }, `páginas organizadas: ${tipos.pessoa} pessoas, ${tipos.projeto} projetos, ${tipos.cliente} clientes, ${tipos.assunto} assuntos`)),
        h('div', { class: 'card stat' }, h('div', { class: 'n' }, fmtNum(p.wikiLinks)), h('div', { class: 'l' }, 'ligações entre notas')),
        h('div', { class: 'card stat click', onclick: () => { aba = 'entrada'; desenharTabs(); mostrar(); } }, h('div', { class: 'n' }, fmtNum(p.entrada.pendentes)), h('div', { class: 'l' }, `aguardando na caixa de entrada (${p.entrada.semana} chegaram nesta semana)`)),
        h('div', { class: 'card stat' }, h('div', { class: 'n' }, fmtNum(p.paginasAtualizadasSemana)), h('div', { class: 'l' }, 'páginas atualizadas nesta semana')),
        h('div', { class: 'card stat' }, h('div', { class: 'n' }, fmtNum(p.pendenciasAbertas)), h('div', { class: 'l' }, 'pendências em aberto')),
        h('div', { class: 'card stat' }, h('div', { class: 'n' }, fmtNum(p.respostasSalvas)), h('div', { class: 'l' }, 'respostas salvas')),
        h('div', { class: 'card stat click', onclick: () => { aba = 'decisoes'; desenharTabs(); mostrar(); } }, h('div', { class: 'n' }, fmtNum(p.decisoesAbertas + p.previsoesAbertas)), h('div', { class: 'l' }, `${p.decisoesAbertas} decisões e ${p.previsoesAbertas} previsões abertas${p.vencidas ? `, ${p.vencidas} para conferir` : ''}`))),
      h('div', { class: 'card mem-cresc' },
        h('div', { class: 'row between' }, h('h3', {}, 'Crescimento nas últimas 12 semanas'),
          h('div', { class: 'row small muted' }, h('span', { class: 'mem-leg criadas' }), 'criadas', h('span', { class: 'mem-leg modificadas' }), 'modificadas')),
        barras),
      h('div', { class: 'grid g2' },
        h('div', { class: 'card' }, h('h3', {}, 'Páginas mais ligadas'),
          p.maisLigadas.length ? h('div', { class: 'list' }, ...p.maisLigadas.map((x) => h('div', { class: 'li', style: { cursor: 'pointer' }, onclick: () => abrir(x.caminho) },
            h('div', { class: 'grow' }, h('div', { class: 't' }, x.titulo), h('div', { class: 'd' }, x.caminho)), h('span', { class: 'pill' }, `${x.links} ligações`))))
            : empty('', 'Ainda não há ligações entre notas.')),
        h('div', { class: 'card' }, h('h3', {}, 'Chegou nesta semana'),
          p.entrada.recentes.length ? h('div', { class: 'list' }, ...p.entrada.recentes.map((x) => h('div', { class: 'li' },
            h('span', {}, icone(TIPO_ICONE[x.tipo] || 'nota')),
            h('div', { class: 'grow' }, h('div', { class: 't' }, x.titulo), h('div', { class: 'd' }, fmtData(x.recebidoEm))),
            h('span', { class: `pill ${x.processado ? 'ok' : 'warn'}` }, x.processado ? 'processado' : 'aguardando'))))
            : empty('', 'Nada chegou nesta semana.'))),
    );
  }

  // ---------------- Decisões e previsões ----------------
  let filtroStatus = 'aberta';
  let filtroTipo = '';
  async function abaDecisoes(alvo) {
    const lista = h('div', { class: 'list' });
    const filtros = h('div', { class: 'tabs' });
    const selTipo = select([['', 'Decisões e previsões'], ['decisao', 'Só decisões'], ['previsao', 'Só previsões']], filtroTipo, { onchange: (e) => { filtroTipo = e.target.value; carregar(); } });
    selTipo.classList.add('mem-sel');
    const opcoesFiltro = [['aberta', 'Abertas'], ['vencidas', 'Para conferir'], ['fechadas', 'Conferidas'], ['todas', 'Todas']];
    const desenharFiltros = () => { filtros.innerHTML = ''; for (const [k, l] of opcoesFiltro) filtros.append(h('button', { class: `tab ${filtroStatus === k ? 'on' : ''}`, onclick: () => { filtroStatus = k; desenharFiltros(); carregar(); } }, l)); };

    // formulário
    const tipo = select([['decisao', 'Decisão'], ['previsao', 'Previsão']], 'decisao');
    const texto = h('textarea', { rows: 2, placeholder: 'O que foi decidido, ou o que você acha que vai acontecer' });
    const porque = input('', { placeholder: 'Motivo, contexto, alternativas' });
    const conf = h('input', { type: 'number', min: 0, max: 100, value: 70 });
    const data = h('input', { type: 'date' });
    const campoConf = field('Confiança (0 a 100)', conf);
    const rotData = h('span', {}, 'Revisar em');
    const campoData = h('label', { class: 'f' }, rotData, data);
    const ajustar = () => { const prev = tipo.value === 'previsao'; campoConf.style.display = prev ? '' : 'none'; rotData.textContent = prev ? 'Conferir em' : 'Revisar em'; data.placeholder = ''; };
    tipo.addEventListener('change', ajustar);
    ajustar();

    alvo.append(
      h('div', { class: 'card mem-form' },
        h('h3', {}, 'Registrar'),
        h('p', { class: 'small muted' }, 'Decisões ganham uma data para revisar se deram certo; previsões, um nível de confiança e uma data para conferir. Cada registro vira uma nota em Decisoes na memória.'),
        h('div', { class: 'grid g4' }, field('Tipo', tipo), campoConf, campoData, h('div')),
        field('Texto', texto), field('Por quê', porque),
        h('div', { class: 'row', style: { justifyContent: 'flex-end' } }, h('button', { class: 'btn pri', onclick: async () => {
          if (!texto.value.trim()) return toast('Escreva a decisão ou a previsão.', 'err');
          const prev = tipo.value === 'previsao';
          const d = prev ? { tipo: 'previsao', previsao: texto.value, confianca: Number(conf.value), conferirEm: data.value || undefined, porque: porque.value } : { tipo: 'decisao', decisao: texto.value, revisarEm: data.value || undefined, porque: porque.value };
          const r = await tentar(() => api('decisoes.registrar', d), prev ? 'Previsão registrada' : 'Decisão registrada');
          if (r) { texto.value = ''; porque.value = ''; data.value = ''; carregar(); }
        } }, 'Registrar'))),
      h('div', { class: 'row between', style: { margin: '6px 0 10px' } }, filtros, selTipo),
      h('div', { class: 'card' }, lista),
    );

    async function carregar() {
      lista.innerHTML = '';
      const regs = await api('decisoes.listar', { status: filtroStatus, tipo: filtroTipo || undefined });
      regs.sort((a, b) => Number(b.vencida) - Number(a.vencida) || String(a.revisarEm || a.conferirEm).localeCompare(String(b.revisarEm || b.conferirEm)));
      if (!regs.length) { lista.append(empty('alvo', filtroStatus === 'vencidas' ? 'Nada para conferir agora.' : 'Nenhum registro aqui ainda.')); return; }
      for (const r of regs) {
        const prev = r.tipo === 'previsao';
        const prazo = prev ? r.conferirEm : r.revisarEm;
        lista.append(h('div', { class: `li mem-dec ${r.vencida ? 'vencida' : ''}` },
          h('span', {}, icone(prev ? 'lampada' : 'alvo')),
          h('div', { class: 'grow' },
            h('div', { class: 't' }, prev ? r.previsao : r.decisao),
            h('div', { class: 'd' }, [prev ? `Previsão · confiança ${r.confianca}%` : 'Decisão', r.porque ? `por quê: ${r.porque}` : null, `${prev ? 'conferir' : 'revisar'} em ${fmtData(prazo)}`, r.aprendizado ? `aprendizado: ${r.aprendizado}` : null].filter(Boolean).join(' · '))),
          h('span', { class: `pill ${r.status === 'acertou' || r.status === 'revisada' ? 'ok' : r.status === 'errou' ? 'err' : r.vencida ? 'warn' : ''}` }, r.vencida ? 'para conferir' : STATUS_ROTULO[r.status] || r.status),
          r.nota ? h('button', { class: 'btn sm ghost', onclick: () => abrir(r.nota) }, 'Nota') : null,
          r.status === 'aberta' ? h('button', { class: `btn sm ${r.vencida ? 'pri' : ''}`, onclick: () => conferir(r) }, 'Conferir') : null,
          h('button', { class: 'btn sm ghost danger', onclick: async () => { if (await confirmar('Tirar este registro da lista? A nota na memória continua guardada.')) { await tentar(() => api('decisoes.remover', r.id), 'Registro removido'); carregar(); } } }, 'Remover')));
      }
    }

    function conferir(r) {
      const prev = r.tipo === 'previsao';
      const status = select(prev ? [['acertou', 'Acertou'], ['errou', 'Errou'], ['parcial', 'Acertou em parte']] : [['revisada', 'Revisada']], prev ? 'acertou' : 'revisada');
      const resultado = h('textarea', { rows: 3, placeholder: 'O que aconteceu de fato' });
      const aprendizado = h('textarea', { rows: 3, placeholder: 'O que você aprendeu e faria diferente' });
      modal((fechar) => [
        h('h2', {}, prev ? 'Conferir previsão' : 'Revisar decisão'),
        h('p', { class: 'muted' }, prev ? `${r.previsao} (confiança ${r.confianca}%)` : r.decisao),
        h('div', { class: 'stack' }, field('Resultado', status), field('O que aconteceu', resultado), field('Aprendizado', aprendizado)),
        h('div', { class: 'row', style: { justifyContent: 'flex-end', marginTop: '14px' } }, h('button', { class: 'btn', onclick: fechar }, 'Cancelar'),
          h('button', { class: 'btn pri', onclick: async () => {
            const ok = await tentar(() => api('decisoes.conferir', r.id, { status: status.value, resultado: resultado.value, aprendizado: aprendizado.value }), 'Registro atualizado');
            if (ok) { fechar(); carregar(); }
          } }, 'Salvar')),
      ]);
    }

    desenharFiltros();
    await carregar();
  }

  // ---------------- Privacidade e automação ----------------
  async function abaPrivacidade(alvo) {
    let cfg = await api('memoria.config.get');
    const salvar = async (patch) => { const r = await tentar(() => api('memoria.config.set', patch), 'Preferência salva'); if (r) cfg = r; };
    const exc = input((cfg.excecoes || []).join(', '), { placeholder: 'Ex.: seu nome, seu e-mail, nomes que podem aparecer' });
    exc.addEventListener('change', () => salvar({ excecoes: exc.value.split(/[,;\n]/).map((s) => s.trim()).filter(Boolean) }));
    alvo.append(
      h('div', { class: 'card' },
        h('h3', {}, 'Privacidade'),
        opt('Ocultar dados pessoais', 'Nas páginas organizadas e nas notas novas, troca e-mails, telefones e CPF/CNPJ por marcadores e pede ao organizador para usar só as iniciais de pessoas de terceiros. Empresas, você e as exceções abaixo continuam com o nome completo.',
          sw(cfg.ocultarDadosPessoais, (v) => salvar({ ocultarDadosPessoais: v }))),
        h('div', { class: 'mem-exc' }, field('Exceções', exc, 'nomes e e-mails que podem aparecer, separados por vírgula')),
        h('p', { class: 'small muted' }, 'Os originais da caixa de entrada nunca são alterados: eles continuam exatamente como chegaram, mesmo com esta opção ligada. A ocultação vale para o que o Agentudo escreve a partir deles.')),
      h('div', { class: 'card', style: { marginTop: '16px' } },
        h('h3', {}, 'Automação'),
        opt('Organizar a memória todo dia', 'Uma vez por dia o Agentudo busca novidades (reuniões do Granola e conversas marcadas para a memória) e organiza o que estiver na caixa de entrada.',
          sw(cfg.autoOrganizar, (v) => salvar({ autoOrganizar: v }))),
        opt('Coletar e-mails importantes', 'Inclui na coleta os e-mails marcados como importantes do último dia (Gmail) e os mais recentes da caixa de entrada (Outlook), se estiverem conectados. Só o assunto, o remetente e a prévia entram.',
          sw(cfg.coletarEmails, (v) => salvar({ coletarEmails: v })))),
    );
  }

  // ---------------- nova nota e checkpoint ----------------
  function novaNota() {
    const titulo = input('', { placeholder: 'Título' });
    const pasta = select(['Notas', 'Ideias', 'Roteiros', 'Referencias', 'Marketing', 'Reunioes', 'Diario'], 'Notas');
    const tags = input('', { placeholder: 'ex.: conteudo, linkedin' });
    const conteudo = h('textarea', { rows: 12, placeholder: 'Escreva em Markdown...' });
    modal((fechar) => [h('h2', {}, 'Nova nota'), h('div', { class: 'stack' }, field('Título', titulo), h('div', { class: 'grid g2' }, field('Pasta', pasta), field('Tags', tags, 'separadas por vírgula')), field('Conteúdo', conteudo)),
      h('div', { class: 'row', style: { justifyContent: 'flex-end', marginTop: '14px' } }, h('button', { class: 'btn', onclick: fechar }, 'Cancelar'),
        h('button', { class: 'btn pri', onclick: async () => { const r = await tentar(() => api('memoria.salvar', { titulo: titulo.value || 'Nota', conteudo: conteudo.value, pasta: pasta.value, tags: tags.value.split(',').map((s) => s.trim()).filter(Boolean) })); if (r) { toast(`Salvo em ${r.caminho}`); fechar(); if (aba === 'notas') mostrar(); } } }, 'Salvar'))]);
  }

  function checkpoint() {
    const campos = { titulo: input('', { placeholder: 'Ex.: Planejamento de conteúdo de dezembro' }), projeto: input('Agentudo — segundo cérebro') };
    const areas = Object.fromEntries(['aprendido', 'alterado', 'decisoes', 'hipoteses', 'pendencias', 'referencias'].map((k) => [k, h('textarea', { rows: 3, placeholder: 'Um item por linha' })]));
    const rot = { aprendido: 'Aprendido / fatos confirmados', alterado: 'Alterado e verificado', decisoes: 'Decisões', hipoteses: 'Hipóteses', pendencias: 'Pendências', referencias: 'Referências' };
    modal((fechar) => [h('h2', {}, 'Registrar checkpoint na memória'), h('p', { class: 'muted small' }, 'Grava um resumo da sessão na pasta de memória e atualiza o índice, se houver. Nunca inclua senhas ou tokens.'),
      h('div', { class: 'stack' }, field('Título', campos.titulo), field('Projeto', campos.projeto), ...Object.entries(areas).map(([k, a]) => field(rot[k], a))),
      h('div', { class: 'row', style: { justifyContent: 'flex-end', marginTop: '14px' } }, h('button', { class: 'btn', onclick: fechar }, 'Cancelar'),
        h('button', { class: 'btn pri', onclick: async () => {
          const d = { titulo: campos.titulo.value, projeto: campos.projeto.value, fontes: 'registro manual no Agentudo' };
          for (const [k, a] of Object.entries(areas)) d[k] = a.value.split('\n').map((s) => s.trim()).filter(Boolean);
          const r = await tentar(() => api('memoria.checkpoint', d)); if (r) { toast(`Checkpoint salvo: ${r.caminho}`); fechar(); }
        } }, 'Registrar'))], { largo: true });
  }

  desenharTabs();
  await mostrar();
  if (params.nota) abrir(params.nota).catch((e) => toast(e.message, 'err'));
}
