import { h, api, tentar, toast } from '../lib.js';

// Cartões "Entrar com a conta": Claude (via Claude Code) e ChatGPT (via Codex CLI), sem chave de API.
// escolher(modo) é chamado quando a pessoa clica em "Usar esta conta".
export async function cartoesContas({ atual, escolher }) {
  const caixa = h('div', { class: 'grid g2' });
  const desenhar = async () => {
    const st = await api('ia.contas');
    caixa.innerHTML = '';
    for (const [modo, c] of Object.entries(st)) {
      const pronto = c.instalado && c.logado !== false;
      const pill = !c.instalado ? h('span', { class: 'pill' }, 'Não instalado')
        : c.logado === false ? h('span', { class: 'pill' }, 'Falta entrar') : h('span', { class: 'pill ok' }, c.logado ? 'Conectado' : 'Instalado');
      const emUso = atual() === modo;
      const passoInstalar = !c.instalado ? h('div', { class: 'stack', style: { marginTop: '8px' } },
        h('div', { class: 'small muted' }, `1. Instale o ${c.nome} (uma vez só). Abra o terminal e rode:`),
        h('div', { class: 'row', style: { flexWrap: 'nowrap' } }, h('code', { class: 'cmd' }, c.comandoInstalar),
          h('button', { class: 'btn sm', onclick: () => { navigator.clipboard.writeText(c.comandoInstalar); toast('Comando copiado'); } }, 'Copiar')),
        h('div', { class: 'small muted' }, '2. Depois clique em “Verificar de novo” e em “Entrar com a conta”.')) : null;
      caixa.append(h('div', { class: 'card flat' },
        h('div', { class: 'row between', style: { flexWrap: 'nowrap' } }, h('h3', { style: { margin: 0 } }, modo === 'claude-conta' ? 'Conta do Claude' : 'Conta do ChatGPT'), pill),
        h('p', { class: 'small muted', style: { margin: '6px 0' } }, `Use sua assinatura ${c.conta}, sem chave de API. O login é feito pelo ${c.nome}, o app oficial, e fica nele; o Agentudo não vê sua senha.`),
        passoInstalar,
        h('div', { class: 'row', style: { marginTop: '10px' } },
          !c.instalado ? h('button', { class: 'btn sm', onclick: desenhar }, 'Verificar de novo') : null,
          !c.instalado ? h('button', { class: 'btn sm ghost', onclick: () => api('sistema.link', c.docs) }, 'Guia de instalação') : null,
          c.instalado ? h('button', { class: `btn sm ${pronto ? '' : 'pri'}`, onclick: async () => { const r = await tentar(() => api('ia.entrarConta', modo)); if (r) toast(r.mensagem); } }, pronto ? 'Entrar de novo' : 'Entrar com a conta') : null,
          c.instalado ? h('button', { class: `btn sm ${pronto && !emUso ? 'pri' : ''}`, disabled: emUso, onclick: async () => { await escolher(modo); desenhar(); } }, emUso ? 'Em uso' : 'Usar esta conta') : null,
          c.instalado ? h('button', { class: 'btn sm ghost', onclick: async () => {
            await escolher(modo);
            toast('Testando… pode levar alguns segundos.');
            const r = await tentar(() => api('ia.testar'));
            if (r) toast(`Funcionando com a ${modo === 'claude-conta' ? 'conta do Claude' : 'conta do ChatGPT'}`);
            desenhar();
          } }, 'Testar') : null),
      ));
    }
  };
  await desenhar();
  return caixa;
}
