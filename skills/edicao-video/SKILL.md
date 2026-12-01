---
name: edicao-video
description: Escolhe e aplica o tipo de edição certo para cada ocasião (reels de gancho, podcast, tutorial, depoimento, institucional, bastidores, anúncio, narração), com ritmo de cortes, legendas e trilha. Use quando o usuário disser "edita esse vídeo", "que edição faço aqui", "deixa mais dinâmico", "corta o podcast" ou "prepara o vídeo para o anúncio".
categoria: video
---

# Edição de vídeo

Objetivo: escolher a edição pelo propósito do vídeo, aplicar o preset certo e entregar um corte com ritmo, legenda e áudio adequados.

## 1. Diagnóstico rápido

Antes de editar, responda:
- Qual é a ocasião (tabela abaixo)?
- Onde vai rodar (feed vertical, YouTube, anúncio, WhatsApp)?
- O áudio está limpo? Há silêncios longos?
- Existe roteiro ou referência? Consulte `listar_referencias` e `buscar_memoria` ("playbook", "referência", tema).

Se precisar do texto falado, rode `transcrever` primeiro: ele guia os cortes e a legenda.

## 2. Tipos de edição

| Ocasião | Duração | Cortes/min | Presets (em ordem) | Notas |
|---|---|---|---|---|
| Reels de gancho | 15–40 s | 20–40 | `remover-silencios` → `reels-vertical` → `legenda-queimada` | Gancho em 0–2 s, zoom punch a cada 3–5 s, texto na tela |
| Corte de podcast | 30–90 s | 8–15 | `corte-podcast` → `legenda-queimada` | Começar na frase mais forte, não no contexto |
| Tutorial | 30 s–3 min | 10–20 | `remover-silencios` → `tutorial-acelerado` → `legenda-queimada` | Acelerar trechos repetitivos 1,5x–2x, destacar cliques |
| Depoimento | 30–90 s | 6–12 | `remover-silencios` → `legenda-queimada` | Respeitar pausas emocionais, cortar vícios de linguagem |
| Institucional | 60–120 s | 6–10 | `narracao-com-trilha` → `youtube-horizontal` | Planos longos, trilha suave, cor consistente |
| Bastidores | 15–45 s | 15–25 | `reels-vertical` | Áudio ambiente, edição crua é intencional |
| Anúncio | 6–30 s | 25–45 | `teaser` → `reels-vertical` → `legenda-queimada` | Produto/benefício até 3 s, CTA em texto e fala |
| Narração (sem rosto) | 30–90 s | 12–20 | `narracao-com-trilha` → `legenda-queimada` | Imagem troca a cada frase; use `gerar_voz` se não houver locução |
| Teaser/lançamento | 10–20 s | 30+ | `teaser` | Revelar pouco, terminar em data ou promessa |
| GIF/loop | 2–6 s | n/a | `gif-loop` | Movimento que fecha no mesmo quadro inicial |
| Envio por WhatsApp | qualquer | n/a | `whatsapp-leve` | Último passo, reduz o peso |

Para edições sob medida (cortar trechos, formato, texto na tela, velocidade, trilha com ducking, juntar vídeos, cor, GIF, extrair áudio ou quadros), use `editar_video` com a lista de operações em ordem, numa única chamada. Para os atalhos prontos da tabela, use `aplicar_preset_video`. Se o usuário escolheu uma pasta de saída, passe `pasta`. O arquivo novo aparece na conversa com prévia e botão de baixar: diga em uma frase o que foi feito.

## 3. Parâmetros ffmpeg de referência

Quando for preciso ajustar além do preset (ou explicar o que o preset faz):
- Vertical: `scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920`
- Horizontal: `scale=1920:1080`, `-r 30`
- Vídeo: `-c:v libx264 -crf 20 -preset medium -pix_fmt yuv420p`
- Áudio: `-c:a aac -b:a 160k`, normalização `loudnorm=I=-14:TP=-1.5:LRA=11` (redes sociais)
- Leve para WhatsApp: `-crf 28`, `scale=720:-2`, `-b:a 96k`
- Acelerar: `setpts=0.5*PTS` + `atempo=2.0`
- Silêncios: `silencedetect=noise=-35dB:d=0.4` para localizar cortes

## 4. Regras de ritmo

- Nenhum plano estático com mais de 4 s em vídeo curto sem mudança (corte, zoom, texto, b-roll).
- Corte na respiração, não no meio da palavra. Deixe 2–4 quadros de folga.
- Elimine "é...", "então...", repetições e falsos começos.
- O gancho não pode depender de contexto: se a frase precisa de explicação, ela não é gancho.
- Termine logo após o CTA. Nada de fade de 3 s no final de Reels (favorece o replay).

## 5. Legendas

- Fonte sem serifa, peso bold, 60–80 px em 1080x1920.
- 1 a 2 linhas, até 32 caracteres por linha, palavra-chave destacada em cor.
- Posição no terço central/inferior, acima da zona da interface.
- Revise a transcrição: nomes próprios, marcas e números costumam vir errados.

## 6. Música e áudio

- Voz sempre acima da trilha: trilha entre -20 e -25 dB sob a fala.
- Escolha o andamento pelo ritmo: 100–120 BPM para tutorial e institucional, 120–140 para gancho e anúncio.
- Use apenas faixas liberadas (biblioteca da rede ou licenciada). Anúncios não podem usar áudio de tendência.
- Efeitos sonoros (whoosh, pop) só em transições que merecem atenção.

## 7. Revisão

- [ ] Assistido inteiro, sem som e com som
- [ ] Gancho em até 2 s
- [ ] Sem cortes pulando palavras
- [ ] Legenda revisada e fora da zona da interface
- [ ] Loudness consistente, sem estouro
- [ ] Duração dentro da faixa da ocasião
- [ ] Arquivo final exportado no preset da rede

Ao terminar, `atualizar_item_calendario` para status `edicao` concluída (ou `agendado`) e, se aprendeu algo sobre ritmo que funcionou, `salvar_nota` em "Playbooks de edição".

## Saída esperada

```
Tipo de edição: [ocasião]
Presets aplicados: [lista em ordem]
Duração final: [s] | Cortes/min: [n]
Ajustes manuais: [lista]
Pontos para o usuário revisar: [lista]
```
