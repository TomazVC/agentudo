// Registro de decisões e previsões: decisoes.json + uma nota por registro em <pastaNotas>/Decisoes/.
// Decisões têm data de revisão; previsões têm confiança (0-100) e data para conferir se acertou.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const store = require('./store');
const memory = require('./memory');

const ARQ = 'decisoes.json';
const STATUS = { decisao: ['aberta', 'revisada'], previsao: ['aberta', 'acertou', 'errou', 'parcial'] };
const ROTULO_STATUS = { aberta: 'aberta', revisada: 'revisada', acertou: 'acertou', errou: 'errou', parcial: 'acertou em parte' };

function todos() { return store.readJson(ARQ, []); }
function salvar(l) { store.writeJson(ARQ, l); }
function base() { return store.getSettings().pastaNotas || 'Agentudo'; }
function maisDias(n) {
  const d = new Date(`${memory.hoje()}T12:00:00`);
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
}
function dataValida(s) { return /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) ? String(s) : null; }
function textoDe(r) { return r.tipo === 'previsao' ? r.previsao : r.decisao; }
function prazoDe(r) { return r.tipo === 'previsao' ? r.conferirEm : r.revisarEm; }

function montarNota(r) {
  const prev = r.tipo === 'previsao';
  const m = (s) => memory.mascararSeAtivo(String(s || '').trim());
  const linhas = [
    `- Registrada em: ${String(r.criadoEm).slice(0, 10)}`,
    prev ? `- Confiança: ${r.confianca}%` : null,
    r.porque ? `- Por quê: ${m(r.porque)}` : null,
    r.contexto ? `- Contexto: ${m(r.contexto)}` : null,
    `- ${prev ? 'Conferir em' : 'Revisar em'}: ${prazoDe(r)}`,
    `- Status: ${ROTULO_STATUS[r.status] || r.status}`,
    r.agenteId ? `- Agente: ${r.agenteId}` : null,
  ].filter(Boolean);
  return `---\ntipo: ${r.tipo}\nid: ${r.id}\nstatus: ${r.status}\n${prev ? 'conferir' : 'revisar'}: ${prazoDe(r)}\ntags: [categoria/agentudo, memoria/${r.tipo}]\n---\n# ${prev ? 'Previsão' : 'Decisão'}: ${m(textoDe(r)).split('\n')[0].slice(0, 120)}\n\n${m(textoDe(r))}\n\n${linhas.join('\n')}\n\n## Resultado\n${m(r.resultado) || '_Ainda não conferido._'}\n\n## Aprendizado\n${m(r.aprendizado) || '_Ainda não registrado._'}\n`;
}

// Grava (ou regrava) a nota do registro. Sem pasta de memória ou com escrita desligada, segue só no JSON.
function escreverNota(r) {
  try {
    if (!memory.vaultOk() || !store.getSettings().memoriaEscrita) return r.nota || null;
    let rel = r.nota;
    if (!rel) {
      const dirRel = `${base()}/Decisoes`;
      const dir = memory.safePath(dirRel);
      fs.mkdirSync(dir, { recursive: true });
      let nome = `${String(r.criadoEm).slice(0, 10)}-${r.tipo === 'previsao' ? 'previsao' : 'decisao'}-${memory.slug(textoDe(r))}.md`;
      for (let i = 2; fs.existsSync(path.join(dir, nome)); i++) nome = nome.replace(/(-\d+)?\.md$/, `-${i}.md`);
      rel = `${dirRel}/${nome}`;
    }
    fs.writeFileSync(memory.safePath(rel), montarNota(r), 'utf8');
    memory.invalidar();
    return rel;
  } catch { return r.nota || null; }
}

function registrar(d = {}) {
  const tipo = d.tipo === 'previsao' || (d.previsao && !d.decisao) ? 'previsao' : 'decisao';
  const texto = String((tipo === 'previsao' ? d.previsao : d.decisao) || d.texto || d.titulo || d.descricao || '').trim();
  if (!texto) throw new Error(tipo === 'previsao' ? 'Escreva a previsão.' : 'Escreva a decisão.');
  if (memory.SEGREDO.test(texto + (d.porque || '') + (d.contexto || ''))) throw new Error('O registro parece conter uma chave ou token. Não foi salvo.');
  const lista = todos();
  if (d.evitarDuplicada) {
    const k = memory.norm(texto);
    const ja = lista.find((x) => x.tipo === tipo && memory.norm(textoDe(x) || '') === k);
    if (ja) return { ...ja, novo: false };
  }
  const r = {
    id: crypto.randomUUID(),
    tipo,
    porque: String(d.porque || '').trim(),
    contexto: String(d.contexto || '').trim(),
    agenteId: d.agenteId || null,
    origem: d.origem || 'manual',
    criadoEm: new Date().toISOString(),
    status: 'aberta',
    resultado: '',
    aprendizado: '',
  };
  if (tipo === 'previsao') {
    r.previsao = texto;
    const c = Number(d.confianca);
    r.confianca = Number.isFinite(c) ? Math.max(0, Math.min(100, Math.round(c))) : 50;
    r.conferirEm = dataValida(d.conferirEm) || maisDias(30);
  } else {
    r.decisao = texto;
    r.revisarEm = dataValida(d.revisarEm) || maisDias(90);
  }
  r.nota = escreverNota(r);
  lista.unshift(r);
  salvar(lista);
  return r;
}

