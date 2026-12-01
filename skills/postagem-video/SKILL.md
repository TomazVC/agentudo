---
name: postagem-video
description: Prepara e publica vídeos em Reels, Shorts, TikTok, YouTube e LinkedIn, com formato certo, legenda, hashtags e horário. Use quando o usuário disser "postar esse vídeo", "publicar o reels", "subir no YouTube", "preparar o vídeo para o TikTok" ou "agendar o vídeo".
categoria: video
icone: 🎬
---

# Postagem de vídeo

Objetivo: o vídeo sai no formato correto para cada rede, com legenda pronta, horário escolhido por dado (não por palpite) e registro no calendário editorial.

## 1. Levantar o contexto

1. Pergunte (ou deduza da mensagem): qual vídeo, para quais redes, objetivo (alcance, salvamento, lead, venda) e se já existe roteiro ou legenda.
2. `buscar_memoria` com termos como "tom de voz", "hashtags", "marca" e o tema do vídeo. Respeite o que estiver registrado.
3. `listar_calendario` para ver se o item já existe. Se existir, use `atualizar_item_calendario` em vez de criar outro.
4. `desempenho_semana` para ver quais formatos e horários renderam melhor nas últimas semanas.

## 2. Especificações por rede

| Rede | Proporção | Resolução | Duração ideal | Preset |
|---|---|---|---|---|
| Instagram Reels | 9:16 | 1080x1920 | 15 a 45 s (máx. 3 min) | `reels-vertical` |
| TikTok | 9:16 | 1080x1920 | 20 a 60 s | `reels-vertical` |
| YouTube Shorts | 9:16 | 1080x1920 | até 60 s, ideal 30 a 50 s | `reels-vertical` |
| YouTube | 16:9 | 1920x1080 | conforme o tema | `youtube-horizontal` |
| LinkedIn | 1:1, 4:5 ou 16:9 | 1080 de largura | 30 a 90 s | `reels-vertical` ou `youtube-horizontal` |
| WhatsApp (envio) | qualquer | leve | curto | `whatsapp-leve` |

Zonas seguras no 9:16: deixe livres cerca de 250 px no topo e 400 px na base (interface do app cobre). Texto e rosto ficam no terço central.

Se o vídeo não tiver legenda queimada e for para feed mudo (Reels, LinkedIn), aplique `legenda-queimada` depois de `transcrever`.

## 3. Preparar o arquivo

1. `aplicar_preset_video` com o preset da tabela.
2. Se houver pausas longas, rode `remover-silencios` antes.
3. Gere uma capa: frame com rosto expressivo e até 5 palavras. Para YouTube, peça a skill `edicao-imagem` (preset `thumbnail-youtube`).
4. Assista aos 3 primeiros segundos: o gancho precisa aparecer em texto e em fala.

## 4. Legenda (caption)

Estrutura padrão:

```
[Linha 1: gancho que complementa o vídeo, não repete]
[2 a 4 linhas de contexto ou valor]
[CTA único: salvar, comentar palavra-chave, compartilhar, link na bio]
[3 a 5 hashtags]
```

Regras por rede:
- **Instagram**: primeira linha decide o "mais". Até 5 hashtags específicas do nicho.
- **TikTok**: legenda curta (1 a 2 linhas), 3 a 4 hashtags, palavra-chave falada no vídeo ajuda na busca.
- **YouTube Shorts**: título com palavra-chave até 60 caracteres; `#shorts` é opcional.
- **YouTube longo**: título até 60 caracteres, descrição com 2 primeiras linhas fortes, capítulos (00:00), links. Use a skill `seo-conteudo`.
- **LinkedIn**: texto mais longo, quebras de linha, tom profissional, no máximo 3 hashtags, sem link no corpo (coloque no primeiro comentário se necessário).

Para a escrita, use a skill `copywriter` e passe o resultado pela `humanizer`.

## 5. Horário

1. Use os horários dos posts com melhor desempenho em `desempenho_semana`.
2. Sem dado, ponto de partida: Instagram e TikTok 11h–13h e 18h–21h; LinkedIn terça a quinta, 8h–10h; YouTube 17h–19h.
3. Evite publicar dois vídeos na mesma rede com menos de 4 horas de intervalo.

## 6. Publicar

1. Monte o pacote e mostre ao usuário para aprovação: arquivo final, capa, legenda por rede, hashtags, data e hora.
2. **Só publique após o "ok" explícito.** A publicação é feita pela tela Publicar do Agentudo.
3. `adicionar_ao_calendario` (ou `atualizar_item_calendario`) com status `agendado` e a data.
4. `enviar_notificacao` lembrando o responsável 30 minutos antes, se o usuário quiser.
5. Após publicar, mude o status para `publicado`.

## Checklist final

- [ ] Proporção e resolução corretas para cada rede
- [ ] Gancho visível nos 3 primeiros segundos
- [ ] Legenda queimada legível, fora das zonas da interface
- [ ] Áudio sem estouro, música sem direito autoral problemático
- [ ] Capa definida
- [ ] Caption adaptada por rede (não a mesma colada em todas)
- [ ] Um CTA só
- [ ] Hashtags relevantes, sem banidas ou genéricas demais
- [ ] Horário baseado em dado
- [ ] Item atualizado no calendário

## Saída esperada

```
## Pacote de publicação: [título]
Arquivo: [nome] | Preset: [id] | Duração: [s]
Capa: [descrição]
### Instagram  (dd/mm hh:mm)
[legenda]
### TikTok  (dd/mm hh:mm)
[legenda]
### LinkedIn  (dd/mm hh:mm)
[texto]
Pendências: [o que falta aprovar]
```
