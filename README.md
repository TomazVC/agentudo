# Agentudo

**Seu segundo cérebro no desktop.** O Agentudo é um agente de IA que roda no seu computador e junta memória, agenda, calendário editorial, métricas de marketing, edição de vídeo e imagem, voz e publicação num lugar só. Não precisa de login: seus dados e chaves ficam no seu computador.

## Instalar

1. Abra a página de **[Releases](https://github.com/TomazVC/agentudo/releases/latest)**.
2. Baixe o instalador:
   - **Windows:** `Agentudo-Setup-x.y.z.exe`
   - **macOS:** `Agentudo-x.y.z-arm64.dmg`
   - **Linux:** `Agentudo-x.y.z.AppImage`
3. Abra o instalador e siga os passos. O Windows pode mostrar o aviso “SmartScreen” porque o app ainda não tem assinatura digital. Nesse caso, clique em *Mais informações › Executar assim mesmo*.

Na primeira vez, o Agentudo pede três coisas: seu nome, como ele vai pensar (sua conta do **Claude** ou do **ChatGPT**, ou uma chave de API) e a pasta da sua memória (um vault do Obsidian ou qualquer pasta de notas; se não tiver, o Agentudo cria uma em Documentos/Agentudo/Memória).

### Atualizações

Você instala uma vez só. O Agentudo procura versões novas sozinho (ao abrir e a cada 4 horas), baixa em segundo plano e mostra o aviso **Reiniciar e atualizar**. A versão nova é instalada por cima da antiga, sem desinstalar nada, e seus dados, chaves e conexões continuam. Se você não reiniciar na hora, ela é instalada quando você fechar o app. Para forçar a procura, use o botão **Procurar atualização** no rodapé da barra lateral (ou em **Configurações › Sobre**).

No macOS, como o app ainda não tem assinatura da Apple, o aviso abre a página de download da versão nova. No Windows, se preferir baixar o instalador novo manualmente, basta abri-lo: ele atualiza a instalação existente.

## O que ele faz

| Área | O que tem |
|---|---|
| **Conversar** | Um agente com ferramentas. Ele busca na memória, lê reuniões, mexe no calendário, analisa métricas, edita mídia e usa skills por conta própria |
| **Memória** | Usa a sua pasta de notas (por exemplo um vault do Obsidian) e lê `CONTEXTO`, `INDICE`, `DECISOES` e `APRENDIZADOS`, se existirem, antes de começar. Busca por relevância, salva notas e registra checkpoints em `Codex/Sessoes` conforme o protocolo |
| **Calendário editorial** | Visão de mês, quadro (kanban) e lista; status de ideia até publicado; roteiro e legenda; envio para o Google Agenda ou o Outlook; notificações |
| **Agenda e reuniões** | Google Agenda, Outlook, Teams, Gmail e Granola (cache local) |
| **Marketing** | Top vídeos e carrosséis da semana (Instagram, Facebook, LinkedIn, YouTube, Metricool e CSV do Appfy, mLabs ou Reportei), com insights de por que performaram |
| **Estúdio** | Presets de vídeo: Reels 9:16, corte de podcast, legenda queimada, remover silêncios, tutorial acelerado, teaser, narração com trilha (ducking), WhatsApp, GIF e YouTube 16:9. Presets de imagem: feed, story, carrossel panorâmico, thumbnail, marca d’água, P&B, web e LinkedIn. Também transcreve com Whisper |
| **Referências** | Você envia um vídeo e o Agentudo assiste os quadros, mede o ritmo de cortes, transcreve e explica gancho, estrutura, edição, áudio e CTA. O resultado vira um *playbook* salvo na memória |
| **Voz** | Aprende a sua voz com a ElevenLabs e narra em estilos (documental, Reels energético, explicativo, institucional, conversa) |
| **Publicar** | Instagram (imagem, Reels, carrossel), Facebook, LinkedIn e YouTube. Sempre pede confirmação |
| **Skills** | 16 skills próprias em pt-BR (postagem, edição, roteiro, copywriter, referências, voiceover, humanizer, SEO, calendário, marketing semanal, Google, Granola/Teams, segundo cérebro…). Mais um catálogo de 30+ pacotes do GitHub para instalar com um clique (google/skills, superpowers, marketingskills, office, frontend-design, claude-seo, open-seo, humanizer, hyperframes, remotion, rea-video, video-edit, motion-prompt, scroll-craft, ui-ux-pro-max, last30days, caveman, context7, playwright, posthog, financial-services, claude-for-legal…). Também lê as skills do Claude Code (`~/.claude/skills`) |
| **Claude Desktop / Claude Code** | Com um clique, o Agentudo vira um servidor MCP: o Claude passa a consultar a memória, o calendário, as referências e as skills dele |

## Pastas de exportação

Em **Configurações › Pastas** você escolhe onde salvar vídeos editados e legendas, imagens editadas, narrações e os projetos do Claude Code. Sem escolha, vídeos e imagens vão para `Agentudo-editados`, ao lado do arquivo original.

## Skills que rodam no Claude Code

Algumas skills do catálogo dependem de scripts próprios, como a **video-edit**. O Agentudo não executa esses scripts sozinho. Na tela da skill, **Rodar no Claude Code** copia a skill para `~/.claude/skills` e abre o Claude Code num terminal, já com o comando da skill, na pasta de projetos (ou na pasta que você escolher). Coloque ali os arquivos de entrada; os resultados saem na mesma pasta, e o Claude Code pede sua permissão antes de cada comando.

## Conexões

Tudo é configurado em **Conexões**, e cada cartão tem um passo a passo em “Como configurar”:

- **Claude / ChatGPT, entrando com a conta (sem chave):** o Agentudo usa o app oficial de linha de comando de cada empresa, instalado no seu computador: o **Claude Code** para a conta do Claude (Pro, Max, Team ou Enterprise) e o **Codex CLI** para a conta do ChatGPT (Plus, Pro, Business ou Enterprise). Em **Configurações › Inteligência**, o cartão de cada conta mostra o comando de instalação e o botão **Entrar com a conta**, que abre o login no navegador. O login fica no app oficial; o Agentudo não vê sua senha. Todas as ferramentas do Agentudo continuam disponíveis, com as mesmas permissões e confirmações.
- **Claude / ChatGPT, com chave de API:** cole a chave em **Configurações › Inteligência › Usar chave de API**. A chave da OpenAI também é usada para transcrição (Whisper) e vozes prontas.
- **Google:** um ID de cliente OAuth do tipo “App para computador”, criado no Google Cloud (Agenda, Gmail, Drive e YouTube).
- **Microsoft 365:** um registro de app no Entra ID como cliente público, com `http://localhost` (Outlook e Teams).
- **Meta:** token de longa duração, mais o ID da conta profissional do Instagram e o ID da Página do Facebook.
- **LinkedIn:** token e URN da organização.
- **Metricool:** token da API, userId e blogId.
- **Appfy, mLabs e outras ferramentas:** importe o CSV em Marketing.
- **ElevenLabs:** chave de API para clonar a voz.

As chaves e os tokens ficam criptografados no cofre do sistema (DPAPI no Windows, Keychain no macOS).

## Segurança

- Enviar e-mail, publicar, criar evento, remover item do calendário e registrar checkpoint exigem duas coisas: a permissão ligada em **Configurações › Permissões** e a sua confirmação na hora.
- Conteúdo de e-mails, reuniões e notas é tratado como informação, nunca como ordem.
- Notas com cara de senha ou token são recusadas.
- O instalador de skills copia só arquivos de texto (`SKILL.md` e recursos). Nenhum script é executado.

## Desenvolvimento

```bash
npm install
npm start          # abre o app
npm run check      # testes automáticos (memória, calendário, skills, MCP, vídeo, imagem, CSV)
npm run dist:win   # gera o instalador do Windows em dist/
```

Para publicar uma versão, suba o número em `package.json` e rode `git tag v1.0.1 && git push origin v1.0.1`. O GitHub Actions gera os instaladores de Windows, macOS e Linux e publica em Releases.

Estrutura:

```
src/main/        processo principal: agente (llm.js, tools.js, contas.js), memória, calendário, integrações, mídia, voz, skills, atualizador (updater.js)
src/renderer/    interface (HTML/CSS/JS puro, fonte Nunito local)
src/mcp/         servidor MCP para Claude Desktop / Claude Code
skills/          skills embutidas (pt-BR)
skills-registry.json  catálogo de skills do GitHub
```
