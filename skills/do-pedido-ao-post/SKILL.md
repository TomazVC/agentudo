---
name: do-pedido-ao-post
description: Leva um pedido de conteúdo do começo ao post agendado, pedindo uma aprovação só no fim. Corta e legenda o vídeo, escreve as legendas do post, coloca no calendário editorial certo e deixa a publicação pronta. Use quando o usuário disser "faça 3 Reels deste vídeo para quinta", "transforme esta live em cortes e agende", "prepare os posts da semana a partir deste vídeo" ou qualquer pedido que vá do arquivo bruto até a publicação.
categoria: conteudo
---

# Do pedido ao post publicado

Objetivo: o usuário pede uma vez e recebe tudo pronto. Os vídeos ficam editados, as legendas escritas e os itens no calendário certo, com a publicação agendada. O usuário só aprova, de uma vez, no fim. Não faça perguntas no meio, a não ser que falte algo impossível de deduzir, como não ter nenhum vídeo.

## 1. Entender o pedido (sem perguntar o óbvio)
- **Quantas peças, de qual formato** (Reels/Shorts 9:16, carrossel, post) e **para quando**. Converta "quinta" na próxima quinta-feira (AAAA-MM-DD, fuso America/Sao_Paulo). Para várias peças no mesmo dia, espalhe os horários (ex.: 12:00 e 18:00) ou use dias seguidos se o usuário disse "a partir de quinta".
- **Qual calendário e perfil.** Veja `listar_calendarios_editoriais` e `listar_perfis_publicacao` e escolha pelo nome/canal que combina com o pedido. Se houver mais de um possível, use o mais provável e diga qual escolheu no resumo final.
- **Regras do usuário.** Siga as regras aprendidas ("Seu jeito") e, se existir, a skill pessoal de legendas ou de cortes (procure com `buscar_skills`).

## 2. Escolher os melhores momentos
- Transcreva o vídeo uma vez com `transcrever` (formato `srt`, para ter os tempos).
- Escolha trechos de 20 a 60 s, cada um com:
  - um gancho forte nos 3 primeiros segundos;
  - uma ideia completa;
  - um final que fecha (sem cortar frase no meio).
- Prefira momentos com opinião, número, história ou virada. Evite trechos que dependem de contexto anterior.
- Anote para cada peça: início, fim, gancho e tema.

## 3. Editar cada peça
Use `editar_video` com as operações, na ordem:
1. `cortar` com {inicio, fim};
2. `formato` com {proporcao "9:16", modo "desfocado"} quando o original é horizontal;
3. `normalizar_audio`;
4. `legendas` (queimadas, automáticas, sem chave de API);
5. opcional: `texto` com o gancho nos primeiros segundos.

Salve na pasta de resultados da conversa (se houver) e dê um nome claro, ex.: `reels-1-gancho-x`. Se uma edição falhar, tente de novo uma vez com menos operações e siga com as outras peças.

## 4. Escrever a legenda de cada post
- Carregue a skill `copywriter` (ou a pessoal do usuário). Para cada peça:
  - primeira linha = gancho;
  - 2 a 4 linhas de valor;
  - CTA claro;
  - 3 a 5 hashtags relevantes.
- Respeite o limite da rede: Instagram até 2.200 caracteres e 30 hashtags. No LinkedIn, texto sem hashtags em excesso.
- Passe pela skill `humanizer` se o texto soar robótico.

## 5. Colocar no calendário certo
Para cada peça, use `adicionar_ao_calendario` com:
- `titulo` (tema da peça), `data`, `hora`;
- `calendario` (nome ou id), `canal`, `formato` ("reels");
- `status` "agendado";
- `legenda`;
- `roteiro` (gancho + trecho escolhido);
- `notas` com o caminho do vídeo editado.

Adicionar ao calendário é interno: pode fazer direto.

## 6. Deixar a publicação pronta e pedir UMA aprovação
Monte um único `propor_para_aprovacao` com `tipo: "pacote"` e título curto (ex.: "3 Reels para quinta, 05/12"). Em `dados.itens`, um item por peça:
- **LinkedIn ou YouTube** (aceitam arquivo do computador): `{ tipo: "post", titulo, dados: { rede, perfis: [id], tipo: "video", arquivo: <caminho>, legenda (ou titulo/descricao no YouTube), agendarPara: "AAAA-MM-DDTHH:MM:00-03:00", arquivos: [<caminho>] } }`.
- **Instagram**: a API exige o vídeo num link público. Se você não tem um link público do arquivo, não monte post de Instagram. Deixe o item do calendário como "agendado" com o arquivo nas notas e diga no resumo que basta subir o vídeo (ou publicar pela tela Publicar). Se houver link público, use `{ tipo: "post", dados: { rede: "instagram", tipo: "reels", urls: [<link>], legenda, perfis, agendarPara } }`.
- Sempre inclua `dados.arquivos` com o vídeo, para aparecer a prévia na Mesa.

No `resumo` do pacote, diga em 2 a 4 linhas o que foi feito, os horários e qualquer suposição (calendário/perfil escolhido).

## 7. Fechar
Responda curto:
- quantas peças;
- onde estão os arquivos;
- em qual calendário entraram;
- que está tudo na Mesa de aprovação esperando um clique.

Se o usuário pedir ajuste depois, refaça só a peça afetada e proponha de novo, substituindo o pacote anterior.
