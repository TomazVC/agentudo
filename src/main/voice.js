// Voiceover: aprende (clona) uma voz a partir de amostras e gera narrações por estilo de conteúdo.
// Provedor principal: ElevenLabs (clonagem). Alternativa sem clonagem: OpenAI TTS.
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const store = require('./store');

const ESTILOS = {
  'narracao-documental': { nome: 'Narração documental', settings: { stability: 0.6, similarity_boost: 0.85, style: 0.2, use_speaker_boost: true }, instrucao: 'Narração documental, ritmo calmo e firme, pausas dramáticas, tom grave e confiável.' },
  'reels-energetico': { nome: 'Reels energético', settings: { stability: 0.3, similarity_boost: 0.8, style: 0.65, use_speaker_boost: true }, instrucao: 'Energia alta, ritmo rápido, sorrindo, como um criador de conteúdo prendendo atenção nos primeiros segundos.' },
  'calmo-explicativo': { nome: 'Calmo e explicativo', settings: { stability: 0.7, similarity_boost: 0.85, style: 0.1, use_speaker_boost: true }, instrucao: 'Didático, tranquilo, articulado, como professor explicando com clareza.' },
  'institucional': { nome: 'Institucional', settings: { stability: 0.8, similarity_boost: 0.9, style: 0.05, use_speaker_boost: true }, instrucao: 'Corporativo, sóbrio, confiante, dicção perfeita.' },
  'conversa': { nome: 'Conversa / bastidores', settings: { stability: 0.4, similarity_boost: 0.8, style: 0.4, use_speaker_boost: true }, instrucao: 'Natural, informal, como conversando com um amigo.' },
};

function pastaVoz() {
  const d = require('./store').getSettings().pastas?.voz || path.join(os.homedir(), 'Documents', 'Agentudo', 'Voz');
  fs.mkdirSync(d, { recursive: true });
  return d;
}

function perfis() { return store.readJson('vozes.json', []); }

function preparaTexto(t) {
  // [pausa 1s] → reticências/quebras que os modelos respeitam
  return String(t).replace(/\[pausa\s*(\d+(?:[.,]\d+)?)\s*s\]/gi, (_, s) => (Number(String(s).replace(',', '.')) >= 1 ? ' ... ... ' : ' ... '));
}

async function el(pathname, opts = {}) {
  const key = store.getSecret('elevenlabsKey');
  if (!key) throw new Error('Adicione a chave da ElevenLabs em Configurações > Voz para clonar e usar sua voz.');
  const r = await fetch(`https://api.elevenlabs.io${pathname}`, { ...opts, headers: { 'xi-api-key': key, ...(opts.headers || {}) } });
  if (!r.ok) throw new Error(`ElevenLabs: ${(await r.text()).slice(0, 300)}`);
  return r;
}

async function aprenderVoz({ nome, amostras = [], descricao = '', estilos = [] }) {
  if (!amostras.length) throw new Error('Envie de 1 a 5 amostras de áudio limpas (1–3 minutos no total).');
  const media = require('./media');
  let total = 0;
  for (const a of amostras) total += (await media.probe(a)).duracao;
  const fd = new FormData();
  fd.append('name', nome || 'Minha voz');
  fd.append('description', descricao || 'Voz aprendida pelo Agentudo');
  fd.append('remove_background_noise', 'true');
  for (const a of amostras) fd.append('files', new Blob([fs.readFileSync(a)]), path.basename(a));
  const j = await (await el('/v1/voices/add', { method: 'POST', body: fd })).json();
  const perfil = { id: crypto.randomUUID(), nome: nome || 'Minha voz', provedor: 'elevenlabs', voiceId: j.voice_id, segundosAmostra: Math.round(total), estilos: estilos.length ? estilos : Object.keys(ESTILOS), criadoEm: new Date().toISOString(), qualidade: total < 30 ? 'baixa (envie mais áudio)' : total < 60 ? 'boa' : 'ótima' };
  const all = perfis(); all.unshift(perfil); store.writeJson('vozes.json', all);
  if (!store.getSettings().voz.vozPadrao) store.setSettings({ voz: { vozPadrao: perfil.id } });
  return perfil;
}

async function gerarVoz({ texto, estilo = 'narracao-documental', perfilId }) {
  if (!texto) throw new Error('Informe o texto da narração.');
  const e = ESTILOS[estilo] || ESTILOS['narracao-documental'];
  const out = path.join(pastaVoz(), `voz-${estilo}-${Date.now()}.mp3`);
  const p = perfis().find((x) => x.id === (perfilId || store.getSettings().voz.vozPadrao));
  if (p && store.hasSecret('elevenlabsKey')) {
    const r = await el(`/v1/text-to-speech/${p.voiceId}?output_format=mp3_44100_128`, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'audio/mpeg' }, body: JSON.stringify({ text: preparaTexto(texto), model_id: 'eleven_multilingual_v2', voice_settings: e.settings }) });
    fs.writeFileSync(out, Buffer.from(await r.arrayBuffer()));
    return { arquivo: out, voz: p.nome, estilo: e.nome };
  }
  const key = store.getSecret('openaiKey');
  if (!key) throw new Error('Nenhuma voz disponível: configure a ElevenLabs (voz clonada) ou a OpenAI (vozes prontas).');
  const r = await fetch('https://api.openai.com/v1/audio/speech', { method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ model: 'gpt-4o-mini-tts', voice: 'alloy', input: preparaTexto(texto), instructions: `Fale em português do Brasil. ${e.instrucao}`, response_format: 'mp3' }) });
  if (!r.ok) throw new Error(`OpenAI TTS: ${(await r.text()).slice(0, 300)}`);
  fs.writeFileSync(out, Buffer.from(await r.arrayBuffer()));
  return { arquivo: out, voz: 'OpenAI (voz pronta)', estilo: e.nome };
}

function removerPerfil(id) { store.writeJson('vozes.json', perfis().filter((p) => p.id !== id)); return { ok: true }; }

module.exports = { ESTILOS, perfis, aprenderVoz, gerarVoz, removerPerfil };
