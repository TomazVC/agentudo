// Utilitários da interface (sem frameworks).
import { icone, temIcone } from './icons.js';
export { icone };
export const api = (nome, ...args) => window.agentudo.call(nome, ...args);
export const on = (canal, fn) => window.agentudo.on(canal, fn);

export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'html') el.innerHTML = v;
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid === null || kid === undefined || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

export function toast(msg, tipo = 'ok') {
  const t = h('div', { class: `toast ${tipo === 'err' ? 'err' : ''}` }, msg);
  document.getElementById('toasts').append(t);
  setTimeout(() => t.remove(), tipo === 'err' ? 7000 : 3500);
}

export async function tentar(fn, okMsg) {
  try { const r = await fn(); if (okMsg) toast(okMsg); return r; } catch (e) { toast(e.message, 'err'); return undefined; }
}

export function modal(conteudo, { largo = false } = {}) {
  const bg = h('div', { class: 'modal-bg' });
  const box = h('div', { class: `modal ${largo ? 'wide' : ''}` });
  const fechar = () => { bg.remove(); document.removeEventListener('keydown', esc); };
  const esc = (e) => { if (e.key === 'Escape') fechar(); };
  bg.addEventListener('mousedown', (e) => { if (e.target === bg) fechar(); });
  document.addEventListener('keydown', esc);
  box.append(...[].concat(typeof conteudo === 'function' ? conteudo(fechar) : conteudo));
  bg.append(box); document.body.append(bg);
  return fechar;
}

export function confirmar(texto) {
  return new Promise((res) => {
    const fechar = modal((f) => [
      h('h2', {}, 'Confirmar'), h('p', { class: 'muted' }, texto),
      h('div', { class: 'row', style: { justifyContent: 'flex-end' } },
        h('button', { class: 'btn', onclick: () => { f(); res(false); } }, 'Cancelar'),
        h('button', { class: 'btn pri', onclick: () => { f(); res(true); } }, 'Confirmar')),
    ]);
    void fechar;
  });
}

export function sw(checked, onchange) {
  const inp = h('input', { type: 'checkbox', checked: Boolean(checked), onchange: (e) => onchange(e.target.checked) });
  return h('label', { class: 'switch' }, inp, h('span'));
}

export function opt(titulo, desc, controle) {
  return h('div', { class: 'opt' }, h('div', {}, h('div', { class: 't' }, titulo), desc ? h('div', { class: 'd' }, desc) : null), controle);
}

export function field(label, input, hint) {
  return h('label', { class: 'f' }, h('span', {}, label, hint ? h('span', { class: 'hint' }, ` — ${hint}`) : null), input);
}

export function input(value = '', attrs = {}) { return h('input', { type: 'text', value: value ?? '', ...attrs }); }

export function select(opcoes, valor, attrs = {}) {
  return h('select', attrs, opcoes.map((o) => { const [v, l] = Array.isArray(o) ? o : [o, o]; return h('option', { value: v, selected: v === valor }, l); }));
}

export function pageHead(titulo, sub, ...acoes) {
  return h('div', { class: 'page-head' }, h('div', {}, h('h1', {}, titulo), sub ? h('p', { class: 'sub' }, sub) : null), h('div', { class: 'row' }, ...acoes));
}

const iconeSvg = icone;
export function empty(icone, texto, ...extra) { return h('div', { class: 'empty' }, icone && temIcone(icone) ? h('div', { class: 'big' }, iconeSvg(icone, 30)) : null, h('p', {}, texto), ...extra); }

