/* gif.js — self-contained pure-JS animated GIF89a encoder (LZW + 256-color table).
   Uses a 6x6x6 RGB cube plus 40 warm paper/ink tones for crisp sketchbook frames. */
(function (global) {
  'use strict';

  function buildPalette() {
    const palette = new Uint8Array(256 * 3);
    let idx = 0;
    for (let r = 0; r < 6; r++) {
      for (let g = 0; g < 6; g++) {
        for (let b = 0; b < 6; b++) {
          palette[idx++] = Math.round((r * 255) / 5);
          palette[idx++] = Math.round((g * 255) / 5);
          palette[idx++] = Math.round((b * 255) / 5);
        }
      }
    }
    for (let i = 0; i < 40; i++) {
      const v = Math.round((i * 255) / 39);
      palette[idx++] = v;
      palette[idx++] = Math.max(0, v - 2);
      palette[idx++] = Math.max(0, v - 6);
    }
    return palette;
  }

  function quantizeFrame(rgba) {
    const count = rgba.length / 4;
    const indices = new Uint8Array(count);
    for (let i = 0; i < count; i++) {
      const p = i * 4;
      const r = rgba[p], g = rgba[p + 1], b = rgba[p + 2];
      const maxC = r > g ? (r > b ? r : b) : (g > b ? g : b);
      const minC = r < g ? (r < b ? r : b) : (g < b ? g : b);
      if (maxC - minC < 18) {
        const gray = Math.round(((0.3 * r + 0.59 * g + 0.11 * b) * 39) / 255);
        indices[i] = 216 + (gray < 0 ? 0 : gray > 39 ? 39 : gray);
      } else {
        const ri = Math.round((r * 5) / 255);
        const gi = Math.round((g * 5) / 255);
        const bi = Math.round((b * 5) / 255);
        indices[i] = ri * 36 + gi * 6 + bi;
      }
    }
    return indices;
  }

  function lzwEncode(indices) {
    const minCodeSize = 8;
    const clearCode = 1 << minCodeSize;
    const eoiCode = clearCode + 1;
    const out = [minCodeSize];
    const subBlock = [];
    let bitBuffer = 0;
    let bitCount = 0;

    function flushSubBlock() {
      if (subBlock.length === 0) return;
      out.push(subBlock.length);
      for (let i = 0; i < subBlock.length; i++) out.push(subBlock[i]);
      subBlock.length = 0;
    }

    function emitCode(code, codeSize) {
      bitBuffer |= code << bitCount;
      bitCount += codeSize;
      while (bitCount >= 8) {
        subBlock.push(bitBuffer & 0xff);
        if (subBlock.length === 255) flushSubBlock();
        bitBuffer >>= 8;
        bitCount -= 8;
      }
    }

    let codeSize = minCodeSize + 1;
    let nextCode = eoiCode + 1;
    const table = new Map();

    emitCode(clearCode, codeSize);

    let prefix = indices[0];
    for (let i = 1; i < indices.length; i++) {
      const k = indices[i];
      const key = (prefix << 8) | k;
      const found = table.get(key);
      if (found !== undefined) {
        prefix = found;
      } else {
        emitCode(prefix, codeSize);
        if (nextCode < 4096) {
          table.set(key, nextCode++);
          if (nextCode > (1 << codeSize) && codeSize < 12) codeSize++;
        } else {
          emitCode(clearCode, codeSize);
          table.clear();
          codeSize = minCodeSize + 1;
          nextCode = eoiCode + 1;
        }
        prefix = k;
      }
    }

    emitCode(prefix, codeSize);
    emitCode(eoiCode, codeSize);
    if (bitCount > 0) subBlock.push(bitBuffer & 0xff);
    flushSubBlock();
    out.push(0);
    return out;
  }

  function encode(frames, delayCs) {
    if (!frames || frames.length === 0) throw new Error('No frames to encode');
    const delay = delayCs == null ? 10 : delayCs;
    const width = frames[0].width;
    const height = frames[0].height;
    const palette = buildPalette();
    const bytes = [];

    function pushStr(s) {
      for (let i = 0; i < s.length; i++) bytes.push(s.charCodeAt(i));
    }
    function pushU16(v) {
      bytes.push(v & 0xff, (v >> 8) & 0xff);
    }

    pushStr('GIF89a');
    pushU16(width);
    pushU16(height);
    bytes.push(0xf7, 0x00, 0x00);
    for (let i = 0; i < palette.length; i++) bytes.push(palette[i]);

    // NETSCAPE2.0 infinite loop extension
    bytes.push(0x21, 0xff, 0x0b);
    pushStr('NETSCAPE2.0');
    bytes.push(0x03, 0x01, 0x00, 0x00, 0x00);

    for (let f = 0; f < frames.length; f++) {
      bytes.push(0x21, 0xf9, 0x04, 0x04);
      pushU16(delay);
      bytes.push(0x00, 0x00);

      bytes.push(0x2c);
      pushU16(0);
      pushU16(0);
      pushU16(width);
      pushU16(height);
      bytes.push(0x00);

      const lzw = lzwEncode(quantizeFrame(frames[f].data));
      for (let i = 0; i < lzw.length; i++) bytes.push(lzw[i]);
    }

    bytes.push(0x3b);
    return new Blob([new Uint8Array(bytes)], { type: 'image/gif' });
  }

  global.DoodlyGIF = { encode: encode };
})(window);
