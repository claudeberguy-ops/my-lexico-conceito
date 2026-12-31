'use strict';
/* Núcleo puro do My Lexico Conceito (conceito-1.3): IDs, validação,
   mescla, busca, histórico/heatmap e ponte de formatos.
   Reaproveita a lógica e o formato de dados do My Lexico publicado
   v9.3.1 (languages/categories/texts, schemaVersion 2), sem reaproveitar
   layout. Sem DOM, para poder ser testado em Node e no navegador.
   A revisão do Conceito é manual: nada aqui agenda revisão automática. */
(function (root) {
  const LANGS = ['en', 'ja'];
  const clone = value => JSON.parse(JSON.stringify(value));
  const fold = value => String(value ?? '').normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '').toLowerCase();
  function hash(value) {
    let h1 = 0x811c9dc5, h2 = 0x01000193;
    const text = String(value ?? '');
    for (let i = 0; i < text.length; i++) {
      const c = text.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
      h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b) >>> 0;
    }
    return h1.toString(36) + h2.toString(36);
  }
  const stableId = (kind, lang, category, label) =>
    `${kind}-${lang}-${category || 'text'}-${hash(`${lang}|${category || ''}|${fold(label).trim()}`)}`;
  function normalizeStudyText(value, lang) {
    /* Alguns caminhos reais de digitação/colagem entregam a sequência
       literal \n em vez de Enter; num texto de estudo isso é quebra de
       parágrafo, não conteúdo. Também trata texto predominantemente
       japonês como japonês mesmo se criado/importado na aba errada. */
    const raw = String(value ?? '').replace(/\r\n?/g, '\n')
      .replace(/\\r\\n|\\n|\\r/g, '\n');
    const japaneseChars = (raw.match(/[\u3040-\u30ff\u3400-\u9fff]/g) || []).length;
    const latinChars = (raw.match(/[A-Za-zÀ-ÿ]/g) || []).length;
    const japaneseText = lang === 'ja' ||
      (/[\u3040-\u30ff]/.test(raw) && japaneseChars >= latinChars);
    if (japaneseText) {
      /* japonês: Enter simples já separa parágrafo (linha em branco também);
         não juntar com espaço, que quebraria o texto e o parágrafo */
      return raw.split(/\n+/)
        .map(para => para.replace(/[ \t]+/g, ' ').trim())
        .filter(Boolean).join('\n\n');
    }
    return raw.split(/\n[ \t]*\n+/)
      .map(para => para.replace(/\n/g, ' ').replace(/[ \t]+/g, ' ')
        .replace(/\s+([,.;:!?%])/g, '$1').trim())
      .filter(Boolean).join('\n\n');
  }
  function normalizeTextRecord(text, lang) {
    if (!text || typeof text !== 'object') return text;
    text.title = String(text.title || '').trim().replace(/\s+/g, ' ');
    text.text = normalizeStudyText(text.text, lang);
    text.newWords = Array.isArray(text.newWords)
      ? [...new Set(text.newWords.map(w => String(w).trim()).filter(Boolean))] : [];
    text.userMarks = Array.isArray(text.userMarks)
      ? [...new Set(text.userMarks.map(w => String(w).trim()).filter(Boolean))] : [];
    const kindMap = { palavra: 'word', frase: 'phrase', paragrafo: 'paragraph' };
    text.highlights = Array.isArray(text.highlights) ? text.highlights
      .map(h => h && typeof h === 'object'
        ? { ...h, kind: kindMap[h.kind] || h.kind } : h)
      .filter(h => h && ['word', 'phrase', 'paragraph'].includes(h.kind) &&
        String(h.text || '').trim()) : [];
    text.learnedWords = Array.isArray(text.learnedWords)
      ? [...new Set(text.learnedWords.map(w => String(w).trim()).filter(Boolean))] : [];
    text.anki = !!text.anki;
    text.studied = !!text.studied;
    return text;
  }
  function ensureIds(data) {
    if (!data || typeof data !== 'object') return data;
    data.schemaVersion = Math.max(2, Number(data.schemaVersion) || 0);
    const used = new Set();
    for (const lk of LANGS) {
      const language = data.languages?.[lk];
      if (!language) continue;
      for (const category of language.categories || []) {
        for (const item of category.items || []) {
          if (!item.id || used.has(item.id))
            item.id = stableId('item', lk, category.id, item.term || 'item');
          let base = item.id, suffix = 2;
          while (used.has(item.id)) item.id = `${base}-${suffix++}`;
          used.add(item.id);
          item.tags = Array.isArray(item.tags) ? [...new Set(item.tags.map(String).filter(Boolean))] : [];
          item.favorite = !!item.favorite;
        }
      }
      for (const text of language.texts || []) {
        normalizeTextRecord(text, lk);
        if (!text.id || used.has(text.id)) text.id = stableId('text', lk, 'texto-com-audio', text.title || 'texto');
        let base = text.id, suffix = 2;
        while (used.has(text.id)) text.id = `${base}-${suffix++}`;
        used.add(text.id);
      }
    }
    return data;
  }
  const isText = (value, max = 200000) => typeof value === 'string' && value.length <= max;
  const isTextList = (value, maxItems = 1000) => Array.isArray(value) && value.length <= maxItems &&
    value.every(entry => isText(entry, 5000));
  function validateData(data) {
    const errors = [];
    if (!data || typeof data !== 'object' || Array.isArray(data)) return ['A raiz do backup não é um objeto.'];
    if (!data.languages || typeof data.languages !== 'object') return ['Falta o campo languages.'];
    let total = 0;
    const ids = new Set();
    for (const lk of LANGS) {
      const language = data.languages[lk];
      if (!language || !Array.isArray(language.categories) || !Array.isArray(language.texts)) {
        errors.push(`Idioma ${lk} incompleto.`);
        continue;
      }
      if (language.categories.length > 50 || language.texts.length > 5000) errors.push(`Idioma ${lk} excede os limites.`);
      for (const category of language.categories) {
        if (!category || !isText(category.id, 100) || !isText(category.title, 200) ||
            !['words', 'texts'].includes(category.type)) {
          errors.push(`Categoria inválida em ${lk}.`);
          continue;
        }
        if (category.type === 'texts') continue;
        if (!Array.isArray(category.items)) { errors.push(`Categoria ${category.id} sem itens.`); continue; }
        total += category.items.length;
        for (const item of category.items) {
          if (!item || !isText(item.term, 1000) || !item.term.trim() || !isText(item.meaning ?? '', 10000)) {
            errors.push(`Item inválido em ${lk}/${category.id}.`);
            continue;
          }
          for (const field of ['reading', 'type', 'pronunciation', 'definition', 'sentence',
            'sentenceTranslation', 'sentenceMeaning', 'headword', 'base', 'fromText', 'note'])
            if (item[field] != null && !isText(item[field], 20000)) errors.push(`Campo ${field} inválido em ${item.term}.`);
          for (const field of ['collocations', 'chunks', 'tags'])
            if (item[field] != null && !isTextList(item[field])) errors.push(`Lista ${field} inválida em ${item.term}.`);
          if (item.id) {
            if (!isText(item.id, 200) || ids.has(item.id)) errors.push(`ID duplicado ou inválido: ${item.id}.`);
            ids.add(item.id);
          }
        }
      }
      total += language.texts.length;
      for (const text of language.texts) {
        if (!text || !isText(text.title, 1000) || !text.title.trim() || !isText(text.text, 500000))
          errors.push(`Texto inválido em ${lk}.`);
        if (text?.newWords != null && !isTextList(text.newWords)) errors.push(`Palavras novas inválidas em ${text?.title || lk}.`);
        if (text?.userMarks != null && !isTextList(text.userMarks)) errors.push(`Marcações inválidas em ${text?.title || lk}.`);
        if (text?.learnedWords != null && !isTextList(text.learnedWords)) errors.push(`Palavras aprendidas inválidas em ${text?.title || lk}.`);
        if (text?.highlights != null && (!Array.isArray(text.highlights) || text.highlights.length > 2000 ||
            text.highlights.some(h => !h || !['word', 'phrase', 'paragraph', 'palavra', 'frase', 'paragrafo'].includes(h.kind) ||
              !isText(h.text, 20000) || !h.text.trim())))
          errors.push(`Destaques inválidos em ${text?.title || lk}.`);
        if (text?.id) {
          if (!isText(text.id, 200) || ids.has(text.id)) errors.push(`ID de texto duplicado ou inválido: ${text.id}.`);
          ids.add(text.id);
        }
      }
    }
    if (total > 100000) errors.push('Backup com itens demais para importar com segurança.');
    return [...new Set(errors)].slice(0, 20);
  }
  const validData = data => validateData(data).length === 0;
  function indexData(data) {
    ensureIds(data);
    const map = new Map();
    for (const lk of LANGS) {
      const language = data.languages[lk];
      for (const category of language.categories || [])
        for (const item of category.items || [])
          map.set(item.id, { kind: 'item', lang: lk, categoryId: category.id, value: item });
      for (const text of language.texts || [])
        map.set(text.id, { kind: 'text', lang: lk, categoryId: 'texto-com-audio', value: text });
    }
    return map;
  }
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  function compareData(local, incoming) {
    const left = indexData(clone(local)), right = indexData(clone(incoming));
    let added = 0, changed = 0, identical = 0, onlyLocal = 0;
    const conflicts = [];
    for (const [id, entry] of right) {
      if (!left.has(id)) added++;
      else if (same(left.get(id).value, entry.value)) identical++;
      else { changed++; conflicts.push(id); }
    }
    for (const id of left.keys()) if (!right.has(id)) onlyLocal++;
    return { added, changed, identical, onlyLocal, conflicts };
  }
  function mergeData(local, incoming, conflictMode = 'local') {
    const result = ensureIds(clone(local));
    const source = ensureIds(clone(incoming));
    const current = indexData(result);
    for (const lk of LANGS) {
      const targetLanguage = result.languages[lk];
      const sourceLanguage = source.languages[lk];
      for (const sourceCategory of sourceLanguage.categories || []) {
        let targetCategory = targetLanguage.categories.find(c => c.id === sourceCategory.id);
        if (!targetCategory) {
          targetCategory = clone(sourceCategory);
          targetCategory.items = [];
          targetLanguage.categories.push(targetCategory);
        }
        for (const item of sourceCategory.items || []) {
          const existing = current.get(item.id);
          if (!existing) {
            targetCategory.items = targetCategory.items || [];
            targetCategory.items.push(clone(item));
            current.set(item.id, { kind: 'item', lang: lk, categoryId: targetCategory.id, value: item });
          } else if (!same(existing.value, item) && conflictMode === 'incoming') {
            Object.keys(existing.value).forEach(key => delete existing.value[key]);
            Object.assign(existing.value, clone(item));
          }
        }
      }
      for (const text of sourceLanguage.texts || []) {
        const existing = current.get(text.id);
        if (!existing) {
          targetLanguage.texts.push(clone(text));
          current.set(text.id, { kind: 'text', lang: lk, categoryId: 'texto-com-audio', value: text });
        } else if (!same(existing.value, text) && conflictMode === 'incoming') {
          Object.keys(existing.value).forEach(key => delete existing.value[key]);
          Object.assign(existing.value, clone(text));
        }
      }
    }
    return ensureIds(result);
  }
  function editDistance(a, b, limit = 2) {
    a = fold(a); b = fold(b);
    if (Math.abs(a.length - b.length) > limit) return limit + 1;
    let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const current = [i];
      let best = i;
      for (let j = 1; j <= b.length; j++) {
        current[j] = Math.min(previous[j] + 1, current[j - 1] + 1,
          previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        best = Math.min(best, current[j]);
      }
      if (best > limit) return limit + 1;
      previous = current;
    }
    return previous[b.length];
  }
  function searchScore(query, fields) {
    const q = fold(query).trim();
    if (!q) return -1;
    let score = -1, snippet = '';
    for (const field of fields) {
      const raw = String(field ?? '');
      const value = fold(raw);
      if (!value) continue;
      let candidate = -1;
      if (value === q) candidate = 100;
      else if (value.startsWith(q)) candidate = 85;
      else if (value.split(/[^\p{L}\p{N}]+/u).some(word => word.startsWith(q))) candidate = 70;
      else if (value.includes(q)) candidate = 55;
      else if (q.length >= 4 && value.split(/[^\p{L}\p{N}]+/u)
        .some(word => editDistance(q, word, q.length > 7 ? 2 : 1) <= (q.length > 7 ? 2 : 1))) candidate = 35;
      if (candidate > score) {
        score = candidate;
        const at = value.indexOf(q);
        snippet = at >= 0
          ? `${at > 35 ? '…' : ''}${raw.slice(Math.max(0, at - 35), at + q.length + 55)}${at + q.length + 55 < raw.length ? '…' : ''}`
          : raw.slice(0, 110);
      }
    }
    return score < 0 ? null : { score, snippet };
  }
  const reviewInterval = (grade, reps) => {
    if (grade === 'again') return 1;
    const base = [1, 3, 7, 14, 30, 60][Math.min(Math.max(reps - 1, 0), 5)];
    if (grade === 'hard') return Math.max(1, Math.round(base * 0.6));
    if (grade === 'easy') return Math.round(base * 1.6);
    return base;
  };

  /* v9.3.0: a base publicada nasce vazia. Quem abriu versões anteriores
     pode ter o seed antigo salvo localmente; a migração remove somente
     registros cujo conteúdo substancial é exatamente o seed conhecido.
     Estado (aprendido/favorito/Anki/etiquetas/destaques/estudado) não
     conta como edição substancial. Se a pessoa editou significado,
     definição, exemplo, título, texto, palavras do texto ou outro campo
     de conteúdo, o registro fica. Importar backup antigo depois é uma
     escolha deliberada: o app marca a migração como feita e não apaga. */
  const SEED_MIGRATION = 'empty-base-v9.3.0';
  const SEED_TEXT_TITLE = 'Welcome to the Realm — Sorcery: Contested Realm';
  const SEED_NEW_WORDS = ['realm', 'nerve', 'hand-painted art', 'kitchen table',
    'lies', 'supremacy', 'roles', 'variety', 'Atlas'];
  const cleanField = value => String(value ?? '').trim().replace(/\s+/g, ' ');
  const cleanList = value => Array.isArray(value) ? value.map(cleanField) : [];
  function canonicalSeedItem(categoryId, item) {
    return {
      categoryId,
      term: cleanField(item?.term),
      reading: cleanField(item?.reading),
      type: cleanField(item?.type),
      pronunciation: cleanField(item?.pronunciation),
      meaning: cleanField(item?.meaning),
      definition: cleanField(item?.definition),
      sentence: cleanField(item?.sentence),
      sentenceTranslation: cleanField(item?.sentenceTranslation),
      sentenceMeaning: cleanField(item?.sentenceMeaning),
      headword: cleanField(item?.headword),
      base: cleanField(item?.base),
      fromText: cleanField(item?.fromText),
      note: cleanField(item?.note),
      collocations: cleanList(item?.collocations),
      chunks: cleanList(item?.chunks),
    };
  }
  function canonicalSeedText(text) {
    return {
      title: cleanField(text?.title),
      text: normalizeStudyText(text?.text, 'en'),
      newWords: cleanList(text?.newWords),
    };
  }
  const seedFingerprint = value => hash(JSON.stringify(value));
  /* Impressões digitais do conteúdo seed publicado até a v9.2.0.
     Categoria + termo/título precisam bater e o conteúdo inteiro também. */
  const LEGACY_SEED_ITEM_FINGERPRINTS = {
    'palavras-soltas|atlas': '1j507y8my3ez',
    'palavras-soltas|lies': '16xrnfaa4eo8d',
    'palavras-soltas|nerve': '134nkueqt68y4',
    'palavras-soltas|realm': '11e393cwsdssc',
    'palavras-soltas|roles': 'hteuho1016x0w',
    'palavras-soltas|supremacy': '1nzl2u51jb5vtp',
    'palavras-soltas|variety': '1fiq6h51va0cq1',
    'collocations|hand-painted art': '1djespf1yoxs1e',
    'collocations|kitchen table': 'bj04ip1tvgixw',
  };
  const LEGACY_SEED_TEXT_FINGERPRINT = 'zykvd6n5wopr';
  function isLegacySeedItem(categoryId, item) {
    const key = `${categoryId}|${fold(item?.term).trim()}`;
    const expected = LEGACY_SEED_ITEM_FINGERPRINTS[key];
    return !!expected && seedFingerprint(canonicalSeedItem(categoryId, item)) === expected;
  }
  function isLegacySeedPlaceholder(categoryId, item) {
    return categoryId === 'palavras-soltas' &&
      cleanField(item?.fromText) === SEED_TEXT_TITLE &&
      SEED_NEW_WORDS.some(word => fold(word) === fold(item?.term).trim()) &&
      cleanField(item?.meaning) === '(significado a preencher)' &&
      !cleanField(item?.definition) && !cleanField(item?.sentence) &&
      !cleanField(item?.note) && !cleanList(item?.collocations).length &&
      !cleanList(item?.chunks).length;
  }
  function isLegacySeedText(text) {
    return cleanField(text?.title) === SEED_TEXT_TITLE &&
      seedFingerprint(canonicalSeedText(text)) === LEGACY_SEED_TEXT_FINGERPRINT;
  }
  function removeLegacySeed(input) {
    const data = ensureIds(clone(input));
    const removed = [];
    const preservedEdited = [];
    if (data.seedMigration === SEED_MIGRATION)
      return { data, removed, preservedEdited, alreadyMigrated: true };
    const english = data.languages?.en;
    if (english) {
      for (const category of english.categories || []) {
        if (!Array.isArray(category.items)) continue;
        category.items = category.items.filter(item => {
          const seedKey = `${category.id}|${fold(item.term).trim()}`;
          const looksLikeSeed = !!LEGACY_SEED_ITEM_FINGERPRINTS[seedKey] ||
            (cleanField(item.fromText) === SEED_TEXT_TITLE &&
              SEED_NEW_WORDS.some(word => fold(word) === fold(item.term).trim()));
          if (isLegacySeedItem(category.id, item) ||
              isLegacySeedPlaceholder(category.id, item)) {
            removed.push({ kind: 'item', lang: 'en', categoryId: category.id,
              id: item.id, label: item.term });
            return false;
          }
          if (looksLikeSeed)
            preservedEdited.push({ kind: 'item', lang: 'en', categoryId: category.id,
              id: item.id, label: item.term });
          return true;
        });
      }
      english.texts = (english.texts || []).filter(text => {
        if (isLegacySeedText(text)) {
          removed.push({ kind: 'text', lang: 'en', categoryId: 'texto-com-audio',
            id: text.id, label: text.title });
          return false;
        }
        if (cleanField(text.title) === SEED_TEXT_TITLE)
          preservedEdited.push({ kind: 'text', lang: 'en',
            categoryId: 'texto-com-audio', id: text.id, label: text.title });
        return true;
      });
    }
    data.seedMigration = SEED_MIGRATION;
    return { data: ensureIds(data), removed, preservedEdited, alreadyMigrated: false };
  }

  /* Histórico/heatmap: contagens puras, testáveis sem DOM. */
  const ACTIVITY_TYPES = ['added', 'edited', 'learned', 'reviewed', 'text-studied', 'removed'];
  function sanitizeActivity(value) {
    if (!Array.isArray(value)) return [];
    const seen = new Set();
    return value.filter(event => event && typeof event === 'object')
      .map(event => ({
        id: String(event.id || '').slice(0, 120),
        at: typeof event.at === 'string' && !Number.isNaN(Date.parse(event.at)) ? event.at : null,
        day: /^\d{4}-\d{2}-\d{2}$/.test(event.day || '') ? event.day : null,
        type: ACTIVITY_TYPES.includes(event.type) ? event.type : 'edited',
        lang: LANGS.includes(event.lang) ? event.lang : '',
        categoryId: String(event.categoryId || '').slice(0, 100),
        itemId: String(event.itemId || '').slice(0, 200),
        label: String(event.label || '').slice(0, 300),
        detail: String(event.detail || '').slice(0, 300),
        study: !!event.study,
        migrated: !!event.migrated,
      }))
      .filter(event => {
        if (!event.id || seen.has(event.id) || (!event.at && !event.day)) return false;
        seen.add(event.id);
        return true;
      })
      .sort((a, b) => String(b.at || `${b.day}T12:00:00`)
        .localeCompare(String(a.at || `${a.day}T12:00:00`)))
      .slice(0, 5000);
  }
  function studyCountsByDay(activity, legacyCounts = {}) {
    const counts = {};
    for (const [day, value] of Object.entries(legacyCounts || {})) {
      const n = Number(value);
      if (/^\d{4}-\d{2}-\d{2}$/.test(day) && Number.isFinite(n) && n > 0)
        counts[day] = Math.round(n);
    }
    for (const event of sanitizeActivity(activity)) {
      if (!event.study) continue;
      const day = event.day || String(event.at || '').slice(0, 10);
      if (day) counts[day] = (counts[day] || 0) + 1;
    }
    return counts;
  }
  const dayKeyOf = date =>
    `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  function heatmapStats(counts, today = new Date()) {
    const days = Object.keys(counts || {}).filter(day => counts[day] > 0).sort();
    const totalDays = days.length;
    const cursor = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    if (!counts[dayKeyOf(cursor)]) cursor.setDate(cursor.getDate() - 1);
    let currentStreak = 0;
    while (counts[dayKeyOf(cursor)] > 0) {
      currentStreak++;
      cursor.setDate(cursor.getDate() - 1);
    }
    let longestStreak = 0;
    if (days.length) {
      const start = new Date(`${days[0]}T12:00:00`);
      const end = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 12);
      let run = 0;
      /* teto de segurança: pouco mais de 20 anos de dias */
      for (let i = 0; i < 8000 && start <= end; i++) {
        run = counts[dayKeyOf(start)] > 0 ? run + 1 : 0;
        longestStreak = Math.max(longestStreak, run);
        start.setDate(start.getDate() + 1);
      }
    }
    return { totalDays, currentStreak, longestStreak };
  }

  /* ================= ponte Conceito <-> formato v9.3.1 =================
     O estado local do Conceito é plano ({items, texts, history,
     settings}, chave my-lexico-conceito-v1) e usa categorias próprias
     (palavras/phrasal/texto). O formato de dados/backup/Drive continua
     sendo o do publicado v9.3.1 (languages/categories/texts,
     palavras-soltas/phrasal-verbs/texto-com-audio), para importar,
     exportar e comparar sem inventar um terceiro formato. */
  const CONCEITO_STORAGE_KEY = 'my-lexico-conceito-v1';
  const CONCEITO_VERSION = 'conceito-1.3';
  const CATEGORY_TO_DATA = {
    texto: 'texto-com-audio', palavras: 'palavras-soltas',
    collocations: 'collocations', chunks: 'chunks',
    phrasal: 'phrasal-verbs', idioms: 'idioms',
    hiragana: 'hiragana', katakana: 'katakana', kanji: 'kanji',
    expressoes: 'expressoes',
  };
  const CATEGORY_FROM_DATA = Object.fromEntries(
    Object.entries(CATEGORY_TO_DATA).map(([a, b]) => [b, a]));
  const HIGHLIGHT_KIND_TO_DATA = { palavra: 'word', frase: 'phrase', paragrafo: 'paragraph' };
  const toDataCategory = cat => CATEGORY_TO_DATA[cat] || cat;
  const fromDataCategory = cat => CATEGORY_FROM_DATA[cat] || cat;
  const toDataHighlightKind = kind => HIGHLIGHT_KIND_TO_DATA[kind] || kind;

  /* Base publicada do Conceito: vazia EN/JP, mesmo formato do data.json
     v9.3.1. Exemplo removível é escolha da pessoa na UI, nunca seed. */
  function emptyData() {
    const words = (id, title) => ({ id, items: [], title, type: 'words' });
    const textsCat = { id: 'texto-com-audio', title: 'Texto com áudio', type: 'texts' };
    return {
      languages: {
        en: {
          categories: [clone(textsCat), words('palavras-soltas', 'Palavras soltas'),
            words('collocations', 'Collocations'), words('chunks', 'Chunks'),
            words('phrasal-verbs', 'Phrasal verbs'), words('idioms', 'Idioms')],
          label: 'Inglês', speechLang: 'en-US', texts: [],
        },
        ja: {
          categories: [clone(textsCat), words('hiragana', 'Hiragana'),
            words('katakana', 'Katakana'), words('kanji', 'Kanji'),
            words('expressoes', 'Expressões')],
          label: 'Japonês', speechLang: 'ja-JP', texts: [],
        },
      },
      schemaVersion: 2,
      seedMigration: SEED_MIGRATION,
    };
  }
  const msOf = value => {
    const n = typeof value === 'number' ? value : Date.parse(value || '');
    return Number.isFinite(n) && n > 0 ? n : null;
  };
  const isoOf = value => {
    const n = msOf(value);
    return n ? new Date(n).toISOString() : null;
  };
  const listOf = value => Array.isArray(value)
    ? value.map(v => String(v).trim()).filter(Boolean) : [];
  const linesOf = value => String(value || '').split(/\r?\n/)
    .map(v => v.trim()).filter(Boolean);

  function dataItemToConceito(lang, categoryId, item, now) {
    const collocations = listOf(item.collocations);
    const chunks = listOf(item.chunks);
    const created = msOf(item.created) || msOf(item.createdAt) || now;
    const out = {
      id: item.id, lang, cat: fromDataCategory(categoryId),
      term: String(item.term || ''), base: String(item.base || item.headword || ''),
      meaning: String(item.meaning || ''),
      pron: String(item.pronunciation || (lang === 'ja' ? item.reading || '' : '')),
      definition: String(item.definition || ''),
      example: String(item.sentence || item.example || ''),
      examplePt: String(item.sentenceTranslation || item.sentenceMeaning || item.examplePt || ''),
      related: [...collocations, ...chunks].join('\n'),
      collocations, chunks,
      learned: !!item.learned, favorite: !!item.favorite, anki: !!item.anki,
      tags: listOf(item.tags),
      created, updated: msOf(item.updated) || msOf(item.updatedAt) || created,
      reviews: Number(item.reviews) || 0, lastReviewed: item.lastReviewed || null,
    };
    for (const field of ['reading', 'type', 'note', 'fromText', 'fromAnki',
      'ankiTags', 'headword', 'sentenceMeaning', 'gradeHistory'])
      if (item[field] != null && item[field] !== '') out[field] = clone(item[field]);
    if (item.isExample) out.isExample = true;
    return out;
  }
  function conceitoItemToData(item) {
    const lang = item.lang === 'ja' ? 'ja' : 'en';
    const relatedLines = linesOf(item.related);
    const keptCollocations = listOf(item.collocations);
    const keptChunks = listOf(item.chunks);
    /* Se o campo "anda junto com" não mudou, preserva a divisão
       collocations/chunks; se mudou, as linhas viram collocations
       (a divisão antiga não dá para adivinhar). */
    const relatedUnchanged = relatedLines.join('\n') ===
      [...keptCollocations, ...keptChunks].join('\n');
    const out = {
      id: item.id, term: String(item.term || '').trim(),
      meaning: String(item.meaning || ''),
      definition: String(item.definition || ''),
      sentence: String(item.example || item.sentence || ''),
      collocations: relatedUnchanged ? keptCollocations : relatedLines,
      chunks: relatedUnchanged ? keptChunks : [],
      tags: listOf(item.tags), favorite: !!item.favorite,
      learned: !!item.learned, anki: !!item.anki,
      reviews: Number(item.reviews) || 0, lastReviewed: item.lastReviewed || null,
    };
    if (item.base) { out.base = String(item.base); out.headword = String(item.base); }
    else if (item.headword) out.headword = String(item.headword);
    if (lang === 'ja') {
      out.reading = String(item.reading || item.pron || '');
      out.sentenceMeaning = String(item.examplePt || item.sentenceMeaning || '');
      if (item.pron && item.pron !== out.reading) out.pronunciation = String(item.pron);
    } else {
      out.pronunciation = String(item.pron || item.pronunciation || '');
      out.sentenceTranslation = String(item.examplePt || item.sentenceTranslation || '');
      if (item.reading) out.reading = String(item.reading);
    }
    for (const field of ['type', 'note', 'fromText', 'fromAnki', 'ankiTags', 'gradeHistory'])
      if (item[field] != null && item[field] !== '') out[field] = clone(item[field]);
    if (item.isExample) out.isExample = true;
    const createdAt = isoOf(item.created || item.createdAt);
    const updatedAt = isoOf(item.updated || item.updatedAt);
    if (createdAt) out.createdAt = createdAt;
    if (updatedAt) out.updatedAt = updatedAt;
    return out;
  }
  function dataTextToConceito(lang, text, now) {
    const created = msOf(text.created) || msOf(text.createdAt) || now;
    const out = {
      id: text.id, lang, title: String(text.title || ''),
      body: normalizeStudyText(text.text ?? text.body ?? '', lang),
      newWords: listOf(text.newWords), learnedWords: listOf(text.learnedWords),
      userMarks: listOf(text.userMarks),
      studied: !!text.studied, anki: !!text.anki,
      highlights: (Array.isArray(text.highlights) ? text.highlights : [])
        .filter(h => h && String(h.text || '').trim())
        .map(h => ({ ...clone(h), kind: toDataHighlightKind(h.kind) })),
      created, updated: msOf(text.updated) || msOf(text.updatedAt) || created,
    };
    if (text.example || text.isExample) out.example = true;
    if (text.lastStudied != null) out.lastStudied = text.lastStudied;
    return out;
  }
  function conceitoTextToData(text) {
    const lang = text.lang === 'ja' ? 'ja' : 'en';
    const out = {
      id: text.id, title: String(text.title || '').trim(),
      text: normalizeStudyText(text.body ?? text.text ?? '', lang),
      newWords: listOf(text.newWords), learnedWords: listOf(text.learnedWords),
      userMarks: listOf(text.userMarks),
      studied: !!text.studied, anki: !!text.anki,
      highlights: (Array.isArray(text.highlights) ? text.highlights : [])
        .filter(h => h && String(h.text || '').trim())
        .map(h => ({ ...clone(h), kind: toDataHighlightKind(h.kind) })),
    };
    if (text.example || text.isExample) out.example = true;
    if (text.lastStudied != null) out.lastStudied = text.lastStudied;
    const createdAt = isoOf(text.created || text.createdAt);
    const updatedAt = isoOf(text.updated || text.updatedAt);
    if (createdAt) out.createdAt = createdAt;
    if (updatedAt) out.updatedAt = updatedAt;
    return out;
  }
  /* data (v9.3.1) -> estado plano do Conceito. settings/history/meta do
     estado atual podem ser passados em opts e são preservados. */
  function dataToConceitoState(data, opts = {}) {
    const source = ensureIds(clone(data));
    const now = Number(opts.now) || Date.now();
    const items = [], texts = [];
    for (const lang of LANGS) {
      const language = source.languages?.[lang];
      if (!language) continue;
      for (const category of language.categories || [])
        for (const item of category.items || [])
          items.push(dataItemToConceito(lang, category.id, item, now));
      for (const text of language.texts || [])
        texts.push(dataTextToConceito(lang, text, now));
    }
    return {
      version: 2, onboarded: opts.onboarded !== false,
      items, texts,
      history: Array.isArray(opts.history) ? clone(opts.history) : [],
      settings: opts.settings ? clone(opts.settings)
        : { theme: 'system', font: 1, motion: 'auto', rate: 0.95 },
      meta: opts.meta ? clone(opts.meta) : undefined,
      lastOpen: opts.lastOpen ? clone(opts.lastOpen) : null,
    };
  }
  /* estado plano do Conceito -> data (v9.3.1), pronto para validar,
     comparar/mesclar e salvar em backup/Drive no formato conhecido. */
  function conceitoStateToData(state) {
    const data = emptyData();
    for (const item of state?.items || []) {
      if (!item || !String(item.term || '').trim()) continue;
      const lang = item.lang === 'ja' ? 'ja' : 'en';
      const categoryId = toDataCategory(item.cat ||
        (lang === 'ja' ? 'hiragana' : 'palavras'));
      let category = data.languages[lang].categories.find(c => c.id === categoryId);
      if (!category) {
        category = { id: categoryId, items: [], title: categoryId, type: 'words' };
        data.languages[lang].categories.push(category);
      }
      category.items = category.items || [];
      category.items.push(conceitoItemToData(item));
    }
    for (const text of state?.texts || []) {
      if (!text || !String(text.title || '').trim()) continue;
      const lang = text.lang === 'ja' ? 'ja' : 'en';
      data.languages[lang].texts.push(conceitoTextToData(text));
    }
    return ensureIds(data);
  }
  function validateConceitoState(state) {
    const errors = [];
    if (!state || typeof state !== 'object' || Array.isArray(state))
      return ['O estado do Conceito não é um objeto.'];
    if (!Array.isArray(state.items)) errors.push('Falta a lista de itens.');
    if (!Array.isArray(state.texts)) errors.push('Falta a lista de textos.');
    if (errors.length) return errors;
    const ids = new Set();
    for (const item of state.items) {
      if (!item || !String(item.term || '').trim()) { errors.push('Item sem termo.'); continue; }
      if (!String(item.meaning || '').trim())
        errors.push(`Item sem significado em português: ${item.term}.`);
      if (!LANGS.includes(item.lang)) errors.push(`Item com idioma inválido: ${item.term}.`);
      if (item.id) {
        if (ids.has(item.id)) errors.push(`ID duplicado: ${item.id}.`);
        ids.add(item.id);
      }
    }
    for (const text of state.texts) {
      if (!text || !String(text.title || '').trim()) { errors.push('Texto sem título.'); continue; }
      if (typeof (text.body ?? text.text) !== 'string')
        errors.push(`Texto sem corpo: ${text.title}.`);
      if (!LANGS.includes(text.lang)) errors.push(`Texto com idioma inválido: ${text.title}.`);
      if (text.id) {
        if (ids.has(text.id)) errors.push(`ID duplicado: ${text.id}.`);
        ids.add(text.id);
      }
    }
    return [...new Set(errors)].slice(0, 20);
  }

  root.LexicoCore = { LANGS, clone, fold, hash, stableId, normalizeStudyText, normalizeTextRecord, ensureIds, validateData,
    validData, indexData, compareData, mergeData, editDistance, searchScore, reviewInterval,
    SEED_MIGRATION, SEED_TEXT_TITLE, canonicalSeedItem, canonicalSeedText, seedFingerprint,
    isLegacySeedItem, isLegacySeedPlaceholder, isLegacySeedText, removeLegacySeed,
    ACTIVITY_TYPES, sanitizeActivity, studyCountsByDay, heatmapStats,
    CONCEITO_STORAGE_KEY, CONCEITO_VERSION, CATEGORY_TO_DATA, CATEGORY_FROM_DATA,
    toDataCategory, fromDataCategory, toDataHighlightKind, emptyData,
    dataItemToConceito, conceitoItemToData, dataTextToConceito,
    conceitoTextToData, dataToConceitoState, conceitoStateToData,
    validateConceitoState };
  root.LexicoConceitoCore = root.LexicoCore;
  if (typeof module !== 'undefined' && module.exports) module.exports = root.LexicoCore;
})(typeof window !== 'undefined' ? window : globalThis);
