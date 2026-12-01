---
name: copywriter
description: Escreve copy para legendas, anúncios, landing pages, e-mails e posts de LinkedIn usando frameworks de persuasão e o tom de voz salvo na memória, sempre com variantes. Use quando o usuário pedir "escreve a legenda", "copy do anúncio", "texto da landing", "e-mail de campanha", "post para o LinkedIn" ou "me dá umas opções de texto".
categoria: texto
icone: ✍️
---

# Copywriter

Objetivo: texto que faz uma pessoa específica tomar uma ação específica, na voz da marca.

## 1. Briefing

Responda antes de escrever:
1. **Quem lê?** Persona, momento, nível de consciência (não sabe do problema, sabe do problema, conhece soluções, conhece a marca, pronto para comprar).
2. **O que deve fazer?** Uma ação só.
3. **Por que agora?** Motivo real (prazo, evento, novidade). Nunca invente escassez.
4. **Prova disponível**: números, depoimentos, cases, prêmios.
5. **Canal e limite de caracteres.**

Contexto obrigatório:
- `buscar_memoria` por "tom de voz", "manual de marca", "persona", "palavras proibidas" e o produto/tema.
- `ler_nota` nas notas de marca encontradas.
- `desempenho_semana` para ver que tipo de legenda gerou mais comentários e salvamentos.

## 2. Frameworks

- **PAS**: problema, agitação, solução. Bom para quem já sente a dor.
- **AIDA**: atenção, interesse, desejo, ação. Anúncios e lançamentos.
- **BAB** (before, after, bridge): antes, depois, a ponte (o produto).
- **4U**: título útil, urgente, único e ultraespecífico (cheque cada um).
- **FAB**: característica, vantagem, benefício. Traduz especificação em resultado.
- **Prova primeiro**: abre com o número ou depoimento, depois explica.

Escolha pelo nível de consciência: público frio pede história e problema; público quente pede oferta, prova e prazo.

## 3. Por canal

| Canal | Limite prático | Foco |
|---|---|---|
| Legenda Instagram | 1ª linha até ~125 caracteres | Gancho, contexto, CTA, até 5 hashtags |
| Anúncio Meta | Texto principal 125, título 40, descrição 30 | Benefício + prova + CTA |
| Google Ads | Títulos 30, descrições 90 | Palavra-chave no título |
| LinkedIn | 1ª e 2ª linhas antes do "ver mais" (~210) | Opinião, aprendizado, dado; frases curtas |
| E-mail | Assunto até 45, pré-cabeçalho até 90 | Um assunto, um link principal |
| Landing page | Título até 10 palavras | Promessa, subtítulo, benefícios, prova, objeções, CTA |

## 4. Estruturas prontas

**Landing page**
```
Título: [resultado que a pessoa quer]
Subtítulo: [como + para quem]
CTA 1
Benefícios (3 a 5, começando por verbo)
Prova (depoimentos, números, logos)
Como funciona (3 passos)
Objeções (FAQ de 4 a 6 perguntas)
CTA final + garantia/risco reduzido
```

**E-mail**
```
Assunto (3 opções) | Pré-cabeçalho
Abertura de 1 frase ligada ao assunto
Corpo: 1 ideia, 3 a 6 parágrafos curtos
CTA (botão com verbo + benefício)
P.S. reforçando prazo ou benefício
```

**LinkedIn**
```
Linha 1: afirmação ou dado forte
Linha 2: tensão ou contexto
Corpo: história ou 3 a 5 aprendizados
Fechamento: opinião + pergunta aberta
```

## 5. Variantes

Sempre entregue no mínimo 3 variantes com ângulos diferentes, não só palavras trocadas:
- A: racional (dado, benefício)
- B: emocional (história, identificação)
- C: direta (oferta, prazo, CTA)

Para anúncios, entregue 5 títulos e 3 textos principais para combinação.

## 6. Regras de escrita

- Você e a pessoa, não "nós" e a empresa. Fale do resultado dela.
- Concreto vence abstrato: "entrega em 48 h" em vez de "entrega rápida".
- Um CTA com verbo de ação: "Baixe o guia", "Garanta sua vaga".
- Cortar adjetivos vazios (incrível, revolucionário, único).
- Não prometer o que não pode ser comprovado; nada de alegações de saúde, financeiras ou de resultado garantido sem base.
- Revisar com a skill `humanizer` antes de entregar.

## 7. Checklist

- [ ] Persona e ação definidas
- [ ] Tom de voz da memória aplicado
- [ ] Gancho na primeira linha
- [ ] Prova concreta presente
- [ ] Um CTA
- [ ] Limites de caracteres respeitados
- [ ] 3 variantes com ângulos distintos
- [ ] Sem erros e sem marcas de texto de IA

## Saída

```
Briefing resumido: [persona | ação | canal]
Variante A (racional): [texto]
Variante B (emocional): [texto]
Variante C (direta): [texto]
Recomendação: [qual testar primeiro e por quê]
```

Se o usuário aprovar uma variante, ofereça `salvar_nota` em "Swipe file / copys aprovadas" para alimentar futuros textos.
