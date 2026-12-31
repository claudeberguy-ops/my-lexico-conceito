/* Testes dos módulos/PWA do My Lexico Conceito (conceito-1.3), sem DOM.
   Rodar: node tests/modules.test.mjs */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = name => fs.readFileSync(path.join(ROOT, name), 'utf8');
const Core = require(path.join(ROOT, 'core.js'));
const Anki = require(path.join(ROOT, 'anki.js'));
const drive = require(path.join(ROOT, 'drive-config.js'));
let n = 0;
const ok = (cond, label) => { assert.ok(cond, label); n++; console.log('OK  ' + label); };

/* ---- data.json: base vazia EN/JP no formato v9.3.1 ---- */
const data = JSON.parse(read('data.json'));
assert.deepEqual(Core.validateData(Core.ensureIds(structuredClone(data))), []);
ok(true, 'data.json válido no formato v9.3.1');
assert.deepEqual(Core.emptyData(), data);
ok(true, 'emptyData() == data.json (base vazia EN/JP)');
const totalItems = ['en', 'ja'].reduce((sum, lang) =>
  sum + data.languages[lang].texts.length +
  data.languages[lang].categories.reduce((s, c) => s + (c.items?.length || 0), 0), 0);
ok(totalItems === 0 && data.schemaVersion === 2, 'data.json sem seed, schemaVersion 2');

/* ---- ponte data <-> estado do Conceito ---- */
const sample = Core.emptyData();
sample.languages.en.categories.find(c => c.id === 'collocations').items.push({
  term: 'kitchen table', headword: 'kitchen', meaning: 'mesa da cozinha',
  pronunciation: '/ˈkɪtʃɪn ˈteɪbl/', definition: 'a table in a kitchen',
  sentence: 'We play cards at the kitchen table.',
  sentenceTranslation: 'Jogamos cartas na mesa da cozinha.',
  collocations: ['wooden kitchen table'], chunks: [], learned: false,
  createdAt: '2026-12-31T00:00:00.000Z', updatedAt: '2026-12-31T00:00:00.000Z',
});
sample.languages.ja.categories.find(c => c.id === 'kanji').items.push({
  term: '猫', reading: 'ねこ', meaning: 'gato', sentence: '猫がいます。',
  sentenceMeaning: 'Há um gato.', collocations: [],
});
sample.languages.en.texts.push({
  title: 'Explorer', text: 'The explorer crossed the valley.',
  newWords: ['explorer'], learnedWords: ['valley'], studied: true,
  highlights: [{ kind: 'frase', text: 'The explorer crossed the valley.' }],
});
const state = Core.dataToConceitoState(sample, { now: 1767139200000 });
const kitchen = state.items.find(i => i.term === 'kitchen table');
ok(kitchen.cat === 'collocations' && kitchen.base === 'kitchen' &&
   kitchen.example.startsWith('We play') && kitchen.examplePt.startsWith('Jogamos') &&
   kitchen.related === 'wooden kitchen table' && kitchen.created > 0,
   'data -> Conceito: campos e categoria traduzidos');
const neko = state.items.find(i => i.term === '猫');
ok(neko.cat === 'kanji' && neko.pron === 'ねこ' && neko.reading === 'ねこ',
   'data -> Conceito: leitura JP preservada');
ok(state.texts[0].body.includes('explorer') &&
   state.texts[0].highlights[0].kind === 'phrase' &&
   state.texts[0].learnedWords.includes('valley'),
   'data -> Conceito: texto, destaque frase->phrase, aprendidas');
assert.deepEqual(Core.validateConceitoState(state), []);
ok(true, 'validateConceitoState aceita o estado convertido');
const back = Core.conceitoStateToData(state);
assert.deepEqual(Core.validateData(back), []);
const kitchenBack = back.languages.en.categories
  .find(c => c.id === 'collocations').items[0];
