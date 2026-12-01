---
name: marketing-semanal
description: Faz a revisão semanal de desempenho das redes (Instagram, Facebook, LinkedIn, Metricool ou CSV), ranqueia posts por engajamento, salvamentos, compartilhamentos e views, explica por que os melhores funcionaram e salva aprendizados na memória. Use quando o usuário pedir "relatório da semana", "como foram os posts", "o que performou", "análise semanal" ou "o que repetir na próxima semana".
categoria: marketing
icone: 📊
---

# Marketing semanal

Objetivo: em 15 minutos de leitura, a equipe sabe o que funcionou, por que, e o que muda na próxima semana.

## 1. Coletar

1. `desempenho_semana` para o período (padrão: últimos 7 dias, segunda a domingo). Se o usuário enviar CSV, use-o como fonte.
2. `buscar_memoria` por "relatório semanal" para pegar o relatório anterior e comparar.
3. `listar_calendario` da semana para cruzar com o que foi planejado (pilar, formato, objetivo de cada post).

Se faltar alguma rede ou métrica, diga claramente o que não veio, em vez de estimar.

## 2. Métricas e cálculo

Para cada post:
- **Taxa de engajamento** = (curtidas + comentários + salvamentos + compartilhamentos) ÷ alcance × 100. Se não houver alcance, use seguidores e avise.
- **Taxa de salvamento** = salvamentos ÷ alcance × 100 (sinal de conteúdo útil).
- **Taxa de compartilhamento** = compartilhamentos ÷ alcance × 100 (sinal de identificação e alcance futuro).
- **Views e retenção** (vídeo): views, tempo médio assistido, % que assistiu até o fim, quando disponível.
- **Cliques/leads** (LinkedIn, links): CTR quando disponível.

Compare cada post com a **média do próprio perfil** nas últimas 4 semanas, não com números absolutos.

## 3. Ranquear

Monte três rankings, porque cada um mostra uma coisa:
1. Taxa de engajamento (qualidade geral)
2. Salvamentos + compartilhamentos (valor e alcance orgânico)
3. Views/alcance (distribuição)

Destaque o Top 3 geral (aparece bem em mais de um ranking) e os 2 piores.

## 4. Entender o porquê

Para cada post do Top 3, analise:
- Gancho (primeira linha ou primeiros 3 s): qual fórmula?
- Formato: Reels, carrossel, imagem única, texto.
- Pilar e tema.
- Estrutura: lista, história, antes/depois, opinião.
- Horário e dia.
- CTA usado.
- Fator externo: tendência, data, impulsionamento, colaboração.

Escreva hipóteses como "Carrossel com lista numerada e slide-resumo teve 3x a média de salvamentos", não "o post foi bom".

Para os piores, aponte uma hipótese provável e uma mudança testável.

## 5. Decidir

- **Repetir**: 1 a 3 padrões que funcionaram (formato + gancho + tema).
- **Ajustar**: 1 coisa a mudar.
- **Testar**: 1 experimento novo, com hipótese e métrica de sucesso.
- **Parar**: algo que não funciona há 3 semanas ou mais.

Leve as decisões para o calendário com `atualizar_item_calendario` ou `adicionar_ao_calendario` (após aprovação do usuário).

## 6. Template de relatório

```
# Relatório semanal: [dd/mm a dd/mm]

## Resumo (3 linhas)
- [principal resultado]
- [principal aprendizado]
- [principal decisão]

## Números gerais
| Rede | Posts | Alcance | Engajamento médio | vs. semana anterior |
|---|---|---|---|---|

## Top 3
| # | Post | Rede | Formato | Eng. | Salv. | Comp. | Views | Por que funcionou |
|---|---|---|---|---|---|---|---|---|

## Abaixo da média
| Post | Hipótese | Mudança a testar |

## Decisões para a próxima semana
- Repetir:
- Ajustar:
- Testar:
- Parar:

## Dados ausentes ou com ressalva
```

## 7. Salvar e avisar

1. `salvar_nota` com o relatório em "Relatórios/Semanal/AAAA-MM-DD".
2. `salvar_nota` (ou atualizar) uma nota permanente "Aprendizados de conteúdo" com apenas os aprendizados novos, cada um com data e evidência. É ela que as skills `roteiro` e `copywriter` devem consultar.
3. Se o usuário quiser, `enviar_notificacao` com o resumo de 3 linhas para a equipe.

## Critérios de qualidade

- [ ] Fonte e período informados
- [ ] Comparação com a média do perfil, não só números absolutos
- [ ] Três rankings considerados
- [ ] Hipóteses específicas e verificáveis
- [ ] No máximo 4 decisões, todas acionáveis
- [ ] Dados ausentes declarados
- [ ] Aprendizados salvos na memória
