import { h, api, pageHead, tentar, toast, input, field, modal, confirmar } from '../lib.js';

const seg0 = (cfg) => cfg.segredos || {};

export default async function conexoes(el, { ir }) {
  const render = async () => {
    el.innerHTML = '';
    const [st, cfg, contas] = await Promise.all([api('conexoes.status'), api('config.get'), api('ia.contas').catch(() => ({}))]);
    const claudeOk = Boolean(seg0(cfg).anthropicKey || contas['claude-conta']?.logado);
    const gptOk = Boolean(seg0(cfg).openaiKey || contas['chatgpt-conta']?.logado);
    const seg = cfg.segredos;

    const status = (ok, txt = ok ? 'Conectado' : 'Não conectado') => h('span', { class: `pill ${ok ? 'ok' : ''}` }, ok ? `● ${txt}` : txt);
    const bloco = (ico, nome, desc, ok, acoes, passos) => h('div', { class: 'card' },
      h('div', { class: 'conn' }, h('div', { class: 'ico' }, ico || nome.slice(0, 1)), h('div', { style: { flex: 1, minWidth: 0 } },
        h('div', { class: 'row between' }, h('h3', { style: { margin: 0 } }, nome), status(ok)),
        h('p', { class: 'small muted', style: { margin: '4px 0 10px' } }, desc),
        h('div', { class: 'row' }, ...acoes),
        passos ? h('details', { style: { marginTop: '10px' } }, h('summary', { class: 'small' }, 'Como configurar'), h('ol', { class: 'steps' }, passos.map((p) => h('li', {}, p)))) : null)));

    const form = (titulo, campos, salvar) => modal((f) => {
      const inputs = campos.map((c) => ({ ...c, el: c.secreto ? h('input', { type: 'password', placeholder: c.temValor ? '•••••• (já salvo — deixe vazio para manter)' : c.ph || '' }) : input(c.valor || '', { placeholder: c.ph || '' }) }));
      return [h('h2', {}, titulo), h('div', { class: 'stack' }, inputs.map((c) => field(c.label, c.el, c.hint))),
        h('div', { class: 'row', style: { justifyContent: 'flex-end', marginTop: '14px' } }, h('button', { class: 'btn', onclick: f }, 'Cancelar'),
          h('button', { class: 'btn pri', onclick: async () => { const vals = Object.fromEntries(inputs.map((c) => [c.k, c.el.value.trim()])); const ok = await tentar(() => salvar(vals)); if (ok !== undefined) { toast('Salvo'); f(); render(); } } }, 'Salvar'))];
    });

    const salvarSegredo = (k, v) => (v ? api('segredo.set', k, v) : null);

    // Mostra com qual conta a Microsoft está conectada e se ela tem e-mail e Teams.
    const contaMicrosoft = (ct) => {
      const caixa = h('div', { class: 'small', style: { width: '100%', marginTop: '6px' } });
      const desenhar = (c) => {
        caixa.innerHTML = '';
        if (!c) { caixa.append(h('span', { class: 'muted' }, 'Conta: verificando…')); return; }
        const avisos = [];
        if (c.convidado) avisos.push('é uma conta de convidado nesta empresa');
        if (!c.licencas.length) avisos.push('não tem nenhuma licença do Microsoft 365');
        else { if (!c.temEmail) avisos.push('não parece ter licença de e-mail'); if (!c.temTeams) avisos.push('não parece ter licença do Teams'); }
        caixa.append(
          h('div', {}, h('span', { class: 'muted' }, 'Conta: '), h('b', {}, `${c.nome} (${c.email})`)),
          h('div', { class: 'muted' }, c.licencas.length ? `Licenças: ${c.licencas.join(', ')}` : 'Licenças: nenhuma'),
          avisos.length ? h('div', { style: { marginTop: '4px', color: 'var(--err)' } }, `Atenção: esta conta ${avisos.join(' e ')}. Clique em “Trocar de conta” e escolha a conta do seu e-mail de trabalho, ou peça a licença para a TI.`) : null);
      };
      desenhar(ct);
      api('microsoft.conta').then(desenhar).catch((e) => { caixa.innerHTML = ''; caixa.append(h('span', { class: 'muted' }, e.message)); });
      return caixa;
    };

    el.append(
      pageHead('Conexões', 'Conecte suas contas. Tudo fica salvo e criptografado só neste computador — sem login no Agentudo.'),
      h('h2', {}, 'Inteligência'),
      h('div', { class: 'grid g2', style: { marginBottom: '22px' } },
        bloco('', 'Claude (Anthropic)', 'Cérebro principal do agente. Entre com a sua conta do Claude ou use uma chave de API.', claudeOk,
          [h('button', { class: 'btn sm', onclick: () => ir('config', { aba: 'ia' }) }, claudeOk ? 'Gerenciar' : 'Conectar')]),
        bloco('', 'ChatGPT (OpenAI)', 'Entre com a sua conta do ChatGPT ou use uma chave de API (a chave também serve para transcrição e vozes prontas).', gptOk,
          [h('button', { class: 'btn sm', onclick: () => ir('config', { aba: 'ia' }) }, gptOk ? 'Gerenciar' : 'Conectar')]),
        bloco('', 'Claude Desktop e Claude Code (MCP)', 'Deixa o Claude do seu computador consultar a memória, o calendário editorial, as referências e as skills do Agentudo.', st.claude.agentudoConectado,
          [st.claude.agentudoConectado
            ? h('button', { class: 'btn sm', onclick: async () => { await tentar(() => api('claude.desconectar'), 'Desconectado do Claude Desktop'); render(); } }, 'Desconectar')
            : h('button', { class: 'btn sm pri', onclick: async () => { const r = await tentar(() => api('claude.conectar')); if (r) { toast(r.mensagem); render(); } } }, 'Conectar ao Claude Desktop'),
          h('button', { class: 'btn sm', onclick: () => { navigator.clipboard.writeText(st.claude.comandoClaudeCode); toast('Comando para o Claude Code copiado'); } }, 'Copiar comando do Claude Code'),
          h('button', { class: 'btn sm', onclick: async () => { if (!(await confirmar('Fechar e abrir o Claude Desktop agora? Todas as janelas do Claude Desktop serão fechadas, inclusive conversas em andamento.'))) return; const r = await tentar(() => api('claude.reiniciarDesktop')); if (r) toast(r.mensagem); } }, 'Reiniciar o Claude Desktop')],
          ['Clique em “Conectar ao Claude Desktop” (fazemos backup da configuração atual).', 'Clique em “Reiniciar o Claude Desktop” (ou feche pelo ícone da bandeja › Sair e abra de novo).', 'No Claude, peça: “busque no Agentudo o que decidi sobre…”.', 'Para o Claude Code, cole o comando copiado no terminal.']),
      ),
      h('h2', {}, 'Agenda, e-mail e reuniões'),
      h('div', { class: 'grid g2', style: { marginBottom: '22px' } },
        bloco('', 'Google', 'Google Agenda, Gmail, Drive e YouTube (estatísticas e upload).', st.google, [
          h('button', { class: 'btn sm', onclick: () => form('Google — credenciais OAuth', [{ k: 'clientId', label: 'Client ID', valor: cfg.google.clientId, ph: 'xxxx.apps.googleusercontent.com' }, { k: 'secret', label: 'Client secret', secreto: true, temValor: seg.googleClientSecret }], async (v) => { await api('config.set', { google: { clientId: v.clientId } }); await salvarSegredo('googleClientSecret', v.secret); return true; }) }, '1. Credenciais'),
          st.google ? h('button', { class: 'btn sm', onclick: async () => { await api('google.desconectar'); render(); } }, 'Desconectar') : h('button', { class: 'btn sm pri', onclick: async () => { toast('Abrindo o navegador para autorizar…'); const r = await tentar(() => api('google.conectar')); if (r) { toast('Google conectado!'); render(); } } }, '2. Entrar com Google')],
          ['Acesse console.cloud.google.com e crie um projeto.', 'Ative as APIs: Google Calendar, Gmail, Drive e YouTube Data v3.', 'Em “Tela de consentimento OAuth”, escolha Externo e adicione seu e-mail como usuário de teste.', 'Em Credenciais › Criar › ID do cliente OAuth › tipo “App para computador”.', 'Cole Client ID e Client secret em “1. Credenciais” e clique em “2. Entrar com Google”.']),
        bloco('', 'Microsoft 365', 'Outlook (e-mail e agenda) e Microsoft Teams (conversas e reuniões).', st.microsoft, [
          h('button', { class: 'btn sm', onclick: () => form('Microsoft 365', [{ k: 'clientId', label: 'Application (client) ID', valor: cfg.microsoft.clientId }, { k: 'tenant', label: 'Tenant', valor: cfg.microsoft.tenant, hint: '“common” ou o ID do diretório da empresa' }], (v) => api('config.set', { microsoft: { clientId: v.clientId, tenant: v.tenant || 'common' } })) }, '1. Credenciais'),
          st.microsoft ? h('button', { class: 'btn sm', onclick: async () => { await api('microsoft.desconectar'); render(); } }, 'Desconectar') : null,
          h('button', { class: `btn sm ${st.microsoft ? '' : 'pri'}`, onclick: async () => { toast('Abrindo o navegador: escolha a conta que você usa no Outlook e no Teams.'); const r = await tentar(() => api('microsoft.conectar')); if (r) { toast(r.conta ? `Conectado como ${r.conta.email}` : 'Microsoft 365 conectado!'); render(); } } }, st.microsoft ? 'Trocar de conta' : '2. Entrar com Microsoft'),
          st.microsoft ? contaMicrosoft(cfg.microsoft.conta) : null],
          ['Acesse entra.microsoft.com › Registros de aplicativo › Novo registro.', 'Em Autenticação, adicione a plataforma “Aplicativos móveis e da área de trabalho” com o URI http://localhost e ative “Permitir fluxos de cliente público”.', 'Em Permissões de API (Microsoft Graph, delegadas): Calendars.ReadWrite, Mail.Read, Mail.Send, Chat.Read, OnlineMeetings.Read, Team.ReadBasic.All, User.Read, offline_access.', 'Copie o Application (client) ID e o tenant; em contas corporativas, o admin pode precisar consentir.']),
        bloco('', 'Granola', 'Notas, transcrições, decisões e ações das suas reuniões, pela sua conta do Granola (conector oficial). As reuniões já organizadas na memória também aparecem.', st.granolaMcp, [
          st.granolaMcp ? h('button', { class: 'btn sm', onclick: async () => { await api('granola.desconectar'); render(); } }, 'Desconectar') : null,
          h('button', { class: `btn sm ${st.granolaMcp ? '' : 'pri'}`, onclick: async () => { toast('Abrindo o navegador: entre com a sua conta do Granola.'); const r = await tentar(() => api('granola.conectar')); if (r) { toast(r.ferramentas?.length ? `Granola conectado (${r.ferramentas.length} ferramentas)` : 'Granola conectado'); render(); } } }, st.granolaMcp ? 'Entrar de novo' : 'Entrar com Granola'),
          h('button', { class: 'btn sm', onclick: () => ir('skills') }, 'Granola no Claude Desktop')],
          ['Clique em “Entrar com Granola” e faça login no navegador com a mesma conta do app Granola.', 'Pronto: as reuniões aparecem em Agenda e reuniões › Reuniões, e o agente passa a consultar notas e transcrições.', 'O app Granola novo guarda o cache local criptografado; por isso o Agentudo usa o conector oficial.']),
      ),
      h('h2', {}, 'Redes sociais e métricas'),
      h('div', { class: 'grid g2' },
        bloco('', 'Meta (Instagram e Facebook)', 'Métricas dos Reels/carrosséis/posts e publicação no Instagram profissional e na Página do Facebook.', seg.metaToken && (cfg.meta.igUserId || cfg.meta.pageId), [
          h('button', { class: 'btn sm', onclick: () => form('Meta', [{ k: 'token', label: 'Token de acesso (longa duração)', secreto: true, temValor: seg.metaToken }, { k: 'ig', label: 'ID da conta do Instagram profissional', valor: cfg.meta.igUserId }, { k: 'page', label: 'ID da Página do Facebook', valor: cfg.meta.pageId }], async (v) => { await salvarSegredo('metaToken', v.token); return api('config.set', { meta: { igUserId: v.ig, pageId: v.page } }); }) }, 'Configurar')],
          ['Em developers.facebook.com crie um app do tipo Empresa.', 'Adicione os produtos “Instagram Graph API” e “Facebook Login para Empresas”.', 'No Explorador da Graph API gere um token com: instagram_basic, instagram_manage_insights, instagram_content_publish, pages_show_list, pages_read_engagement, pages_manage_posts, read_insights.', 'Troque por um token de longa duração e cole aqui com os IDs da conta IG e da Página.']),
        bloco('', 'LinkedIn', 'Métricas e publicação na página da empresa ou no perfil.', seg.linkedinToken && (cfg.linkedin.orgUrn || cfg.linkedin.personUrn), [
          h('button', { class: 'btn sm', onclick: () => form('LinkedIn', [{ k: 'token', label: 'Access token', secreto: true, temValor: seg.linkedinToken }, { k: 'org', label: 'URN da organização', valor: cfg.linkedin.orgUrn, ph: 'urn:li:organization:123456' }, { k: 'person', label: 'URN do perfil (opcional)', valor: cfg.linkedin.personUrn, ph: 'urn:li:person:abc' }], async (v) => { await salvarSegredo('linkedinToken', v.token); return api('config.set', { linkedin: { orgUrn: v.org, personUrn: v.person } }); }) }, 'Configurar')],
          ['Em linkedin.com/developers crie um app vinculado à sua página.', 'Solicite os produtos “Share on LinkedIn” e “Community Management API”.', 'Gere um token (OAuth Token Tools) com w_member_social, w_organization_social, r_organization_social, rw_organization_admin.', 'Cole o token e o URN da organização.']),
        bloco('', 'Metricool', 'Consolida métricas de Instagram, Facebook, LinkedIn e TikTok pelo Metricool.', seg.metricoolToken && cfg.metricool.blogId, [
          h('button', { class: 'btn sm', onclick: () => form('Metricool', [{ k: 'token', label: 'Token da API (X-Mc-Auth)', secreto: true, temValor: seg.metricoolToken }, { k: 'user', label: 'userId', valor: cfg.metricool.userId }, { k: 'blog', label: 'blogId (marca)', valor: cfg.metricool.blogId }], async (v) => { await salvarSegredo('metricoolToken', v.token); return api('config.set', { metricool: { userId: v.user, blogId: v.blog } }); }) }, 'Configurar')],
          ['No Metricool (plano com API), abra Configurações › API.', 'Copie o token, o userId e o blogId da marca.', 'Cole aqui e atualize a tela Marketing.']),
        bloco('', 'Appfy, mLabs, Reportei e outras', 'Importe a planilha CSV exportada de qualquer ferramenta de métricas — o Agentudo reconhece as colunas automaticamente.', false, [h('button', { class: 'btn sm', onclick: () => ir('marketing') }, 'Importar CSV em Marketing')],
          ['Exporte o relatório de posts em CSV na sua ferramenta.', 'Colunas reconhecidas: rede, título/legenda, data, formato/tipo, link, visualizações, alcance, curtidas, comentários, salvamentos, compartilhamentos.']),
        bloco('', 'ElevenLabs (voz)', 'Clonagem da sua voz e narrações por estilo.', seg.elevenlabsKey, [h('button', { class: 'btn sm', onclick: () => ir('config', { aba: 'voz' }) }, seg.elevenlabsKey ? 'Gerenciar' : 'Conectar')]),
      ),
    );
  };
  await render();
}