ok(kitchenBack.headword === 'kitchen' && kitchenBack.sentenceTranslation.startsWith('Jogamos') &&
   kitchenBack.collocations[0] === 'wooden kitchen table' && kitchenBack.createdAt,
   'Conceito -> data: round-trip sem perder campos');
ok(back.languages.en.texts[0].highlights[0].kind === 'phrase' &&
   back.languages.en.texts[0].learnedWords.includes('valley'),
   'Conceito -> data: destaque e aprendidas preservados');
ok(Core.toDataCategory('palavras') === 'palavras-soltas' &&
   Core.toDataCategory('phrasal') === 'phrasal-verbs' &&
   Core.fromDataCategory('texto-com-audio') === 'texto',
   'mapa de categorias Conceito <-> v9.3.1');
ok(Core.searchScore('kitchen', ['kitchen table']).score > 70 &&
   Core.normalizeStudyText('One.\nTwo.', 'en') === 'One. Two.' &&
   Core.normalizeStudyText('一。\n二。', 'ja') === '一。\n\n二。',
   'busca e normalização de texto reaproveitadas');

/* ---- Anki: mapping atual, sem criar cards ---- */
ok(Anki.autoCreateCards === false, 'Anki: autoCreateCards=false (sem criação automática)');
assert.deepEqual(Anki.mapDeck('ENGLISH::1. Collocation', 'kitchen table'),
  { lang: 'en', catId: 'collocations' });
assert.deepEqual(Anki.mapDeck('ENGLISH::Other Vocabulary', 'realm'),
  { lang: 'en', catId: 'collocations' });
assert.deepEqual(Anki.mapDeck('ENGLISH::3. Phansal Verbs', 'give up'),
  { lang: 'en', catId: 'phrasal-verbs' });
assert.deepEqual(Anki.mapDeckConceito('ENGLISH::3. Phansal Verbs', 'give up'),
  { lang: 'en', catId: 'phrasal', dataCatId: 'phrasal-verbs' });
assert.deepEqual(Anki.mapDeck('JAPONESE::Kanji', '猫'), { lang: 'ja', catId: 'kanji' });
ok(true, 'Anki: mapeamento baralho -> categoria (atual + Conceito)');
const parsedItem = Anki.itemFromFields(['Front', 'Back', 'Example'],
  ['give up', 'desistir', 'Never give up.'], 'ENGLISH::3. Phansal Verbs', '');
ok(parsedItem.catId === 'phrasal-verbs' && parsedItem.conceitoCatId === 'phrasal' &&
   parsedItem.item.headword === 'give' && parsedItem.item.meaning === 'desistir',
   'Anki: itemFromFields com categoria do Conceito e palavra base');
const ankiState = { items: [{ id: 'x1', lang: 'en', cat: 'palavras', term: 'realm',
  meaning: 'reino', anki: false }] };
const parsed = { items: [
  Anki.itemFromFields(['Front', 'Back'], ['realm', 'reino'], 'ENGLISH::Vocabulary', ''),
  parsedItem,
  Anki.itemFromFields(['Front', 'Back'], ['give up', 'desistir'], 'ENGLISH::3. Phansal Verbs', ''),
] };
const plan = Anki.planImportConceito(ankiState, parsed, 1767139200000);
ok(plan.toAdd.length === 1 && plan.duplicates === 2 && plan.markAnki.length === 1 &&
   plan.counts['en|phrasal'] === 1,
   'Anki: planImportConceito (entra 1, duplicados 2, marca existente)');
let seq = 0;
const added = Anki.applyImportConceito(ankiState, plan, () => 'anki-' + (++seq));
const giveUp = ankiState.items.find(i => i.term === 'give up');
ok(added === 1 && giveUp.cat === 'phrasal' && giveUp.base === 'give' &&
   giveUp.example === 'Never give up.' && giveUp.anki === true &&
   ankiState.items[0].anki === true,
   'Anki: applyImportConceito grava no estado plano');
