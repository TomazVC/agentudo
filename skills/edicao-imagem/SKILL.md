---
name: edicao-imagem
description: Define e aplica a edição de imagem certa para cada uso (feed, carrossel educativo, thumbnail, citação, produto, evento), cuidando de cor, tipografia e legibilidade. Use quando o usuário pedir "edita essa foto", "faz a thumb", "arte de citação", "ajeita a imagem do produto" ou "deixa pronta para o feed".
categoria: imagem
---

# Edição de imagem

Objetivo: imagem que comunica em menos de 2 segundos na tela do celular, coerente com a identidade da marca.

## 1. Antes de editar

1. Identifique o uso (tabela abaixo) e a rede de destino.
2. `buscar_memoria` por "identidade visual", "paleta", "fontes", "logo".
3. Verifique a imagem original: resolução (mínimo 1080 px no lado menor do recorte), foco, ruído, direitos de uso.

## 2. Tipos de edição por ocasião

| Ocasião | Preset | Cor | Tipografia | Pontos de atenção |
|---|---|---|---|---|
| Feed (foto) | `post-feed` | Ajuste leve de exposição e balanço de branco; manter pele natural | Pouco ou nenhum texto | Recorte 4:5, sujeito no terço |
| Carrossel educativo | `post-feed` (por slide) ou `carrossel-dividir` | Fundo chapado da paleta, 1 cor de destaque | Título 64–90 px, corpo 32–40 px | Grid fixo, margem de 80 px |
| Thumbnail YouTube | `thumbnail-youtube` | Saturação e contraste altos, fundo separado do rosto | Até 4 palavras, 120+ px, contorno ou sombra | Ler em 160 px de largura |
| Citação | `pb-editorial` ou `post-feed` | P&B ou fundo neutro | Serifada grande para a frase, sans pequena para o autor | Aspas tipográficas (“ ”), nome e cargo |
| Produto | `post-feed` / `comprimir-web` | Fundo limpo, cor fiel ao produto | Nome e 1 benefício | Sem distorção de cor; sombra suave |
| Evento | `story` + `post-feed` + `linkedin-post` | Cor do evento, alto contraste | Data, hora e local em destaque | Gerar as três versões de uma vez |
| LinkedIn | `linkedin-post` | Sóbria, alinhada à marca | Frase curta ou dado | Evitar visual infantil |
| Web/blog | `comprimir-web` | Neutra | Nenhuma na imagem | Peso < 200 KB |
| Proteção | `marca-dagua` | n/a | Logo pequeno, 20–30% de opacidade | Canto que não seja fácil de recortar |

Para edições sob medida (recorte por proporção, texto, cor, marca d'água, borda, formato), use `editar_imagem` com a lista de operações; para mosaicos e antes/depois, `montar_colagem`; para os atalhos da tabela, `aplicar_preset_imagem`. Para eventos e lançamentos, gere todas as variações de formato na mesma rodada. Se o usuário escolheu uma pasta de saída, passe `pasta`.

## 3. Cor

- Corrija primeiro (exposição, branco, contraste), estilize depois.
- Use no máximo 1 cor de destaque além das cores base da marca.
- Fotos de pessoas: não empurre saturação em tons de pele.
- Série de posts: mesmo tratamento em todas para o feed ficar coeso.

## 4. Tipografia

- No máximo 2 famílias (uma para título, uma para texto).
- Hierarquia por tamanho e peso, não por cor demais.
- Alinhamento à esquerda para textos com mais de 2 linhas.
- Linhas de 30 a 45 caracteres.
- Evite caixa alta em frases longas.

## 5. Legibilidade (teste obrigatório)

1. Reduza a imagem para cerca de 25% do tamanho: o título ainda se lê?
2. Contraste de texto: busque relação de pelo menos 4,5:1. Texto sobre foto exige faixa, degradê ou desfoque por trás.
3. Converta mentalmente para P&B: a hierarquia continua clara?
4. Confira zonas seguras (story: topo e base; thumbnail: canto inferior direito tem a duração do vídeo).

## 6. Thumbnail em detalhe

- Um rosto com emoção clara ou um objeto central.
- Texto complementa o título do vídeo, não repete.
- Três elementos no máximo: rosto, objeto, texto.
- Faça 2 variações (cores ou texto diferentes) para teste A/B no YouTube.

## 7. Entrega

1. Exporte no preset final e, se for para site, também em `comprimir-web`.
2. Nomeie arquivos: `AAAA-MM-DD_tema_formato_v1.png`.
3. Atualize o item com `atualizar_item_calendario` (status `edicao` concluída).
4. Se surgir um padrão visual que funcionou, registre com `salvar_nota` em "Guia visual".

## Checklist

- [ ] Formato e tamanho corretos
- [ ] Teste dos 25% aprovado
- [ ] Contraste adequado
- [ ] No máximo 2 fontes e 1 cor de destaque
- [ ] Sem erros de português
- [ ] Logo/assinatura consistente
- [ ] Peso de arquivo adequado

## Saída esperada

```
Uso: [ocasião] | Presets: [lista]
Ajustes: [cor, recorte, texto]
Arquivos: [nomes]
Revisar: [o que depende de aprovação]
```
