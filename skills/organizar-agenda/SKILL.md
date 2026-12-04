---
name: organizar-agenda
description: Organiza a agenda inteira de um período (dia, semana ou mês): lê os compromissos do Google Agenda e do Outlook/Teams, cria uma nota de preparação para cada reunião importante na memória, propõe blocos de foco, pausas e tempo de produção de conteúdo, cria os eventos novos, resolve conflitos movendo eventos, e deixa prontos o calendário editorial e as 3 prioridades da semana (tudo com confirmação ou pela Mesa). Use quando o usuário disser "organiza minha semana", "prepara minha agenda", "configura minha agenda", "monta minha semana", "me prepara para as reuniões" ou "bloqueia tempo para...".
categoria: produtividade
---

# Organizar a agenda

Objetivo: no fim, o usuário tem a agenda do período montada, cada reunião com uma nota de preparação na memória e tempo protegido para o trabalho que importa. Nada muda na agenda sem confirmação (na conversa) ou aprovação na Mesa (nas rotinas). Eventos com convidados nunca mudam direto.

## 1. Entender o período e as prioridades
- Período: use o que o usuário disse; se não disse, a semana atual (segunda a sexta). Fuso America/Sao_Paulo.
- Prioridades: busque na memória (`buscar_memoria` com "prioridades", "objetivos", "metas da semana", "pendências") e olhe o calendário editorial do período (`listar_calendario`) e as tarefas recentes de reuniões (`listar_reunioes`/`consultar_granola`). Se não houver nada, pergunte no máximo uma vez quais são as 3 prioridades.

## 2. Ler a agenda
- `listar_eventos_agenda` com `de` e `ate` do período.
- Classifique cada compromisso: reunião com cliente, reunião interna, recorrente/rotina, pessoal, bloqueio. Use `conflitos_agenda` para achar sobreposições e marque dias sem respiro (mais de 3 h seguidas de reunião).
- `configuracao_agenda` diz onde as mudanças valem: "conta" (Google/Outlook de verdade) ou "agentudo" (só na agenda do Agentudo, sem mexer nas contas).

## 3. Preparar cada reunião importante (nota na memória)
Para reuniões com cliente, apresentações, decisões ou com pessoas de fora, crie uma nota com `salvar_nota` (pasta "Agenda", título "AAAA-MM-DD HHhMM — <título da reunião>", tags reuniao, preparacao). Conteúdo:
- **Objetivo**: o que precisa sair decidido ou entregue.
- **Contexto**: o que a memória e reuniões anteriores dizem (pessoas, projeto, últimas decisões, pendências em aberto), citando a fonte.
- **Pauta sugerida** com tempos.
- **Perguntas a fazer** e **riscos**.
- **Materiais** a abrir ou levar.
- **Próximo passo esperado**.
Reuniões rotineiras e internas curtas: uma linha no resumo final basta, sem nota.

## 4. Montar a semana
Proponha, sem criar ainda:
- **Blocos de foco** (60-120 min) nas janelas livres, de preferência pela manhã, para as prioridades.
- **Produção de conteúdo**: blocos ligados aos itens do calendário editorial (roteiro, gravação, edição, publicação) antes das datas de postagem.
- **Preparação** de 15-30 min antes das reuniões importantes.
- **Pausas/almoço** quando o dia estiver cheio, e um bloco de revisão semanal na sexta.
- **Conflitos resolvidos**: para cada sobreposição, escolha o que mover (de preferência o evento sem convidados, que você organiza, ou um bloco seu), para quando e por quê.
Mostre a proposta como uma tabela por dia (horário, o quê, por quê) e peça confirmação. O usuário pode aceitar tudo, só alguns itens ou pedir ajustes.

## 5. Criar o que foi aprovado
- Use `criar_evento_agenda` para cada bloco aprovado (o app pede confirmação de cada evento). Título claro, ex.: "Foco: proposta Cliente X", "Produção: roteiro Reels de quinta". Na descrição, ponha o objetivo e o link/caminho da nota de preparação.
- Conflitos: use `editar_evento_agenda` (id, origem, novo `inicio`; sem `fim` mantém a duração) com `motivo`. Eventos com convidados pedem confirmação e os convidados recebem o aviso; se você não organiza o evento, não dá para mover: sugira ao usuário pedir novo horário ou recusar com `cancelar_evento_agenda`.
- Cancelar só com pedido claro (`cancelar_evento_agenda`, sempre confirmado).
- Em execução automática (rotina), cada mudança vira um item na Mesa de aprovação; não espere confirmação.

## 5b. Deixar o resto pronto
- **Calendário editorial**: confira os conteúdos da semana (`listar_calendario`). Crie os itens que faltam para as datas prometidas (`adicionar_ao_calendario`) e, se o conteúdo não couber em nenhum calendário existente (`listar_calendarios_editoriais`), crie um (`criar_calendario_editorial`).
- **3 prioridades da semana**: defina com `definir_prioridades_semana` (frases curtas e concretas). Elas aparecem no Início.

## 6. Fechar
Envie um resumo curto: o que foi criado (eventos e notas, com caminhos), o que foi movido, conflitos que ficaram para o usuário resolver, o que entrou no calendário editorial e as 3 prioridades da semana. Ofereça registrar um checkpoint (`registrar_checkpoint`) se houve decisões importantes.
