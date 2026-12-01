---
name: voiceover
description: Orienta a gravação de amostras para clonagem de voz, escolhe o estilo de locução por tipo de conteúdo, adapta o texto para ser ouvido e gera a narração com pausas e revisão. Use quando o usuário pedir "gera a narração", "faz o voiceover", "clonar minha voz", "locução para o vídeo" ou "transforma esse texto em áudio".
categoria: voz
icone: 🎙️
---

# Voiceover

Objetivo: narração natural, no estilo certo para o conteúdo, sem soar robótica.

## 1. Clonagem de voz: guia de amostras

Antes de clonar, confirme que a pessoa dona da voz autorizou o uso. Nunca clone voz de terceiros sem consentimento.

Requisitos da amostra:
- **Duração**: 1 a 3 minutos de fala limpa (mais não é necessariamente melhor; limpeza importa mais).
- **Ambiente**: cômodo pequeno com tecidos (cortinas, sofá), sem eco, sem ar-condicionado, ventilador ou trânsito.
- **Microfone**: a 15–20 cm da boca, levemente fora do eixo para evitar estalos. Celular serve se estiver perto e fixo.
- **Formato**: WAV ou MP3 de alta qualidade (44,1 kHz ou 48 kHz), mono.
- **Nível**: picos em torno de -6 dB, nunca estourando.
- **Conteúdo**: leitura natural de um texto variado (afirmações, perguntas, números, uma lista), no tom que será usado nos vídeos.
- **Evitar**: música de fundo, risadas, várias pessoas, compressão de WhatsApp, cortes bruscos.

Se o áudio tiver ruído, peça nova gravação em vez de tentar salvar com filtro. Use `transcrever` na amostra para verificar dicção: se a transcrição sair com muitos erros, a amostra não está boa.

## 2. Escolher o estilo

| Conteúdo | Estilo (`gerar_voz`) | Velocidade aproximada |
|---|---|---|
| Documentário, história de marca, case | `narracao-documental` | 2,2 palavras/s |
| Reels, Shorts, TikTok, anúncio curto | `reels-energetico` | 2,8–3 palavras/s |
| Tutorial, explicação de produto, onboarding | `calmo-explicativo` | 2,3 palavras/s |
| Vídeo institucional, comunicado, evento | `institucional` | 2,3 palavras/s |
| Bastidor, conteúdo pessoal, podcast falso | `conversa` | 2,5 palavras/s |

Na dúvida, gere o primeiro parágrafo em dois estilos e deixe o usuário escolher.

## 3. Escrever para o ouvido

Texto lido não é texto falado. Reescreva antes de gerar:
- Frases de até 15 palavras; uma ideia por frase.
- Ordem direta: sujeito, verbo, complemento.
- Troque siglas por como se fala, ou soletre na primeira vez ("SEO, ou otimização para buscadores").
- Números: escreva como devem ser falados ("dois mil e vinte e seis", "trinta por cento") quando o motor errar.
- Evite parênteses, barras, "etc." e listas com marcadores; transforme em frase.
- Palavras estrangeiras e nomes próprios: verifique a pronúncia e, se preciso, grafe foneticamente.
- Repetição é permitida: o ouvinte não volta a linha.

## 4. Pausas e ênfase

Use marcações simples no texto (adapte à sintaxe que `gerar_voz` aceitar):
- Vírgula: pausa curta.
- Ponto: pausa média.
- `...` ou quebra de parágrafo: pausa longa, antes de uma revelação.
- `[pausa 0,5s]` / `[pausa 1s]`: pausas explícitas quando o motor suportar.
- Ênfase: isole a palavra importante em uma frase curta ("E o resultado? Dobrou.").

Exemplo:
```
Você posta todo dia. [pausa 0,5s]
E mesmo assim o alcance não sai do lugar.
O problema não é a frequência... [pausa 1s]
é o gancho.
```

## 5. Gerar

1. Divida textos longos em blocos de 1 a 2 parágrafos (facilita refazer só um trecho).
2. `gerar_voz` com o texto revisado, a voz escolhida e o estilo.
3. Para vídeo, combine com o preset `narracao-com-trilha` via `aplicar_preset_video`, e depois `legenda-queimada`.

## 6. Revisão

Ouça tudo uma vez sem ler o texto e uma vez lendo junto:
- [ ] Pronúncia de nomes, marcas, siglas e números
- [ ] Entonação de perguntas (sobe no fim?)
- [ ] Pausas no lugar certo, sem atropelo
- [ ] Velocidade compatível com a duração do vídeo
- [ ] Sem artefatos (chiado, voz metálica, cortes)
- [ ] Emoção coerente com o conteúdo

Corrija trechos específicos, sem gerar tudo de novo. Se um erro persistir, reescreva a frase.

## 7. Registro

`salvar_nota` com: voz usada, estilo, ajustes de grafia fonética que funcionaram (ex.: "Agentudo" → "A-gen-tu-do") e velocidade final. Isso evita repetir os mesmos erros nas próximas narrações.

## Saída

```
Estilo: [id] | Voz: [nome] | Duração: [s]
Texto final (para o ouvido): [texto com pausas]
Arquivos: [lista]
Ajustes de pronúncia: [lista]
```
