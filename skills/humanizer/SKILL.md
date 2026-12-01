---
name: humanizer
description: Reescreve textos gerados por IA para que soem humanos e naturais em português do Brasil, removendo vícios típicos sem mudar o sentido. Use quando o usuário disser "humaniza esse texto", "tá com cara de IA", "deixa mais natural", "tira o jeito de robô" ou antes de entregar qualquer legenda, roteiro ou copy final.
categoria: texto
icone: 🧑
---

# Humanizer

Objetivo: o texto parece escrito por uma pessoa da equipe, na voz da marca, mantendo todas as informações e a intenção.

## 1. Sinais de texto de IA em pt-BR

**Pontuação e forma**
- Travessões (—) em excesso, usados como vírgula ou para dar "efeito".
- Dois-pontos dramáticos antes de toda conclusão ("O resultado: incrível.").
- Emojis no início de cada parágrafo ou como marcador de lista.
- Negrito espalhado em várias palavras por frase.
- Títulos e subtítulos em textos que deveriam ser corridos.
- Todas as frases com o mesmo tamanho.

**Construções**
- "Não é só X, é Y." / "Não se trata de X, mas de Y."
- Tríades automáticas: "rápido, simples e eficiente"; três adjetivos ou três exemplos sempre.
- Pergunta retórica seguida da resposta: "O segredo? Consistência."
- Abertura com contexto vazio: "No mundo atual...", "Em um cenário cada vez mais competitivo...".
- Fecho moralista: "No fim das contas, o que importa é...", "Lembre-se:".

**Vocabulário**
- Conectivos em série: "Além disso", "Ademais", "Por outro lado", "Nesse sentido", "Vale ressaltar que", "É importante destacar".
- Palavras infladas: "potencializar", "alavancar", "jornada", "robusto", "crucial", "fundamental", "transformador", "desbloquear", "mergulhar".
- Metáforas gastas: "virar o jogo", "a chave para", "um verdadeiro divisor de águas".
- Excesso de "você" genérico ou de imperativos motivacionais.

**Tom**
- Entusiasmo uniforme do começo ao fim.
- Ausência de opinião, exemplo concreto ou detalhe específico.
- Hedge excessivo: "pode ser que", "de certa forma", "em muitos casos".

## 2. Procedimento

1. **Entenda o objetivo.** Qual é a mensagem central e a ação esperada? Anote em uma linha.
2. **Carregue a voz.** `buscar_memoria` por "tom de voz" e exemplos aprovados (swipe file). Ajuste formalidade, gírias e uso de emojis ao que a marca usa.
3. **Marque os sinais.** Percorra o texto e marque cada ocorrência da lista acima.
4. **Reescreva por camadas:**
   - Corte aberturas e fechos vazios. Comece pelo ponto.
   - Troque travessões por vírgula, ponto ou parênteses; deixe no máximo um por texto curto.
   - Quebre tríades: fique com o item mais forte ou use dois.
   - Desfaça "não é X, é Y" afirmando diretamente o Y.
   - Substitua palavras infladas por palavras comuns ("usar" em vez de "alavancar").
   - Remova conectivos; na maioria das vezes, o ponto final resolve.
   - Varie o tamanho das frases: misture frases de 4 palavras com outras de 20.
   - Coloque um detalhe concreto (número, nome, situação real) onde houver generalidade, **somente se a informação existir no material**. Nunca invente dados.
5. **Leia em voz alta.** Se não falaria assim numa conversa com um cliente, reescreva.
6. **Confira o sentido.** Compare com o original: nenhuma informação, promessa ou ressalva pode sumir ou ser criada.

## 3. Exemplos

Antes:
> No cenário digital atual, criar conteúdo não é só postar — é construir conexões reais. Além disso, a consistência é fundamental para alavancar resultados.

Depois:
> Postar todo dia não garante nada se ninguém se identifica com o que você posta. Constância ajuda, mas só depois que o conteúdo conversa com alguém.

Antes:
> O segredo? Planejamento, criatividade e dados.

Depois:
> A gente planeja o mês na segunda-feira e ajusta pelo que performou na semana anterior.

## 4. Regras de preservação

- Mantenha termos técnicos, nomes de produtos, números e datas exatamente como no original.
- Mantenha o CTA e o objetivo.
- Respeite limites de caracteres do canal.
- Não troque o registro (formal ↔ informal) sem pedido ou orientação da marca.

## 5. Checklist final

- [ ] No máximo um travessão em textos curtos
- [ ] Nenhum "não é só X, é Y"
- [ ] Sem tríades automáticas
- [ ] Sem "Além disso", "Vale ressaltar", "No mundo atual"
- [ ] Frases com tamanhos variados
- [ ] Pelo menos um detalhe concreto (se o material permitir)
- [ ] Sentido e informações preservados
- [ ] Soa como a marca, lido em voz alta

## Saída

```
Texto humanizado:
[texto]

Principais mudanças: [3 a 5 itens curtos]
Atenção: [qualquer ponto em que o sentido possa ter mudado, para o usuário conferir]
```

Se o usuário aprovar, ofereça `salvar_nota` com o par antes/depois no "Guia de voz", para treinar os próximos textos.
