# My Lexico Conceito — By Berg

Conceito paralelo feito do zero (desafio de 2026-12-31), sem reaproveitar
layout, paleta ou navegação das versões anteriores. **Não substitui o app principal**:
não altera site, repo principal, APK principal nem a base de ninguém.

## Identidade

Protótipo Figma aprovado: fundo papel quente, verde-petróleo e coral,
hierarquia simples e respiro. Início prioriza continuar/hoje/línguas;
Biblioteca usa lista compacta; o leitor separa Ler de Destacar. Navegação
inferior sem botão flutuante central e trilho lateral no desktop.

## Links

- Site: https://claudeberguy-ops.github.io/my-lexico-conceito/
- Release/APK: https://github.com/claudeberguy-ops/my-lexico-conceito/releases/tag/conceito-1.3

## conceito-1.3 — layout do protótipo Figma

Distribuição de informações refeita conforme o protótipo aprovado, sem
perder funcionalidades, base local ou fonte Muito pequena.

## conceito-1.2 — fonte Muito pequena + correções UX

Opções de letra: Muito pequena, Pequena, Média e Grande. A Muito pequena
usa escala 0,84 para um visual mais elegante, sem reduzir alvos de toque.

## conceito-1.1 — paridade

Todas as funcionalidades que rodam no My Lexico atual foram aplicadas
neste conceito. Ver `PARIDADE.md` e `CHANGELOG.md`.
Exceção honesta: login Drive direto no APK aguarda cliente OAuth Android
próprio para `com.berg.mylexico.conceito` + SHA-1; manual funciona.

## O que funciona

- Onboarding curto: começar vazio ou com exemplo removível (nunca seed fixo).
- Home útil: continuar, hoje em faixa única, línguas, heatmap,
  palavra do dia e recentes; backup só discreto no fim.
- Biblioteca EN/JP com as categorias do corpo inicial; expressões no fluxo
  letra → palavra base pura → expressão completa.
- Verbete completo: significado, definição, pronúncia, exemplo + tradução,
  collocations/chunks, status e histórico de revisões manuais.
- Texto com áudio: desconhecidas destacadas, aprendidas sem destaque,
  destaque palavra/frase/parágrafo, seleção manual → adicionar ao dicionário
  (tradução PT obrigatória), player com velocidade, marcar estudado.
- Revisão **manual**: você escolhe idioma e escopo; nada de FSRS/agendamento.
- Histórico com heatmap de dias estudados e filtros.
- Busca global, colar-e-detectar palavras novas, backup JSON export/import,
  tema claro/escuro/sistema, tamanho de letra, reduzir animações.
- Base local separada (`my-lexico-conceito-v1`), começa vazia.

## Rodar

Web: sirva a pasta (`python3 -m http.server`) e abra `index.html`.
APK: `android/build.sh` gera `~/workspace/your_files/my-lexico-conceito.apk`
(package `com.berg.mylexico.conceito`, instala ao lado do app principal,
mesma chave de assinatura, TTS nativo e backup nos Downloads).

## Testes

`node tests/conceito.test.mjs <pasta-provas>` — navegador isolado,
26 verificações + `node tests/parity.test.mjs <pasta>` (26) +
`node tests/modules.test.mjs` (29), screenshots 390/1280, claro/escuro.
