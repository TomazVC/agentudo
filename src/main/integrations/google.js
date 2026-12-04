// Google: Agenda, Gmail, Drive e YouTube (OAuth de app desktop criado pelo próprio usuário no Google Cloud).
const fs = require('fs');
const path = require('path');
const store = require('../store');
const oauth = require('./oauth');

const AUTH = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN = 'https://oauth2.googleapis.com/token';
const SCOPES = [
  'openid', 'email',
  'https://www.googleapis.com/auth/calendar',
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/youtube.readonly',
  'https://www.googleapis.com/auth/youtube.upload',
];

function cfg() {
  const clientId = store.getSettings().google.clientId;
  const clientSecret = store.getSecret('googleClientSecret');
  if (!clientId) throw new Error('Google: informe o Client ID em Conexões > Google.');
  return { clientId, clientSecret };
}

async function connect() {
  const { clientId, clientSecret } = cfg();
  const tok = await oauth.authorize({ authUrl: AUTH, tokenUrl: TOKEN, clientId, clientSecret, scopes: SCOPES, extraAuth: { access_type: 'offline', prompt: 'consent' } });
  store.setSecret('googleTokens', tok);
  return { ok: true };
}

function disconnect() { store.setSecret('googleTokens', null); return { ok: true }; }
function connected() { return store.hasSecret('googleTokens'); }

async function token() {
  let t = store.getSecret('googleTokens', true);
  if (!t) throw new Error(store.hasSecret('googleTokens') ? 'Não consegui ler o acesso salvo do Google agora (a conexão continua salva). Clique em Atualizar em instantes.' : 'Google não conectado. Vá em Conexões > Google.');
  if (Date.now() > t.obtido_em + (t.expires_in - 120) * 1000) {
    t = await oauth.renovarSeguro('google', async () => {
      const atual = store.getSecret('googleTokens', true);
      if (atual && Date.now() < atual.obtido_em + (atual.expires_in - 120) * 1000) return atual;
      const { clientId, clientSecret } = cfg();
      const novo = await oauth.refresh({ tokenUrl: TOKEN, clientId, clientSecret, refreshToken: atual.refresh_token });
      store.setSecret('googleTokens', novo);
      return novo;
    });
  }
  return t.access_token;
}

async function api(url, opts = {}) {
  const r = await fetch(url, { ...opts, headers: { Authorization: `Bearer ${await token()}`, ...(opts.body && !(opts.body instanceof Buffer) ? { 'Content-Type': 'application/json' } : {}), ...(opts.headers || {}) } });
  const text = await r.text();
  const j = text ? (() => { try { return JSON.parse(text); } catch { return { raw: text }; } })() : {};
  if (!r.ok) throw new Error(`Google: ${j.error?.message || r.status}`);
  return j;
}

// ---- Agenda ----
async function listEvents({ de, ate, max = 50 } = {}) {
  const timeMin = new Date(de || Date.now()).toISOString();
  const timeMax = new Date(ate || Date.now() + 7 * 864e5).toISOString();
  const j = await api(`https://www.googleapis.com/calendar/v3/calendars/primary/events?singleEvents=true&orderBy=startTime&maxResults=${max}&timeMin=${encodeURIComponent(timeMin)}&timeMax=${encodeURIComponent(timeMax)}`);
  return (j.items || []).map(eventoGoogle);
}

// Convidados = outras pessoas no evento (sem contar você). organizador = você criou o evento.
function eventoGoogle(e) {
  const outros = (e.attendees || []).filter((a) => !a.self && !a.resource);
  return { id: e.id, origem: 'google', titulo: e.summary || '(sem título)', inicio: e.start?.dateTime || e.start?.date, fim: e.end?.dateTime || e.end?.date, diaInteiro: !e.start?.dateTime, local: e.location || '', link: e.hangoutLink || e.htmlLink, descricao: (e.description || '').slice(0, 500), convidados: outros.length, organizador: e.organizer ? Boolean(e.organizer.self) : true, recorrente: Boolean(e.recurringEventId) };
}

async function getEvent(id) {
  return eventoGoogle(await api(`https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(id)}`));
}

// Muda título, horário, local ou descrição. Com convidados, eles recebem o aviso do Google.
async function updateEvent(id, { titulo, inicio, fim, descricao, local } = {}) {
  if (!store.getSettings().permissoes.criarEventosAgenda) throw new Error('Criação e edição de eventos desativadas em Configurações > Permissões.');
  const atual = await getEvent(id);
  if (!atual.organizador) throw new Error('Você não é o organizador deste evento: só quem organizou pode mudar. Posso sugerir um novo horário por e-mail ou recusar.');
  const corpo = {};
  if (titulo !== undefined) corpo.summary = titulo;
  if (descricao !== undefined) corpo.description = descricao;
  if (local !== undefined) corpo.location = local;
  if (inicio) {
    const ini = new Date(inicio);
    const dur = atual.fim && atual.inicio ? new Date(atual.fim) - new Date(atual.inicio) : 30 * 60_000;
    corpo.start = { dateTime: ini.toISOString() };
    corpo.end = { dateTime: (fim ? new Date(fim) : new Date(ini.getTime() + dur)).toISOString() };
  } else if (fim) corpo.end = { dateTime: new Date(fim).toISOString() };
  const j = await api(`https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(id)}?sendUpdates=all`, { method: 'PATCH', body: JSON.stringify(corpo) });
  return { ok: true, evento: eventoGoogle(j) };
}

