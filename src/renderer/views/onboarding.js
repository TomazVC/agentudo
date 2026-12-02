import { h, icone, api, modal, field, input, tentar, toast } from '../lib.js';
import { cartoesContas } from './ia-contas.js';

// Primeira abertura: 3 passos simples, sem login.
export function boasVindas(pronto) {
  let passo = 0;
  const dados = { nome: '', provider: 'claude', chave: '', vault: '' };
  modal((fechar) => {
    const box = h('div');
    const render = async () => {
      box.innerHTML = '';
      if (passo === 0) {
        const nome = input('', { placeholder: 'Como você quer ser chamado?' });
        box.append(
          h('div', { class: 'big' }, icone('memoria', 36)),
          h('h1', {}, 'Oi! Eu sou o Agentudo.'),
          h('p', { class: 'muted' }, 'Seu segundo cérebro: guardo o que você aprende, organizo sua agenda e calendário editorial, analiso o que performou e ajudo a criar conteúdo. Sem login — tudo fica no seu computador.'),
          field('Seu nome', nome),
          h('div', { class: 'row', style: { justifyContent: 'flex-end', marginTop: '16px' } }, h('button', { class: 'btn pri', onclick: () => { dados.nome = nome.value.trim(); passo = 1; render(); } }, 'Continuar')),
        );
      } else if (passo === 1) {
        const chave = h('input', { type: 'password', placeholder: 'Cole sua chave de API aqui' });
        let tipoChave = 'claude';
        const tabs = h('div', { class: 'tabs' });
        const desenhaTabs = () => { tabs.innerHTML = ''; for (const [v, l] of [['claude', 'Claude'], ['openai', 'ChatGPT']]) tabs.append(h('button', { class: `tab ${tipoChave === v ? 'on' : ''}`, onclick: () => { tipoChave = v; desenhaTabs(); } }, l)); };
        desenhaTabs();
        box.append(
          h('h1', {}, 'Escolha meu cérebro'),
          h('p', { class: 'muted' }, 'O jeito mais simples é entrar com a conta do Claude ou do ChatGPT que você já usa.'),
          await cartoesContas({ atual: () => dados.provider, escolher: async (m) => { dados.provider = m; await api('config.set', { provider: m }); } }),
          h('details', { style: { marginTop: '14px' } }, h('summary', { style: { cursor: 'pointer', fontWeight: 700 } }, 'Prefiro colar uma chave de API'),
            h('div', { style: { height: '10px' } }), tabs, h('div', { style: { height: '10px' } }),
            field('Chave de API', chave),
            h('p', { class: 'small muted' }, 'Claude: console.anthropic.com › API Keys · ChatGPT: platform.openai.com › API keys. A chave fica criptografada no seu computador.')),
          h('div', { class: 'row', style: { justifyContent: 'space-between', marginTop: '16px' } },
            h('button', { class: 'btn ghost', onclick: () => { passo = 2; render(); } }, 'Fazer depois'),
            h('button', { class: 'btn pri', onclick: async () => { if (chave.value.trim()) { await api('segredo.set', tipoChave === 'claude' ? 'anthropicKey' : 'openaiKey', chave.value.trim()); dados.provider = tipoChave; } passo = 2; render(); } }, 'Continuar')),
        );
      } else {
        const c = await api('config.get');
        const caminho = input(c.vaultPath);
        box.append(
          h('h1', {}, 'Conectar a memória'),
          h('p', { class: 'muted' }, 'Onde ficam suas notas? Pode ser um vault do Obsidian ou qualquer pasta com arquivos .md. Se você não tem, deixe a pasta sugerida: eu crio e começo a guardar o que aprender.'),
          field('Pasta da memória', h('div', { class: 'row', style: { flexWrap: 'nowrap' } }, caminho, h('button', { class: 'btn', onclick: async () => { const p = await api('sistema.escolherPasta'); if (p) caminho.value = p; } }, 'Escolher'))),
          h('div', { class: 'row', style: { justifyContent: 'flex-end', marginTop: '16px' } }, h('button', { class: 'btn pri', onclick: async () => {
            await tentar(() => api('config.set', { nome: dados.nome, provider: dados.provider, vaultPath: caminho.value.trim() }));
            await api('memoria.reindex');
            toast('Tudo pronto!'); fechar(); pronto();
          } }, 'Começar')),
        );
      }
    };
    render();
    return box;
  });
}
