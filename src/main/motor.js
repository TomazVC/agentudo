// Motor de conversa: roda uma conversa com o agente no processo principal e grava em conversas.json.
// Usado pela tela Conversar, pelas rotinas automáticas, pelo atalho global e pelo trabalho em equipe.
const crypto = require('crypto');
const store = require('./store');

let janela = () => null; // () => BrowserWindow principal
let avisar = () => {};   // (titulo, corpo, extra) => notificação do sistema
const ouvintes = new Set(); // outras janelas (atalho global) que acompanham eventos

function configurar({ getJanela, notificar }) { if (getJanela) janela = getJanela; if (notificar) avisar = notificar; }
function ouvir(fn) { ouvintes.add(fn); return () => ouvintes.delete(fn); }
function emitir(canal, dados) {
  const w = janela();
  if (w && !w.isDestroyed()) w.webContents.send(canal, dados);
  for (const fn of ouvintes) { try { fn(canal, dados); } catch {} }
}

const conversas = {
  all: () => store.readJson('conversas.json', []),
  save: (c) => store.writeJson('conversas.json', c.slice(0, 300)),
};
// Grava relendo a lista (outra conversa pode ter mudado enquanto esta rodava).
function salvarConversa(c) { conversas.save([c, ...conversas.all().filter((x) => x.id !== c.id)]); }
function atualizarConversa(id, fn) {
  const todas = conversas.all();
  const c = todas.find((x) => x.id === id);
  if (!c) return null;
  fn(c);
  conversas.save([c, ...todas.filter((x) => x.id !== id)]);
  return c;
}
const ativas = new Map();

// Fontes da memória consultadas na resposta (para "Respostas salvas" citarem de onde veio).
function fontesDe(ev, fontes) {
  if (ev.tipo !== 'ferramenta') return;
  if (ev.nome === 'ler_nota' && ev.entrada?.caminho) fontes.add(`memória: ${ev.entrada.caminho}`);
  if (ev.nome === 'ler_documento' && ev.entrada?.caminho) fontes.add(`arquivo: ${ev.entrada.caminho}`);
  if (ev.nome === 'ler_reuniao' && ev.entrada?.id) fontes.add(`reunião: ${ev.entrada.id}`);
  if (ev.nome === 'usar_skill' && ev.entrada?.nome) fontes.add(`skill: ${ev.entrada.nome}`);
}

/**
 * Envia uma mensagem numa conversa (nova ou existente) e espera a resposta.
 * automatico: sem ninguém olhando (rotina): ações externas viram propostas na Mesa de aprovação.
 */
async function enviar({ id, texto, titulo, agenteId, anexos, mostrado, pastaSaida, automatico = false, origem = 'conversa', notificarAoFim } = {}) {
  const llm = require('./llm');
  const agora = () => new Date().toISOString();
  let c = id ? conversas.all().find((x) => x.id === id) : null;
  if (!c) c = { id: id || crypto.randomUUID(), titulo: (titulo || texto).split('\n')[0].slice(0, 70), agenteId: agenteId || null, origem, mensagens: [], criadoEm: agora() };
  c.mensagens.push({ role: 'user', content: texto, em: agora(), ...(anexos?.length ? { anexos } : {}), ...(mostrado ? { mostrado } : {}) });
  c.emAndamento = true; c.atualizadoEm = agora();
  salvarConversa(c);
  const estado = { ferramentas: [] };
  ativas.set(c.id, estado);
  // em conversas de equipe, cada resposta leva o nome de quem escreveu
  let nomes = {}; if (c.origem === 'equipe') { try { nomes = Object.fromEntries(require('./agentes').listar().map((a) => [a.id, `${a.nome} (${a.cargo})`])); } catch {} }
  const historico = c.mensagens.slice(-30).map(({ role, content, autor }) => ({ role, content: role === 'assistant' && autor && nomes[autor] ? `[${nomes[autor]}]
${content}` : content }));
  const arquivos = [];
  const fontes = new Set();
  try {
    const resposta = await llm.conversar(historico, (ev) => {
      if (ev.arquivos?.length) arquivos.push(...ev.arquivos);
      fontesDe(ev, fontes);
      if (ev.tipo === 'ferramenta') estado.ferramentas.push({ nome: ev.nome });
      if (ev.tipo === 'ferramenta-ok' && ev.erro && estado.ferramentas.length) estado.ferramentas[estado.ferramentas.length - 1].erro = true;
      emitir('chat-evento', { id: c.id, ...ev });
    }, { agenteId: c.agenteId, pastaSaida, automatico, conversaId: c.id });
    const fim = { role: 'assistant', content: resposta, em: agora(), ...(arquivos.length ? { arquivos: [...new Set(arquivos)] } : {}), ...(fontes.size ? { fontes: [...fontes] } : {}) };
    atualizarConversa(c.id, (x) => { x.mensagens.push(fim); x.emAndamento = false; x.atualizadoEm = agora(); });
    emitir('chat-concluido', { id: c.id, resposta, arquivos: fim.arquivos || [] });
    const w = janela();
    if (notificarAoFim || (!automatico && origem !== 'atalho' && w && !w.isFocused())) avisar(notificarAoFim || 'Agentudo respondeu', String(resposta).replace(/[#*_`>|]/g, '').slice(0, 140), { rota: 'chat', conversa: c.id });
    return { id: c.id, resposta, arquivos: fim.arquivos || [] };
  } catch (e) {
    atualizarConversa(c.id, (x) => { x.mensagens.push({ role: 'assistant', content: `Não consegui responder: ${e.message}`, erro: true, em: agora() }); x.emAndamento = false; });
    emitir('chat-concluido', { id: c.id, erro: e.message });
    throw e;
  } finally { ativas.delete(c.id); }
}

function estado(id) {
  const e = ativas.get(id);
  if (e) return { emAndamento: true, ferramentas: e.ferramentas };
  try { if (require('./equipe').emExecucao?.has(id)) return { emAndamento: true, ferramentas: [] }; } catch {}
  return { emAndamento: false };
}

// Se o app foi fechado no meio de uma resposta, a conversa não fica presa em "respondendo".
function destravar() {
  try { const t = conversas.all(); if (t.some((c) => c.emAndamento)) conversas.save(t.map((c) => (c.emAndamento ? { ...c, emAndamento: false } : c))); } catch {}
}

module.exports = { configurar, ouvir, emitir, enviar, estado, destravar, conversas, salvarConversa, atualizarConversa };
