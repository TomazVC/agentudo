import { h, api, on, icone } from './lib.js';
import inicio from './views/inicio.js';
import mesa from './views/mesa.js';
import rotinas from './views/rotinas.js';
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
  { sec: null, id: 'mesa', ic: 'mesa', nome: 'Mesa de aprovação', view: mesa },
  { sec: null, id: 'agentes', ic: 'pessoa', nome: 'Agentes', view: agentes },
  { sec: null, id: 'memoria', ic: 'memoria', nome: 'Memória', view: memoria },
  { sec: 'Organização', id: 'calendario', ic: 'calendario', nome: 'Calendário editorial', view: calendario },
  { sec: 'Organização', id: 'agenda', ic: 'agenda', nome: 'Agenda e reuniões', view: agenda },
  { sec: 'Organização', id: 'rotinas', ic: 'rotina', nome: 'Rotinas', view: rotinas },
  { sec: 'Conteúdo', id: 'marketing', ic: 'marketing', nome: 'Marketing', view: marketing },
  { sec: 'Conteúdo', id: 'estudio', ic: 'estudio', nome: 'Estúdio', view: estudio, oculta: true }, // fora do menu; aberta pelo chat
  { sec: 'Conteúdo', id: 'referencias', ic: 'referencias', nome: 'Referências', view: referencias },
  { sec: 'Conteúdo', id: 'voz', ic: 'voz', nome: 'Voz', view: voz },
  { sec: 'Conteúdo', id: 'publicar', ic: 'publicar', nome: 'Publicar', view: publicar },
  { sec: 'Ajustes', id: 'skills', ic: 'skills', nome: 'Skills', view: skills },
  { sec: 'Ajustes', id: 'conexoes', ic: 'conexoes', nome: 'Conexões', view: conexoes },
  { sec: 'Ajustes', id: 'config', ic: 'config', nome: 'Configurações', view: config },
];

// A tela de Agentes é carregada sob demanda: se o arquivo ainda não existir, mostra um aviso.
async function agentes(el, ctx) {
  let mod;
  try { mod = await import('./views/agentes.js'); } catch {
    el.append(
      h('div', { class: 'page-head' }, h('div', {}, h('h1', {}, 'Agentes'), h('p', { class: 'sub' }, 'Agentes de IA com papéis definidos.'))),
      h('div', { class: 'card empty' }, h('p', {}, 'Esta tela ainda está sendo preparada.')));
    return undefined;
  }
  return mod.default(el, ctx);
}

let atual = null;
let pendentesMesa = 0;
let limpar = null;

export async function aplicarTema() {
  const c = await api('config.get');
  const escuro = c.tema === 'escuro' || (c.tema === 'sistema' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = escuro ? 'escuro' : 'claro';
  return c;
}

// Barra lateral recolhível: só ícones quando recolhida; estado salvo no navegador.
const CHAVE_MENU = 'agentudo.menuRecolhido';
function menuRecolhido() { try { return localStorage.getItem(CHAVE_MENU) === '1'; } catch { return false; } }
function definirMenu(recolhido) {
  document.body.classList.toggle('menu-recolhido', recolhido);
  try { localStorage.setItem(CHAVE_MENU, recolhido ? '1' : '0'); } catch {}
  const b = document.querySelector('.side-recolher');
  if (b) { b.title = recolhido ? 'Expandir menu' : 'Recolher menu'; b.setAttribute('aria-label', b.title); b.setAttribute('aria-expanded', String(!recolhido)); }
}
document.body.classList.toggle('menu-recolhido', menuRecolhido());

const SVG_PAINEL = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="4.5" width="17" height="15" rx="3"/><path d="M9.5 4.5v15"/></svg>';

function sidebar() {
  const side = document.getElementById('side');
  side.innerHTML = '';
  const recolhido = document.body.classList.contains('menu-recolhido');
  side.append(h('div', { class: 'brand' },
    h('div', { class: 'logo' }, icone('memoria', 20)),
    h('span', { class: 'brand-nome' }, 'Agentudo'),
    h('button', { class: 'side-recolher', type: 'button', title: recolhido ? 'Expandir menu' : 'Recolher menu', 'aria-label': recolhido ? 'Expandir menu' : 'Recolher menu', 'aria-expanded': String(!recolhido), html: SVG_PAINEL,
      onclick: () => definirMenu(!document.body.classList.contains('menu-recolhido')) })));
  let sec = undefined;
  for (const r of ROTAS) {
    if (r.oculta) continue;
    if (r.sec !== sec) { sec = r.sec; if (sec) side.append(h('div', { class: 'nav-sec' }, h('span', {}, sec))); }
    side.append(h('button', { class: `nav ${atual === r.id ? 'on' : ''}`, title: r.nome, onclick: () => ir(r.id) }, h('span', { class: 'ic' }, icone(r.ic)), h('span', { class: 'nav-txt' }, r.nome),
      r.id === 'mesa' && pendentesMesa ? h('span', { class: 'nav-badge' }, pendentesMesa > 99 ? '99+' : pendentesMesa) : null));
  }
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
  on('navegar', (x) => (typeof x === 'string' ? ir(x) : ir(x?.rota, x?.params)));
  const contarMesa = () => api('mesa.pendentes').then((n) => { if (n !== pendentesMesa) { pendentesMesa = n; sidebar(); } }).catch(() => {});
  on('mesa', (d) => { pendentesMesa = d?.pendentes ?? pendentesMesa; sidebar(); });
  contarMesa(); setInterval(contarMesa, 60_000);
  const faixa = (st) => {
    document.querySelector('.faixa-atualizacao')?.remove();
    if (st?.estado !== 'pronta' && st?.estado !== 'disponivel') return;
    document.body.append(h('div', { class: 'faixa-atualizacao' },
      h('span', {}, st.estado === 'pronta' ? `Versão ${st.nova} pronta.` : `Versão ${st.nova} disponível.`),
      h('button', { class: 'btn pri sm', onclick: () => api('atualizacao.instalar') }, st.estado === 'pronta' ? 'Reiniciar e atualizar' : 'Baixar'),
      h('button', { class: 'btn ghost sm', onclick: (e) => e.target.closest('.faixa-atualizacao').remove() }, 'Depois')));
  };
  on('atualizacao', faixa);
  api('atualizacao.estado').then(faixa).catch(() => {});
  await ir('inicio');
  if (!c.nome && !c.segredos.anthropicKey && !c.segredos.openaiKey) boasVindas(() => ir('inicio'));
});
