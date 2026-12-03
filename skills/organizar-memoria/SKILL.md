---
name: organizar-memoria
description: Organiza o segundo cérebro a partir da caixa de entrada da memória: lê o material bruto (arquivos, textos, links, reuniões, conversas e e-mails), cria ou atualiza páginas de pessoas, projetos, clientes e assuntos com fatos datados e com fonte, liga as páginas entre si e mantém a lista de pendências por pessoa. Use quando o usuário disser "organiza minha memória", "joga isso na memória", "processa a caixa de entrada", "atualiza as páginas das pessoas" ou "o que está pendente com quem".
categoria: produtividade
---

# Organizar a memória

Objetivo: transformar material bruto em conhecimento que dá para consultar, sem perder a ligação com a origem.

## Regra de ouro
- A caixa de entrada (`<pasta do Agentudo>/Entrada/AAAA-MM-DD/`) nunca é alterada. Os originais ficam como chegaram, somente leitura. Tudo o que for escrito vai para as páginas organizadas.
- Nunca invente: cada fato precisa estar no material e levar a fonte.

## Passo a passo
1. Se o usuário trouxe material novo (arquivo, texto ou link), guarde com `jogar_na_memoria`.
2. Se fizer sentido, busque novidades antes (reuniões do Granola, conversas marcadas, e-mails importantes) com `organizar_memoria` e `coletarAntes: true`.
3. Rode `organizar_memoria`. Ela lê cada item ainda não processado e:
   - identifica entidades: pessoa (indivíduo), cliente (empresa), projeto (iniciativa com objetivo) e assunto (tema recorrente);
   - cria ou atualiza uma página por entidade em Pessoas/, Projetos/, Clientes/ e Assuntos/;
   - junta apelidos ao nome principal (sem diferenciar maiúsculas e acentos), para não duplicar páginas;
   - registra fatos com data e fonte: `- 2026-12-03: fato — fonte: [[Agentudo/Entrada/2026-12-03/arquivo.pdf]]`;
   - registra pendências (quem, o quê, prazo) na página e em `Pendências.md`, agrupadas por pessoa;
   - cria ligações entre as entidades que aparecem no mesmo material (seção Ligações);
   - atualiza o `Índice da memória.md`;
   - leva decisões e previsões citadas para o registro de decisões.
4. Leia o resultado (processados, páginas criadas e atualizadas, pendências novas, erros) e conte ao usuário em poucas linhas.
5. Se houver erro em algum item (arquivo ilegível, transcrição sem chave), explique o motivo e o que fazer.

## Boas práticas
- Fatos curtos, um por linha, verificáveis. Opinião só quando atribuída a alguém ("Ana acha que...").
- Pendência boa tem responsável e verbo: "Ana: enviar a proposta revisada (prazo: 2026-12-10)".
- Prefira atualizar a página existente a criar uma nova; confira os nomes em `buscar_memoria` quando houver dúvida.
- Com "Ocultar dados pessoais" ligado, pessoas de terceiros aparecem só com iniciais e e-mails, telefones e documentos viram marcadores.
- Resposta importante que você montou a partir de várias notas: guarde com `salvar_resposta`, citando as fontes como `memória: caminho/da/nota.md`.

## Formato da resposta ao usuário
- Uma linha com o resumo (ex.: "Organizei 6 itens: 3 páginas novas, 5 atualizadas, 4 pendências novas.").
- Até 5 destaques (pessoa ou projeto e o que mudou).
- Pendências novas por pessoa.
- Itens com erro e como resolver, se houver.
