'use strict';
/* My Lexico Conceito — importar Anki sem biblioteca externa (sem CDN).
   Importação usa o mesmo mapeamento baralho -> categoria do My Lexico
   publicado. O Conceito NÃO cria cards automaticamente: importar lê um
   .apkg que a pessoa escolheu; exportar gera um .txt (TSV) para a pessoa
   importar manualmente no Anki, se quiser. A UI principal não deve
   prometer criação automática de cards.
   .apkg é um ZIP com um SQLite dentro:
   - collection.anki2 / collection.anki21: SQLite puro (schema 11);
   - collection.anki21b: SQLite schema 18 comprimido com zstd.
   Este arquivo traz leitores mínimos próprios de ZIP, zstd e SQLite
   (só leitura das tabelas do Anki), o mapeamento baralho -> categoria
   do caderno e a exportação em .txt que o Anki importa. */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.LexicoAnki = api;
})(typeof self !== 'undefined' ? self : globalThis, function () {

const fold = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const u16 = (b, o) => b[o] | (b[o + 1] << 8);
const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;

/* ================= ZIP (leitura) ================= */
async function inflateRaw(bytes) {
  if (typeof DecompressionStream === 'undefined')
    throw new Error('Este navegador não sabe descompactar o .apkg (sem DecompressionStream). Tenta no Chrome atualizado ou no app Android.');
  for (const fmt of ['deflate-raw', 'deflate']) {
    try {
      const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream(fmt));
      return new Uint8Array(await new Response(stream).arrayBuffer());
    } catch (e) { if (fmt === 'deflate') throw e; }
  }
}
async function readZip(buf) {
  const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  if (b.length < 22) throw new Error('Arquivo muito pequeno pra ser um .apkg.');
  let eocd = -1;
  const scan = Math.max(0, b.length - 65557);
  for (let i = b.length - 22; i >= scan; i--)
    if (u32(b, i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('Não achei o índice do ZIP — esse arquivo é mesmo um .apkg do Anki?');
  const count = u16(b, eocd + 10);
  let p = u32(b, eocd + 16);
  const entries = new Map();
  const dec = new TextDecoder();
  for (let n = 0; n < count && p + 46 <= b.length; n++) {
    if (u32(b, p) !== 0x02014b50) break;
    const method = u16(b, p + 10);
    let compSize = u32(b, p + 20), size = u32(b, p + 24);
    const nameLen = u16(b, p + 28), extraLen = u16(b, p + 30), commentLen = u16(b, p + 32);
    let localOff = u32(b, p + 42);
    const name = dec.decode(b.subarray(p + 46, p + 46 + nameLen));
    // ZIP64: tamanhos/offset reais ficam no campo extra 0x0001
    if (compSize === 0xffffffff || size === 0xffffffff || localOff === 0xffffffff) {
      let q = p + 46 + nameLen; const end = q + extraLen;
      while (q + 4 <= end) {
        const tag = u16(b, q), len = u16(b, q + 2);
        if (tag === 0x0001) {
          let r = q + 4;
          const read64 = () => { const v = u32(b, r) + u32(b, r + 4) * 4294967296; r += 8; return v; };
          if (size === 0xffffffff) size = read64();
          if (compSize === 0xffffffff) compSize = read64();
          if (localOff === 0xffffffff) localOff = read64();
        }
        q += 4 + len;
      }
    }
    entries.set(name, { method, compSize, size, localOff });
    p += 46 + nameLen + extraLen + commentLen;
  }
  async function extract(name) {
    const e = entries.get(name);
    if (!e) return null;
    const p = e.localOff;
    if (u32(b, p) !== 0x04034b50) throw new Error('ZIP do .apkg corrompido (cabeçalho local).');
    const start = p + 30 + u16(b, p + 26) + u16(b, p + 28);
    const comp = b.subarray(start, start + e.compSize);
    if (e.method === 0) return new Uint8Array(comp);
    if (e.method === 8) return inflateRaw(comp);
    throw new Error('Método de compressão do ZIP não suportado: ' + e.method);
  }
  return { names: [...entries.keys()], extract };
}

/* ================= zstd (descompressão, RFC 8878) ================= */
const LL_BASE = [], LL_BITS = [], ML_BASE = [], ML_BITS = [];
(function () {
  // códigos 0..15: baseline = código; depois baseline/bits da tabela do RFC
  for (let i = 0; i < 16; i++) { LL_BASE.push(i); LL_BITS.push(0); }
  for (const [base, bits] of [[16,1],[18,1],[20,1],[22,1],[24,2],[28,2],[32,3],[40,3],[48,4],[64,6],[128,7],[256,8],[512,9],[1024,10],[2048,11],[4096,12],[8192,13],[16384,14],[32768,15],[65536,16]]) {
    LL_BASE.push(base); LL_BITS.push(bits);
  }
  for (let i = 0; i < 32; i++) { ML_BASE.push(i + 3); ML_BITS.push(0); }
  for (const [base, bits] of [[35,1],[37,1],[39,1],[41,1],[43,2],[47,2],[51,3],[59,3],[67,4],[83,4],[99,5],[131,7],[259,8],[515,9],[1027,10],[2051,11],[4099,12],[8195,13],[16387,14],[32771,15],[65539,16]]) {
    ML_BASE.push(base); ML_BITS.push(bits);
  }
})();
const LL_DEFAULT = { al: 6, counts: [4,3,2,2,2,2,2,2,2,2,2,2,2,1,1,1,2,2,2,2,2,2,2,2,2,3,2,1,1,1,1,1,-1,-1,-1,-1] };
const ML_DEFAULT = { al: 6, counts: [1,4,3,2,2,2,2,2,2, ...Array(37).fill(1), ...Array(7).fill(-1)] };
const OF_DEFAULT = { al: 5, counts: [1,1,1,1,1,1,2,2,2,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,-1,-1,-1,-1,-1] };

/* leitor de bits pra frente (LSB primeiro) — descrição de tabela FSE */
function fwdReader(b, start) {
  let pos = start * 8;
  return {
    peek(n) {
      let v = 0;
      for (let i = 0; i < n; i++) {
        const p = pos + i, byte = b[p >> 3];
        if (byte === undefined) throw new Error('zstd: fim inesperado nos dados.');
        v |= ((byte >> (p & 7)) & 1) << i;
      }
      return v;
    },
    read(n) { const v = this.peek(n); pos += n; return v; },
    get bytesUsed() { return Math.ceil(pos / 8) - start; }
  };
}
/* leitor de bits de trás pra frente: o último bit útil é o 1 mais alto
   do último byte (marcador); lê-se descendo os bits a partir dele */
function revReader(b, start, end) {
  if (end <= start) return { read: () => 0, remaining: () => 0 };
  const last = b[end - 1];
  if (!last) throw new Error('zstd: bitstream termina em zero (corrompido).');
  let top = 7; while (!((last >> top) & 1)) top--;
  let pos = (end - 1) * 8 + top; // posição global do marcador
  const floor = start * 8;
  return {
    remaining() { return pos - floor; },
    read(n) {
      // valores multi-bit vêm com o bit mais significativo primeiro
      let v = 0;
      for (let i = 0; i < n; i++) {
        pos--;
        v <<= 1;
        if (pos >= floor) v |= (b[pos >> 3] >> (pos & 7)) & 1;
        /* bits faltantes valem zero (fim do stream FSE) */
      }
      return v;
    }
  };
}
/* monta a tabela de decodificação FSE a partir das probabilidades */
function fseTable(counts, al) {
  const size = 1 << al;
  const cells = new Array(size).fill(-1);
  let high = size - 1;
  for (let s = 0; s < counts.length; s++)
    if (counts[s] === -1) cells[high--] = s;
  const step = (size >> 1) + (size >> 3) + 3, mask = size - 1;
  let pos = 0;
  for (let s = 0; s < counts.length; s++) {
    for (let i = 0; i < counts[s]; i++) {
      cells[pos] = s;
      pos = (pos + step) & mask;
      while (pos > high) pos = (pos + step) & mask;
    }
  }
  if (cells.includes(-1)) throw new Error('zstd: tabela FSE incompleta.');
  // numBits/baseline por estado, símbolos em ordem de estado crescente
  const seen = new Array(counts.length).fill(0);
  return cells.map(sym => {
    const count = counts[sym] === -1 ? 1 : counts[sym];
    const idx = seen[sym]++;
    if (count === 1) return { sym, nb: al, base: 0 };
    const k = Math.ceil(Math.log2(count));
    if ((1 << k) === count) {
      const nb = al - k;
      return { sym, nb, base: idx * (1 << nb) };
    }
    const maxBits = al - k + 1, minBits = maxBits - 1;
    const lowCount = (1 << k) - count;
    if (idx < lowCount)
      return { sym, nb: maxBits, base: (count - lowCount) * (1 << minBits) + idx * (1 << maxBits) };
    return { sym, nb: minBits, base: (idx - lowCount) * (1 << minBits) };
  });
}
/* lê a descrição de uma tabela FSE; devolve {table, al, bytesUsed} */
function readFseTable(b, start, maxAl, maxSymbol) {
  const r = fwdReader(b, start);
  const al = (r.read(4)) + 5;
  if (al > maxAl) throw new Error('zstd: accuracy log grande demais (' + al + ').');
  let remaining = 1 << al;
  const counts = [];
  while (remaining > 0) {
    if (counts.length > maxSymbol + 1) throw new Error('zstd: símbolos demais na tabela FSE.');
    const maxVal = remaining + 1;
    const nbBits = Math.floor(Math.log2(maxVal)) + 1;
    const threshold = (1 << nbBits) - maxVal - 1;
    const lowMask = (1 << (nbBits - 1)) - 1;
    const peeked = r.peek(nbBits);
    let value;
    if ((peeked & lowMask) < threshold) value = r.read(nbBits - 1);
    else { const full = r.read(nbBits); value = full < (1 << (nbBits - 1)) ? full : full - threshold; }
    const prob = value - 1;
    counts.push(prob);
    remaining -= Math.abs(prob);
    if (prob === 0) {
      let rep;
      do {
        rep = r.read(2);
        for (let i = 0; i < rep; i++) counts.push(0);
      } while (rep === 3);
    }
  }
  if (remaining !== 0) throw new Error('zstd: probabilidades FSE não fecham.');
  return { table: fseTable(counts, al), al, bytesUsed: r.bytesUsed };
}
/* Huffman: pesos -> códigos prefixados */
function huffmanFromWeights(weights) {
  let sum = 0;
  for (const w of weights) if (w > 0) sum += 1 << (w - 1);
  let target = 1; while (target <= sum) target <<= 1;
  const diff = target - sum;
  if (diff & (diff - 1)) throw new Error('zstd: pesos Huffman inválidos.');
  const lastWeight = Math.log2(diff) + 1;
  const maxBits = Math.log2(target);
  if (maxBits > 11) throw new Error('zstd: código Huffman longo demais.');
  const all = [...weights, lastWeight];
  const present = all.map((w, s) => ({ w, s })).filter(x => x.w > 0)
    .sort((a, b) => a.w - b.w || a.s - b.s);
  const lookup = new Map();
  let code = 0, prevBits = null;
  for (const { w, s } of present) {
    const bits = maxBits + 1 - w;
    if (prevBits === null) code = 0;
    else code = (code + 1) >> (prevBits - bits);
    lookup.set((bits << 12) | code, s);
    prevBits = bits;
  }
  return { lookup, maxBits };
}
function readHuffmanTable(b, start) {
  const header = b[start];
  if (header === undefined) throw new Error('zstd: falta a tabela Huffman.');
  if (header >= 128) {
    const n = header - 127;
    const weights = [];
    for (let i = 0; i < n; i++) {
      const byte = b[start + 1 + (i >> 1)];
      weights.push(i % 2 === 0 ? byte >> 4 : byte & 0xf);
    }
    return { huff: huffmanFromWeights(weights), bytesUsed: 1 + Math.ceil(n / 2) };
  }
  // pesos comprimidos com FSE, dois estados intercalados
  const compSize = header;
  const { table, al, bytesUsed } = readFseTable(b, start + 1, 6, 11);
  const streamStart = start + 1 + bytesUsed;
  const streamEnd = start + 1 + compSize;
  if (streamEnd > b.length) throw new Error('zstd: cabeçalho Huffman passa do fim.');
  const r = revReader(b, streamStart, streamEnd);
  let s1 = r.read(al), s2 = r.read(al);
  const weights = [];
  for (;;) {
    weights.push(table[s1].sym);
    if (weights.length > 255) throw new Error('zstd: pesos Huffman demais.');
    if (r.remaining() < table[s1].nb) { weights.push(table[s2].sym); break; }
    s1 = table[s1].base + r.read(table[s1].nb);
    weights.push(table[s2].sym);
    if (weights.length > 255) throw new Error('zstd: pesos Huffman demais.');
    if (r.remaining() < table[s2].nb) { weights.push(table[s1].sym); break; }
    s2 = table[s2].base + r.read(table[s2].nb);
  }
  return { huff: huffmanFromWeights(weights), bytesUsed: 1 + compSize };
}
function decodeHuffmanStream(b, start, end, count, huff, out, outPos) {
  const r = revReader(b, start, end);
  for (let i = 0; i < count; i++) {
    let code = 0, bits = 0, sym;
    do {
      if (++bits > huff.maxBits) throw new Error('zstd: código Huffman inválido.');
      code = (code << 1) | r.read(1);
      sym = huff.lookup.get((bits << 12) | code);
    } while (sym === undefined);
    out[outPos++] = sym;
  }
  return outPos;
}

function zstdDecompress(input, maxOut = 512 * 1024 * 1024) {
  const b = input instanceof Uint8Array ? input : new Uint8Array(input);
  let p = 0;
  const chunks = [];
  let total = 0;
  const push = arr => {
    total += arr.length;
    if (total > maxOut) throw new Error('Arquivo descomprimido grande demais.');
    chunks.push(arr);
  };
  while (p < b.length) {
    if (p + 4 > b.length) throw new Error('zstd: quadro incompleto.');
    const magic = u32(b, p); p += 4;
    if (magic >= 0x184d2a50 && magic <= 0x184d2a5f) { // quadro pulável
      const size = u32(b, p); p += 4 + size;
      continue;
    }
    if (magic !== 0xfd2fb528) throw new Error('zstd: assinatura inválida (não é zstd).');
    const desc = b[p++];
    const fcsFlag = desc >> 6, singleSegment = (desc >> 5) & 1;
    const checksum = (desc >> 2) & 1, dictFlag = desc & 3;
    if (!singleSegment) p++; // window descriptor (não precisamos do valor)
    p += [0, 1, 2, 4][dictFlag];
    const fcsSize = fcsFlag === 0 ? (singleSegment ? 1 : 0) : [0, 2, 4, 8][fcsFlag];
    p += fcsSize;
    // estado do quadro
    let out = new Uint8Array(1 << 16), outLen = 0;
    const ensure = n => {
      if (outLen + n <= out.length) return;
      let cap = out.length;
      while (cap < outLen + n) cap *= 2;
      if (cap > maxOut) throw new Error('Arquivo descomprimido grande demais.');
      const next = new Uint8Array(cap); next.set(out.subarray(0, outLen)); out = next;
    };
    let reps = [1, 4, 8];
    let huff = null;
    const seqTables = { ll: null, of: null, ml: null }; // {table, al} ou {rle}
    let last = false;
    while (!last) {
      if (p + 3 > b.length) throw new Error('zstd: bloco incompleto.');
      const header = b[p] | (b[p + 1] << 8) | (b[p + 2] << 16); p += 3;
      last = (header & 1) === 1;
      const type = (header >> 1) & 3, blockSize = header >> 3;
      if (type === 3) throw new Error('zstd: tipo de bloco reservado.');
      if (type === 0) { // raw
        ensure(blockSize);
        out.set(b.subarray(p, p + blockSize), outLen); outLen += blockSize; p += blockSize;
        continue;
      }
      if (type === 1) { // RLE
        ensure(blockSize);
        out.fill(b[p], outLen, outLen + blockSize); outLen += blockSize; p += 1;
        continue;
      }
      // bloco comprimido
      const blockStart = p, blockEnd = p + blockSize;
      if (blockEnd > b.length) throw new Error('zstd: bloco passa do fim do arquivo.');
      /* --- seção de literais --- */
      const litType = b[p] & 3, sizeFormat = (b[p] >> 2) & 3;
      let regenSize, compSize = null, streams = 1, litHeaderSize;
      if (litType <= 1) {
        if (sizeFormat === 0 || sizeFormat === 2) { regenSize = b[p] >> 3; litHeaderSize = 1; }
        else if (sizeFormat === 1) { regenSize = (b[p] >> 4) | (b[p + 1] << 4); litHeaderSize = 2; }
        else { regenSize = (b[p] >> 4) | (b[p + 1] << 4) | (b[p + 2] << 12); litHeaderSize = 3; }
      } else {
        const bits = [10, 10, 14, 18][sizeFormat];
        streams = sizeFormat === 0 ? 1 : 4;
        litHeaderSize = [3, 3, 4, 5][sizeFormat];
        let v = 0;
        for (let i = litHeaderSize - 1; i >= 0; i--) v = v * 256 + b[p + i];
        v = Math.floor(v / 16); // pula tipo (2 bits) + size_format (2 bits)
        regenSize = v % (1 << bits);
        compSize = Math.floor(v / (1 << bits)) % (1 << bits);
      }
      const literals = new Uint8Array(regenSize);
      let litContentSize;
      if (litType === 0) {
        literals.set(b.subarray(p + litHeaderSize, p + litHeaderSize + regenSize));
        litContentSize = regenSize;
      } else if (litType === 1) {
        literals.fill(b[p + litHeaderSize]);
        litContentSize = 1;
      } else {
        let streamsStart = p + litHeaderSize, streamsSize = compSize;
        if (litType === 2) {
          const parsed = readHuffmanTable(b, streamsStart);
          huff = parsed.huff;
          streamsStart += parsed.bytesUsed;
          streamsSize -= parsed.bytesUsed;
        }
        if (!huff) throw new Error('zstd: literais sem tabela Huffman anterior.');
        if (streams === 1) {
          decodeHuffmanStream(b, streamsStart, streamsStart + streamsSize, regenSize, huff, literals, 0);
        } else {
          const s1 = u16(b, streamsStart), s2 = u16(b, streamsStart + 2), s3 = u16(b, streamsStart + 4);
          const s4 = streamsSize - 6 - s1 - s2 - s3;
          if (s4 < 0) throw new Error('zstd: tabela de saltos Huffman inválida.');
          const per = Math.ceil(regenSize / 4);
          let sp = streamsStart + 6, op = 0;
          for (const [sz, count] of [[s1, per], [s2, per], [s3, per], [s4, regenSize - 3 * per]]) {
            decodeHuffmanStream(b, sp, sp + sz, Math.max(0, count), huff, literals, op);
            sp += sz; op += Math.max(0, count);
          }
        }
        litContentSize = compSize;
      }
      /* --- seção de sequências --- */
      let q = p + litHeaderSize + litContentSize;
      const seqEnd = blockEnd;
      if (q >= seqEnd) throw new Error('zstd: falta a seção de sequências.');
      const byte0 = b[q++];
      let numSeq;
      if (byte0 === 0) numSeq = 0;
      else if (byte0 < 128) numSeq = byte0;
      else if (byte0 < 255) numSeq = ((byte0 - 128) << 8) + b[q++];
      else { numSeq = b[q] + (b[q + 1] << 8) + 0x7f00; q += 2; }
      if (numSeq === 0) {
        ensure(literals.length);
        out.set(literals, outLen); outLen += literals.length;
        p = blockEnd;
        continue;
      }
      const modes = b[q++];
      const modeOf = { ll: modes >> 6, of: (modes >> 4) & 3, ml: (modes >> 2) & 3 };
      const defaults = { ll: LL_DEFAULT, of: OF_DEFAULT, ml: ML_DEFAULT };
      const maxAls = { ll: 9, of: 8, ml: 9 };
      const maxSyms = { ll: 35, of: 31, ml: 52 };
      for (const kind of ['ll', 'of', 'ml']) {
        const mode = modeOf[kind];
        if (mode === 0) {
          const d = defaults[kind];
          seqTables[kind] = { table: fseTable(d.counts, d.al), al: d.al };
        } else if (mode === 1) {
          seqTables[kind] = { rle: b[q++] };
        } else if (mode === 2) {
          const parsed = readFseTable(b, q, maxAls[kind], maxSyms[kind]);
          seqTables[kind] = { table: parsed.table, al: parsed.al };
          q += parsed.bytesUsed;
        } else if (!seqTables[kind]) {
          throw new Error('zstd: Repeat_Mode sem tabela anterior.');
        }
      }
      const r = revReader(b, q, seqEnd);
      const state = {};
      for (const kind of ['ll', 'of', 'ml'])
        state[kind] = seqTables[kind].rle !== undefined ? -1 : r.read(seqTables[kind].al);
      const codeOf = kind => seqTables[kind].rle !== undefined
        ? seqTables[kind].rle : seqTables[kind].table[state[kind]].sym;
      let litPos = 0;
      for (let i = 0; i < numSeq; i++) {
        const llCode = codeOf('ll'), ofCode = codeOf('of'), mlCode = codeOf('ml');
        if (llCode > 35 || mlCode > 52 || ofCode > 31)
          throw new Error('zstd: código de sequência fora do intervalo.');
        const offsetValue = (1 << ofCode) + r.read(ofCode);
        const matchLen = ML_BASE[mlCode] + r.read(ML_BITS[mlCode]);
        const litLen = LL_BASE[llCode] + r.read(LL_BITS[llCode]);
        if (i < numSeq - 1) {
          for (const kind of ['ll', 'ml', 'of']) {
            const t = seqTables[kind];
            if (t.rle === undefined) state[kind] = t.table[state[kind]].base + r.read(t.table[state[kind]].nb);
          }
        }
        // executa a sequência
        if (litPos + litLen > literals.length) throw new Error('zstd: literais insuficientes.');
        ensure(litLen + matchLen);
        out.set(literals.subarray(litPos, litPos + litLen), outLen);
        outLen += litLen; litPos += litLen;
        let offset;
        if (offsetValue > 3) {
          offset = offsetValue - 3;
          reps = [offset, reps[0], reps[1]];
        } else if (litLen > 0) {
          offset = reps[offsetValue - 1];
          reps = [offset, ...reps.filter((_, ix) => ix !== offsetValue - 1)];
        } else if (offsetValue === 1) {
          offset = reps[1];
          reps = [reps[1], reps[0], reps[2]];
        } else if (offsetValue === 2) {
          offset = reps[2];
          reps = [reps[2], reps[0], reps[1]];
        } else {
          offset = reps[0] - 1;
          reps = [offset, reps[0], reps[1]];
        }
        if (offset < 1 || offset > outLen) throw new Error('zstd: offset inválido (' + offset + ').');
        let from = outLen - offset;
        for (let k = 0; k < matchLen; k++) out[outLen++] = out[from++];
      }
      if (litPos < literals.length) {
        ensure(literals.length - litPos);
        out.set(literals.subarray(litPos), outLen);
        outLen += literals.length - litPos;
      }
      p = blockEnd;
    }
    if (checksum) p += 4;
    push(out.subarray(0, outLen));
  }
  const result = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) { result.set(c, at); at += c.length; }
  return result;
}

/* ================= SQLite (só leitura de tabelas) ================= */
function parseSqlite(input) {
  const b = input instanceof Uint8Array ? input : new Uint8Array(input);
  const magic = 'SQLite format 3\0';
  if (b.length < 100 || [...magic].some((c, i) => b[i] !== c.charCodeAt(0)))
    throw new Error('O banco dentro do .apkg não é um SQLite válido.');
  let pageSize = (b[16] << 8) | b[17]; if (pageSize === 1) pageSize = 65536;
  const reserved = b[20];
  const usable = pageSize - reserved;
  const encoding = b[59]; // 1=utf8 2=utf16le 3=utf16be (big-endian no cabeçalho)
  const dec = new TextDecoder(encoding === 2 ? 'utf-16le' : encoding === 3 ? 'utf-16be' : 'utf-8');
  const page = n => b.subarray((n - 1) * pageSize, n * pageSize);
  function varint(buf, off) {
    let v = 0;
    for (let i = 0; i < 9; i++) {
      const byte = buf[off + i];
      if (byte === undefined) throw new Error('SQLite: varint cortado.');
      if (i === 8) { v = v * 256 + byte; return [v, off + 9]; }
      v = v * 128 + (byte & 0x7f);
      if (!(byte & 0x80)) return [v, off + i + 1];
    }
  }
  function record(payload) {
    const [headerLen, afterLen] = varint(payload, 0);
    const types = [];
    let p = afterLen;
    while (p < headerLen) { const [t, np] = varint(payload, p); types.push(t); p = np; }
    const values = [];
    let q = headerLen;
    for (const t of types) {
      if (t === 0) values.push(null);
      else if (t >= 1 && t <= 6) {
        const n = [0, 1, 2, 3, 4, 6, 8][t];
        let v = 0;
        for (let i = 0; i < n; i++) v = v * 256 + payload[q + i];
        if (n && payload[q] & 0x80) v -= Math.pow(2, n * 8);
        values.push(v); q += n;
      } else if (t === 7) {
        values.push(new DataView(payload.buffer, payload.byteOffset + q, 8).getFloat64(0));
        q += 8;
      } else if (t === 8) values.push(0);
      else if (t === 9) values.push(1);
      else if (t >= 12) {
        const n = (t - 12) >> 1;
        const slice = payload.subarray(q, q + n); q += n;
        values.push(t % 2 === 0 ? new Uint8Array(slice) : dec.decode(slice));
      } else throw new Error('SQLite: tipo serial desconhecido ' + t);
    }
    return values;
  }
  const u32be = (pg, o) => pg[o] * 16777216 + pg[o + 1] * 65536 + pg[o + 2] * 256 + pg[o + 3];
  /* payload de uma célula a partir de p (logo após o varint do tamanho);
     a conta do que fica local muda entre tabela e índice (file format §1.6) */
  function payloadAt(pg, p, payloadLen, isIndex) {
    const maxLocal = isIndex ? Math.floor((usable - 12) * 64 / 255) - 23 : usable - 35;
    if (payloadLen <= maxLocal) return pg.subarray(p, p + payloadLen);
    const minLocal = Math.floor((usable - 12) * 32 / 255) - 23;
    let local = minLocal + ((payloadLen - minLocal) % (usable - 4));
    if (local > maxLocal) local = minLocal;
    const parts = [pg.subarray(p, p + local)];
    let got = local;
    let overflowPage = u32be(pg, p + local);
    const seenOverflow = new Set();
    while (overflowPage && got < payloadLen && !seenOverflow.has(overflowPage)) {
      seenOverflow.add(overflowPage);
      const op = page(overflowPage);
      const take = Math.min(usable - 4, payloadLen - got);
      parts.push(op.subarray(4, 4 + take));
      got += take;
      overflowPage = u32be(op, 0);
    }
    const full = new Uint8Array(payloadLen);
    let at = 0;
    for (const part of parts) { full.set(part.subarray(0, payloadLen - at), at); at += part.length; }
    return full;
  }
  /* Percorre a b-tree da raiz. Tipos de página (decimal no erro antigo):
     5 = interior de tabela, 13 = folha de tabela,
     2 = interior de índice, 10 = folha de índice.
     Tabela WITHOUT ROWID (várias do Anki schema 18) mora numa b-tree de
     índice: a célula não tem rowid, só o registro — e nas páginas
     interiores de índice o registro da célula divisória também é linha. */
  function tableRows(rootPage, out = [], seenPages = new Set()) {
    if (!rootPage || seenPages.has(rootPage)) return out;
    seenPages.add(rootPage);
    const pg = page(rootPage);
    if (!pg.length) return out;
    const hdr = rootPage === 1 ? 100 : 0;
    const type = pg[hdr];
    if (type === 0) return out; // página vazia (tabela sem linhas)
    const nCells = (pg[hdr + 3] << 8) | pg[hdr + 4];
    const interior = type === 0x05 || type === 0x02;
    const cellPtr = i => { const o = hdr + (interior ? 12 : 8) + i * 2; return (pg[o] << 8) | pg[o + 1]; };
    if (type === 0x05) { // interior de tabela: filho + chave rowid
      for (let i = 0; i < nCells; i++) tableRows(u32be(pg, cellPtr(i)), out, seenPages);
      tableRows(u32be(pg, hdr + 8), out, seenPages); // filho mais à direita
    } else if (type === 0x0d) { // folha de tabela: tamanho + rowid + registro
      for (let i = 0; i < nCells; i++) {
        const cellOff = cellPtr(i);
        const [payloadLen, afterLen] = varint(pg, cellOff);
        const [rowid, p] = varint(pg, afterLen);
        out.push({ rowid, values: record(payloadAt(pg, p, payloadLen, false)) });
      }
    } else if (type === 0x02) { // interior de índice: filho + tamanho + registro
      for (let i = 0; i < nCells; i++) {
        const o = cellPtr(i);
        tableRows(u32be(pg, o), out, seenPages);
        const [payloadLen, p] = varint(pg, o + 4);
        out.push({ rowid: null, values: record(payloadAt(pg, p, payloadLen, true)) });
      }
      tableRows(u32be(pg, hdr + 8), out, seenPages);
    } else if (type === 0x0a) { // folha de índice: tamanho + registro
      for (let i = 0; i < nCells; i++) {
        const cellOff = cellPtr(i);
        const [payloadLen, p] = varint(pg, cellOff);
        out.push({ rowid: null, values: record(payloadAt(pg, p, payloadLen, true)) });
      }
    } else {
      throw new Error('SQLite: página inválida (tipo ' + type + ').');
    }
    return out;
  }
  // sqlite_master fica na página 1: type,name,tbl_name,rootpage,sql
  const master = tableRows(1).map(r => r.values);
  const tables = {};
  for (const [type, name, , rootpage, sql] of master) {
    if (type !== 'table' || !rootpage) continue;
    tables[name] = { rootpage, sql: String(sql || '') };
  }
  function columnsOf(name) {
    const sql = tables[name]?.sql || '';
    const open = sql.indexOf('('), close = sql.lastIndexOf(')');
    if (open < 0 || close < 0) return [];
    const body = sql.slice(open + 1, close);
    const parts = [];
    let depth = 0, cur = '', quote = null;
    for (const ch of body) {
      if (quote) { cur += ch; if (ch === quote) quote = null; continue; }
      if (ch === "'" || ch === '"' || ch === '`') { quote = ch; cur += ch; continue; }
      if (ch === '(') depth++;
      if (ch === ')') depth--;
      if (ch === ',' && depth === 0) { parts.push(cur); cur = ''; continue; }
      cur += ch;
    }
    if (cur.trim()) parts.push(cur);
    const cols = [];
    for (const part of parts) {
      const m = part.trim().match(/^(?:["`\[]([^"`\]]+)["`\]]|(\w+))/);
      if (!m) continue;
      const col = m[1] || m[2];
      if (/^(primary|unique|check|foreign|constraint|key|index)$/i.test(col)) continue;
      cols.push(col);
    }
    return cols;
  }
  function rows(name) {
    if (!tables[name]) return [];
    const cols = columnsOf(name);
    return tableRows(tables[name].rootpage).map(({ rowid, values }) => {
      const obj = { _rowid: rowid };
      cols.forEach((c, i) => { obj[c] = values[i]; });
      // INTEGER PRIMARY KEY pode vir NULL no registro: vale o rowid
      if (obj.id === null || obj.id === undefined) obj.id = rowid;
      return obj;
    });
  }
  return { tables: Object.keys(tables), rows };
}

/* ================= campos do Anki -> item do caderno ================= */
function cleanField(html) {
  let s = String(html ?? '');
  s = s.replace(/\[sound:[^\]]*\]/gi, ' ');
  s = s.replace(/\{\{c\d+::([\s\S]*?)(?:::[^}]*)?\}\}/g, '$1'); // cloze -> texto
  s = s.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(div|p|li|tr)>/gi, '\n');
  s = s.replace(/<[^>]*>/g, ' ');
  s = s.replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&').replace(/&lt;/gi, '<')
       .replace(/&gt;/gi, '>').replace(/&quot;/gi, '"').replace(/&#0?39;|&apos;/gi, "'")
       .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
       .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)));
  return s.split('\n').map(x => x.replace(/[ \t ]+/g, ' ').trim()).filter(Boolean).join('\n').trim();
}
const oneLine = s => String(s || '').replace(/\s*\n\s*/g, ' · ').trim();

