/**
 * Compact, standard QR code encoder (ISO/IEC 18004, byte mode, ECC level M, versions 1–10).
 * Produces a scannable boolean matrix with a 4-module quiet zone and zero dependencies.
 */

const VERSION_M = [
  // [version, totalCodewords, ecPerBlock, g1Blocks, g1Data, g2Blocks, g2Data, alignmentCenters]
  null,
  [1, 26, 10, 1, 16, 0, 0, []],
  [2, 44, 16, 1, 28, 0, 0, [6, 18]],
  [3, 70, 26, 1, 44, 0, 0, [6, 22]],
  [4, 100, 18, 2, 32, 0, 0, [6, 26]],
  [5, 134, 24, 2, 43, 0, 0, [6, 30]],
  [6, 172, 16, 4, 27, 0, 0, [6, 34]],
  [7, 196, 18, 4, 31, 0, 0, [6, 22, 38]],
  [8, 242, 22, 2, 38, 2, 39, [6, 24, 42]],
  [9, 292, 22, 3, 36, 2, 37, [6, 26, 46]],
  [10, 346, 26, 4, 43, 1, 44, [6, 28, 50]],
] as const;

const FORMAT_M = [
  0x5412, 0x5125, 0x5e7c, 0x5b4b, 0x45f9, 0x40ce, 0x4f97, 0x4aa0,
];

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255]!;
})();

const gfMul = (a: number, b: number) => (a === 0 || b === 0 ? 0 : GF_EXP[GF_LOG[a]! + GF_LOG[b]!]!);

function rsGenerator(degree: number): number[] {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array<number>(poly.length + 1).fill(0);
    const root = GF_EXP[i]!;
    for (let j = 0; j < poly.length; j++) {
      next[j]! ^= poly[j]!;
      next[j + 1]! ^= gfMul(poly[j]!, root);
    }
    poly = next;
  }
  return poly;
}

function rsRemainder(data: number[], ecLen: number): number[] {
  const gen = rsGenerator(ecLen);
  const rem = new Array<number>(ecLen).fill(0);
  for (const byte of data) {
    const factor = byte ^ rem[0]!;
    rem.shift();
    rem.push(0);
    for (let i = 0; i < ecLen; i++) rem[i]! ^= gfMul(gen[i + 1]!, factor);
  }
  return rem;
}

function pickVersion(byteLen: number): number {
  for (let v = 1; v <= 10; v++) {
    const row = VERSION_M[v]!;
    const cap = row[4]! * row[3]! + row[6]! * row[5]!;
    const headerBytes = v < 10 ? 2 : 3;
    if (byteLen + headerBytes <= cap) return v;
  }
  return 10;
}

export function qrMatrix(text: string): boolean[][] {
  const bytes = Array.from(new TextEncoder().encode(text.slice(0, 200)));
  const version = pickVersion(bytes.length);
  const [, , ecPerBlock, g1Blocks, g1Data, g2Blocks, g2Data, align] = VERSION_M[version]!;
  const dataCap = g1Blocks * g1Data + g2Blocks * g2Data;
  const size = version * 4 + 17;

  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
  };
  pushBits(0b0100, 4);
  pushBits(bytes.length, version < 10 ? 8 : 16);
  for (const b of bytes) pushBits(b, 8);
  for (let i = 0; i < 4 && bits.length < dataCap * 8; i++) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);
  const data: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    let byte = 0;
    for (let j = 0; j < 8; j++) byte = (byte << 1) | bits[i + j]!;
    data.push(byte);
  }
  for (let pad = 0xec; data.length < dataCap; pad ^= 0xec ^ 0x11) data.push(pad);

  const blocks: number[][] = [];
  const ecBlocks: number[][] = [];
  let offset = 0;
  for (let i = 0; i < g1Blocks + g2Blocks; i++) {
    const len = i < g1Blocks ? g1Data : g2Data;
    const slice = data.slice(offset, offset + len);
    offset += len;
    blocks.push(slice);
    ecBlocks.push(rsRemainder(slice, ecPerBlock));
  }

  const codewords: number[] = [];
  const maxDataLen = Math.max(g1Data, g2Data);
  for (let i = 0; i < maxDataLen; i++) for (const blk of blocks) if (i < blk.length) codewords.push(blk[i]!);
  for (let i = 0; i < ecPerBlock; i++) for (const ec of ecBlocks) codewords.push(ec[i]!);

  const modules: boolean[][] = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
  const reserved: boolean[][] = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
  const setFn = (r: number, c: number, dark: boolean) => {
    if (r >= 0 && r < size && c >= 0 && c < size) {
      modules[r]![c] = dark;
      reserved[r]![c] = true;
    }
  };

  const drawFinder = (row: number, col: number) => {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const dark = r >= 0 && r <= 6 && c >= 0 && c <= 6 && (r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4));
        setFn(row + r, col + c, dark);
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  for (let i = 8; i < size - 8; i++) {
    setFn(6, i, i % 2 === 0);
    setFn(i, 6, i % 2 === 0);
  }

  for (const r of align) {
    for (const c of align) {
      if ((r === 6 && c === 6) || (r === 6 && c === size - 7) || (r === size - 7 && c === 6)) continue;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          setFn(r + dr, c + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1);
        }
      }
    }
  }

  setFn(size - 8, 8, true);
  for (let i = 0; i < 8; i++) {
    if (!reserved[8]![i]) setFn(8, i, false);
    if (!reserved[i]![8]) setFn(i, 8, false);
  }

  let bitIdx = 0;
  let upward = true;
  for (let col = size - 1; col >= 1; col -= 2) {
    if (col === 6) col--;
    for (let i = 0; i < size; i++) {
      const row = upward ? size - 1 - i : i;
      for (let dx = 0; dx < 2; dx++) {
        const c = col - dx;
        if (reserved[row]![c]) continue;
        const byte = codewords[bitIdx >>> 3] ?? 0;
        const bit = ((byte >>> (7 - (bitIdx & 7))) & 1) === 1;
        bitIdx++;
        const masked = ((row + c) & 1) === 0 ? !bit : bit;
        modules[row]![c] = masked;
      }
    }
    upward = !upward;
  }

  const fmt = FORMAT_M[0]!;
  const fmtBit = (i: number) => ((fmt >>> i) & 1) === 1;
  for (let i = 0; i <= 5; i++) modules[8]![i] = fmtBit(14 - i);
  modules[8]![7] = fmtBit(8);
  modules[8]![8] = fmtBit(7);
  modules[7]![8] = fmtBit(6);
  for (let i = 0; i <= 5; i++) modules[5 - i]![8] = fmtBit(5 - i);
  for (let i = 0; i <= 7; i++) modules[8]![size - 1 - i] = fmtBit(i);
  for (let i = 0; i <= 6; i++) modules[size - 1 - i]![8] = fmtBit(14 - i);

  const quiet = 4;
  const out: boolean[][] = Array.from({ length: size + quiet * 2 }, () => Array<boolean>(size + quiet * 2).fill(false));
  for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) out[r + quiet]![c + quiet] = modules[r]![c]!;
  return out;
}