export function fmtData(iso, opts = { dateStyle: 'medium' }) {
  if (!iso) return '';
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00` : iso);
  return isNaN(d) ? iso : new Intl.DateTimeFormat('pt-BR', opts).format(d);
}
export function fmtNum(n) { return new Intl.NumberFormat('pt-BR', { notation: n >= 10000 ? 'compact' : 'standard' }).format(n || 0); }
export function hojeISO() { return new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(new Date()); }

function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
function inline(s) {
  return esc(s)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank">$1</a>')
    .replace(/\[\[([^\]|]+)\|?([^\]]*)\]\]/g, (_, a, b) => `<code>${b || a}</code>`);
}
export function md(texto) {
  const lines = String(texto || '').replace(/\r/g, '').split('\n');
  let html = '', i = 0;
  while (i < lines.length) {
    const l = lines[i];
    if (/^```/.test(l)) { const buf = []; i++; while (i < lines.length && !/^```/.test(lines[i])) buf.push(lines[i++]); i++; html += `<pre><code>${esc(buf.join('\n'))}</code></pre>`; continue; }
    const hd = l.match(/^(#{1,4})\s+(.*)$/); if (hd) { html += `<h${hd[1].length + 1}>${inline(hd[2])}</h${hd[1].length + 1}>`; i++; continue; }
    if (/^\s*[-*]\s+/.test(l)) { html += '<ul>'; while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) html += `<li>${inline(lines[i++].replace(/^\s*[-*]\s+(\[[ x]\]\s*)?/, ''))}</li>`; html += '</ul>'; continue; }
    if (/^\s*\d+[.)]\s+/.test(l)) { html += '<ol>'; while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) html += `<li>${inline(lines[i++].replace(/^\s*\d+[.)]\s+/, ''))}</li>`; html += '</ol>'; continue; }
    if (/^>\s?/.test(l)) { const buf = []; while (i < lines.length && /^>\s?/.test(lines[i])) buf.push(lines[i++].replace(/^>\s?/, '')); html += `<blockquote>${inline(buf.join(' '))}</blockquote>`; continue; }
    if (/^\|.*\|\s*$/.test(l)) { const rows = []; while (i < lines.length && /^\|.*\|\s*$/.test(lines[i])) rows.push(lines[i++]); html += '<table>' + rows.filter((r) => !/^\|[\s:-|]+\|$/.test(r)).map((r, k) => `<tr>${r.slice(1, -1).split('|').map((c) => (k ? `<td>${inline(c.trim())}</td>` : `<th>${inline(c.trim())}</th>`)).join('')}</tr>`).join('') + '</table>'; continue; }
    if (/^---+$/.test(l.trim())) { html += '<hr>'; i++; continue; }
    if (!l.trim()) { i++; continue; }
    const buf = [l]; i++;
    while (i < lines.length && lines[i].trim() && !/^(#{1,4}\s|```|\s*[-*]\s|\s*\d+[.)]\s|>|\|)/.test(lines[i])) buf.push(lines[i++]);
    html += `<p>${buf.map(inline).join('<br>')}</p>`;
  }
  return h('div', { class: 'md', html });
}

export function dropZone(texto, filtros, onFile, { multi = false } = {}) {
  const z = h('div', { class: 'drop' }, h('div', { class: 'big' }, icone('pasta', 28)), h('div', {}, texto), h('div', { class: 'small' }, 'Arraste aqui ou clique para escolher'));
  z.addEventListener('click', async () => { const f = await api('sistema.escolherArquivo', filtros, multi); if (f) onFile(f); });
  z.addEventListener('dragover', (e) => { e.preventDefault(); z.classList.add('over'); });
  z.addEventListener('dragleave', () => z.classList.remove('over'));
  z.addEventListener('drop', (e) => {
    e.preventDefault(); z.classList.remove('over');
    const files = [...e.dataTransfer.files].map((f) => window.agentudo.caminhoDoArquivo(f)).filter(Boolean);
    if (files.length) onFile(multi ? files : files[0]);
  });
  return z;
}

export function barra() { const inner = h('div'); const el = h('div', { class: 'progress' }, inner); el.set = (p) => { inner.style.width = `${p}%`; }; return el; }
export function novoJob() { return Math.random().toString(36).slice(2); }