function classifyJapanese(term, deckName) {
  const d = fold(deckName);
  if (/hiragana/.test(d)) return 'hiragana';
  if (/katakana/.test(d)) return 'katakana';
  if (/kanji/.test(d)) return 'kanji';
  if (/express/.test(d)) return 'expressoes';
  const t = term.replace(/[\s・]/g, '');
  if (/^[぀-ゟー]+$/.test(t)) return t.length > 6 ? 'expressoes' : 'hiragana';
  if (/^[゠-ヿー]+$/.test(t)) return t.length > 8 ? 'expressoes' : 'katakana';
  if (/^[一-鿿々]+$/.test(t)) return 'kanji';
  return 'expressoes';
}
/* baralho do Anki -> {lang, catId} do My Lexico */
function mapDeck(deckName, term) {
  const full = String(deckName || '');
  const leaf = full.split('::').pop() || '';
  const d = fold(full), l = fold(leaf);
  const hasJa = /[぀-ヿ一-鿿]/.test(term || '');
  const jaDeck = /japon|japanese|nihongo|日本語/.test(d);
  const enDeck = /english|ingles/.test(d);
  if (jaDeck || (hasJa && !enDeck))
    return { lang: 'ja', catId: classifyJapanese(term || '', leaf) };
  if (/collocation/.test(l) || /other vocabulary/.test(l)) return { lang: 'en', catId: 'collocations' };
  if (/idiom|idion/.test(l)) return { lang: 'en', catId: 'idioms' };
  if (/phrasal|phansal/.test(l)) return { lang: 'en', catId: 'phrasal-verbs' };
  if (/chunk/.test(l)) return { lang: 'en', catId: 'chunks' };
  // cardgame, other, vocabulary, palavras soltas e o resto: palavras soltas
  return { lang: 'en', catId: 'palavras-soltas' };
}
const FLOW_CATS = ['collocations', 'chunks', 'phrasal-verbs', 'idioms', 'expressoes'];
function headwordOf(term, lang) {
  if (lang === 'ja') return String(term).split(/[\s・、，。／/]+/).filter(Boolean)[0] || term;
  const stop = new Set(['a', 'an', 'the', 'to', 'of', 'in', 'on', 'at', 'for', 'with']);
  const toks = String(term).split(/[^A-Za-zÀ-ÿ']+/).filter(Boolean);
  return toks.find(t => !stop.has(t.toLowerCase())) || toks[0] || term;
}
/* escolhe termo/significado/etc. pelos nomes dos campos do tipo de nota */
function itemFromFields(fieldNames, rawFields, deckName, tags) {
  const fields = rawFields.map(cleanField);
  const named = fieldNames.map((name, i) => ({ name: fold(name), value: fields[i] || '' }));
  const pick = re => named.find(f => re.test(f.name) && f.value)?.value || '';
  const used = new Set();
  const take = (re) => {
    const f = named.find(x => re.test(x.name) && x.value && !used.has(x));
    if (f) { used.add(f); return f.value; }
    return '';
  };
  let term = take(/^(front|term|word|expression|vocab|kanji|kana|japanese|english|question|palavra|expressao)/)
    || take(/front|term|word|expression|vocab|kanji|kana|japanese|english|question|palavra|expressao/);
  if (!term) {
    const f = named.find(x => x.value);
    if (f) { used.add(f); term = f.value; }
  }
  term = oneLine(term);
  if (!term) return null;
  const reading = oneLine(take(/reading|furigana|pronunciation|pronuncia|leitura|romaji/));
  let meaning = take(/^(back|meaning|translation|answer|portuguese|significado|traducao|resposta)/)
    || take(/back|meaning|translation|answer|portuguese|significado|traducao|resposta/);
  const definition = take(/definition|definicao/);
  const sentence = take(/example|sentence|frase|exemplo/);
  const sentenceTranslation = take(/sentence.*(translation|meaning)|traducao da frase|significado da frase/);
  const type = oneLine(take(/^(type|part of speech|classe|tipo)/));
  if (!meaning) {
    const rest = named.filter(f => f.value && !used.has(f));
    if (rest.length) { meaning = rest[0].value; used.add(rest[0]); }
  }
  const extra = named.filter(f => f.value && !used.has(f)).map(f => f.value);
  const { lang, catId } = mapDeck(deckName, term);
  const item = {
    term,
    meaning: oneLine(meaning) || '(significado a preencher)',
    sentence: oneLine(sentence) || (extra.length ? oneLine(extra[0]) : ''),
    anki: true,
    learned: false,
    fromAnki: deckName || ''
  };
  if (FLOW_CATS.includes(catId)) item.headword = headwordOf(term, lang);
  if (lang === 'ja') {
    if (reading) item.reading = reading;
    else if (/^[぀-ゟー]+$/.test(term)) item.reading = term;
    if (type) item.type = type;
    if (sentenceTranslation) item.sentenceMeaning = oneLine(sentenceTranslation);
    item.collocations = [];
  } else {
    if (type) item.type = type;
    if (reading) item.pronunciation = reading;
    if (definition) item.definition = oneLine(definition);
    if (sentenceTranslation) item.sentenceTranslation = oneLine(sentenceTranslation);
    item.collocations = [];
    item.chunks = [];
  }
  if (tags) item.ankiTags = tags;
  return { lang, catId, conceitoCatId: fromDataCategory(catId), deck: deckName || '', item };
}

async function parseApkg(arrayBuffer) {
  const zip = await readZip(arrayBuffer);
  const names = zip.names;
  let dbBytes = null, format = '';
  if (names.includes('collection.anki21b')) {
    const comp = await zip.extract('collection.anki21b');
    dbBytes = (comp[0] === 0x28 && comp[1] === 0xb5) ? zstdDecompress(comp) : comp;
    format = 'anki21b (zstd)';
  } else if (names.includes('collection.anki21')) {
    dbBytes = await zip.extract('collection.anki21');
    format = 'anki21';
  } else if (names.includes('collection.anki2')) {
    dbBytes = await zip.extract('collection.anki2');
    format = 'anki2';
  } else {
    throw new Error('Dentro do .apkg não achei collection.anki21b/anki21/anki2. Exporta de novo pelo AnkiDroid.');
  }
  const db = parseSqlite(dbBytes);
  const notes = db.rows('notes');
  const cards = db.rows('cards');
  if (!notes.length) throw new Error('O .apkg não tem cartões (notes vazia). Se exportou no formato antigo, tenta sem a opção de compatibilidade.');
  // nomes dos baralhos
  const deckNames = new Map();
  if (db.tables.includes('decks')) {
    for (const d of db.rows('decks'))
      deckNames.set(String(d.id), String(d.name || '').split('\x1f').join('::'));
  }
  // nomes dos campos por tipo de nota
  const fieldNamesByMid = new Map();
  if (db.tables.includes('fields')) {
    const byNt = new Map();
    for (const f of db.rows('fields')) {
      const key = String(f.ntid);
      if (!byNt.has(key)) byNt.set(key, []);
      byNt.get(key)[f.ord || 0] = String(f.name || '');
    }
    for (const [k, v] of byNt) fieldNamesByMid.set(k, v);
  }
  if (db.tables.includes('col')) {
    const col = db.rows('col')[0] || {};
    try {
      const decks = JSON.parse(col.decks || '{}');
      for (const [id, d] of Object.entries(decks))
        if (!deckNames.has(id)) deckNames.set(id, d.name || '');
    } catch { /* schema 18: decks vem da tabela */ }
    try {
      const models = JSON.parse(col.models || '{}');
      for (const [id, m] of Object.entries(models))
        if (!fieldNamesByMid.has(id))
          fieldNamesByMid.set(id, (m.flds || []).map(f => f.name || ''));
    } catch { /* idem */ }
  }
  const deckOfNote = new Map();
  for (const c of cards) {
    const nid = String(c.nid);
    if (!deckOfNote.has(nid)) deckOfNote.set(nid, deckNames.get(String(c.did)) || '');
  }
  const items = [];
  let skipped = 0;
  for (const note of notes) {
    const rawFields = String(note.flds ?? '').split('\x1f');
    const fieldNames = fieldNamesByMid.get(String(note.mid)) ||
      rawFields.map((_, i) => (i === 0 ? 'Front' : i === 1 ? 'Back' : 'Field' + (i + 1)));
    const deck = deckOfNote.get(String(note.id)) || '';
    const tags = String(note.tags || '').trim();
    const parsed = itemFromFields(fieldNames, rawFields, deck, tags);
    if (!parsed) { skipped++; continue; }
    items.push(parsed);
  }
  return { format, totalNotes: notes.length, skipped, items,
           decks: [...new Set(items.map(i => i.deck).filter(Boolean))] };
}

/* prévia: o que entra, o que já existe (marca anki), duplicados no arquivo */
function planImport(data, parsed) {
  const existing = new Map(); // lang|fold(term) -> item
  for (const lang of ['en', 'ja'])
    for (const cat of data.languages[lang].categories)
      for (const item of cat.items || [])
        existing.set(lang + '|' + fold(item.term), item);
  const seenInFile = new Set();
  const toAdd = [], markAnki = [];
  let duplicates = 0;
  const counts = {};
  for (const entry of parsed.items) {
    const key = entry.lang + '|' + fold(entry.item.term);
    if (seenInFile.has(key)) { duplicates++; continue; }
    seenInFile.add(key);
    const found = existing.get(key);
    if (found) {
      duplicates++;
      if (!found.anki) markAnki.push(found);
      continue;
    }
    toAdd.push(entry);
    const ck = entry.lang + '|' + entry.catId;
    counts[ck] = (counts[ck] || 0) + 1;
  }
  return { toAdd, markAnki, duplicates, counts };
}
function applyImport(data, plan) {
  for (const item of plan.markAnki) item.anki = true;
  for (const entry of plan.toAdd) {
    const cat = data.languages[entry.lang].categories.find(c => c.id === entry.catId);
    if (cat) (cat.items = cat.items || []).push(entry.item);
  }
  return plan.toAdd.length;
}

/* ================= exportar pro Anki (.txt importável) =================
   Arquivo manual: quem importa no Anki é a pessoa. Nada aqui cria cards
   automaticamente, e a UI principal não deve prometer isso. */
const EXPORT_DECKS = {
  en: {
    'palavras-soltas': 'ENGLISH::Palavras soltas',
    'collocations': 'ENGLISH::1. Collocation',
    'chunks': 'ENGLISH::4. Chunks of Languages',
    'phrasal-verbs': 'ENGLISH::3. Phansal Verbs',
    'idioms': 'ENGLISH::2. Idions'
  },
  ja: {
    'hiragana': 'JAPONESE::Hiragana',
    'katakana': 'JAPONESE::Katakana',
    'kanji': 'JAPONESE::Kanji',
    'expressoes': 'JAPONESE::Expressões'
  }
};
const htmlEsc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const tsvField = s => String(s ?? '').replace(/[\t\r\n]+/g, ' ').trim();
function buildAnkiTsv(data) {
  const rows = [];
  for (const lang of ['en', 'ja']) {
    for (const cat of data.languages[lang].categories) {
      const deck = EXPORT_DECKS[lang][cat.id];
      if (!deck) continue;
      for (const item of cat.items || []) {
        if (!item.term) continue;
        const backParts = [item.meaning, item.definition,
          item.sentence ? '“' + item.sentence + '”' : '',
          item.sentenceTranslation || item.sentenceMeaning].filter(Boolean);
        const front = item.reading && item.reading !== item.term
          ? item.term + ' (' + item.reading + ')' : item.term;
        rows.push([tsvField(htmlEsc(front)),
                   tsvField(backParts.map(htmlEsc).join('<br>')),
                   deck,
                   'my-lexico::' + cat.id].join('\t'));
      }
    }
  }
  const header = ['#separator:tab', '#html:true', '#notetype:Basic',
                  '#deck column:3', '#tags column:4'].join('\n');
  return { text: header + '\n' + rows.join('\n') + (rows.length ? '\n' : ''), count: rows.length };
}


/* ================= ponte para o estado plano do Conceito =================
   mapDeck/itemFromFields/planImport/applyImport/buildAnkiTsv continuam
   falando o formato de dados v9.3.1 (palavras-soltas/phrasal-verbs).
   As funções *Conceito abaixo traduzem para as categorias e campos do
   estado local do Conceito (palavras/phrasal, pron/example/examplePt). */
const CATEGORY_TO_DATA = {
  texto: 'texto-com-audio', palavras: 'palavras-soltas',
  collocations: 'collocations', chunks: 'chunks', phrasal: 'phrasal-verbs',
  idioms: 'idioms', hiragana: 'hiragana', katakana: 'katakana',
  kanji: 'kanji', expressoes: 'expressoes',
};
const CATEGORY_FROM_DATA = Object.fromEntries(
  Object.entries(CATEGORY_TO_DATA).map(([a, b]) => [b, a]));
const fromDataCategory = catId => CATEGORY_FROM_DATA[catId] || catId;
const toDataCategory = cat => CATEGORY_TO_DATA[cat] || cat;
const AUTO_CREATE_CARDS = false;

function mapDeckConceito(deckName, term) {
  const mapped = mapDeck(deckName, term);
  return { lang: mapped.lang, catId: fromDataCategory(mapped.catId),
           dataCatId: mapped.catId };
}
/* item no formato v9.3.1 -> item do estado do Conceito */
function conceitoItemFromDataItem(lang, catId, item, now = Date.now()) {
  const collocations = Array.isArray(item.collocations) ? item.collocations : [];
  const chunks = Array.isArray(item.chunks) ? item.chunks : [];
  const out = {
    lang, cat: fromDataCategory(catId),
    term: String(item.term || ''), base: String(item.headword || item.base || ''),
    meaning: String(item.meaning || ''),
    pron: String(item.pronunciation || (lang === 'ja' ? item.reading || '' : '')),
    definition: String(item.definition || ''),
    example: String(item.sentence || ''),
    examplePt: String(item.sentenceTranslation || item.sentenceMeaning || ''),
    related: [...collocations, ...chunks].join('\n'),
    collocations: [...collocations], chunks: [...chunks],
    learned: !!item.learned, favorite: !!item.favorite, anki: true,
    tags: Array.isArray(item.tags) ? [...item.tags] : [],
    created: now, updated: now, reviews: 0, lastReviewed: null,
  };
  for (const field of ['reading', 'type', 'fromAnki', 'ankiTags', 'headword'])
    if (item[field] != null && item[field] !== '') out[field] = item[field];
  return out;
}
/* prévia da importação sobre o estado plano do Conceito: o que entra,
   o que já existe (só marca anki), duplicados dentro do arquivo */
function planImportConceito(state, parsed, now = Date.now()) {
  const existing = new Map();
  for (const item of state?.items || [])
    existing.set(item.lang + '|' + fold(item.term), item);
  const seenInFile = new Set();
  const toAdd = [], markAnki = [];
  let duplicates = 0;
  const counts = {};
  for (const entry of parsed.items) {
    const key = entry.lang + '|' + fold(entry.item.term);
    if (seenInFile.has(key)) { duplicates++; continue; }
    seenInFile.add(key);
    const found = existing.get(key);
    if (found) {
      duplicates++;
      if (!found.anki) markAnki.push(found);
      continue;
    }
    const conceitoCatId = entry.conceitoCatId || fromDataCategory(entry.catId);
    toAdd.push({ lang: entry.lang, catId: conceitoCatId,
      dataCatId: entry.catId, deck: entry.deck || '',
      item: conceitoItemFromDataItem(entry.lang, entry.catId, entry.item, now) });
    const ck = entry.lang + '|' + conceitoCatId;
    counts[ck] = (counts[ck] || 0) + 1;
  }
  return { toAdd, markAnki, duplicates, counts };
}
function applyImportConceito(state, plan, makeId) {
  for (const item of plan.markAnki) item.anki = true;
  state.items = Array.isArray(state.items) ? state.items : [];
  for (const entry of plan.toAdd) {
    const item = { ...entry.item };
    if (!item.id && typeof makeId === 'function') item.id = makeId();
    state.items.push(item);
  }
  return plan.toAdd.length;
}
/* TSV manual a partir do estado do Conceito. É um arquivo para a pessoa
   importar no Anki quando quiser; o app não cria card nenhum sozinho. */
function buildAnkiTsvFromConceito(state) {
  const rows = [];
  for (const item of state?.items || []) {
    const lang = item.lang === 'ja' ? 'ja' : 'en';
    const deck = EXPORT_DECKS[lang][toDataCategory(item.cat)];
    if (!deck || !item.term) continue;
    const backParts = [item.meaning, item.definition,
      item.example ? '“' + item.example + '”' : '', item.examplePt].filter(Boolean);
    const reading = item.reading || (lang === 'ja' ? item.pron : '');
    const front = reading && reading !== item.term
      ? item.term + ' (' + reading + ')' : item.term;
    rows.push([tsvField(htmlEsc(front)),
               tsvField(backParts.map(htmlEsc).join('<br>')),
               deck,
               'my-lexico-conceito::' + item.cat].join('\t'));
  }
  const header = ['#separator:tab', '#html:true', '#notetype:Basic',
                  '#deck column:3', '#tags column:4'].join('\n');
  return { text: header + '\n' + rows.join('\n') + (rows.length ? '\n' : ''),
           count: rows.length, autoCreateCards: AUTO_CREATE_CARDS };
}

return { readZip, zstdDecompress, parseSqlite, cleanField, mapDeck,
         classifyJapanese, headwordOf, itemFromFields, parseApkg,
         planImport, applyImport, buildAnkiTsv,
         CATEGORY_TO_DATA, CATEGORY_FROM_DATA, fromDataCategory,
         toDataCategory, AUTO_CREATE_CARDS, autoCreateCards: AUTO_CREATE_CARDS,
         mapDeckConceito, conceitoItemFromDataItem, planImportConceito,
         applyImportConceito, buildAnkiTsvFromConceito };
});
