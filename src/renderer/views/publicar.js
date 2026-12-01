import { h, api, pageHead, tentar, toast, input, select, field } from '../lib.js';

export default async function publicar(el, { ir }) {
  const cfg = await api('config.get');
  let rede = 'instagram';
  let arquivo = null;
  const tabs = h('div', { class: 'tabs' });
  const form = h('div', { class: 'stack' });
  const legenda = h('textarea', { rows: 8, placeholder: 'Legenda / texto do post' });

  el.append(
    pageHead('Publicar', 'Publique direto do Agentudo. Sempre pedimos confirmação antes de postar.',
      h('button', { class: 'btn', onclick: () => ir('chat', { rascunho: 'Use as skills copywriter e humanizer e escreva a legenda para um post sobre ' }) }, '✨ Escrever legenda com IA')),
    !cfg.permissoes.publicarRedes ? h('div', { class: 'card flat', style: { marginBottom: '16px', borderColor: 'var(--warn)' } }, h('strong', {}, 'Publicação desligada. '), h('span', { class: 'muted' }, 'Ative em Configurações > Permissões > “Publicar nas redes”.'), ' ', h('button', { class: 'btn sm', onclick: () => ir('config', { aba: 'permissoes' }) }, 'Abrir permissões')) : null,
    h('div', { style: { marginBottom: '14px' } }, tabs),
    h('div', { class: 'card' }, form));

  const desenharTabs = () => { tabs.innerHTML = ''; for (const [k, l] of [['instagram', '📸 Instagram'], ['facebook', '📘 Facebook'], ['linkedin', '💼 LinkedIn'], ['youtube', '▶️ YouTube']]) tabs.append(h('button', { class: `tab ${rede === k ? 'on' : ''}`, onclick: () => { rede = k; arquivo = null; desenharTabs(); render(); } }, l)); };

  function escolherArq(filtros, rotulo) {
    const b = h('button', { class: 'btn' }, rotulo);
    b.onclick = async () => { const f = await api('sistema.escolherArquivo', filtros); if (f) { arquivo = f; b.textContent = `✓ ${f.split(/[\\/]/).pop()}`; } };
    return b;
  }

  function render() {
    form.innerHTML = '';
    const go = h('button', { class: 'btn pri' }, `Publicar no ${rede}`);
    if (rede === 'instagram') {
      const tipo = select([['imagem', 'Imagem'], ['reels', 'Reels'], ['carrossel', 'Carrossel']], 'imagem');
      const urls = h('textarea', { rows: 3, placeholder: 'URL pública da mídia (uma por linha; carrossel: até 10)' });
      form.append(field('Formato', tipo), field('Mídia', urls, 'o Instagram exige link público (Drive público, site, CDN)'), field('Legenda', legenda));
      go.onclick = () => enviar({ rede, tipo: tipo.value, urls: urls.value.split('\n').map((s) => s.trim()).filter(Boolean), legenda: legenda.value });
    } else if (rede === 'facebook') {
      form.append(field('Imagem ou vídeo (opcional)', escolherArq([{ name: 'Mídia', extensions: ['jpg', 'jpeg', 'png', 'mp4', 'mov'] }], 'Escolher arquivo')), field('Texto', legenda));
      go.onclick = () => enviar({ rede, arquivo, legenda: legenda.value });
    } else if (rede === 'linkedin') {
      form.append(field('Imagem (opcional)', escolherArq([{ name: 'Imagem', extensions: ['jpg', 'jpeg', 'png'] }], 'Escolher imagem')), field('Texto do post', legenda));
      go.onclick = () => enviar({ rede, arquivo, legenda: legenda.value });
    } else {
      const titulo = input('', { placeholder: 'Título do vídeo' });
      form.append(field('Vídeo', escolherArq([{ name: 'Vídeo', extensions: ['mp4', 'mov', 'm4v', 'webm'] }], 'Escolher vídeo')), field('Título', titulo), field('Descrição', legenda), h('p', { class: 'small muted' }, 'O vídeo sobe como privado — revise no YouTube Studio antes de publicar.'));
      go.onclick = () => { if (!arquivo) return toast('Escolha o vídeo', 'err'); enviar({ rede, arquivo, titulo: titulo.value, legenda: legenda.value }); };
    }
    form.append(h('div', { class: 'row' }, go));
  }

  async function enviar(dados) {
    const r = await tentar(() => api('publicar', dados));
    if (!r) return;
    if (r.erro) toast(r.erro, 'err'); else toast(`Publicado no ${dados.rede}! 🎉`);
  }

  desenharTabs(); render();
}
