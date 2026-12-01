---
name: analise-referencia-video
description: Analisa um vídeo de referência enviado pelo usuário (quadros e transcrição pela tela Referências do Agentudo), identifica gancho, estrutura, ritmo de edição, texto na tela, áudio e CTA, e gera um playbook reutilizável salvo na memória. Use quando o usuário disser "analisa esse vídeo", "quero um vídeo igual a esse", "o que esse reels faz de bom", "aprende com essa referência" ou enviar um vídeo como exemplo.
categoria: video
icone: 🔍
---

# Análise de vídeo de referência

Objetivo: transformar um vídeo que funciona em um playbook de estrutura e edição aplicável a novos roteiros, sem copiar o conteúdo.

## 1. Receber o vídeo

1. Peça ao usuário para enviar o vídeo pela tela **Referências** do Agentudo (arquivo ou link). Ela extrai quadros-chave e transcrição.
2. Se houver só o arquivo, rode `transcrever` para obter a fala com tempos.
3. `listar_referencias` para checar se esse vídeo, ou um muito parecido, já foi analisado. Se sim, complemente em vez de duplicar.
4. Pergunte o motivo da escolha: o que o usuário gostou (ritmo, gancho, estética, humor)? Isso orienta o foco.

## 2. Assistir com método

Assista ao vídeo três vezes, cada uma com um foco:

**Passada 1: experiência.** Como espectador. Onde a atenção caiu? Em que momento quis continuar?

**Passada 2: estrutura (com a transcrição).**
- Gancho (0–3 s): o que é dito, o que é mostrado, o que está escrito. Classifique a fórmula (erro comum, resultado, contraintuitivo, pergunta, lista, bastidor, antes/depois, identificação).
- Promessa: o que o vídeo diz que vai entregar.
- Blocos: divida em partes com tempo de início e fim.
- Loops abertos: perguntas ou promessas que só se resolvem depois.
- Clímax/recompensa: onde a promessa é cumprida.
- CTA: tipo (seguir, salvar, comentar, link), forma (fala, texto, ambos) e momento.

**Passada 3: edição e som (com os quadros).**
- Duração total e número de cortes; calcule cortes por minuto.
- Tipos de plano: rosto, b-roll, tela, close de produto.
- Movimentos: zoom punch, transições, cortes secos.
- Texto na tela: fonte, tamanho, posição, cor de destaque, quantas palavras por vez.
- Legenda: palavra por palavra, frase, ou ausente.
- Áudio: voz (tom, velocidade aproximada em palavras por segundo), trilha (andamento, volume), efeitos sonoros.
- Cor e luz: quente, fria, alto contraste, natural.

## 3. Por que funciona

Liste de 3 a 5 hipóteses ligadas a elementos observáveis. Exemplo: "Mostra o resultado final no primeiro segundo e volta; cria curiosidade sobre o processo." Evite análises vagas como "é dinâmico".

## 4. Montar o playbook

```
---
tipo: playbook-video
fonte: [link ou arquivo]
formato: [reels | shorts | youtube | anuncio]
duracao: [s]
cortes_por_minuto: [n]
gancho: [fórmula]
estrutura: [pas | aida | lista | storytelling | antes-depois | mito-verdade]
tags: [ ... ]
data: [AAAA-MM-DD]
---
# Playbook: [nome descritivo]

## Linha do tempo
| Tempo | Função | Fala (resumo) | Visual | Texto na tela |
|---|---|---|---|---|
| 0–2 s | Gancho | | | |
| ... | | | | |

## Receita de edição
- Ritmo: [n] cortes/min, plano máximo de [n] s
- Texto: [estilo]
- Legenda: [estilo]
- Áudio: [voz, trilha, efeitos]
- Preset Agentudo mais próximo: [id(s)]

## Por que funciona
1. ...

## Como aplicar
- Molde de gancho: "[estrutura com lacunas]"
- Molde de roteiro: [blocos com duração]
- Funciona para temas como: ...
- Não funciona para: ...

## Não copiar
[texto, piadas, identidade visual, música, marca]
```

Salve com `salvar_nota` (pasta "Referências/Playbooks"). Associe aos presets mais próximos: `reels-vertical`, `legenda-queimada`, `remover-silencios`, `teaser`, `tutorial-acelerado`, `narracao-com-trilha` etc.

## 5. Aplicar a um novo roteiro

1. Escolha um tema da marca (`listar_calendario` para pegar uma ideia já planejada).
2. Preencha o molde de gancho com o tema.
3. Reproduza a linha do tempo com o conteúdo próprio, mantendo durações e funções de cada bloco.
4. Passe para a skill `roteiro` para finalizar e para a `edicao-video` com a receita de edição.
5. Registre no playbook: "Aplicado em: [[conteúdo]]". Depois que publicar, compare com `desempenho_semana` e anote se o padrão funcionou na conta.

## Critérios de qualidade

- [ ] Tempos anotados em segundos, não aproximações vagas
- [ ] Cortes por minuto calculados
- [ ] Hipóteses ligadas a elementos observáveis
- [ ] Moldes reutilizáveis (com lacunas), não cópia do texto original
- [ ] Preset do Agentudo indicado
- [ ] Playbook salvo e com tags

## Saída para o usuário

Resumo de até 10 linhas (gancho, estrutura, ritmo, 3 motivos), link para a nota do playbook e uma proposta de aplicação a um tema da marca.
