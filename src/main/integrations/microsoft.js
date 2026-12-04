// Microsoft 365: Outlook (e-mail e agenda) e Teams via Microsoft Graph. App registrado pelo usuário no Entra ID (cliente público).
const store = require('../store');
const oauth = require('./oauth');

const SCOPES = ['offline_access', 'User.Read', 'Calendars.ReadWrite', 'Mail.Read', 'Mail.Send', 'Chat.Read', 'OnlineMeetings.Read', 'Team.ReadBasic.All'];

function cfg() {
  const { clientId, tenant } = store.getSettings().microsoft;
  if (!clientId) throw new Error('Microsoft: informe o Application (client) ID em Conexões > Microsoft 365.');
  const t = tenant || 'common';
  return { clientId, authUrl: `https://login.microsoftonline.com/${t}/oauth2/v2.0/authorize`, tokenUrl: `https://login.microsoftonline.com/${t}/oauth2/v2.0/token` };
}

async function connect() {
  const c = cfg();
  const tok = await oauth.authorize({ ...c, scopes: SCOPES, host: 'localhost', extraAuth: { prompt: 'select_account' } });
  store.setSecret('msTokens', tok);
  const info = await conta().catch(() => null);
  return { ok: true, conta: info };
}
function disconnect() { store.setSecret('msTokens', null); store.setSettings({ microsoft: { conta: null } }); return { ok: true }; }

// Quem entrou e quais licenças tem: os erros de e-mail/Teams quase sempre são conta sem licença.
async function conta() {
  const me = await graph('/me?$select=displayName,mail,userPrincipalName');
  let licencas = [];
  try { licencas = ((await graph('/me/licenseDetails')).value || []).map((l) => l.skuPartNumber); } catch {}
  const planos = licencas.join(' ');
  const info = {
    nome: me.displayName || '', email: me.mail || me.userPrincipalName || '',
    licencas,
    convidado: /#EXT#/i.test(me.userPrincipalName || ''),
    // heurística: SKUs do Microsoft 365/Office 365/Exchange/Teams
    temEmail: /E[1-5]|BUSINESS|EXCHANGE|O365|M365|SPE_|STANDARDPACK|ENTERPRISEPACK|DESKLESS|F[13]/i.test(planos),
    temTeams: /E[1-5]|BUSINESS|TEAMS|O365|M365|SPE_|STANDARDPACK|ENTERPRISEPACK|DESKLESS|F[13]/i.test(planos),
    verificadoEm: new Date().toISOString(),
  };
  store.setSettings({ microsoft: { conta: info } });
  return info;
}

function traduzirErro(msg) {
  const quem = store.getSettings().microsoft?.conta?.email;
  const conta = quem ? `A conta conectada (${quem})` : 'A conta conectada';
  if (/mailbox is either inactive, soft-deleted, or is hosted on-premise|MailboxNotEnabledForRESTAPI|MailboxNotSupportedForRESTAPI/i.test(msg)) {
    return `${conta} não tem caixa de e-mail no Exchange Online (falta licença com e-mail, ou a caixa fica num servidor local da empresa). Em Conexões › Microsoft 365, clique em "Trocar de conta" e entre com a sua conta de e-mail do dia a dia; se já for ela, peça para a TI verificar a licença.`;
  }
  if (/Failed to get license information|valid Office365 license/i.test(msg)) {
    return `${conta} não tem licença do Microsoft Teams. Em Conexões › Microsoft 365, clique em "Trocar de conta" e entre com a conta que você usa no Teams; se já for ela, peça para a TI atribuir a licença.`;
  }
  if (/AADSTS65001|consent/i.test(msg)) return 'Falta o consentimento do administrador para este app no Entra ID. Peça para a TI clicar em "Conceder consentimento do administrador" em Permissões de APIs.';
  if (/Access is denied|Authorization_RequestDenied|Forbidden|insufficient privileges/i.test(msg)) return `${conta} não deu permissão para esta função. Em Conexões › Microsoft 365, clique em "Trocar de conta" para autorizar de novo.`;
  return msg;
}

function connected() { return store.hasSecret('msTokens'); }

