---
name: referencias
description: Encontra, avalia e organiza boas referências (benchmarks, concorrentes, swipe file) e salva na memória com tags para reuso. Use quando o usuário disser "busca referências", "monta um swipe file", "quem faz isso bem", "benchmark de concorrentes", "guarda essa referência" ou "me inspira para esse tema".
categoria: conteudo
icone: 🔖
---

# Referências

Objetivo: um acervo curado de exemplos que explicam por que funcionam, fácil de encontrar quando a equipe for criar.

## 1. Definir a busca

Pergunte ou deduza:
- Para qual entrega (vídeo curto, carrossel, anúncio, landing, identidade visual, e-mail)?
- Qual tema ou problema?
- Qual o recorte: concorrentes diretos, mercado vizinho, criadores fora do nicho, gringos?

Comece pelo que já existe:
- `buscar_memoria` por tema, "referência", "swipe", "benchmark".
- `listar_referencias` para playbooks de vídeo já analisados.
- `desempenho_semana` para lembrar o que já funciona na própria conta (a melhor referência é o próprio histórico).

## 2. Onde procurar

- **Instagram/TikTok**: perfis do nicho, aba de Reels de hashtags específicas, áudios em alta.
- **Biblioteca de Anúncios da Meta**: anúncios ativos há muito tempo tendem a ser os que convertem.
- **YouTube**: busca pelo tema, filtro por visualizações; vídeos com muitas views em canais pequenos indicam formato forte.
- **LinkedIn**: posts com muitos comentários de pessoas do público-alvo.
- **Newsletters e landing pages** de empresas de referência.
- **Fora do nicho**: formatos que funcionam em outra área e podem ser adaptados.

## 3. Critérios de avaliação

Dê nota de 1 a 5 para cada critério. Guarde só o que somar 15 ou mais.

| Critério | Pergunta |
|---|---|
| Desempenho relativo | Performou acima da média do próprio perfil? |
| Gancho | Prende em até 3 segundos ou na primeira linha? |
| Clareza | A mensagem central se entende em uma frase? |
| Adaptabilidade | Dá para aplicar à marca sem copiar? |
| Execução | Produção viável para a equipe? |
| Alinhamento | Combina com o tom e os valores da marca? |

Desempenho relativo pesa mais que número absoluto: 50 mil views em perfil de 5 mil seguidores vale mais que 200 mil em perfil de 10 milhões.

## 4. Analisar, não só colecionar

Para cada referência aprovada, anote:
- O que é (link, autor, data, formato)
- Por que funciona (gancho, estrutura, edição, prova, emoção)
- O que dá para adaptar (estrutura, ritmo, tipo de capa, CTA)
- O que não copiar (identidade, texto, piadas, marca)

Para vídeos, use a skill `analise-referencia-video`, que gera um playbook detalhado.

## 5. Salvar na memória

Use `salvar_nota` com este modelo:

```
---
tipo: referencia
formato: [reels | carrossel | anuncio | landing | email | thumbnail | identidade]
tema: [tema]
tags: [gancho-erro-comum, lista, bastidor, prova-social, ...]
nota: [soma dos critérios]
data: [AAAA-MM-DD]
fonte: [link]
---
# [Nome curto e descritivo]
**Por que funciona:** ...
**Adaptar:** ...
**Não copiar:** ...
**Ideias derivadas:** 1) ... 2) ...
```

Padrões de tag:
- Formato e tema sempre.
- Tipo de gancho (`gancho-pergunta`, `gancho-contraintuitivo`, `gancho-resultado`).
- Estrutura (`pas`, `aida`, `storytelling`, `lista`, `antes-depois`).
- Elemento de destaque (`edicao-rapida`, `texto-na-tela`, `ugc`, `humor`, `dado`).

Título de nota descritivo ("Reels lista 3 erros com zoom a cada corte"), não "Referência 12".

## 6. Manutenção do swipe file

- Revisão mensal: remova referências velhas ou que não se usou em 3 meses.
- Agrupe referências semelhantes em uma nota de padrão ("Padrão: carrossel mito x verdade").
- Ligue referências a conteúdos produzidos: "Inspirou: [[post de 12/03]]".

## 7. Ética

- Referência inspira estrutura, não autoriza cópia de texto, imagem, música ou identidade.
- Nunca reutilize mídia de terceiros sem licença.
- Credite quando uma ideia for claramente derivada de alguém.

## Saída

```
## Curadoria: [tema]
| # | Referência | Formato | Nota | Por que funciona | Adaptação sugerida |
|---|---|---|---|---|---|
Salvas na memória: [lista de notas]
Próximo passo: [roteiro, análise de vídeo, pauta]
```
