/**
 * XShareCard - Zero-dependency QR Code Encoder (ISO/IEC 18004).
 * Supports Versions 1-10, Byte Mode, Error Correction Level M (15%).
 * Fully offline: never sends tweet URLs to any third-party QR API.
 */
(function (root) {
  'use strict';

  // GF(256) log / exp tables with primitive polynomial x^8 + x^4 + x^3 + x^2 + 1 (0x11D)
  const GF_EXP = new Uint8Array(512);
  const GF_LOG = new Uint8Array(256);
  (function initGF() {
    let x = 1;
    for (let i = 0; i < 255; i++) {
      GF_EXP[i] = x;
      GF_LOG[x] = i;
      x <<= 1;
      if (x & 0x100) {
        x ^= 0x11D;
      }
    }
    for (let i = 255; i < 512; i++) {
      GF_EXP[i] = GF_EXP[i - 255];
    }
  })();

  function gfMul(a, b) {
    if (a === 0 || b === 0) return 0;
    return GF_EXP[GF_LOG[a] + GF_LOG[b]];
  }

  function rsGeneratorPoly(degree) {
    let poly = [1];
    for (let i = 0; i < degree; i++) {
      const next = new Array(poly.length + 1).fill(0);
      const factor = GF_EXP[i];
      for (let j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], factor);
      }
      poly = next;
    }
    return poly;
  }

  function rsComputeRemainder(data, ecCount) {
    const gen = rsGeneratorPoly(ecCount);
    const rem = new Uint8Array(ecCount);
    for (let i = 0; i < data.length; i++) {
      const factor = data[i] ^ rem[0];
      rem.copyWithin(0, 1);
      rem[ecCount - 1] = 0;
      if (factor !== 0) {
        for (let j = 0; j < ecCount; j++) {
          rem[j] ^= gfMul(gen[j + 1], factor);
        }
      }
    }
    return rem;
  }

  // Version 1..10 specifications for Error Correction Level M
  // blocks: array of [blockCount, dataCodewordsPerBlock]
  const VERSION_SPECS = [
    null,
    { version: 1, size: 21, totalData: 16, ecPerBlock: 10, blocks: [[1, 16]], align: [] },
    { version: 2, size: 25, totalData: 28, ecPerBlock: 16, blocks: [[1, 28]], align: [6, 18] },
    { version: 3, size: 29, totalData: 44, ecPerBlock: 26, blocks: [[1, 44]], align: [6, 22] },
    { version: 4, size: 33, totalData: 64, ecPerBlock: 18, blocks: [[2, 32]], align: [6, 26] },
    { version: 5, size: 37, totalData: 86, ecPerBlock: 24, blocks: [[2, 43]], align: [6, 30] },
    { version: 6, size: 41, totalData: 108, ecPerBlock: 16, blocks: [[4, 27]], align: [6, 34] },
    { version: 7, size: 45, totalData: 124, ecPerBlock: 18, blocks: [[4, 31]], align: [6, 22, 38] },
    { version: 8, size: 49, totalData: 154, ecPerBlock: 22, blocks: [[2, 38], [2, 39]], align: [6, 24, 42] },
    { version: 9, size: 53, totalData: 182, ecPerBlock: 22, blocks: [[3, 36], [2, 37]], align: [6, 26, 46] },
    { version: 10, size: 57, totalData: 216, ecPerBlock: 26, blocks: [[4, 43], [1, 44]], align: [6, 28, 50] }
  ];

  function utf8Bytes(str) {
    if (typeof TextEncoder !== 'undefined') {
      return Array.from(new TextEncoder().encode(str));
    }
    const bytes = [];
    for (let i = 0; i < str.length; i++) {
      let code = str.charCodeAt(i);
      if (code < 0x80) {
        bytes.push(code);
      } else if (code < 0x800) {
        bytes.push(0xC0 | (code >> 6), 0x80 | (code & 0x3F));
      } else {
        bytes.push(0xE0 | (code >> 12), 0x80 | ((code >> 6) & 0x3F), 0x80 | (code & 0x3F));
      }
    }
    return bytes;
  }

  function selectVersion(byteLen) {
    for (let v = 1; v <= 10; v++) {
      const spec = VERSION_SPECS[v];
      const countBits = v <= 9 ? 8 : 16;
      const capacityBytes = Math.floor((spec.totalData * 8 - 4 - countBits) / 8);
      if (byteLen <= capacityBytes) {
        return spec;
      }
    }
    return null;
  }

  function buildDataCodewords(bytes, spec) {
    const bits = [];
    const pushBits = (val, len) => {
      for (let i = len - 1; i >= 0; i--) {
        bits.push((val >>> i) & 1);
      }
    };

    // Mode indicator: Byte mode = 0100
    pushBits(0b0100, 4);
    // Character count indicator
    const countBits = spec.version <= 9 ? 8 : 16;
    pushBits(bytes.length, countBits);
    // Payload bytes
    for (let i = 0; i < bytes.length; i++) {
      pushBits(bytes[i], 8);
    }

    const totalBits = spec.totalData * 8;
    // Terminator (up to 4 zero bits)
    const termLen = Math.min(4, totalBits - bits.length);
    for (let i = 0; i < termLen; i++) bits.push(0);
    // Pad to byte boundary
    while (bits.length % 8 !== 0) bits.push(0);

    const codewords = [];
    for (let i = 0; i < bits.length; i += 8) {
      let b = 0;
      for (let j = 0; j < 8; j++) {
        b = (b << 1) | bits[i + j];
      }
      codewords.push(b);
    }

    // Pad bytes 0xEC, 0x11 alternating
    const pads = [0xEC, 0x11];
    let p = 0;
    while (codewords.length < spec.totalData) {
      codewords.push(pads[p & 1]);
      p++;
    }
    return codewords;
  }

  function interleaveBlocks(dataCodewords, spec) {
    const dataBlocks = [];
    const ecBlocks = [];
    let offset = 0;
    for (const [count, dataLen] of spec.blocks) {
      for (let b = 0; b < count; b++) {
        const chunk = dataCodewords.slice(offset, offset + dataLen);
        offset += dataLen;
        dataBlocks.push(chunk);
        ecBlocks.push(rsComputeRemainder(chunk, spec.ecPerBlock));
      }
    }

    const result = [];
    const maxDataLen = Math.max(...dataBlocks.map((b) => b.length));
    for (let i = 0; i < maxDataLen; i++) {
      for (const blk of dataBlocks) {
        if (i < blk.length) result.push(blk[i]);
      }
    }
    for (let i = 0; i < spec.ecPerBlock; i++) {
      for (const ec of ecBlocks) {
        result.push(ec[i]);
      }
    }
    return result;
  }

  function computeFormatBits(maskPattern) {
    // EC Level M format indicator is 0b00
    const data = (0b00 << 3) | (maskPattern & 0x7);
    let rem = data << 10;
    const gen = 0b10100110111; // 0x537
    for (let i = 4; i >= 0; i--) {
      if (rem & (1 << (i + 10))) {
        rem ^= gen << i;
      }
    }
    return ((data << 10) | rem) ^ 0b101010000010010; // 0x5412
  }

  function computeVersionBits(version) {
    let rem = version << 12;
    const gen = 0b1111100100101; // 0x1F25
    for (let i = 5; i >= 0; i--) {
      if (rem & (1 << (i + 12))) {
        rem ^= gen << i;
      }
    }
    return (version << 12) | rem;
  }

  function buildBaseMatrix(spec) {
    const n = spec.size;
    const modules = Array.from({ length: n }, () => new Uint8Array(n));
    const isFunction = Array.from({ length: n }, () => new Uint8Array(n));

    const setFunc = (r, c, dark) => {
      if (r < 0 || r >= n || c < 0 || c >= n) return;
      modules[r][c] = dark ? 1 : 0;
      isFunction[r][c] = 1;
    };

    // Finder patterns + separators
    const drawFinder = (top, left) => {
      for (let dr = -1; dr <= 7; dr++) {
        for (let dc = -1; dc <= 7; dc++) {
          const r = top + dr;
          const c = left + dc;
          if (r < 0 || r >= n || c < 0 || c >= n) continue;
          const inBox = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
          const dark = inBox && (
            dr === 0 || dr === 6 || dc === 0 || dc === 6 ||
            (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4)
          );
          setFunc(r, c, dark);
        }
      }
    };
    drawFinder(0, 0);
    drawFinder(0, n - 7);
    drawFinder(n - 7, 0);

    // Timing patterns
    for (let i = 8; i < n - 8; i++) {
      setFunc(6, i, i % 2 === 0);
      setFunc(i, 6, i % 2 === 0);
    }

    // Alignment patterns
    const coords = spec.align;
    for (let i = 0; i < coords.length; i++) {
      for (let j = 0; j < coords.length; j++) {
        const cr = coords[i];
        const cc = coords[j];
        // Skip overlaps with the 3 finder patterns
        if ((i === 0 && j === 0) || (i === 0 && j === coords.length - 1) || (i === coords.length - 1 && j === 0)) {
          continue;
        }
        for (let dr = -2; dr <= 2; dr++) {
          for (let dc = -2; dc <= 2; dc++) {
            const dist = Math.max(Math.abs(dr), Math.abs(dc));
            setFunc(cr + dr, cc + dc, dist !== 1);
          }
        }
      }
    }

    // Reserve format information strips + dark module
    for (let i = 0; i <= 8; i++) {
      if (i !== 6) {
        setFunc(8, i, false);
        setFunc(i, 8, false);
      }
    }
    for (let i = 0; i < 8; i++) {
      setFunc(8, n - 1 - i, false);
    }
    for (let i = 0; i < 7; i++) {
      setFunc(n - 1 - i, 8, false);
    }
    // Dark module
    setFunc(n - 8, 8, true);

    // Version information (versions >= 7)
    if (spec.version >= 7) {
      const vBits = computeVersionBits(spec.version);
      for (let i = 0; i < 18; i++) {
        const bit = ((vBits >>> i) & 1) === 1;
        const a = Math.floor(i / 3);
        const b = n - 11 + (i % 3);
        setFunc(a, b, bit);
        setFunc(b, a, bit);
      }
    }

    return { modules, isFunction };
  }

  function placeCodewords(modules, isFunction, codewords) {
    const n = modules.length;
    const totalBits = codewords.length * 8;
    let bitIdx = 0;
    let upward = true;

    for (let right = n - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5; // Skip vertical timing column
      for (let step = 0; step < n; step++) {
        const r = upward ? n - 1 - step : step;
        for (let j = 0; j < 2; j++) {
          const c = right - j;
          if (!isFunction[r][c]) {
            let bit = 0;
            if (bitIdx < totalBits) {
              bit = (codewords[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1;
              bitIdx++;
            }
            modules[r][c] = bit;
          }
        }
      }
      upward = !upward;
    }
  }

  function maskCondition(mask, r, c) {
    switch (mask) {
      case 0: return (r + c) % 2 === 0;
      case 1: return r % 2 === 0;
      case 2: return c % 3 === 0;
      case 3: return (r + c) % 3 === 0;
      case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
      case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
      case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
      case 7: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
      default: return false;
    }
  }

  function writeFormatBits(modules, mask) {
    const n = modules.length;
    const bits = computeFormatBits(mask);

    // Top-left around finder
    const tlCoords = [
      [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
      [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]
    ];
    for (let i = 0; i < 15; i++) {
      const bit = (bits >>> (14 - i)) & 1;
      const [r, c] = tlCoords[i];
      modules[r][c] = bit;
    }

    // Bottom-left and top-right
    for (let i = 0; i < 7; i++) {
      modules[n - 1 - i][8] = (bits >>> (14 - i)) & 1;
    }
    for (let i = 7; i < 15; i++) {
      modules[8][n - 15 + i] = (bits >>> (14 - i)) & 1;
    }
  }

  function evaluatePenalty(modules) {
    const n = modules.length;
    let penalty = 0;

    // Rule 1: 5+ consecutive same-color modules in row or column
    for (let r = 0; r < n; r++) {
      let runColor = modules[r][0];
      let runLen = 1;
      for (let c = 1; c < n; c++) {
        if (modules[r][c] === runColor) {
          runLen++;
        } else {
          if (runLen >= 5) penalty += 3 + (runLen - 5);
          runColor = modules[r][c];
          runLen = 1;
        }
      }
      if (runLen >= 5) penalty += 3 + (runLen - 5);
    }
    for (let c = 0; c < n; c++) {
      let runColor = modules[0][c];
      let runLen = 1;
      for (let r = 1; r < n; r++) {
        if (modules[r][c] === runColor) {
          runLen++;
        } else {
          if (runLen >= 5) penalty += 3 + (runLen - 5);
          runColor = modules[r][c];
          runLen = 1;
        }
      }
      if (runLen >= 5) penalty += 3 + (runLen - 5);
    }

    // Rule 2: 2x2 blocks of same color
    for (let r = 0; r < n - 1; r++) {
      for (let c = 0; c < n - 1; c++) {
        const v = modules[r][c];
        if (v === modules[r][c + 1] && v === modules[r + 1][c] && v === modules[r + 1][c + 1]) {
          penalty += 3;
        }
      }
    }

    // Rule 3: finder-like patterns in rows/cols
    const checkPattern = (arr) => {
      let count = 0;
      for (let i = 0; i <= arr.length - 11; i++) {
        const p1 = arr[i] === 1 && arr[i + 1] === 0 && arr[i + 2] === 1 && arr[i + 3] === 1 && arr[i + 4] === 1 &&
                   arr[i + 5] === 0 && arr[i + 6] === 1 && arr[i + 7] === 0 && arr[i + 8] === 0 && arr[i + 9] === 0 && arr[i + 10] === 0;
        const p2 = arr[i] === 0 && arr[i + 1] === 0 && arr[i + 2] === 0 && arr[i + 3] === 0 && arr[i + 4] === 1 &&
                   arr[i + 5] === 0 && arr[i + 6] === 1 && arr[i + 7] === 1 && arr[i + 8] === 1 && arr[i + 9] === 0 && arr[i + 10] === 1;
        if (p1 || p2) count++;
      }
      return count * 40;
    };
    for (let r = 0; r < n; r++) {
      penalty += checkPattern(modules[r]);
    }
    const colBuf = new Uint8Array(n);
    for (let c = 0; c < n; c++) {
      for (let r = 0; r < n; r++) colBuf[r] = modules[r][c];
      penalty += checkPattern(colBuf);
    }

    // Rule 4: dark module balance
    let darkCount = 0;
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) darkCount += modules[r][c];
    }
    const pct = (darkCount * 100) / (n * n);
    const k = Math.floor(Math.abs(pct - 50) / 5);
    penalty += k * 10;

    return penalty;
  }

  /**
   * Encodes a UTF-8 string into a QR matrix.
   * Returns { size, version, modules } where modules[r][c] is 0 or 1, or null if too long.
   */
  function encode(text) {
    const input = String(text || '');
    if (!input) return null;
    const bytes = utf8Bytes(input);
    const spec = selectVersion(bytes.length);
    if (!spec) return null;

    const dataCodewords = buildDataCodewords(bytes, spec);
    const finalCodewords = interleaveBlocks(dataCodewords, spec);
    const { modules: baseModules, isFunction } = buildBaseMatrix(spec);
    placeCodewords(baseModules, isFunction, finalCodewords);

    let bestMask = 0;
    let bestPenalty = Infinity;
    let bestModules = null;

    for (let mask = 0; mask < 8; mask++) {
      const candidate = baseModules.map((row) => new Uint8Array(row));
      for (let r = 0; r < spec.size; r++) {
        for (let c = 0; c < spec.size; c++) {
          if (!isFunction[r][c] && maskCondition(mask, r, c)) {
            candidate[r][c] ^= 1;
          }
        }
      }
      writeFormatBits(candidate, mask);
      const pen = evaluatePenalty(candidate);
      if (pen < bestPenalty) {
        bestPenalty = pen;
        bestMask = mask;
        bestModules = candidate;
      }
    }

    return {
      version: spec.version,
      size: spec.size,
      mask: bestMask,
      modules: bestModules
    };
  }

  const api = { encode };
  root.XShareCardQR = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
