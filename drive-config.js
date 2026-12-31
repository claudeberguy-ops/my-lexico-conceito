'use strict';
/* Configuração pública do Google Drive direto — My Lexico Conceito.
   Client IDs OAuth são identificadores públicos, não senhas.

   Estado honesto (conceito-1.2):
   - Web: reaproveita o webClientId atual do projeto Google Cloud
     "My Lexico" (my-lexico, OAuth External em Production, Drive API
     ativada). Ele só funciona nas origens já autorizadas nesse cliente.
     Se o Conceito for servido de uma origem nova (outro domínio/caminho
     de hospedagem, localhost em outra porta), o login Google é recusado
     até essa origem ser adicionada no Google Cloud. Não prometer login
     web em qualquer endereço.
   - Android: o APK do Conceito usa o package com.berg.mylexico.conceito,
     que NÃO está registrado como cliente OAuth Android. Por isso
     androidClientId fica vazio: login direto no APK Conceito está
     indisponível até registrar um cliente Android novo (package +
     SHA-1 da chave de assinatura). O cliente Android do app principal
     (com.berg.mylexico) não serve para este package e não é reaproveitado.
     No APK, o caminho honesto é o manual (seletor/compartilhar arquivo).
   - Pasta visível no Drive da pessoa: My Lexico (a mesma do principal).
     O arquivo do Conceito tem nome próprio para nunca sobrescrever o
     backup do app principal que mora na mesma pasta.
   - Escopo: somente https://www.googleapis.com/auth/drive.file
     (arquivos criados/abertos pelo próprio app). */
(function (root) {
  const config = Object.freeze({
    app: 'my-lexico-conceito',
    version: 'conceito-1.2',
    webClientId: '1086062267962-l8tqk9l2f5tnj45avqolno59qpedb8pl.apps.googleusercontent.com',
    androidClientId: '',
    androidPackage: 'com.berg.mylexico.conceito',
    androidRegistered: false,
    folderName: 'My Lexico',
    backupFileName: 'my-lexico-conceito-backup.json',
    scope: 'https://www.googleapis.com/auth/drive.file',
    oauthStatus: 'production',
    status: Object.freeze({
      web: 'authorized-origins-only',
      android: 'not-registered',
      folder: 'My Lexico',
      scope: 'drive.file',
    }),
    limitations: Object.freeze([
      'Web: o login Google só funciona nas origens já autorizadas no cliente web atual; origem nova precisa ser autorizada no Google Cloud antes.',
      'Android (com.berg.mylexico.conceito): sem cliente OAuth registrado; login direto indisponível, usar salvamento manual pelo seletor/compartilhar.',
      'A pasta do Drive é My Lexico, mas o arquivo do Conceito é my-lexico-conceito-backup.json, separado do backup do app principal.',
    ]),
  });
  root.MY_LEXICO_CONCEITO_DRIVE_CONFIG = config;
  /* Alias para código compartilhado que lê o nome do app principal.
     Os campos de status acima continuam valendo: androidClientId vazio
     significa login direto Android indisponível, sem exceção. */
  if (!root.MY_LEXICO_DRIVE_CONFIG) root.MY_LEXICO_DRIVE_CONFIG = config;
  if (typeof module !== 'undefined' && module.exports) module.exports = config;
})(typeof window !== 'undefined' ? window : globalThis);
