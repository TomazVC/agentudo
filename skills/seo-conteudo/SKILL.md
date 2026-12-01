---
name: seo-conteudo
description: Aplica SEO de conteúdo e on-page para blog, YouTube e LinkedIn: intenção de busca, palavra-chave, título, meta descrição, estrutura de headings e otimização de descrição de vídeo. Use quando o usuário disser "otimiza para o Google", "SEO desse artigo", "título para o YouTube", "palavra-chave para esse tema", "meta description" ou "como ranquear esse post".
categoria: marketing
icone: 🔎
---

# SEO de conteúdo

Objetivo: o conteúdo responde melhor que os concorrentes à pergunta que a pessoa digitou, e os buscadores entendem isso.

## 1. Intenção de busca primeiro

Classifique a palavra-chave antes de escrever:

| Intenção | A pessoa quer | Formato que vence |
|---|---|---|
| Informacional | Aprender ("como fazer carrossel") | Guia, tutorial, lista, vídeo passo a passo |
| Comercial | Comparar ("melhor ferramenta de agendamento") | Comparativo, review, lista com critérios |
| Transacional | Comprar/contratar ("agência de conteúdo SP") | Página de serviço/produto, landing |
| Navegacional | Chegar a um site ("login Metricool") | Raramente vale disputar |

Como confirmar: pesquise a palavra-chave e veja os 10 primeiros resultados. O formato que domina é o que o buscador entende como resposta certa.

## 2. Escolher a palavra-chave

1. `buscar_memoria` por "SEO", "palavras-chave", "pilares" e o tema, para alinhar com a estratégia existente e evitar canibalização (dois conteúdos disputando a mesma palavra).
2. Liste 1 palavra-chave principal + 3 a 8 secundárias (sinônimos, variações, perguntas relacionadas).
3. Prefira cauda longa específica ("roteiro de reels para restaurante") a termos genéricos ("reels").
4. Fontes de ideias: autocompletar do Google e do YouTube, "As pessoas também perguntam", buscas relacionadas, perguntas recorrentes de clientes e comentários.

## 3. Blog: on-page

**Título (tag title)**: até ~60 caracteres, palavra-chave no início, benefício claro.
**Meta descrição**: 140–155 caracteres, resume a promessa e convida ao clique.
**URL**: curta, com a palavra-chave, sem datas ou stopwords (`/roteiro-reels-restaurante`).
**H1**: um por página, próximo do título.
**Estrutura**:
```
H1: [palavra-chave + promessa]
Introdução: responde a pergunta em 2–3 frases (bom para snippet)
H2: [subtema / pergunta secundária]
  H3: [detalhe]
H2: ...
H2: Perguntas frequentes (perguntas reais)
Conclusão + CTA
```
**Outros pontos**:
- Palavra-chave nos primeiros 100 palavras, sem repetir de forma artificial.
- Parágrafos de 2 a 4 linhas, listas e tabelas onde ajudam.
- 2 a 5 links internos para conteúdos relacionados; 1 a 3 links externos para fontes confiáveis.
- Imagens com nome de arquivo descritivo e alt text (preset `comprimir-web` para peso baixo).
- Autor identificado, data de atualização, experiência real (exemplos, dados próprios, prints).

## 4. YouTube

- **Título**: até 60 caracteres, palavra-chave no começo, gancho de curiosidade sem enganar.
- **Descrição**: 2 primeiras linhas com palavra-chave e promessa (aparecem na busca); depois resumo, capítulos, links e CTA.
- **Capítulos**: `00:00 Introdução`, mínimo de 3, cada um com palavra-chave natural.
- **Tags**: poucas, as variações principais; peso baixo.
- **Legenda/transcrição**: suba legenda revisada (use `transcrever`); o texto falado também é indexado.
- **Thumbnail**: complementa o título (skill `edicao-imagem`, preset `thumbnail-youtube`).
- **Fala**: diga a palavra-chave nos primeiros 30 segundos.

## 5. LinkedIn

- Busca interna valoriza palavras do perfil e do texto: use os termos que o público usa, não só jargão interno.
- Primeiras linhas com o tema claro.
- Artigos e newsletters do LinkedIn podem ser indexados pelo Google: aplique título e estrutura de blog.
- Até 3 hashtags específicas.

## 6. Atualizar conteúdo antigo

Conteúdo existente com impressões e posição entre 5 e 20 é a melhor oportunidade: atualize dados, amplie seções que faltam, melhore título e meta, e mude a data de atualização.

## 7. Checklist

- [ ] Intenção confirmada olhando os resultados atuais
- [ ] Uma palavra-chave principal por página, sem canibalização
- [ ] Título ≤ 60 caracteres com palavra-chave
- [ ] Meta descrição de 140–155 caracteres
- [ ] URL curta
- [ ] Um H1 e hierarquia lógica de H2/H3
- [ ] Resposta direta no início
- [ ] Links internos e externos
- [ ] Imagens leves com alt text
- [ ] Experiência própria e fontes citadas
- [ ] Texto natural (skill `humanizer`), sem repetição forçada de palavra-chave

## Saída

```
Palavra-chave principal: [ ] | Intenção: [ ]
Secundárias: [ ]
Título (3 opções): [ ]
Meta descrição: [ ]
URL: [ ]
Estrutura de headings: [ ]
Links internos sugeridos: [ ]
Observações: [ ]
```

Após publicar, `salvar_nota` em "SEO/Mapa de palavras-chave" com a palavra e a URL, para evitar canibalização futura.