function vencido(r, hoje = memory.hoje()) { return r.status === 'aberta' && (prazoDe(r) || '9999') <= hoje; }

function listar({ status, tipo } = {}) {
  const hoje = memory.hoje();
  return todos()
    .filter((r) => !tipo || r.tipo === tipo)
    .filter((r) => !status || status === 'todas' || (status === 'vencidas' ? vencido(r, hoje) : status === 'fechadas' ? r.status !== 'aberta' : r.status === status))
    .map((r) => ({ ...r, vencida: vencido(r, hoje) }));
}

function vencidas() { return listar({ status: 'vencidas' }); }

function conferir(id, { status, resultado, aprendizado, revisarEm, conferirEm } = {}) {
  const lista = todos();
  const r = lista.find((x) => x.id === id);
  if (!r) throw new Error('Registro não encontrado.');
  const permitido = STATUS[r.tipo];
  const novo = status || (r.tipo === 'decisao' ? 'revisada' : null);
  if (!novo || !permitido.includes(novo)) throw new Error(`Status inválido. Use: ${permitido.join(', ')}.`);
  r.status = novo;
  if (resultado !== undefined) r.resultado = String(resultado || '').trim();
  if (aprendizado !== undefined) r.aprendizado = String(aprendizado || '').trim();
  if (dataValida(revisarEm) && r.tipo === 'decisao') r.revisarEm = revisarEm;
  if (dataValida(conferirEm) && r.tipo === 'previsao') r.conferirEm = conferirEm;
  r.conferidoEm = novo === 'aberta' ? null : new Date().toISOString();
  r.nota = escreverNota(r);
  salvar(lista);
  return r;
}

// Remove o registro da lista; a nota na memória fica (histórico).
function remover(id) {
  const lista = todos();
  const i = lista.findIndex((x) => x.id === id);
  if (i < 0) throw new Error('Registro não encontrado.');
  const [r] = lista.splice(i, 1);
  salvar(lista);
  return { ok: true, nota: r.nota || null };
}

const api = {
  'decisoes.listar': (f) => listar(f || {}),
  'decisoes.registrar': (d) => registrar(d || {}),
  'decisoes.conferir': (id, o) => conferir(id, o || {}),
  'decisoes.vencidas': () => vencidas(),
  'decisoes.remover': (id) => remover(id),
};

const ferramentas = [
  {
    name: 'registrar_decisao',
    description: 'Registra uma decisão importante no diário de decisões (com o porquê e uma data para revisar se deu certo). Vira também uma nota na memória.',
    parameters: { type: 'object', properties: { decisao: { type: 'string', description: 'o que foi decidido' }, porque: { type: 'string', description: 'motivo' }, contexto: { type: 'string', description: 'contexto, alternativas consideradas' }, revisarEm: { type: 'string', description: 'AAAA-MM-DD (padrão: daqui a 90 dias)' } }, required: ['decisao'] },
    executar: async (a, ctx = {}) => registrar({ ...a, tipo: 'decisao', agenteId: ctx.agenteId || null, origem: 'agente' }),
  },
  {
    name: 'registrar_previsao',
    description: 'Registra uma previsão ou aposta com nível de confiança (0 a 100) e a data em que vamos conferir se acertou. Use para calibrar o julgamento ao longo do tempo.',
    parameters: { type: 'object', properties: { previsao: { type: 'string', description: 'o que se espera que aconteça' }, confianca: { type: 'number', description: '0 a 100' }, conferirEm: { type: 'string', description: 'AAAA-MM-DD (padrão: daqui a 30 dias)' }, porque: { type: 'string' } }, required: ['previsao'] },
    executar: async (a, ctx = {}) => registrar({ ...a, tipo: 'previsao', agenteId: ctx.agenteId || null, origem: 'agente' }),
  },
  {
    name: 'listar_decisoes',
    description: 'Lista decisões e previsões. status: aberta, revisada, acertou, errou, parcial, fechadas, vencidas (abertas com data de revisão já passada) ou todas. tipo: decisao ou previsao.',
    parameters: { type: 'object', properties: { status: { type: 'string' }, tipo: { type: 'string' } } },
    executar: async (a) => ({ registros: listar(a).slice(0, 60) }),
  },
  {
    name: 'conferir_previsao',
    description: 'Fecha a conferência de uma previsão (status acertou, errou ou parcial) ou a revisão de uma decisão (status revisada), com o resultado e o aprendizado. Atualiza a nota na memória.',
    parameters: { type: 'object', properties: { id: { type: 'string' }, status: { type: 'string', description: 'acertou | errou | parcial | revisada' }, resultado: { type: 'string' }, aprendizado: { type: 'string' } }, required: ['id', 'status'] },
    executar: async (a) => conferir(a.id, a),
  },
];

module.exports = { registrar, listar, conferir, vencidas, remover, api, ferramentas };
