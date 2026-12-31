# Changelog — My Lexico Conceito

## conceito-1.3 — 2026-12-31
- Layout aprovado no protótipo Figma aplicado à web e ao Android:
  fundo papel quente, verde-petróleo/coral e distribuição de informações
  refeita sem hero gigante, backup antes do estudo, caixinhas fragmentadas,
  emoji/barras nas categorias ou botão flutuante central.
- Início: continuar → hoje em faixa única → línguas → backup discreto,
  mantendo heatmap, palavra do dia e recentes abaixo.
- Biblioteca: idioma, busca e categorias em lista compacta.
- Texto com áudio: Ler/Destacar separados, legenda/instruções só ao
  destacar, texto com respiro, vocabulário resumido expansível e player
  compacto. Todas as funções de paridade e a fonte Muito pequena ficam.

## conceito-1.2 — 2026-12-31
- Correção de CI/Node: `anki.js` usa `globalThis` como fallback UMD e os
  scripts clássicos `.js` voltam a ser carregados como CommonJS pelos testes
  `.mjs`, sem mudar o comportamento no navegador/Android.
- Nova opção de fonte **Muito pequena** (escala 0,84), antes de Pequena
  (0,92), aplicada a todo o app e persistente/backup compatível.
- Chips de configuração com alvo mínimo de 44 px; layout atlas mantido.
- Correções do teste profundo pré-ajuste: heatmap 28×28, switches/chips
  44 px, toast único sem cobrir player, player mobile com título inteiro,
  home vazia guiada sem continuar/backup obsoletos, modal com labels
  associados/foco visível, contraste dark e erro de backup em português.

## conceito-1.1 — 2026-12-31
- Paridade de funcionalidades do My Lexico atual dentro do visual atlas,
  sem redesenhar e sem tocar app/site/APK publicados.
- Texto com áudio completo: marcações âmbar/azul sublinhada/verde sublinhado,
  legenda/lista, já aprendi/voltar/desfazer, tradução vermelha menor,
  player repetir/frase, JP parágrafos.
- Home estudo/progresso/histórico/heatmap, revisão manual com graus/pausa,
  busca filtros/recentes, favoritos/tags/lote, colar-e-detectar.
- Configurações profissionais, backup completo compatível v9.3.1 com
  preview/mesclar/substituir/snapshot, notas MD, compartilhar.
- Drive manual; direto web só origem autorizada; direto Android aguardando
  cliente OAuth próprio do package conceito.
- Áudio melhor voz EN/JP + ElevenLabs opcional chave local fora backup.
- Anki import .apkg sem criar cards; PWA offline/update/install/shortcuts;
  Android back/share/deep link/TTS/bridge/backup rules.
- Reset sem residual/snapshot/chave; remoto Drive intacto.

## conceito-1.0 — 2026-12-31
- Conceito atlas inicial funcional, base vazia/exemplo removível.
