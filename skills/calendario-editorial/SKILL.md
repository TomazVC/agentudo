---
name: calendario-editorial
description: Planeja e mantém o calendário editorial com pilares, frequência, status de produção e um ritual semanal de planejamento, incluindo lembretes. Use quando o usuário disser "planeja o mês", "monta o calendário", "o que vamos postar essa semana", "muda o status desse post", "o que está atrasado" ou "organiza a pauta".
categoria: produtividade
icone: 📅
---

# Calendário editorial

Objetivo: saber, a qualquer momento, o que vai sair, em que etapa cada conteúdo está e quem precisa agir.

## 1. Fundamentos

**Pilares de conteúdo** (3 a 5). Exemplo:
- Educativo (ensina algo útil)
- Autoridade (cases, dados, bastidores de trabalho)
- Conexão (pessoas, cultura, opinião)
- Conversão (oferta, produto, prova social)
- Tendência/oportunidade (datas, assuntos do momento)

Distribuição inicial sugerida: 40% educativo, 20% autoridade, 20% conexão, 15% conversão, 5% tendência. Ajuste com dados de `desempenho_semana`.

Busque os pilares e metas já definidos com `buscar_memoria` ("pilares", "estratégia", "metas"). Se não existirem, proponha e, após aprovação, `salvar_nota` em "Estratégia de conteúdo".

**Frequência** (ponto de partida, ajuste à capacidade real da equipe):
- Instagram: 3 a 5 feeds/semana + stories diários
- TikTok/Shorts: 3 a 5 vídeos/semana
- LinkedIn: 2 a 3 posts/semana
- YouTube: 1 vídeo/semana ou quinzenal
- Blog/newsletter: 1/semana

Constância que a equipe sustenta vale mais que volume que quebra na terceira semana.

## 2. Status

| Status | Significa | Próxima ação |
|---|---|---|
| `ideia` | Tema anotado | Validar pilar, formato, data |
| `roteiro` | Texto/roteiro em escrita | Aprovar roteiro (skill `roteiro`) |
| `producao` | Gravação, foto, arte | Entregar material bruto |
| `edicao` | Edição de vídeo/imagem | Revisar e aprovar |
| `agendado` | Pronto e com data/hora | Conferir publicação |
| `publicado` | No ar | Medir na revisão semanal |

Cada item do calendário deve ter: título, pilar, formato, rede(s), data, responsável, status e link para a nota/arquivo.

## 3. Operações com ferramentas

- **Ver**: `listar_calendario` (filtre por semana, status ou responsável).
- **Criar**: `adicionar_ao_calendario` com todos os campos acima. Uma entrada por conteúdo; use a mesma entrada para várias redes quando for o mesmo material.
- **Atualizar**: `atualizar_item_calendario` para mudar status, data ou responsável. Nunca duplique um item para mudar a data.
- **Agenda da equipe**: `listar_eventos_agenda` para evitar gravações em dias de feriado, eventos ou reuniões longas; `criar_evento_agenda` para gravações e aprovações (confirme com o usuário antes).
- **Lembretes**: `enviar_notificacao` para prazos do dia seguinte e itens atrasados.

## 4. Ritual semanal (30 a 45 minutos, sugerido na segunda de manhã)

1. **Olhar para trás (10 min)**: rode a skill `marketing-semanal` ou `desempenho_semana`. Anote 1 a 3 aprendizados.
2. **Limpar (5 min)**: `listar_calendario` da semana anterior. O que não saiu? Reagende ou volte para `ideia`, com motivo.
3. **Planejar (15 min)**: preencha a semana seguinte respeitando a distribuição de pilares. Use ideias do banco (`buscar_memoria` "ideias", "pauta") e repita formatos que funcionaram.
4. **Checar capacidade (5 min)**: some as horas de produção previstas. Se passar da capacidade, corte o de menor prioridade.
5. **Distribuir (5 min)**: defina responsável e prazos por etapa (roteiro até X, edição até Y).
6. **Notificar**: `enviar_notificacao` com o resumo da semana para a equipe.

## 5. Planejamento mensal

- Liste datas relevantes do mês (comemorativas do setor, lançamentos, eventos da empresa).
- Defina 1 tema-guarda-chuva ou campanha, se houver.
- Distribua os pilares semana a semana.
- Deixe 10–20% de espaço livre para oportunidades.

## 6. Prazos padrão (contando para trás da data de publicação)

- Roteiro aprovado: D-5
- Produção concluída: D-3
- Edição aprovada: D-1
- Agendado: D-1 até 18h

Itens que estouram um prazo recebem notificação ao responsável.

## 7. Alertas

Ao listar o calendário, sinalize:
- Itens com data passada e status diferente de `publicado`.
- Dias sem nenhum conteúdo em rede com frequência definida.
- Pilar ausente na semana.
- Mesmo formato três vezes seguidas.

## Saída semanal

```
## Semana [dd/mm a dd/mm]
| Data | Rede | Título | Pilar | Formato | Responsável | Status |
|---|---|---|---|---|---|---|
Distribuição por pilar: [ ]
Atrasados: [ ]
Aprendizados aplicados: [ ]
```

Antes de criar ou alterar vários itens de uma vez, mostre o plano ao usuário e aplique só depois da aprovação.
