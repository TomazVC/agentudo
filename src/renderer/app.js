import { h, api, on, icone } from './lib.js';
import inicio from './views/inicio.js';
import chat from './views/chat.js';
import memoria from './views/memoria.js';
import calendario from './views/calendario.js';
import agenda from './views/agenda.js';
import marketing from './views/marketing.js';
import estudio from './views/estudio.js';
import referencias from './views/referencias.js';
import voz from './views/voz.js';
import publicar from './views/publicar.js';
import skills from './views/skills.js';
import conexoes from './views/conexoes.js';
import config from './views/config.js';
import { boasVindas } from './views/onboarding.js';

const ROTAS = [
  { sec: null, id: 'inicio', ic: 'inicio', nome: 'Início', view: inicio },
  { sec: null, id: 'chat', ic: 'chat', nome: 'Conversar', view: chat, cheia: true },
  { sec: null, id: 'memoria', ic: 'memoria', nome: 'Memória', view: memoria },
  { sec: 'Organização', id: 'calendario', ic: 'calendario', nome: 'Calendário editorial', view: calendario },
  { sec: 'Organização', id: 'agenda', ic: 'agenda', nome: 'Agenda e reuniões', view: agenda },
  { sec: 'Conteúdo', id: 'marketing', ic: 'marketing', nome: 'Marketing', view: marketing },
  { sec: 'Conteúdo', id: 'estudio', ic: 'estudio', nome: 'Estúdio', view: estudio },
  { sec: 'Conteúdo', id: 'referencias', ic: 'referencias', nome: 'Referências', view: referencias },
  { sec: 'Conteúdo', id: 'voz', ic: 'voz', nome: 'Voz', view: voz },
  { sec: 'Conteúdo', id: 'publicar', ic: 'publicar', nome: 'Publicar', view: publicar },
  { sec: 'Ajustes', id: 'skills', ic: 'skills', nome: 'Skills', view: skills },
  { sec: 'Ajustes', id: 'conexoes', ic: 'conexoes', nome: 'Conexões', view: conexoes },
  { sec: 'Ajustes', id: 'config', ic: 'config', nome: 'Configurações', view: config },
];

let atual = null;
let limpar = null;

export async function aplicarTema() {
  const c = await api('config.get');
  const escuro = c.tema === 'escuro' || (c.tema === 'sistema' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = escuro ? 'escuro' : 'claro';
  return c;
}

function sidebar() {
  const side = document.getElementById('side');
  side.innerHTML = '';
  side.append(h('div', { class: 'brand' }, h('div', { class: 'logo' }, icone('memoria', 20)), 'Agentudo'));
  const rodape = h('div', { class: 'side-rodape' });
  let sec = undefined;
  for (const r of ROTAS) {
    if (r.sec !== sec) { sec = r.sec; if (sec) side.append(h('div', { class: 'nav-sec' }, sec)); }
    side.append(h('button', { class: `nav ${atual === r.id ? 'on' : ''}`, onclick: () => ir(r.id) }, h('span', { class: 'ic' }, icone(r.ic)), r.nome));
  }
  side.append(rodape);
  desenharRodape(rodape);
}

// Rodapé da barra lateral: versão e botão para forçar a procura de atualização.
let estadoAtualizacao = null;
const TXT_ATUALIZACAO = { dev: 'modo desenvolvimento', procurando: 'procurando…', atualizado: 'versão mais recente', baixando: 'baixando atualização', pronta: 'atualização pronta', disponivel: 'versão nova disponível', erro: 'não consegui verificar' };
function desenharRodape(el) {
  if (!el) return;
  const st = estadoAtualizacao || {};
  el.innerHTML = '';
  el.append(
    h('div', { class: 'small muted' }, `Versão ${st.versaoAtual || ''}`, st.estado && TXT_ATUALIZACAO[st.estado] ? ` · ${TXT_ATUALIZACAO[st.estado]}${st.estado === 'baixando' ? ` ${st.progresso || 0}%` : ''}` : ''),
    st.estado === 'pronta' || st.estado === 'disponivel'
      ? h('button', { class: 'btn pri sm', onclick: () => api('atualizacao.instalar') }, st.estado === 'pronta' ? 'Reiniciar e atualizar' : 'Baixar versão nova')
      : h('button', { class: 'btn sm', disabled: st.estado === 'procurando' || st.estado === 'baixando', onclick: async () => { estadoAtualizacao = { ...st, estado: 'procurando' }; desenharRodape(el); estadoAtualizacao = await api('atualizacao.procurar'); desenharRodape(el); } }, icone('atualizar', 15), 'Procurar atualização'));
}

export async function ir(id, params) {
  const r = ROTAS.find((x) => x.id === id) || ROTAS[0];
  atual = r.id;
  if (typeof limpar === 'function') { try { limpar(); } catch {} }
  limpar = null;
  sidebar();
  const main = document.getElementById('main');
  main.innerHTML = '';
  main.scrollTop = 0;
  const cont = r.cheia ? main : h('div', { class: 'page' });
  if (!r.cheia) main.append(cont);
  try { limpar = await r.view(cont, { ir, params }); } catch (e) { cont.append(h('div', { class: 'card' }, h('h2', {}, 'Ops'), h('p', { class: 'muted' }, e.message))); }
}

window.addEventListener('DOMContentLoaded', async () => {
  const c = await aplicarTema();
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', aplicarTema);
  on('navegar', (rota) => ir(rota));
  const faixa = (st) => {
    document.querySelector('.faixa-atualizacao')?.remove();
    if (st?.estado !== 'pronta' && st?.estado !== 'disponivel') return;
    document.body.append(h('div', { class: 'faixa-atualizacao' },
      h('span', {}, st.estado === 'pronta' ? `Versão ${st.nova} pronta.` : `Versão ${st.nova} disponível.`),
      h('button', { class: 'btn pri sm', onclick: () => api('atualizacao.instalar') }, st.estado === 'pronta' ? 'Reiniciar e atualizar' : 'Baixar'),
      h('button', { class: 'btn ghost sm', onclick: (e) => e.target.closest('.faixa-atualizacao').remove() }, 'Depois')));
  };
  const aoMudar = (st) => { estadoAtualizacao = st; faixa(st); desenharRodape(document.querySelector('.side-rodape')); };
  on('atualizacao', aoMudar);
  api('atualizacao.estado').then(aoMudar).catch(() => {});
  await ir('inicio');
  if (!c.nome && !c.segredos.anthropicKey && !c.segredos.openaiKey) boasVindas(() => ir('inicio'));
});