// Cancela (se você organiza, os convidados são avisados) ou recusa (se é convite de outra pessoa).
async function deleteEvent(id) {
  if (!store.getSettings().permissoes.criarEventosAgenda) throw new Error('Criação e edição de eventos desativadas em Configurações > Permissões.');
  const bruto = await api(`https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(id)}`);
  const ev = eventoGoogle(bruto);
  if (!ev.organizador) {
    const attendees = (bruto.attendees || []).map((a) => (a.self ? { ...a, responseStatus: 'declined' } : a));
    await api(`https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(id)}?sendUpdates=all`, { method: 'PATCH', body: JSON.stringify({ attendees }) });
    return { ok: true, recusado: true, mensagem: 'Convite recusado (o organizador foi avisado).' };
  }
  await api(`https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(id)}?sendUpdates=all`, { method: 'DELETE' });
  return { ok: true, cancelado: true, mensagem: ev.convidados ? `Evento cancelado; ${ev.convidados} convidado(s) avisado(s).` : 'Evento apagado.' };
}

async function createEvent({ titulo, inicio, fim, descricao = '', local = '' }) {
  if (!store.getSettings().permissoes.criarEventosAgenda) throw new Error('Criação de eventos desativada em Configurações > Permissões.');
  const start = new Date(inicio);
  const end = fim ? new Date(fim) : new Date(start.getTime() + 30 * 60_000);
  const j = await api('https://www.googleapis.com/calendar/v3/calendars/primary/events', { method: 'POST', body: JSON.stringify({ summary: titulo, description: descricao, location: local, start: { dateTime: start.toISOString() }, end: { dateTime: end.toISOString() } }) });
  return { id: j.id, link: j.htmlLink };
}

// ---- Gmail ----
async function listEmails({ consulta = 'in:inbox newer_than:2d', max = 10 } = {}) {
  const j = await api(`https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=${max}&q=${encodeURIComponent(consulta)}`);
  const out = [];
  for (const m of j.messages || []) {
    const d = await api(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${m.id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date`);
    const h = Object.fromEntries((d.payload?.headers || []).map((x) => [x.name.toLowerCase(), x.value]));
    out.push({ id: m.id, de: h.from, assunto: h.subject, data: h.date, resumo: d.snippet });
  }
  return out;
}

async function sendEmail({ para, assunto, corpo }) {
  if (!store.getSettings().permissoes.enviarEmails) throw new Error('Envio de e-mails desativado em Configurações > Permissões.');
  const raw = Buffer.from(`To: ${para}\r\nSubject: =?UTF-8?B?${Buffer.from(assunto).toString('base64')}?=\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\n${corpo}`).toString('base64url');
  const j = await api('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', { method: 'POST', body: JSON.stringify({ raw }) });
  return { id: j.id };
}

// ---- Drive ----
async function searchDrive({ consulta, max = 10 }) {
  const q = `fullText contains '${String(consulta).replace(/'/g, "\\'")}' and trashed = false`;
  const j = await api(`https://www.googleapis.com/drive/v3/files?pageSize=${max}&fields=files(id,name,mimeType,modifiedTime,webViewLink)&q=${encodeURIComponent(q)}`);
  return j.files || [];
}

// ---- YouTube ----
async function youtubeStats() {
  const ch = await api('https://www.googleapis.com/youtube/v3/channels?part=contentDetails,statistics,snippet&mine=true');
  const c = ch.items?.[0];
  if (!c) return [];
  const up = c.contentDetails.relatedPlaylists.uploads;
  const pl = await api(`https://www.googleapis.com/youtube/v3/playlistItems?part=contentDetails&maxResults=25&playlistId=${up}`);
  const ids = (pl.items || []).map((i) => i.contentDetails.videoId).join(',');
  if (!ids) return [];
  const v = await api(`https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics&id=${ids}`);
  return (v.items || []).map((x) => ({
    rede: 'youtube', id: x.id, titulo: x.snippet.title, data: x.snippet.publishedAt, formato: 'video', link: `https://youtu.be/${x.id}`,
    visualizacoes: +x.statistics.viewCount || 0, curtidas: +x.statistics.likeCount || 0, comentarios: +x.statistics.commentCount || 0, salvamentos: 0, compartilhamentos: 0, alcance: +x.statistics.viewCount || 0,
  }));
}

async function uploadYoutube({ arquivo, titulo, descricao = '', privacidade = 'private' }) {
  if (!store.getSettings().permissoes.publicarRedes) throw new Error('Publicação desativada em Configurações > Permissões.');
  const size = fs.statSync(arquivo).size;
  const init = await fetch('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status', {
    method: 'POST',
    headers: { Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json', 'X-Upload-Content-Length': String(size), 'X-Upload-Content-Type': 'video/*' },
    body: JSON.stringify({ snippet: { title: titulo, description: descricao }, status: { privacyStatus: privacidade } }),
  });
  if (!init.ok) throw new Error(`YouTube: ${init.status} ${await init.text()}`);
  const loc = init.headers.get('location');
  const up = await fetch(loc, { method: 'PUT', headers: { 'Content-Length': String(size), 'Content-Type': 'video/*' }, body: fs.readFileSync(arquivo) });
  const j = await up.json();
  if (!up.ok) throw new Error(`YouTube: ${j.error?.message || up.status}`);
  return { id: j.id, link: `https://youtu.be/${j.id}`, arquivo: path.basename(arquivo) };
}

module.exports = { connect, disconnect, connected, listEvents, createEvent, getEvent, updateEvent, deleteEvent, listEmails, sendEmail, searchDrive, youtubeStats, uploadYoutube };
