"use strict";
const pad = (n) => String(n).padStart(2, "0");
const bitmap = {
  0: "0e11131519110e",
  1: "040c040404040e",
  2: "0e11010204081f",
  3: "1e01010e01011e",
  4: "02060a121f0202",
  5: "1f10101e01011e",
  6: "0e10101e11110e",
  7: "1f010204080808",
  8: "0e11110e11110e",
  9: "0e11110f01010e",
  A: "0e11111f111111",
  B: "1e11111e11111e",
  C: "0f10101010100f",
  D: "1e11111111111e",
  E: "1f10101e10101f",
  F: "1f10101e101010",
  G: "0f10101311110f",
  H: "1111111f111111",
  I: "0e04040404040e",
  J: "0702020212120c",
  K: "11121418141211",
  L: "1010101010101f",
  M: "111b1515111111",
  N: "11191513111111",
  O: "0e11111111110e",
  P: "1e11111e101010",
  Q: "0e11111115120d",
  R: "1e11111e141211",
  S: "0f10100e01011e",
  T: "1f040404040404",
  U: "1111111111110e",
  V: "11111111110a04",
  W: "1111111515150a",
  X: "11110a040a1111",
  Y: "11110a04040404",
  Z: "1f01020408101f",
  "+": "0004041f040400",
  "-": "0000001f000000",
  "/": "01010204081010",
};
function glyph(ctx, str, x, y, sx, sy, spacing, weight = 0) {
  for (const char of str) {
    const rows = bitmap[char];
    if (rows)
      for (let i = 0; i < 7; i++) {
        const bits = parseInt(rows.slice(i * 2, i * 2 + 2), 16);
        for (let j = 0; j < 5; j++)
          if (bits & (16 >> j)) {
            const top = Math.round(i * sy);
            ctx.fillRect(
              x + j * sx,
              y + top,
              sx + weight,
              Math.round((i + 1) * sy) - top,
            );
          }
      }
    x += spacing;
  }
}
function numeral(n, style, color, glyphs) {
  const c = surface(n === 10 ? 18 : 26, 40),
    g = c.getContext("2d");
  g.fillStyle = color;
  if (style === "Custom" && glyphs) {
    g.drawImage(glyphs[n], 0, 0);
    g.globalCompositeOperation = "source-in";
    g.fillRect(0, 0, c.width, c.height);
  } else if (n === 10) {
    for (const y of [10, 25]) g.fillRect(6, y, 6, 6);
  } else if (style === "Pixel") {
    glyph(g, String(n), 2, 2, 4, 5, 0, 1);
  } else {
    const bold = style === "Block",
      w = bold ? 6 : 3;
    const segments = [
      [4, 2, 18, w],
      [22 - w, 3, w, 17],
      [22 - w, 20, w, 17],
      [4, 38 - w, 18, w],
      [4, 20, w, 17],
      [4, 3, w, 17],
      [4, 20 - w / 2, 18, w],
    ];
    const patterns = [
      "abcdef",
      "bc",
      "abdeg",
      "abcdg",
      "bcfg",
      "acdfg",
      "acdefg",
      "abc",
      "abcdefg",
      "abcdfg",
    ];
    for (const letter of patterns[n]) {
      let [x, y, a, b] = segments[letter.charCodeAt(0) - 97];
      if (!bold) {
        if (a > b) {
          a -= 4;
          x += 2;
        } else {
          b -= 2;
          y += 1;
        }
      }
      g.fillRect(x, Math.round(y), a, b);
    }
    if (bold && n === 1) {
      g.fillRect(8, 2, 14, w);
      g.fillRect(4, 32, 18, w);
    }
  }
  return c;
}
function widgets(s) {
  const u = {};
  for (let n = 0; n < 10; n++)
    u["digit" + n] = numeral(n, s.font, s.ink, s.glyphs);
  u.colon = numeral(10, s.font, s.ink, s.glyphs);
  u.blank = s.blink ? surface(18, 40) : u.colon;
  function small(str) {
    const c = surface(8 * str.length, 13),
      g = c.getContext("2d");
    if (s.date) {
      g.fillStyle = s.ink;
      glyph(g, str, 1, 1, 1, 1.55, 8, 1);
    }
    return c;
  }
  for (let i = 1; i <= 12; i++) u["month" + i] = small(pad(i) + "/");
  for (let i = 0; i < 10; i++) u["day" + i] = small(String(i));
  ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"].forEach(
    (d, i) => (u["week" + i] = small(d)),
  );
  for (let k = 0; k <= 4; k++) {
    const c = surface(45, 27),
      g = c.getContext("2d");
    if (s.battery)
      for (let i = 0; i < 4; i++) {
        g.fillStyle = i < k ? s.ink : "#38383e";
        g.fillRect(5 + i * 10, 9 - i * 3, 6, 3 + i * 3);
      }
    g.fillStyle = s.ink;
    glyph(
      g,
      s.label,
      Math.floor((45 - s.label.length * 7 + 1) / 2),
      s.battery ? 15 : 2,
      1,
      1.43,
      7,
      1,
    );
    u["power" + k] = c;
  }
  return u;
}
function drawDial(canvas, frame, u, i, time, level) {
  const g = canvas.getContext("2d");
  g.fillStyle = "#000";
  g.fillRect(0, 0, 172, 320);
  g.drawImage(frame, 0, 0);
  const digits = pad(time.getHours()) + pad(time.getMinutes());
  [25, 51, 95, 121].forEach((x, k) =>
    g.drawImage(u["digit" + digits[k]], x, 210),
  );
  g.drawImage(i % 2 ? u.blank : u.colon, 77, 210);
  g.drawImage(u["month" + (time.getMonth() + 1)], 50, 253);
  g.drawImage(u["day" + pad(time.getDate())[0]], 74, 253);
  g.drawImage(u["day" + pad(time.getDate())[1]], 82, 253);
  g.drawImage(u["week" + time.getDay()], 98, 253);
  g.drawImage(u["power" + Math.ceil(level / 25)], 64, 271);
}
function artwork(source, s, fast = false) {
  const c = surface(),
    g = c.getContext("2d", { willReadFrequently: true });
  const scale =
    (Math.max(172 / source.width, 205 / source.height) * s.scale) / 100;
  let w = Math.round(source.width * scale),
    h = Math.round(source.height * scale);
  g.fillStyle = "#000";
  g.fillRect(0, 0, 172, 205);
  g.imageSmoothingEnabled = source.width > 344 || source.height > 410;
  g.drawImage(
    source,
    Math.round((172 - w) / 2 + s.x),
    Math.round((205 - h) / 2 + s.y),
    w,
    h,
  );
  return fast ? c : Native.preview(c);
}
