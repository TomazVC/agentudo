---
name: revisao-memoria
description: Conduz as revisões do segundo cérebro: semanal (15 minutos: o que entrou, pendências por pessoa e as 3 prioridades da próxima semana), mensal (páginas desatualizadas, contraditórias ou faltando e previsões vencidas) e trimestral (metas, decisões que funcionaram e o que arquivar). Use quando o usuário disser "revisão semanal", "revisão do mês", "revisão trimestral", "revisa minha memória", "o que ficou pendente" ou quando uma rotina pedir a revisão.
categoria: produtividade
---

# Revisão da memória

Três ritmos, cada um com um entregável curto. Sempre use as ferramentas para olhar os dados reais antes de concluir; não responda de memória.

## Revisão semanal (15 minutos)
1. O que entrou: `listar_notas` em `<pasta do Agentudo>/Entrada/` e nas páginas atualizadas na semana. Se houver itens aguardando, rode `organizar_memoria` primeiro.
2. Pendências por pessoa: leia `Pendências.md` (`ler_nota`). Separe o que venceu, o que vence na semana e o que está parado há mais de 15 dias.
3. Prioridades: proponha as 3 prioridades da próxima semana, cada uma com o próximo passo concreto.
4. Pergunte se o usuário quer marcar alguma pendência como resolvida ou registrar uma decisão.

Formato:
```
## Revisão semanal — semana de DD/MM
### O que entrou
- (até 7 itens: material, de onde veio, página afetada)
### Pendências por pessoa
- **Nome**: pendência (prazo) — situação
### 3 prioridades da próxima semana
1. Prioridade — próximo passo
2. ...
3. ...
```
Ao final, ofereça salvar a revisão com `salvar_resposta`.

## Checagem mensal
1. Páginas desatualizadas: páginas de pessoas, projetos e clientes ativos sem fatos novos há mais de 30 dias (`listar_notas` nas pastas Pessoas/, Projetos/, Clientes/).
2. Contradições: fatos que se contradizem na mesma página ou entre páginas (datas, valores, responsáveis). Aponte as fontes de cada lado.
3. Lacunas: pessoas ou projetos citados em várias notas que ainda não têm página; páginas sem resumo ou sem ligações.
4. Decisões e previsões vencidas: `listar_decisoes` com status `vencidas`. Para cada uma, pergunte o resultado e feche com `conferir_previsao` (acertou, errou, parcial ou revisada) e o aprendizado.
5. Calibração: das previsões conferidas no mês, quantas acertaram por faixa de confiança.

Formato:
```
## Checagem mensal — MÊS/AAAA
### Desatualizadas
- [[página]] — último fato em DD/MM; sugestão
### Contradições
- [[página]]: "fato A" (fonte) x "fato B" (fonte) — como resolver
### Faltando
- Nome — citado em N notas, sem página
### Decisões e previsões para conferir
- texto — prazo; pergunta para o usuário
### Calibração
- Confiança 70-100%: X de Y acertaram
```

## Revisão trimestral
1. Metas: o que estava planejado para o trimestre (busque em `buscar_memoria` por metas, planejamento, OKR) e o que de fato aconteceu.
2. Decisões que funcionaram e as que não funcionaram: `listar_decisoes` com status `fechadas`; destaque os aprendizados que se repetem.
3. O que arquivar: projetos encerrados, clientes inativos, assuntos sem movimento há 90 dias. Proponha, não mova nada sem o usuário confirmar.
4. Próximo trimestre: 3 a 5 focos, cada um com uma previsão registrável (`registrar_previsao`, com confiança e data para conferir).

Formato:
```
## Revisão trimestral — Tn/AAAA
### Metas
- Meta — resultado — comentário
### Decisões que funcionaram
- decisão — por que funcionou
### Decisões que não funcionaram
- decisão — aprendizado
### Para arquivar
- [[página]] — motivo
### Focos do próximo trimestre
1. Foco — previsão (confiança %, conferir em DD/MM)
```

## Regras
- Nunca altere a caixa de entrada.
- Cite as páginas com wiki-links e mantenha as fontes.
- Seja breve: a revisão semanal cabe em uma tela.
