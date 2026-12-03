// Aprender com o uso: quando o usuário corrige ou aprova um resultado, o Agentudo propõe guardar aquilo
// como uma regra ("seu jeito") ou como uma skill pessoal. As regras ativas entram em toda conversa.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const store = require('./store');

const ARQ = 'regras.json';
const PASTA_SKILLS = path.join(store.DATA_DIR, 'skills', 'pessoais');

const lerRegras = () => store.readJson(ARQ, []);
const gravarRegras = (l) => store.writeJson(ARQ, l);

function slug(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'skill'; }

function regras() { return lerRegras(); }
function salvarRegra({ id, texto, escopo = 'geral', origem = 'usuario' }) {
  texto = String(texto || '').trim();
  if (!texto) throw new Error('Escreva a regra.');
  if (texto.length > 1200) throw new Error('Regra longa demais: resuma em até 1.200 caracteres (ou salve como skill).');
  const l = lerRegras();
  const existente = id && l.find((r) => r.id === id);
  if (existente) Object.assign(existente, { texto, escopo, atualizadoEm: new Date().toISOString() });
  else {
    const igual = l.find((r) => r.texto.toLowerCase() === texto.toLowerCase());
    if (igual) return { ok: true, id: igual.id, repetida: true };
    l.unshift({ id: crypto.randomUUID(), texto, escopo: String(escopo || 'geral').slice(0, 60), origem, ativa: true, criadoEm: new Date().toISOString() });
  }
  gravarRegras(l);
  return { ok: true, id: existente ? existente.id : l[0].id };
}
function removerRegra(id) { gravarRegras(lerRegras().filter((r) => r.id !== id)); return { ok: true }; }
function alternarRegra(id, ativa) { const l = lerRegras(); const r = l.find((x) => x.id === id); if (r) r.ativa = Boolean(ativa); gravarRegras(l); return { ok: true }; }

