// Mensagem de voz no chat: recebe o áudio gravado na interface e devolve o texto.
// Usa o Whisper (chave da OpenAI) ou o Scribe (chave da ElevenLabs), o que estiver configurado.
const store = require('./store');

async function transcrever(bytes, mime = 'audio/webm') {
  const buf = Buffer.from(bytes);
  if (buf.length < 2000) throw new Error('Gravação muito curta.');
  if (buf.length > 24 * 1024 * 1024) throw new Error('Gravação longa demais (limite ~25 MB).');
  const ext = /ogg/.test(mime) ? 'ogg' : /mp4|m4a/.test(mime) ? 'm4a' : 'webm';
  const openai = store.getSecret('openaiKey');
  const eleven = store.getSecret('elevenlabsKey');
  if (openai) {
    const fd = new FormData();
    fd.append('file', new Blob([buf], { type: mime }), `voz.${ext}`);
    fd.append('model', 'whisper-1');
    fd.append('language', 'pt');
    const r = await fetch('https://api.openai.com/v1/audio/transcriptions', { method: 'POST', headers: { Authorization: `Bearer ${openai}` }, body: fd });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`Transcrição (OpenAI): ${j.error?.message || r.status}`);
    return { texto: String(j.text || '').trim(), via: 'OpenAI Whisper' };
  }
  if (eleven) {
    const fd = new FormData();
    fd.append('file', new Blob([buf], { type: mime }), `voz.${ext}`);
    fd.append('model_id', 'scribe_v1');
    fd.append('language_code', 'por');
    const r = await fetch('https://api.elevenlabs.io/v1/speech-to-text', { method: 'POST', headers: { 'xi-api-key': eleven }, body: fd });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`Transcrição (ElevenLabs): ${j.detail?.message || j.detail || r.status}`);
    return { texto: String(j.text || '').trim(), via: 'ElevenLabs Scribe' };
  }
  throw new Error('Para mandar mensagens de voz, adicione a chave da OpenAI (Configurações > Inteligência) ou da ElevenLabs (Configurações > Voz). Elas transformam o áudio em texto.');
}

module.exports = { transcrever };
