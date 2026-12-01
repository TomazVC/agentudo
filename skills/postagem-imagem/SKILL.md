---
name: postagem-imagem
description: Prepara posts de imagem para feed, carrossel, stories e LinkedIn, com tamanhos certos, estrutura de slides, texto alternativo e legenda. Use quando o usuário pedir "post de feed", "montar carrossel", "fazer story", "postar imagem no LinkedIn" ou "preparar arte para publicar".
categoria: imagem
icone: 🖼️
---

# Postagem de imagem

Objetivo: cada imagem sai no tamanho certo, com leitura fácil no celular, texto alternativo e uma legenda que puxa a ação desejada.

## 1. Contexto

1. Defina: formato (feed único, carrossel, story, LinkedIn), objetivo (salvar, compartilhar, comentar, clicar) e tema.
2. `buscar_memoria` por "identidade visual", "paleta", "fontes", "tom de voz" e o tema.
3. `listar_calendario` para localizar o item; atualize-o com `atualizar_item_calendario` ao longo do processo.
4. `desempenho_semana` para ver se carrossel ou imagem única está rendendo mais agora.

## 2. Especificações

| Formato | Tamanho | Proporção | Preset |
|---|---|---|---|
| Feed Instagram | 1080x1350 | 4:5 (preferido) | `post-feed` |
| Feed quadrado | 1080x1080 | 1:1 | `post-feed` |
| Carrossel | 1080x1350 cada | 4:5, até 20 slides | `carrossel-dividir` (para panorâmico) |
| Story | 1080x1920 | 9:16 | `story` |
| LinkedIn | 1200x1200 ou 1080x1350 | 1:1 ou 4:5 | `linkedin-post` |
| Web/blog | largura 1200–1600 | livre | `comprimir-web` |

Outros: `marca-dagua` para assinar conteúdo autoral; `pb-editorial` para estética de citação ou institucional.

Zona segura do story: nada importante nos 250 px do topo e nos 340 px da base.

## 3. Estrutura de carrossel

Padrão de 7 a 10 slides:

1. **Capa**: promessa clara em até 8 palavras + elemento visual forte. É o slide que decide o deslize.
2. **Contexto/problema**: por que isso importa agora.
3–8. **Conteúdo**: uma ideia por slide, título curto + até 25 palavras de apoio.
9. **Resumo**: a lista condensada (é o slide que as pessoas salvam).
10. **CTA**: salvar, compartilhar com alguém, comentar uma palavra.

Regras:
- Numerar slides de conteúdo (1/6, 2/6) aumenta a conclusão.
- Mantenha o mesmo grid, margens e fonte em todos os slides.
- Seta ou "arrasta" discreto na capa ajuda contas novas; dispensável para audiência acostumada.
- Para um carrossel panorâmico, crie a arte larga e use `carrossel-dividir`.

## 4. Story

- Um objetivo por sequência (enquete, caixinha, link, bastidor).
- Máximo de 3 a 5 telas por sequência.
- Texto grande, até 2 linhas por tela, sempre com contraste.
- Use figurinhas interativas no meio da sequência, não no fim.

## 5. LinkedIn

- Imagem única com dado ou frase forte funciona bem; documento PDF (carrossel) para conteúdo educativo.
- Texto do post carrega o valor; a imagem confirma.
- Evite estética "Instagram demais" (excesso de emojis e cores saturadas) se o tom da marca for institucional.

## 6. Texto alternativo (alt text)

Escreva para quem usa leitor de tela:
- Descreva o que aparece e o texto principal da arte, em 1 a 2 frases.
- Não comece com "imagem de".
- Exemplo: "Slide com fundo azul-marinho e o título 'Cinco erros no briefing'. Abaixo, ícone de prancheta."

## 7. Legenda

```
[Gancho de 1 linha]
[Contexto ou bônus que não está na arte]
[CTA]
[3 a 5 hashtags]
```

Use a skill `copywriter` para variantes e a `humanizer` para revisão final.

## 8. Publicar

1. Mostre ao usuário o pacote: arquivos, ordem dos slides, alt text, legenda, data e hora.
2. **Publique apenas com aprovação explícita**, pela tela Publicar do Agentudo.
3. Atualize o calendário para `agendado` e depois `publicado`.
4. Opcional: `enviar_notificacao` para lembrar de responder comentários na primeira hora.

## Checklist de qualidade

- [ ] Tamanho e proporção corretos
- [ ] Texto legível no celular (mínimo equivalente a 28 px em 1080)
- [ ] Contraste suficiente (texto claro em fundo escuro ou vice-versa)
- [ ] Capa com promessa clara
- [ ] Uma ideia por slide
- [ ] Logo/assinatura discreta e consistente
- [ ] Alt text em todas as imagens
- [ ] Sem erro de português nas artes (revise letra por letra)
- [ ] Arquivo comprimido sem perder nitidez

## Saída esperada

```
## Post: [título]  | Formato: [carrossel 8 slides] | Preset: [id]
Slide 1 (capa): [texto]
Slide 2: [texto]
...
Alt text: [por slide]
Legenda: [texto]
Data/hora: [dd/mm hh:mm]
```