const tsv = Anki.buildAnkiTsvFromConceito(ankiState);
ok(tsv.count === 2 && tsv.text.startsWith('#separator:tab') &&
   tsv.text.includes('ENGLISH::3. Phansal Verbs') &&
   tsv.text.includes('my-lexico-conceito::phrasal') && tsv.autoCreateCards === false,
   'Anki: TSV manual do Conceito (arquivo, não criação automática)');
const tsvData = Anki.buildAnkiTsv(back);
ok(tsvData.count >= 2 && tsvData.text.includes('#deck column:3'),
   'Anki: TSV no formato de dados continua funcionando');

/* ---- drive-config honesto ---- */
ok(drive.webClientId.endsWith('.apps.googleusercontent.com') &&
   drive.androidClientId === '' && drive.androidRegistered === false &&
   drive.androidPackage === 'com.berg.mylexico.conceito',
   'Drive: web atual, Android Conceito vazio/não registrado');
ok(drive.folderName === 'My Lexico' &&
   drive.scope === 'https://www.googleapis.com/auth/drive.file' &&
   drive.backupFileName === 'my-lexico-conceito-backup.json' &&
   drive.status.web === 'authorized-origins-only' &&
   drive.status.android === 'not-registered',
   'Drive: pasta My Lexico, escopo drive.file, arquivo próprio, status');

/* ---- manifest + atalhos + ícones ---- */
const manifest = JSON.parse(read('manifest.webmanifest'));
ok(manifest.name.includes('Conceito') && manifest.display === 'standalone' &&
   manifest.theme_color === '#f7f5ef', 'manifest: nome Conceito, standalone, tema papel');
assert.deepEqual(manifest.shortcuts.map(s => s.url),
  ['./#/review', './#/history', './#/search', './#/settings', './#/add']);
ok(true, 'manifest: atalhos #/review #/history #/search #/settings #/add');
for (const size of [192, 512]) {
  const png = fs.readFileSync(path.join(ROOT, `icon-${size}.png`));
  ok(png.subarray(1, 4).toString() === 'PNG' &&
     png.readUInt32BE(16) === size && png.readUInt32BE(20) === size,
     `icon-${size}.png é PNG ${size}x${size}`);
}
ok(manifest.icons.some(i => i.src === 'icon-512.png' && i.purpose === 'maskable'),
   'manifest: ícone 512 maskable');

/* ---- boot/sw/privacy: contrato e assets offline ---- */
const boot = read('boot.js'), sw = read('sw.js'), privacy = read('privacy.html');
ok(boot.includes("my-lexico-conceito-v1") && boot.includes("register('sw.js')") &&
   boot.includes('SKIP_WAITING') && boot.includes('update-available') &&
   boot.includes('AndroidBridge'),
   'boot: estado Conceito, registro SW, update controlado, pula APK');
ok(sw.includes("const CACHE = 'conceito-1.3'") && sw.includes('SKIP_WAITING') &&
   !sw.includes('my-lexico-v9'),
   'sw: cache conceito-1.3, sem tocar cache do principal');
const assets = [...sw.matchAll(/'([a-z0-9./-]+\.(?:html|js|css|json|webmanifest|svg|png))'/g)]
  .map(m => m[1]);
const missing = [...new Set(assets)].filter(a => !fs.existsSync(path.join(ROOT, a)));
assert.deepEqual(missing, [], 'assets do SW existem: ' + missing.join(','));
ok(true, `sw: ${new Set(assets).size} assets offline existem no disco`);
ok(privacy.includes('My Lexico Conceito') && privacy.includes('drive.file') &&
   privacy.includes('ElevenLabs') && privacy.includes('my-lexico-conceito-v1') &&
   privacy.includes('não cria cards automaticamente') &&
   privacy.includes('com.berg.mylexico.conceito') &&
   !privacy.includes('Georgia'),
   'privacy: Conceito/Drive/ElevenLabs/base local, sem editorial');

console.log(`\n${n} verificações OK`);
