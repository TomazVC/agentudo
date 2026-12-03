---
name: estudar-canal-youtube
description: Estuda um canal de referência do YouTube inteiro a partir do link ou do @. Lê as legendas dos vídeos mais recentes (sem Whisper), resume cada vídeo e monta um playbook do canal com ganchos, estruturas, formatos, temas, padrões de título, frequência de postagem, o que copiar, o que evitar e 10 ideias adaptadas, tudo salvo na memória. Use quando o usuário disser "estude este canal", "analisa o canal do fulano", "o que esse youtuber faz de bom", "quero aprender com esse canal" ou colar o link de um canal do YouTube.
categoria: video
---

# Estudar canal de referência do YouTube

Objetivo: entender por que um canal funciona e transformar isso em técnicas aplicáveis ao conteúdo do usuário, sem copiar o conteúdo.

## 1. Antes de começar

1. Confirme o canal: link (https://www.youtube.com/@canal), @handle, id que começa com UC ou o link de um vídeo do canal.
2. Pergunte quantos vídeos estudar se o usuário não disser. Padrão: 15 mais recentes. Máximo: 50. Cada vídeo leva cerca de 20 a 40 segundos.
3. Rode `listar_referencias` e `buscar_memoria` com o nome do canal. Se ele já foi estudado há pouco tempo, ofereça abrir o playbook existente em vez de refazer.

## 2. Estudar

Chame `estudar_canal_youtube` com `url`, `limite` e, se o canal não for em português, `idioma` (ex.: `en`).

Como a ferramenta trabalha (para explicar ao usuário se ele perguntar):

1. Descobre o id do canal e lista os vídeos mais recentes pela página de uploads e pelo feed RSS do YouTube.
2. Para cada vídeo, um de cada vez, pega a legenda do próprio YouTube (manual ou automática). Não baixa o vídeo.
3. Se não conseguir, usa o yt-dlp (baixado uma vez, automaticamente) para tentar as legendas.
4. Só se o vídeo não tiver legenda nenhuma, baixa o áudio e transcreve no computador. Vídeos sem legenda com mais de 40 minutos são resumidos só pelo título e pela descrição.
5. Resume cada vídeo: tema, gancho dos primeiros 15 segundos, estrutura, CTA, falas marcantes e duração. No máximo cerca de 12 mil caracteres de transcrição vão para o modelo por vídeo.
6. Monta o playbook do canal e salva na memória em `Referencias/Canais/<nome do canal>`: uma nota por vídeo e uma nota "Playbook do canal" com links para todas. O playbook também aparece na tela Referências.

## 3. Entregar

1. Mostre um resumo curto do playbook: os 3 padrões de gancho mais fortes, a estrutura típica, a frequência e as 10 ideias.
2. Informe onde as notas foram salvas e os avisos (vídeos sem legenda, notas não salvas).
3. Ofereça o próximo passo: escolher uma das ideias e criar o roteiro com a skill `roteiro`, ou montar o calendário com `calendario-editorial`.

## Cuidados

- Aprenda a técnica, não copie falas, títulos ou roteiros. Ideias adaptadas devem partir do contexto do usuário (memória).
- Se o YouTube limitar as requisições (erro 429), espere alguns minutos e tente com menos vídeos.
- Canais em outro idioma: passe `idioma` para preferir a legenda daquele idioma; o resumo sai em português.
- Para um vídeo só, use a skill `analise-referencia-video`, que também olha os quadros e o ritmo de edição.
