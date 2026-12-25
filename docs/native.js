"use strict";
// CRC-16/XMODEM is the non-cryptographic CDAB section checksum.
const Native = (() => {
  const spec = globalThis.N69Layout;
  const url =
    "https://raw.githubusercontent.com/bernardmotoni/n69face-editor/1720913737c6fe488df0bed163c85ed69ef1cf6c/bases/dial65_seventy-six.bin";
  const crc = (bytes) => {
    let value = 0;
    for (const b of bytes) {
      value ^= b << 8;
      for (let n = 0; n < 8; n++)
        value = ((value << 1) ^ (value & 0x8000 ? 0x1021 : 0)) & 65535;
    }
    return value;
  };
  async function hash(bytes) {
    return Array.from(
      new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
      (b) => b.toString(16).padStart(2, "0"),
    ).join("");
  }
  async function neutral(input) {
    if (input.length !== spec.bytes || (await hash(input)) !== spec.neutral)
      throw Error(
        "Incompatible base. Choose the unmodified dial65_seventy-six.bin.",
      );
    return input;
  }
  async function download() {
    const res = await fetch(url, {
      credentials: "omit",
      referrerPolicy: "no-referrer",
      signal: AbortSignal.timeout(16000),
    });
    if (!res.ok)
      throw Error("Base download failed. Choose a local copy instead.");
    return neutral(new Uint8Array(await res.arrayBuffer()));
  }
  // Preserve exact small palettes. For photos, median-cut a weighted histogram.
  function indexed(bytes, limit) {
    const frequencies = new Map(),
      colors = new Uint32Array(bytes.length / 4);
    for (let i = 0; i < colors.length; i++) {
      const p = i * 4;
      if (bytes[p + 3] < 128) continue;
      const c = 1 + ((bytes[p] << 16) | (bytes[p + 1] << 8) | bytes[p + 2]);
      colors[i] = c;
      frequencies.set(c, (frequencies.get(c) || 0) + 1);
    }
    const split = frequencies.size >= limit;
    const labels = new Map(),
      palette = new Uint8Array(limit * 4);
    function cluster(keys, n, first) {
      if (!keys.length) return;
      if (n === 1 || keys.length === 1) {
        let r = 0,
          g = 0,
          b = 0,
          w = 0;
        for (const c of keys) {
          const count = frequencies.get(c),
            v = c - 1;
          r += (v >> 16) * count;
          g += ((v >> 8) & 255) * count;
          b += (v & 255) * count;
          w += count;
          labels.set(c, first);
        }
        palette.set(
          [Math.round(b / w), Math.round(g / w), Math.round(r / w), 255],
          4 * first,
        );
        return;
      }
      let axis = 0,
        span = -1;
      for (let bit of [16, 8, 0]) {
        let lo = 255,
          hi = 0;
        for (const c of keys) {
          let v = ((c - 1) >> bit) & 255;
          lo = Math.min(lo, v);
          hi = Math.max(hi, v);
        }
        if (hi - lo > span) {
          span = hi - lo;
          axis = bit;
        }
      }
      keys.sort(
        (a, b) => (((a - 1) >> axis) & 255) - (((b - 1) >> axis) & 255),
      );
      let part = Math.floor(n / 2),
        j = 0,
        weight = (keys.reduce((s, k) => s + frequencies.get(k), 0) * part) / n;
      while (weight > 0 && j < keys.length - 1)
        weight -= frequencies.get(keys[j++]);
      j = Math.max(part, Math.min(j, keys.length - (n - part)));
      cluster(keys.slice(0, j), part, first);
      cluster(keys.slice(j), n - part, first + part);
    }
    if (split) cluster([...frequencies.keys()], limit - 1, 1);
    else {
      let i = 1;
      for (const c of frequencies.keys()) cluster([c], 1, i++);
    }
    return {
      palette,
      indices: Uint8Array.from(colors, (c) => labels.get(c) || 0),
    };
  }
  function encode(canvas, limit) {
    const { width: w, height: h } = canvas;
    return indexed(
      canvas.getContext("2d").getImageData(0, 0, w, h).data,
      limit,
    );
  }
  function preview(canvas) {
    const { palette: p, indices } = encode(canvas, 176);
    const out = surface(canvas.width, canvas.height),
      ctx = out.getContext("2d"),
      pic = ctx.createImageData(out.width, out.height);
    for (let i = 0; i < indices.length; i++) {
      let k = indices[i] * 4;
      pic.data[4 * i] = p[k + 2];
      pic.data[4 * i + 1] = p[k + 1];
      pic.data[4 * i + 2] = p[k];
      pic.data[4 * i + 3] = p[k + 3];
    }
    ctx.putImageData(pic, 0, 0);
    return out;
  }
  async function build(base, assets) {
    const data = new Uint8Array(await neutral(base)),
      view = new DataView(data.buffer);
    for (const [offset, bytes] of spec.edits) {
      for (let j = 0; j < bytes.length; j += 2)
        data[offset + j / 2] = parseInt(bytes.slice(j, j + 2), 16);
    }
    data.fill(0, ...spec.pixels);
    data.fill(0, 256, 260);
    data.fill(0, 332, 336);
    if ((await hash(data)) !== spec.layout)
      throw Error("Layout check failed. Reload the editor.");
    for (const [name, [offset, w, h, limit]] of Object.entries(spec.slots)) {
      const canvas = assets[name];
      if (!canvas || canvas.width !== w || canvas.height !== h)
        throw Error("Invalid layer: " + name);
      const { palette, indices } = encode(canvas, limit);
      view.setUint32(offset, limit, true);
      data.set(palette, offset + 4);
      data.set(indices, offset + 4 + palette.length);
    }
    for (const slot of [256, 332]) {
      const start = view.getUint32(slot + 4, true),
        len = view.getUint32(slot + 8, true);
      view.setUint32(slot, crc(data.subarray(start, start + len)), true);
    }
    return data;
  }
  return { build, preview, neutral, download, hash, crc, url, indexed };
})();
if (typeof module !== "undefined") module.exports = Native;
