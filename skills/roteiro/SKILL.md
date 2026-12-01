---
name: roteiro
description: Escreve roteiros para vídeo curto, vídeo longo, carrossel e podcast, com fórmulas de gancho, estruturas (PAS, AIDA, storytelling, lista, antes/depois) e pontos de retenção. Use quando o usuário pedir "faz um roteiro", "escreve o script do reels", "estrutura o vídeo do YouTube", "pauta do podcast" ou "roteiro do carrossel".
categoria: conteudo
icone: 📝
---

# Roteiro

Objetivo: roteiro que prende nos primeiros segundos, entrega uma ideia clara e termina em uma ação.

## 1. Briefing mínimo

Confirme antes de escrever (pergunte só o que faltar):
- Formato e duração (Reels 30 s, YouTube 8 min, carrossel 8 slides, podcast 40 min)
- Público e nível de conhecimento
- Uma única mensagem central (se precisar de "e", são dois conteúdos)
- Objetivo e CTA
- Quem apresenta (rosto, narração, sem fala)

Busque contexto:
- `buscar_memoria` por tema, "tom de voz", "persona", "playbook".
- `listar_referencias` para usar um playbook de vídeo de referência já analisado.
- `desempenho_semana` para ver ganchos e formatos que performaram recentemente.

## 2. Fórmulas de gancho

Escreva 5 opções e escolha 1. O gancho precisa funcionar sem som (texto na tela) e com som.

1. **Erro comum**: "Você está fazendo [X] do jeito errado."
2. **Resultado + tempo**: "Como [resultado] em [prazo curto]."
3. **Contraintuitivo**: "Pare de [prática popular]."
4. **Pergunta específica**: "Por que [fato curioso]?"
5. **Lista com número**: "3 [coisas] que [benefício]."
6. **Bastidor/segredo**: "O que ninguém mostra sobre [tema]."
7. **Antes/depois**: mostrar o resultado no primeiro segundo e voltar.
8. **Identificação**: "Se você [situação dolorosa], isso é para você."

Evite ganchos genéricos ("Hoje vou falar sobre...", "Olá, pessoal").

## 3. Estruturas

- **PAS** (problema, agitação, solução): bom para dores e venda consultiva.
- **AIDA** (atenção, interesse, desejo, ação): anúncios e lançamentos.
- **Storytelling** (situação, conflito, virada, aprendizado): depoimentos, cases, marca.
- **Lista**: tutoriais e dicas; ordene da segunda melhor para a melhor no fim.
- **Antes/depois**: transformações, cases, produto.
- **Mito x verdade**: educação, quebra de objeção.

## 4. Pontos de retenção

- **Vídeo curto**: gancho (0–3 s), promessa (3–6 s), entrega com mudança visual a cada 3–5 s, recompensa, CTA. Crie um "loop aberto" no início que só se fecha no fim.
- **Vídeo longo**: gancho de 15 s, prévia do que vem, re-ganchos a cada 60–90 s ("mas o mais importante vem agora"), capítulos, fechamento que puxa outro vídeo.
- **Carrossel**: capa = gancho, slide 2 = por que importa, um ponto por slide, slide-resumo salvável, CTA.
- **Podcast**: abertura com a melhor frase do convidado (cold open), 3 a 5 blocos temáticos, perguntas de aprofundamento, marcação de trechos para cortes.

## 5. Escrever para falar

- Frases curtas, de 8 a 15 palavras.
- Uma ideia por frase.
- Palavras do dia a dia, sem jargão desnecessário.
- Leia em voz alta: se tropeçar, reescreva.
- Média de 2,5 palavras por segundo falado (30 s ≈ 75 palavras).

## 6. Templates de saída

**Vídeo curto**
```
Título interno: [ ]  | Duração: [ ]  | Estrutura: [ ]
| Tempo | Fala | Texto na tela | Visual/B-roll |
| 0–3 s | [gancho] | [gancho em até 6 palavras] | [ ] |
| 3–6 s | [promessa] | | |
| ... | | | |
| final | [CTA] | [CTA] | |
Legenda sugerida: [ ]
```

**Vídeo longo**
```
Título (3 opções) | Thumbnail (ideia)
00:00 Gancho
00:15 Prévia
01:00 Bloco 1: [ ] (re-gancho no fim)
...
Fechamento + vídeo seguinte
```

**Carrossel**
```
Slide 1 (capa): [ ]
Slide 2: [ ]
...
Slide final (CTA): [ ]
```

**Podcast**
```
Cold open: [trecho]
Abertura (30 s)
Bloco 1: tema, 3 perguntas
Bloco 2...
Encerramento + CTA
Trechos candidatos a corte: [ ]
```

## 7. Critérios de qualidade

- [ ] Uma mensagem central
- [ ] Gancho testado em texto e em fala
- [ ] Duração compatível com a contagem de palavras
- [ ] Mudança visual prevista a cada poucos segundos
- [ ] CTA único e coerente com o objetivo
- [ ] Linguagem natural (passe pela skill `humanizer`)

## 8. Depois do roteiro

- `salvar_nota` com o roteiro na pasta do projeto.
- `atualizar_item_calendario` para status `roteiro` concluído (ou criar o item com `adicionar_ao_calendario`).
- Se for narração, siga para a skill `voiceover`.