async function token() {
  let t = store.getSecret('msTokens', true);
  if (!t) throw new Error(store.hasSecret('msTokens') ? 'Não consegui ler o acesso salvo da Microsoft agora (a conexão continua salva). Clique em Atualizar em instantes; se repetir, me envie o arquivo conexoes.log da pasta de dados.' : 'Microsoft 365 não conectado. Vá em Conexões.');
  if (Date.now() > t.obtido_em + (t.expires_in - 120) * 1000) {
    t = await oauth.renovarSeguro('microsoft', async () => {
      const atual = store.getSecret('msTokens', true); // pode já ter sido renovado por outra chamada
      if (atual && Date.now() < atual.obtido_em + (atual.expires_in - 120) * 1000) return atual;
      const c = cfg();
      const novo = await oauth.refresh({ tokenUrl: c.tokenUrl, clientId: c.clientId, refreshToken: atual.refresh_token, scopes: SCOPES });
      store.setSecret('msTokens', novo);
      return novo;
    });
  }
  return t.access_token;
}

async function graph(p, opts = {}, tentativa = 0) {
  const r = await fetch(`https://graph.microsoft.com/v1.0${p}`, { ...opts, headers: { Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json', Prefer: 'outlook.timezone="America/Sao_Paulo"', ...(opts.headers || {}) } });
  if (r.status === 401 && tentativa === 0) {
    // token recusado antes da hora: força renovar uma vez e tenta de novo
    const t = store.getSecret('msTokens', true);
    if (t) store.setSecret('msTokens', { ...t, obtido_em: 0 });
    oauth.registrar('microsoft', `401 em ${p.split('?')[0]}; renovando`);
    return graph(p, opts, 1);
  }
  if (r.status === 202 || r.status === 204) return {};
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Microsoft: ${traduzirErro(String(j.error?.message || j.error?.code || r.status))}`);
  return j;
}

async function listEvents({ de, ate } = {}) {
  const s = new Date(de || Date.now()).toISOString();
  const e = new Date(ate || Date.now() + 7 * 864e5).toISOString();
  const j = await graph(`/me/calendarView?startDateTime=${s}&endDateTime=${e}&$top=50&$orderby=start/dateTime&$select=${CAMPOS}`);
  return (j.value || []).map(eventoOutlook);
}

const CAMPOS = 'id,subject,start,end,location,onlineMeeting,isOnlineMeeting,bodyPreview,webLink,attendees,isOrganizer,isAllDay,type';
// O Graph devolve a hora local de São Paulo sem fuso (pedimos outlook.timezone); acrescenta o -03:00 para comparar certo.
function comFuso(dt) { return dt ? `${String(dt).replace(/\.\d+$/, '')}${/[zZ]|[+-]\d\d:\d\d$/.test(dt) ? '' : '-03:00'}` : dt; }
function eventoOutlook(x) {
  return { id: x.id, origem: 'outlook', titulo: x.subject, inicio: comFuso(x.start?.dateTime), fim: comFuso(x.end?.dateTime), diaInteiro: Boolean(x.isAllDay), local: x.location?.displayName || '', link: x.onlineMeeting?.joinUrl || x.webLink, descricao: x.bodyPreview || '', teams: Boolean(x.isOnlineMeeting), convidados: (x.attendees || []).length, organizador: x.isOrganizer !== false, recorrente: x.type === 'occurrence' };
}

async function getEvent(id) { return eventoOutlook(await graph(`/me/events/${encodeURIComponent(id)}?$select=${CAMPOS}`)); }

async function updateEvent(id, { titulo, inicio, fim, descricao, local } = {}) {
  if (!store.getSettings().permissoes.criarEventosAgenda) throw new Error('Criação e edição de eventos desativadas em Configurações > Permissões.');
  const atual = await getEvent(id);
  if (!atual.organizador) throw new Error('Você não é o organizador deste evento: só quem organizou pode mudar. Posso sugerir um novo horário ou recusar.');
  const corpo = {};
  if (titulo !== undefined) corpo.subject = titulo;
  if (descricao !== undefined) corpo.body = { contentType: 'text', content: descricao };
  if (local !== undefined) corpo.location = { displayName: local };
  if (inicio) {
    const ini = new Date(inicio);
    const dur = atual.fim && atual.inicio ? new Date(atual.fim) - new Date(atual.inicio) : 30 * 60_000;
    corpo.start = { dateTime: ini.toISOString(), timeZone: 'UTC' };
    corpo.end = { dateTime: (fim ? new Date(fim) : new Date(ini.getTime() + dur)).toISOString(), timeZone: 'UTC' };
  } else if (fim) corpo.end = { dateTime: new Date(fim).toISOString(), timeZone: 'UTC' };
  const j = await graph(`/me/events/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(corpo) });
  return { ok: true, evento: j && j.id ? eventoOutlook(j) : await getEvent(id) };
}

// Organizador: cancela e avisa os convidados. Convidado: recusa o convite.
async function deleteEvent(id, { motivo = '' } = {}) {
  if (!store.getSettings().permissoes.criarEventosAgenda) throw new Error('Criação e edição de eventos desativadas em Configurações > Permissões.');
  const ev = await getEvent(id);
  if (!ev.organizador) {
    await graph(`/me/events/${encodeURIComponent(id)}/decline`, { method: 'POST', body: JSON.stringify({ comment: motivo, sendResponse: true }) });
    return { ok: true, recusado: true, mensagem: 'Convite recusado (o organizador foi avisado).' };
  }
  if (ev.convidados) {
    await graph(`/me/events/${encodeURIComponent(id)}/cancel`, { method: 'POST', body: JSON.stringify({ comment: motivo }) });
    return { ok: true, cancelado: true, mensagem: `Reunião cancelada; ${ev.convidados} convidado(s) avisado(s).` };
  }
  await graph(`/me/events/${encodeURIComponent(id)}`, { method: 'DELETE' });
  return { ok: true, cancelado: true, mensagem: 'Evento apagado.' };
}

async function createEvent({ titulo, inicio, fim, descricao = '', local = '', teams = false }) {
  if (!store.getSettings().permissoes.criarEventosAgenda) throw new Error('Criação de eventos desativada em Configurações > Permissões.');
  const start = new Date(inicio);
  const end = fim ? new Date(fim) : new Date(start.getTime() + 30 * 60_000);
  const j = await graph('/me/events', { method: 'POST', body: JSON.stringify({ subject: titulo, body: { contentType: 'text', content: descricao }, location: { displayName: local }, start: { dateTime: start.toISOString(), timeZone: 'UTC' }, end: { dateTime: end.toISOString(), timeZone: 'UTC' }, isOnlineMeeting: teams, onlineMeetingProvider: teams ? 'teamsForBusiness' : undefined }) });
  return { id: j.id, link: j.webLink };
}

async function listEmails({ max = 10 } = {}) {
  const j = await graph(`/me/mailFolders/inbox/messages?$top=${max}&$select=id,subject,from,receivedDateTime,bodyPreview,isRead&$orderby=receivedDateTime desc`);
  return (j.value || []).map((m) => ({ id: m.id, de: m.from?.emailAddress?.address, assunto: m.subject, data: m.receivedDateTime, resumo: m.bodyPreview, lido: m.isRead }));
}

async function sendEmail({ para, assunto, corpo }) {
  if (!store.getSettings().permissoes.enviarEmails) throw new Error('Envio de e-mails desativado em Configurações > Permissões.');
  await graph('/me/sendMail', { method: 'POST', body: JSON.stringify({ message: { subject: assunto, body: { contentType: 'Text', content: corpo }, toRecipients: String(para).split(/[;,]/).map((a) => ({ emailAddress: { address: a.trim() } })) } }) });
  return { ok: true };
}

async function listChats({ max = 15 } = {}) {
  const j = await graph(`/me/chats?$top=${max}&$expand=lastMessagePreview`);
  return (j.value || []).map((c) => ({ id: c.id, tipo: c.chatType, topico: c.topic || '', ultima: c.lastMessagePreview?.body?.content?.replace(/<[^>]+>/g, '').slice(0, 300) || '', data: c.lastMessagePreview?.createdDateTime }));
}

module.exports = { connect, disconnect, connected, conta, traduzirErro, listEvents, createEvent, getEvent, updateEvent, deleteEvent, listEmails, sendEmail, listChats };
