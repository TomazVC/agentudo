import { h, api, on, icone, toast, modal, confirmar, sw, pageHead, empty, fmtData, select } from '../lib.js';

// Rotinas automáticas: o Agentudo faz sozinho no horário e avisa. O que tiver efeito externo fica na Mesa.
const DIAS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

export default async function rotinas(el, { ir }) {
  let agentes = [];
  try { agentes = await api('agentes.listar'); } catch {}
  const lista = h('div', { class: 'rotinas-lista' });
  el.append(pageHead('Rotinas', 'Tarefas que o Agentudo faz sozinho no horário certo e depois avisa. Envios, posts e eventos ficam esperando você na Mesa de aprovação.',
    h('button', { class: 'btn pri', onclick: () => editar({ quando: { freq: 'semanal', dias: [1], hora: '08:00' }, ativa: true }) }, 'Nova rotina')), lista,
  h('p', { class: 'small muted', style: { marginTop: '12px' } }, 'As rotinas rodam com o Agentudo aberto (ele fica na bandeja do sistema ao fechar a janela). Se o computador estiver desligado no horário, a rotina roda quando ele ligar, no mesmo dia.'));

  async function carregar() {
    const [l, modelos] = await Promise.all([api('rotinas.listar'), api('rotinas.modelos')]);
    lista.innerHTML = '';
    if (!l.length) lista.append(h('div', { class: 'card' }, empty('rotina', 'Nenhuma rotina ainda.')));
    for (const r of l) {
      const ult = r.ultimoResultado;
      lista.append(h('div', { class: `card rotina ${r.ativa ? '' : 'rotina-off'}` },
        h('div', { class: 'row between', style: { flexWrap: 'nowrap', alignItems: 'flex-start' } },
          h('div', { class: 'grow' },
            h('div', { class: 'row', style: { gap: '8px' } }, h('b', {}, r.nome), r.rodando ? h('span', { class: 'chip' }, 'rodando agora…') : null),
            h('div', { class: 'small', style: { fontWeight: 700, margin: '2px 0' } }, r.quandoTexto, r.agenteId ? ` · ${agentes.find((a) => a.id === r.agenteId)?.nome || r.agenteId}` : ''),
            r.descricao ? h('div', { class: 'small muted' }, r.descricao) : null,
            ult ? h('div', { class: 'small muted rotina-ult' }, `Última vez: ${fmtData(ult.em, { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })} · ${ult.ok ? 'concluída' : 'falhou'}${ult.novosNaMesa ? ` · ${ult.novosNaMesa} na Mesa` : ''}`,
              ult.conversaId ? h('button', { class: 'linkbtn', onclick: () => ir('chat', { conversa: ult.conversaId }) }, 'ver o resultado') : null) : null),
          sw(r.ativa, async (v) => { await api('rotinas.alternar', r.id, v); toast(v ? 'Rotina ligada' : 'Rotina desligada'); carregar(); })),
        h('div', { class: 'row', style: { marginTop: '10px', gap: '6px' } },
          h('button', { class: 'btn sm', disabled: Boolean(r.rodando), onclick: async () => { await api('rotinas.executarAgora', r.id); toast('Rodando agora. Aviso quando terminar.'); setTimeout(carregar, 600); } }, 'Rodar agora'),
          h('button', { class: 'btn sm ghost', onclick: () => editar(r) }, 'Editar'),
          h('button', { class: 'btn sm ghost', onclick: async () => { if (await confirmar(`Apagar a rotina “${r.nome}”?`)) { await api('rotinas.remover', r.id); carregar(); } } }, 'Apagar'))));
    }
    const faltando = modelos.filter((m) => !l.some((r) => r.modelo === m.id));
    if (faltando.length) {
      lista.append(h('div', { class: 'card' }, h('h2', {}, 'Modelos'), h('div', { class: 'list' }, faltando.map((m) => h('div', { class: 'li' },
        h('div', { class: 'grow' }, h('div', { class: 't' }, m.nome), h('div', { class: 'd' }, `${m.quandoTexto} · ${m.descricao}`)),
        h('button', { class: 'btn sm', onclick: async () => { await api('rotinas.restaurarModelo', m.id); carregar(); } }, 'Adicionar'))))));
    }
  }

  function editar(r) {
    const q = structuredClone(r.quando || { freq: 'semanal', dias: [1], hora: '08:00' });
    modal((fechar) => {
      const nome = h('input', { type: 'text', value: r.nome || '', placeholder: 'Ex.: Resumo dos e-mails' });
      const prompt = h('textarea', { rows: 6, placeholder: 'O que o Agentudo deve fazer, como um pedido completo. Ex.: Leia os e-mails importantes de ontem e me diga o que precisa de resposta; deixe os rascunhos na Mesa.' }, r.prompt || '');
      prompt.value = r.prompt || '';
      const freq = select([['diaria', 'Todo dia'], ['semanal', 'Dias da semana'], ['mensal', 'Uma vez por mês'], ['trimestral', 'Uma vez por trimestre']], q.freq);
      const hora = h('input', { type: 'time', value: q.hora || '08:00' });
      const diaMes = h('input', { type: 'number', min: 1, max: 28, value: q.diaMes || 1, style: { width: '80px' } });
      const agente = select([['', 'Agentudo (geral)'], ...agentes.map((a) => [a.id, `${a.nome} — ${a.cargo}`])], r.agenteId || '');
      const dias = new Set(q.dias || []);
      const diasBox = h('div', { class: 'row', style: { gap: '4px' } });
      const desenharDias = () => { diasBox.innerHTML = ''; DIAS.forEach((t, i) => diasBox.append(h('button', { type: 'button', class: `btn sm ${dias.has(i) ? 'pri' : ''}`, onclick: () => { dias.has(i) ? dias.delete(i) : dias.add(i); desenharDias(); } }, t))); };
      desenharDias();
      const linhaDias = h('label', { class: 'mesa-campo' }, h('span', {}, 'Dias'), diasBox);
      const linhaMes = h('label', { class: 'mesa-campo' }, h('span', {}, 'Dia do mês'), diaMes);
      const atualizar = () => { linhaDias.style.display = freq.value === 'semanal' ? '' : 'none'; linhaMes.style.display = ['mensal', 'trimestral'].includes(freq.value) ? '' : 'none'; };
      freq.addEventListener('change', atualizar); atualizar();
      return [h('h2', {}, r.id ? 'Editar rotina' : 'Nova rotina'),
        h('label', { class: 'mesa-campo' }, h('span', {}, 'Nome'), nome),
        h('label', { class: 'mesa-campo' }, h('span', {}, 'O que fazer'), prompt),
        h('div', { class: 'row', style: { gap: '12px', alignItems: 'flex-end' } }, h('label', { class: 'mesa-campo' }, h('span', {}, 'Quando'), freq), h('label', { class: 'mesa-campo' }, h('span', {}, 'Hora'), hora)),
        linhaDias, linhaMes,
        r.especial ? null : h('label', { class: 'mesa-campo' }, h('span', {}, 'Quem faz'), agente),
        h('div', { class: 'row', style: { justifyContent: 'flex-end', marginTop: '12px' } }, h('button', { class: 'btn', onclick: fechar }, 'Cancelar'),
          h('button', { class: 'btn pri', onclick: async () => {
            try {
              await api('rotinas.salvar', { ...r, nome: nome.value, prompt: prompt.value, agenteId: agente.value || null, quando: { freq: freq.value, hora: hora.value, dias: [...dias].sort(), diaMes: Number(diaMes.value) } });
              fechar(); toast('Rotina salva'); carregar();
            } catch (e) { toast(e.message, 'err'); }
          } }, 'Salvar'))];
    }, { largo: true });
  }

  await carregar();
  const off = on('rotina', () => carregar());
  return () => off();
}