// ---- skills pessoais (ficam em dados/skills/pessoais/<nome>/SKILL.md e aparecem na tela Skills) ----
function salvarSkill({ nome, descricao, instrucoes }) {
  if (!nome || !instrucoes) throw new Error('A skill precisa de nome e instruções.');
  const id = slug(nome);
  const dir = path.join(PASTA_SKILLS, id);
  fs.mkdirSync(dir, { recursive: true });
  const desc = String(descricao || `Jeito do usuário para ${nome}.`).replace(/\n/g, ' ').slice(0, 500);
  const md = `---\nname: ${id}\ndescription: ${desc}\ncategoria: pessoal\n---\n\n# ${nome}\n\n${String(instrucoes).trim()}\n`;
  fs.writeFileSync(path.join(dir, 'SKILL.md'), md, 'utf8');
  return { ok: true, nome: id, arquivo: path.join(dir, 'SKILL.md') };
}
function skillsPessoais() {
  if (!fs.existsSync(PASTA_SKILLS)) return [];
  const skills = require('./skills');
  return fs.readdirSync(PASTA_SKILLS, { withFileTypes: true }).filter((d) => d.isDirectory() && fs.existsSync(path.join(PASTA_SKILLS, d.name, 'SKILL.md'))).map((d) => {
    const f = path.join(PASTA_SKILLS, d.name, 'SKILL.md');
    const { meta, corpo } = skills.parseFrontmatter(fs.readFileSync(f, 'utf8'));
    return { nome: meta.name || d.name, descricao: meta.description || '', instrucoes: corpo.replace(/^\s*#[^\n]*\n/, '').trim(), arquivo: f, modificado: fs.statSync(f).mtime.toISOString() };
  });
}
function removerSkill(nome) {
  const dir = path.join(PASTA_SKILLS, slug(nome));
  if (!dir.startsWith(PASTA_SKILLS + path.sep)) throw new Error('Nome inválido.');
  fs.rmSync(dir, { recursive: true, force: true });
  return { ok: true };
}

// ---- sinais de uso (aprovações e ajustes na Mesa), para sugerir regras com o tempo ----
function registrarSinal(s) {
  const l = store.readJson('sinais.json', []);
  l.unshift({ ...s, em: new Date().toISOString() });
  store.writeJson('sinais.json', l.slice(0, 300));
}

// Texto que vai para o prompt de sistema.
function paraPrompt() {
  const ativas = lerRegras().filter((r) => r.ativa);
  const pessoais = skillsPessoais();
  if (!ativas.length && !pessoais.length) return '';
  let t = '';
  if (ativas.length) {
    t += 'Seu jeito (regras que o usuário ensinou; siga sempre, elas valem mais que o padrão das skills):\n';
    let tam = 0;
    for (const r of ativas) { const linha = `- ${r.escopo && r.escopo !== 'geral' ? `[${r.escopo}] ` : ''}${r.texto.replace(/\n/g, ' ')}\n`; if ((tam += linha.length) > 5000) break; t += linha; }
  }
  if (pessoais.length) t += `Skills pessoais do usuário (carregue com usar_skill quando o assunto bater; têm prioridade sobre skills genéricas): ${pessoais.map((s) => `${s.nome} (${s.descricao.slice(0, 90)})`).join('; ').slice(0, 1500)}\n`;
  return t;
}

function extrairJson(txt) {
  const s = String(txt || '').replace(/```(?:json)?/gi, '');
  const i = s.indexOf('{'); const j = s.lastIndexOf('}');
  if (i < 0 || j < i) throw new Error('A IA não devolveu uma proposta válida.');
  return JSON.parse(s.slice(i, j + 1));
}

// Lê o trecho da conversa e propõe o que aprender (o usuário revisa antes de salvar).
async function sugerir({ conversaId, indice, tipo = 'correcao', comentario = '' }) {
  const c = require('./motor').conversas.all().find((x) => x.id === conversaId);
  if (!c) throw new Error('Conversa não encontrada.');
  const ate = Number.isInteger(indice) ? indice + 1 : c.mensagens.length;
  const trecho = c.mensagens.slice(Math.max(0, ate - 8), ate).map((m) => `${m.role === 'user' ? 'USUÁRIO' : 'AGENTUDO'}: ${String(m.mostrado || m.content).slice(0, 3000)}`).join('\n\n');
  const prompt = `Você ajuda o Agentudo a aprender o jeito do usuário. Leia o trecho da conversa abaixo. ${tipo === 'aprovacao' ? 'O usuário APROVOU o último resultado: descubra o que nele deve virar padrão.' : 'O usuário CORRIGIU o resultado: descubra a preferência por trás da correção.'}${comentario ? `\nComentário do usuário: ${comentario}` : ''}

Decida entre:
- "regra": uma preferência curta e geral (1-3 frases, imperativas, específicas, sem citar este caso). Ex.: "Em legendas de Reels, use no máximo 6 palavras por linha, tudo em minúsculas, e destaque a palavra-chave."
- "skill": um método com vários passos que se repete (ex.: "seu jeito de legendar Reels"), com instruções completas em Markdown.

Responda SOMENTE com JSON: {"tipo":"regra"|"skill","escopo":"tema curto (ex.: legendas de Reels)","texto":"(se regra)","nome":"(se skill, ex.: Legendar Reels do meu jeito)","descricao":"(se skill: quando usar, 1 frase)","instrucoes":"(se skill: passos em Markdown)","porque":"1 frase explicando"}

Trecho:
${trecho}`;
  const r = extrairJson(await require('./llm').completar({ prompt }));
  if (r.tipo !== 'skill') r.tipo = 'regra';
  return r;
}

const ferramentas = [{
  name: 'propor_aprendizado',
  description: 'Propõe guardar um aprendizado sobre o jeito do usuário: "regra" (preferência curta que passa a valer em todas as conversas) ou "skill" (método com passos, ex.: seu jeito de legendar Reels). Use quando o usuário corrigir um resultado de um jeito que deve valer sempre, ou aprovar dizendo que ficou do jeito dele. Vai para a Mesa de aprovação; nada é salvo sem o usuário aprovar.',
  parameters: { type: 'object', properties: {
    tipo: { type: 'string', description: 'regra|skill' }, texto: { type: 'string', description: 'a regra (se regra)' }, escopo: { type: 'string', description: 'tema curto' },
    nome: { type: 'string', description: 'nome da skill' }, descricao: { type: 'string', description: 'quando usar a skill' }, instrucoes: { type: 'string', description: 'passos da skill em Markdown' },
  }, required: ['tipo'] },
  executar: async (a, ctx = {}) => {
    const mesa = require('./mesa');
    if (a.tipo === 'skill') return mesa.propor({ tipo: 'skill', titulo: `Nova skill sua: ${a.nome}`, resumo: a.descricao || '', dados: { nome: a.nome, descricao: a.descricao, instrucoes: a.instrucoes }, agenteId: ctx.agenteId, conversaId: ctx.conversaId, origem: 'aprendizado' });
    return mesa.propor({ tipo: 'regra', titulo: `Nova regra${a.escopo ? ` (${a.escopo})` : ''}`, resumo: a.texto, dados: { texto: a.texto, escopo: a.escopo || 'geral' }, agenteId: ctx.agenteId, conversaId: ctx.conversaId, origem: 'aprendizado' });
  },
}];

const api = {
  'aprendizado.regras': () => regras(),
  'aprendizado.salvarRegra': (r) => salvarRegra(r),
  'aprendizado.removerRegra': (id) => removerRegra(id),
  'aprendizado.alternarRegra': (id, a) => alternarRegra(id, a),
  'aprendizado.skills': () => skillsPessoais(),
  'aprendizado.salvarSkill': (s) => salvarSkill(s),
  'aprendizado.removerSkill': (n) => removerSkill(n),
  'aprendizado.sugerir': (o) => sugerir(o),
};

module.exports = { regras, salvarRegra, removerRegra, alternarRegra, salvarSkill, skillsPessoais, removerSkill, registrarSinal, paraPrompt, sugerir, extrairJson, ferramentas, api };
