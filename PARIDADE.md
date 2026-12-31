# Matriz de paridade — My Lexico atual → Conceito conceito-1.3

Visual conceito-1.3: protótipo Figma aprovado (papel quente,
verde-petróleo/coral, sem hero gigante nem botão flutuante central).
App/site/APK principais não foram tocados; conceito é repo separado,
APK ao lado.

| Área | Atual v9.3.1 | Conceito 1.3 | Estado |
|---|---|---|---|
| Base/categorias | EN/JP vazia, categorias exatas | idem + exemplo removível | OK |
| Expressões | letra/gojūon → base pura → expressão | idem | OK |
| Verbete | significado/definição/pronúncia/leitura/tipo/exemplo+PT/collocations/chunks/tags/favorito/Anki/status | idem | OK |
| Texto com áudio | título menor sem grifo; Palavra p/ aprender/aprendida; tradução menor vermelha; já aprendi/voltar/desfazer duplicatas/sem verbete; estudado contornado; player velocidade/repetir/frase; clique não seleciona/toca; seleção guiada tradução PT obrigatória; destaques palavra âmbar/frase azul sublinhada/parágrafo verde sublinhado + legenda/lista/remover; JP parágrafos create/edit/import/reload | idem no layout Figma | OK |
| Home/Estudo | continuar/hoje/heatmap/streak/total/palavra do dia/contagens/última atividade/recentes/revisão/progresso/histórico | idem | OK |
| Histórico | data/filtros/tap/status; abrir não conta | idem + filtro idioma/dia | OK |
| Revisão | manual, graus registram | manual, Errei/Difícil/Bom/Fácil/pular/pausar, escopo/limite; sem FSRS/agendamento | OK |
| Busca | global/filtros/recentes/fuzzy | idem | OK |
| Colar texto | detectar candidatos confirmar | idem + guardar como texto | OK |
| Favoritos/tags/lote | sim | sim | OK |
| Configurações | Aparência/Dados/Drive/Estudo/Áudio/Sobre, tema/fonte Muito pequena/Pequena/Média/Grande/motion/busca/ajuda/privacidade/novidades/diagnóstico/voltar origem | idem | OK |
| Backup | completo dados+config+histórico/progresso, checksum, preview mesclar/substituir/conflito, snapshot/desfazer, JSON datado/compartilhar, notas MD, último backup/aviso, compatível v9.3.1, validação/limites/XSS, IDs/tombstones | idem; exporta formato atual | OK |
| Drive manual | seletor Android/compartilhar web | idem | OK aparelho |
| Drive direto web | GIS, pasta My Lexico, manual padrão, conflito | arquitetura/UI; só origens autorizadas | Parcial: origem nova recusada |
| Drive direto Android | OAuth PKCE package principal | arquitetura/UI/native; package conceito não registrado | Bloqueado: novo cliente OAuth Android com.berg.mylexico.conceito + SHA-1 |
| Áudio | melhor voz Google/sistema EN/JP, velocidade/repetir/palavra/exemplo/frase/texto/diagnóstico | idem | OK aparelho |
| ElevenLabs | opcional chave própria fora backup/Drive/log, voz/modelo/teste/remover/fallback | idem | OK com chave/crédito |
| Anki | import .apkg mapping atual, sem criar cards | idem | OK; fixture real não exercitada nesta rodada |
| PWA | offline/update controlado/install/shortcuts | idem | OK HTTPS/localhost |
| Android | back/lifecycle/share/deep link/backup rules/adaptive icon/bridge segura/update info | idem conceito | OK aparelho |
| Reset | zerar sem residual/snapshot, desconectar Drive/apagar chave, remoto intacto | idem | OK |
| Navegação | histórico/deep links/scroll/seleção, sem overlap 360/390/768/1280, foco/contraste/toque | idem | OK testes |
| Onboarding | base própria/vazia/exemplo removível | idem | OK |

## Bloqueio honesto
Paridade funcional local está implementada, mas **não é paridade total de
login Drive direto Android**: Google exige cliente OAuth Android próprio para
`com.berg.mylexico.conceito` com SHA-1 da chave. Reusar cliente do package
principal seria inválido. Web direta também só funciona em origem já
autorizada. Manual pelo seletor/compartilhar é o caminho funcional no conceito.

## Correções UX conceito-1.2
Teste profundo pré-ajuste (conceito-1.1) achou heatmap 15×15, chips 40 px, switches 34 px, toasts empilhados sobre player, título do player truncado, home vazia com CTA de revisão/continuar obsoleto, labels de modal sem associação e erro JSON técnico. Corrigidos na web e no APK conceito-1.2; heatmap ficou 28×28 por ser grade de dias, ainda menor que 44 px.


## Layout conceito-1.3
Início continuar → hoje em faixa única → línguas → backup discreto;
Biblioteca idioma/busca/lista compacta sem emoji/barras; leitor
Ler/Destacar, legenda só ao destacar, vocabulário resumido expansível e
player compacto. Demais telas seguem a mesma paleta/hierarquia.
