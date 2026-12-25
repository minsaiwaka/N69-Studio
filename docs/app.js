"use strict";
function surface(w = 172, h = 205) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

const $ = (id) => document.getElementById(id);
const icons = {
  bluetooth: "m6 6 12 12-6 4V2l6 4L6 18",
  swap: "M3 7h17m-5-5 5 5-5 5m6 5H4l5-5m-5 5 5 5",
  undo: "M9 5 3 11l6 6M4 11h10a6 6 0 0 1 6 6v2",
  redo: "m15 5 6 6-6 6m5-6H10a6 6 0 0 0-6 6v2",
  folder: "M3 19V6a2 2 0 0 1 2-2h5l3 3h6a2 2 0 0 1 2 2v2M3 19l3-8h16l-3 9H3Z",
  save: "M4 3h12l5 5v13H3V3ZM8 3v6h8V3M7 21v-8h10v8",
  export: "M12 16V3m-5 5 5-5 5 5M4 14v6h16v-6",
  download: "M12 3v13m-5-5 5 5 5-5M4 16v5h16v-5",
  upload: "M12 15V3m-5 5 5-5 5 5M3 14v4q0 3 3 3h12q3 0 3-3v-4",
  help: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM9 9a3 3 0 1 1 5 2q-2 1-2 3m0 3h.01",
  reset: "M4 4v6h6M4 10a8.5 8.5 0 1 1 2 8",
  display: "M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5M8 12h8",
  band: "M8 6l1-4h6l1 4m0 12-1 4H9l-1-4M9 6h6q3 0 3 3v6q0 3-3 3H9q-3 0-3-3V9q0-3 3-3Z",
  screen: "M8 3h8q2 0 2 2v14q0 2-2 2H8q-2 0-2-2V5q0-2 2-2Z",
  expand: "M3 9V3h6m6 0h6v6m0 6v6h-6M9 21H3v-6",
  minus: "M5 12h14",
  plus: "M5 12h14M12 5v14",
  close: "m6 6 12 12M18 6 6 18",
  clock: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM12 6v6l4 2",
  crop: "M6 2v16h16M2 6h16v16",
  type: "M4 8V4h16v4m-8-4v16m-4 0h8",
  layers: "m12 3 10 5-10 5L2 8Zm-10 9 10 5 10-5M2 16l10 5 10-5",
  play: "M6 3v18l14-9Z",
  pause: "M6 4h3v16H6Zm9 0h3v16h-3Z",
  check: "m5 12 5 5L20 7",
  image: "M3 3h18v18H3ZM3 17l5-5 4 4 5-6 4 5M8 8h1",
  strip: "M2 5h20v14H2ZM9 5v14m6-14v14",
  external: "M6 18 18 6M7 6h11v11",
  github:
    "M9 21v-3c-4 1-4-2-6-2m12 5v-4q0-1-1-2c3 0 6-1 6-6 0-1 0-2-1-3q1-2 0-4l-4 2q-3-1-6 0L5 2Q4 4 5 6C4 7 4 8 4 9c0 5 3 6 6 6q-1 1-1 2",
};
function icon(id) {
  return (
    '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="' +
    icons[id] +
    '"/></svg>'
  );
}
document
  .querySelectorAll("[data-i]")
  .forEach((el) => el.insertAdjacentHTML("afterbegin", icon(el.dataset.i)));
const fonts = ["Pixel", "Block", "Slim"];
const inks = ["#ffffff", "#ff7445", "#fcd465", "#68e3b6", "#74bcff", "#c69aff"];
const initial = {
  scale: 100,
  x: 0,
  y: 0,
  font: fonts[0],
  glyphs: null,
  ink: inks[0],
  blink: true,
  date: true,
  battery: true,
  label: "UTC+8",
};
const emptyArt = {
  name: "Untitled",
  blank: true,
  frames: Array.from({ length: 8 }, () => surface()),
};
let active = { ...initial, art: emptyArt },
  saved = [],
  future = [],
  startEdit = null,
  frame = 0,
  playing = !matchMedia("(prefers-reduced-motion: reduce)").matches,
  ready = false;
let rendered = [],
  ui,
  base,
  scale = null,
  mode = "band",
  level = 80,
  live = true;
let timer,
  toastTimer,
  request = 0;
const clamp = (x, min, max) =>
  Math.max(min, Math.min(max, Math.round(Number(x) || 0)));
const settings = [
  "scale",
  "x",
  "y",
  "ink",
  "label",
  "blink",
  "date",
  "battery",
];
function message(s) {
  $("toast").textContent = s;
  $("toast").hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($("toast").hidden = true), 3500);
}
function historyButtons() {
  $("undo").disabled = !saved.length;
  $("redo").disabled = !future.length;
}
function remember(old) {
  if (Object.keys(active).every((k) => active[k] === old[k])) return;
  saved.push(old);
  while (saved.length > 28 || new Set(saved.map((s) => s.art)).size > 4)
    saved.shift();
  future = [];
  historyButtons();
}
function commit(change) {
  const old = active;
  active = { ...active, ...change };
  remember(old);
  sync();
}
function step(from, to) {
  if (!from.length) return;
  to.push(active);
  active = from.pop();
  sync();
}
$("undo").onclick = () => step(saved, future);
$("redo").onclick = () => step(future, saved);
$("reset").onclick = () => commit(initial);
function chooseArt(art) {
  request++;
  frame = 0;
  commit({ art, scale: 100, x: 0, y: 0 });
  playback(!matchMedia("(prefers-reduced-motion: reduce)").matches);
}
function artworkState() {
  const blank = !!active.art.blank;
  $("current").hidden = $("remove").hidden = $("editFrame").hidden = blank;
  $("addOnWatch").hidden = !blank;
  $("transform").classList.toggle("inactive", blank);
  for (const input of $("transform").querySelectorAll("input"))
    input.disabled = blank;
  $("dial").classList.toggle("blank", blank);
  $("frames").classList.toggle("empty", blank);
  $("play").disabled = blank;
  $("frameMeta").textContent = blank ? "No artwork" : "8 frames · 4.99 s";
  if (blank) frame = 0;
  if (!blank) {
    $("thumb")
      .getContext("2d")
      .drawImage(artwork(active.art.frames[0], initial, true), 0, 0);
    $("assetName").textContent = active.art.name;
    $("assetSize").textContent =
      new Set(active.art.frames).size === 1 ? "Still image" : "8 frames";
  }
}
$("remove").onclick = () => chooseArt(emptyArt);
$("addOnWatch").onclick = () => $("images").click();
function selectors() {
  for (const font of fonts) {
    const b = document.createElement("button"),
      c = surface(52, 40);
    [0, 8].forEach((n, i) =>
      c.getContext("2d").drawImage(numeral(n, font, "#262629"), i * 26, 0),
    );
    b.append(c, font);
    b.onclick = () => commit({ font });
    $("fonts").append(b);
  }
  for (const ink of inks) {
    const b = document.createElement("button");
    b.style.background = ink;
    b.title = ink;
    b.setAttribute("aria-label", "Use " + ink);
    b.onclick = () => commit({ ink });
    $("colors").insertBefore(b, $("custom"));
  }
  for (let i = 0; i < 8; i++) {
    const b = document.createElement("button");
    b.setAttribute("aria-label", "Frame " + (i + 1));
    b.append(surface());
    b.dataset.number = pad(i + 1);
    b.onclick = () => {
      if (active.art.blank) $("images").click();
      else seek(i);
    };
    $("frames").append(b);
  }
}
function setRange(input) {
  input.style.setProperty(
    "--fill",
    (100 * (input.value - input.min)) / (input.max - input.min) + "%",
  );
}
function binaryMask(c, n) {
  const g = c.getContext("2d");
  if (c.width !== (n === 10 ? 18 : 26) || c.height !== 40)
    throw Error("Incorrect digit size.");
  const data = g.getImageData(0, 0, c.width, c.height);
  let opaque = 0;
  for (let j = 3; j < data.data.length; j += 4) {
    data.data[j] = data.data[j] >= 128 ? 255 : 0;
    if (data.data[j]) opaque++;
  }
  if (!opaque || opaque === c.width * c.height)
    throw Error(
      "Each digit needs visible pixels and a transparent background.",
    );
  g.putImageData(data, 0, 0);
  return c;
}
$("getDigits").onclick = () => {
  const c = surface(278, 40),
    g = c.getContext("2d");
  for (let n = 0; n <= 10; n++)
    g.drawImage(n === 10 ? ui.colon : ui["digit" + n], 26 * n, 0);
  c.toBlob((blob) => download(blob, "N69-digits.png"));
};
$("useDigits").onclick = () => commit({ font: "Custom" });
$("setDigits").onclick = () => $("digitsFile").click();
$("digitsFile").onchange = async (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  const url = URL.createObjectURL(file);
  try {
    const img = await toImage(url);
    if (img.width !== 278 || img.height !== 40)
      throw Error(
        "Choose a 278 × 40 transparent PNG. Use Save digits for a template.",
      );
    const glyphs = Array.from({ length: 11 }, (_, i) => {
      const c = surface(i === 10 ? 18 : 26, 40);
      c.getContext("2d").drawImage(img, -26 * i, 0);
      return binaryMask(c, i);
    });
    commit({ glyphs, font: "Custom" });
  } catch (e) {
    message(e.message);
  } finally {
    URL.revokeObjectURL(url);
  }
};
function paintControls() {
  $("useDigits").hidden = !active.glyphs;
  $("useDigits").setAttribute("aria-pressed", active.font === "Custom");
  Array.from($("fonts").children).forEach((b, i) =>
    b.setAttribute("aria-pressed", fonts[i] === active.font),
  );
  inks.forEach((ink, i) =>
    $("colors").children[i].setAttribute("aria-pressed", active.ink === ink),
  );
  $("custom").classList.toggle("on", !inks.includes(active.ink));
  $("hex").value = active.ink.toUpperCase();
  $("scaleValue").value = active.scale + "%";
  setRange($("scale"));
  ui = widgets(active);
}
function redrawArt(fast = false) {
  rendered = active.art.frames.map((c) => artwork(c, active, fast));
  rendered.forEach((c, i) =>
    $("frames").children[i].firstChild.getContext("2d").drawImage(c, 0, 0),
  );
}
function sync() {
  for (const k of settings)
    $(k)[$(k).type === "checkbox" ? "checked" : "value"] = active[k];
  artworkState();
  historyButtons();
  paintControls();
  redrawArt();
  draw();
}
function previewTime() {
  let t = new Date($("moment").value);
  return live || isNaN(+t) ? new Date() : t;
}
function draw() {
  if (!ready) return;
  const t = previewTime();
  drawDial($("dial"), rendered[frame], ui, frame, t, level);
  $("counter").textContent = active.art.blank ? "" : pad(frame + 1) + " / 08";
  $("time").textContent =
    pad(t.getHours()) + ":" + pad(t.getMinutes()) + "  ·  " + level + "%";
  Array.from($("frames").children).forEach((b, i) =>
    b.setAttribute("aria-current", i === frame),
  );
}
function playback(on) {
  playing = on;
  clearInterval(timer);
  $("play").innerHTML = icon(on ? "pause" : "play");
  $("play").setAttribute("aria-label", on ? "Pause" : "Play");
  if (on)
    timer = setInterval(() => {
      if (!document.hidden && !$("modal").open && !active.art.blank && !drag) {
        frame = (frame + 1) % 8;
        draw();
      }
    }, 624);
}
function seek(i) {
  playback(false);
  frame = (i + 8) % 8;
  draw();
}
$("play").onclick = () => playback(!playing);
setInterval(() => {
  if (live && !document.hidden && !$("modal").open) draw();
}, 15000);
for (const k of settings) {
  const el = $(k);
  if (el.type === "checkbox") {
    el.onchange = () => commit({ [k]: el.checked });
    continue;
  }
  el.oninput = () => {
    if (!startEdit) startEdit = active;
    const numeric = ["x", "y", "scale"].includes(k);
    const val = numeric
      ? clamp(el.value, +el.min, +el.max)
      : k === "ink"
        ? el.value
        : el.value.toUpperCase().replace(/[^A-Z0-9+ /-]/g, "");
    active = { ...active, [k]: val };
    if (numeric) redrawArt(true);
    if (k === "label") el.value = val;
    paintControls();
    draw();
  };
  el.onchange = el.onblur = () => {
    if (startEdit) {
      remember(startEdit);
      startEdit = null;
      sync();
    }
  };
}
$("hex").onchange = () => {
  let hex = $("hex").value.trim().replace(/^#/, "").toLowerCase();
  if (/^[a-f0-9]{6}$/.test(hex)) commit({ ink: "#" + hex });
  else paintControls();
};
let drag;
$("dial").onpointerdown = (e) => {
  const bounds = $("dial").getBoundingClientRect();
  if (
    active.art.blank ||
    e.button !== 0 ||
    e.clientY - bounds.top > (bounds.height * 205) / 320
  )
    return;
  $("dial").setPointerCapture(e.pointerId);
  drag = { x: e.clientX, y: e.clientY, scale: 172 / bounds.width, old: active };
};
$("dial").onpointermove = (e) => {
  if (!drag) return;
  active = {
    ...active,
    x: clamp(drag.old.x + (e.clientX - drag.x) * drag.scale, -172, 172),
    y: clamp(drag.old.y + (e.clientY - drag.y) * drag.scale, -205, 205),
  };
  $("x").value = active.x;
  $("y").value = active.y;
  drawDial(
    $("dial"),
    artwork(active.art.frames[frame], active, true),
    ui,
    frame,
    previewTime(),
    level,
  );
};
$("dial").onlostpointercapture = () => {
  if (drag) {
    remember(drag.old);
    drag = null;
    sync();
  }
};
function resize() {
  const z = document.querySelector(".watchzone");
  let max = Math.min(
    (z.clientWidth - 36) / (mode === "band" ? 204 : 172),
    z.clientHeight / (mode === "band" ? 444 : 320),
  );
  let factor = scale === null ? max : Math.min(max * 1.14, scale);
  $("watch").style.setProperty("--scale", factor);
  $("zoom").textContent = Math.round(factor * 100) + "%";
  $("in").disabled = factor >= max * 1.14 - 0.01;
  $("out").disabled = factor <= Math.min(max, 0.55);
}
new ResizeObserver(resize).observe($("stage"));
for (const b of $("view").children)
  b.onclick = () => {
    mode = b.dataset.mode;
    scale = null;
    $("watch").classList.toggle("screen", mode === "screen");
    for (const el of $("view").children)
      el.setAttribute("aria-pressed", el === b);
    resize();
  };
$("zoom").onclick = () => {
  scale = null;
  resize();
};
for (const k of ["in", "out"])
  $(k).onclick = () => {
    scale = Math.max(
      0.55,
      parseFloat($("zoom").textContent) / 100 + (k === "in" ? 0.15 : -0.15),
    );
    resize();
  };
$("expand").onclick = () => {
  const expanded = $("stage").classList.toggle("expanded");
  $("expand").innerHTML = icon(expanded ? "close" : "expand");
  scale = null;
  resize();
};
function toImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      if (!img.width || !img.height || img.width * img.height > 32000000)
        return reject(Error("Choose images smaller than 32 megapixels."));
      const f = Math.min(1, 860 / img.width, 1025 / img.height);
      const c = surface(
        Math.max(1, Math.round(img.width * f)),
        Math.max(1, Math.round(img.height * f)),
      );
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      resolve(c);
    };
    img.onerror = () =>
      reject(
        Error("Could not read this image. Choose a PNG, JPEG, WebP or GIF."),
      );
    img.src = src;
  });
}
async function sampleGif(file) {
  if (!("ImageDecoder" in window))
    throw Error(
      "Animated GIF import needs Chrome or Edge. You can also select eight PNG frames.",
    );
  const decoder = new ImageDecoder({
    data: await file.arrayBuffer(),
    type: "image/gif",
  });
  try {
    await decoder.tracks.ready;
    const count = decoder.tracks.selectedTrack.frameCount;
    if (!count || count > 600)
      throw Error("Choose a GIF with 1 to 600 frames.");
    const out = [];
    for (let i = 0; i < 8; i++) {
      const { image } = await decoder.decode({
        frameIndex: Math.floor((i * count) / 8),
      });
      const f = Math.min(
        1,
        860 / image.displayWidth,
        1025 / image.displayHeight,
      );
      const c = surface(
        Math.max(1, Math.round(image.displayWidth * f)),
        Math.max(1, Math.round(image.displayHeight * f)),
      );
      c.getContext("2d").drawImage(image, 0, 0, c.width, c.height);
      image.close();
      out.push(c);
    }
    return out;
  } finally {
    decoder.close();
  }
}
async function loadFiles(files) {
  if (!files.length || $("modal").open) return;
  const id = ++request;
  try {
    if (files.length === 1 && files[0].type.startsWith("video/")) {
      const frames = await videoFrames(files[0]);
      if (id === request && !$("modal").open)
        chooseArt({ name: "My video", frames });
      return;
    }
    if (files.length > 8 || files.some((f) => f.size > 24 * 1024 * 1024))
      throw Error("Choose up to 8 images, each under 24 MB.");
    files.sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }));
    let frames;
    if (files.length === 1 && files[0].type === "image/gif")
      frames = await sampleGif(files[0]);
    else {
      const list = [];
      for (const file of files) {
        if (!/^image\/(webp|png|jpeg|gif)$/.test(file.type))
          throw Error("Choose PNG, JPEG, WebP or GIF images.");
        const url = URL.createObjectURL(file);
        try {
          list.push(await toImage(url));
        } finally {
          URL.revokeObjectURL(url);
        }
      }
      frames = Array.from(
        { length: 8 },
        (_, i) => list[Math.floor((i * list.length) / 8)],
      );
    }
    if (id === request && !$("modal").open)
      chooseArt({
        name:
          files.length === 1 ? files[0].name.slice(0, 40) : "Image sequence",
        frames,
      });
  } catch (e) {
    message(e.message);
  }
}
async function videoFrames(file) {
  if (file.size > 180 * 1024 * 1024)
    throw Error("Choose a video under 180 MB.");
  const video = document.createElement("video"),
    url = URL.createObjectURL(file);
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  function waitFor(name) {
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(fail, 10000);
      function fail() {
        clear();
        reject(Error("Could not decode the clip. Try an MP4 or WebM video."));
      }
      function clear() {
        clearTimeout(timeout);
        video.onerror = video["on" + name] = null;
      }
      video.onerror = fail;
      video["on" + name] = () => {
        clear();
        resolve();
      };
    });
  }
  try {
    const loaded = waitFor("loadeddata");
    video.src = url;
    await loaded;
    if (!isFinite(video.duration) || video.duration <= 0)
      throw Error("Choose a clip with a known duration.");
    const f = Math.min(1, 860 / video.videoWidth, 1025 / video.videoHeight),
      result = [];
    for (let i = 0; i < 8; i++) {
      if (i) {
        const seeked = waitFor("seeked");
        video.currentTime = (i * video.duration) / 8;
        await seeked;
      }
      const c = surface(
        Math.max(1, Math.round(video.videoWidth * f)),
        Math.max(1, Math.round(video.videoHeight * f)),
      );
      c.getContext("2d").drawImage(video, 0, 0, c.width, c.height);
      result.push(c);
    }
    return result;
  } finally {
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(url);
  }
}
$("editFrame").onclick = () => {
  playback(false);
  $("oneFrame").click();
};
$("oneFrame").onchange = async (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  const url = URL.createObjectURL(file),
    index = frame;
  try {
    const frames = active.art.frames.slice();
    frames[index] = await toImage(url);
    if ($("modal").open) return;
    commit({ art: { name: "Custom sequence", frames } });
  } catch (e) {
    message(e.message);
  } finally {
    URL.revokeObjectURL(url);
  }
};
$("replace").onclick = $("upload").onclick = () => $("images").click();
$("images").onchange = (e) => {
  loadFiles([...e.target.files]);
  e.target.value = "";
};
document.ondragover = (e) => {
  e.preventDefault();
  if (!$("modal").open) document.body.classList.add("drag");
};
document.ondragleave = () => document.body.classList.remove("drag");
document.ondrop = (e) => {
  e.preventDefault();
  document.body.classList.remove("drag");
  loadFiles([...e.dataTransfer.files]);
};
function download(blob, name) {
  const url = URL.createObjectURL(blob),
    link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
$("save").onclick = () => {
  const { art, glyphs, ...style } = active;
  const project = {
    version: 1,
    style,
    glyphs: glyphs?.map((c) => c.toDataURL()),
    frames: art.blank ? [] : art.frames.map((c) => c.toDataURL()),
  };
  download(
    new Blob([JSON.stringify(project)], { type: "application/json" }),
    "N69-project.json",
  );
};
$("open").onclick = () => $("project").click();
$("project").onchange = async (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  const id = ++request;
  try {
    if (file.size > 48 * 1024 * 1024) throw Error();
    const {
      version,
      style: s,
      frames,
      glyphs: masks,
    } = JSON.parse(await file.text());
    if (
      version !== 1 ||
      !s ||
      !/^#[0-9a-f]{6}$/i.test(String(s.ink)) ||
      typeof s.label !== "string" ||
      !/^[A-Z0-9+ /-]{0,6}$/.test(s.label)
    )
      throw Error();
    let glyphs = null;
    if (masks) {
      if (
        !Array.isArray(masks) ||
        masks.length !== 11 ||
        !masks.every(
          (m) =>
            typeof m === "string" &&
            m.startsWith("data:image/png;base64,") &&
            m.length < 20000,
        )
      )
        throw Error();
      const imgs = await Promise.all(masks.map(toImage));
      glyphs = imgs.map((c, i) => binaryMask(c, i));
    }
    let art = Array.isArray(frames) && !frames.length ? emptyArt : null;
    if (!art) {
      if (
        !Array.isArray(frames) ||
        frames.length !== 8 ||
        !frames.every(
          (src) =>
            typeof src === "string" && src.startsWith("data:image/png;base64,"),
        )
      )
        throw Error();
      art = {
        name: "Imported",
        frames: await Promise.all(frames.map(toImage)),
      };
    }
    if (id !== request || $("modal").open) return;
    frame = 0;
    commit({
      art,
      glyphs,
      font:
        fonts.includes(s.font) || (s.font === "Custom" && glyphs)
          ? s.font
          : "Pixel",
      ink: String(s.ink).toLowerCase(),
      label: s.label,
      scale: clamp(s.scale, 50, 300),
      x: clamp(s.x, -172, 172),
      y: clamp(s.y, -205, 205),
      blink: !!s.blink,
      date: !!s.date,
      battery: !!s.battery,
    });
    message("Project opened");
  } catch {
    message("Choose a valid N69 Studio project file.");
  }
};
function modal(box, title) {
  for (const name of ["export", "sample", "help", "band"])
    $(name + "Box").hidden = box !== name;
  $("title").textContent = title;
  $("modal").showModal();
}
$("close").onclick = () => $("modal").close();
$("help").onclick = () => modal("help", "Using N69 Studio");
$("sample").onclick = () => {
  const t = new Date();
  if (live)
    $("moment").value = new Date(+t - t.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 16);
  $("live").checked = live;
  $("moment").disabled = live;
  $("level").oninput();
  modal("sample", "Preview values");
};
$("live").onchange = () => {
  live = $("live").checked;
  $("moment").disabled = live;
  draw();
};
$("moment").oninput = draw;
$("level").oninput = () => {
  level = +$("level").value;
  setRange($("level"));
  $("percent").value = level + "%";
  draw();
};
let format = "bin";
function selectFormat(f) {
  format = f;
  for (const b of document.querySelectorAll(".choices button"))
    b.setAttribute("aria-pressed", b.id === format);
  $("base").hidden = f !== "bin" || !!base;
  document.querySelector(".notice").hidden = f !== "bin";
  $("status").textContent = "";
  $("build").innerHTML =
    icon("download") +
    (f === "bin"
      ? base
        ? "Export BIN"
        : "Get base & export BIN"
      : f === "png"
        ? "Export PNG"
        : "Export frame strip");
}
for (const b of document.querySelectorAll(".choices button"))
  b.onclick = () => selectFormat(b.id);
$("choose").onclick = () => $("localBase").click();
$("localBase").onchange = async (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  try {
    if (file.size !== N69Layout.bytes)
      throw Error("Choose the neutral dial65_seventy-six.bin (395,252 bytes).");
    base = await Native.neutral(new Uint8Array(await file.arrayBuffer()));
    selectFormat("bin");
  } catch (err) {
    $("status").textContent = err.message;
  }
};
$("export").onclick = () => {
  selectFormat(format);
  modal("export", "Export watch face");
};
function strip(all) {
  const c = surface(all ? 1376 : 172, 320),
    d = surface(172, 320),
    t = previewTime();
  for (let i = 0; i < (all ? 8 : 1); i++) {
    let f = all ? i : frame;
    drawDial(d, rendered[f], ui, f, t, level);
    c.getContext("2d").drawImage(d, 172 * i, 0);
  }
  return c;
}
function nativeAssets() {
  const assets = { ...ui },
    d = surface(172, 320);
  assets.preview = surface(124, 222);
  drawDial(d, rendered[0], ui, 0, new Date(2026, 5, 18, 10, 8), 80);
  const g = assets.preview.getContext("2d");
  g.imageSmoothingEnabled = false;
  g.drawImage(d, 0, 0, 124, 222);
  rendered.forEach((c, i) => (assets["frame" + i] = c));
  return assets;
}
$("build").onclick = async () => {
  if (format !== "bin") {
    const all = format === "sheet";
    strip(all).toBlob((blob) =>
      download(blob, all ? "N69-frames.png" : "N69-preview.png"),
    );
    $("modal").close();
    return;
  }
  const assets = nativeAssets();
  $("build").disabled = true;
  $("status").textContent = base
    ? "Building watch face…"
    : "Downloading and checking the neutral base…";
  try {
    base ??= await Native.download();
    if (!$("modal").open || $("exportBox").hidden || format !== "bin") return;
    const data = await Native.build(base, assets);
    download(
      new Blob([data], { type: "application/octet-stream" }),
      "N69-Studio.bin",
    );
    $("modal").close();
    message("BIN exported · 395,252 bytes");
  } catch (e) {
    $("status").textContent = base
      ? e.message
      : "Could not load the neutral base. Choose a local copy or retry.";
  } finally {
    $("build").disabled = false;
  }
};
document.addEventListener("keydown", (e) => {
  if ($("modal").open || e.target.tagName === "INPUT") return;
  const mod = e.ctrlKey || e.metaKey,
    key = e.key.toLowerCase();
  if (mod && key === "z") {
    e.preventDefault();
    $(e.shiftKey ? "redo" : "undo").click();
  } else if (mod && key === "s") {
    e.preventDefault();
    $("save").click();
  } else if (key === "escape" && $("stage").classList.contains("expanded"))
    $("expand").click();
  else if (!active.art.blank && key === " " && e.target.tagName !== "BUTTON") {
    e.preventDefault();
    playback(!playing);
  } else if (
    !active.art.blank &&
    (key === "arrowleft" || key === "arrowright")
  ) {
    e.preventDefault();
    seek(frame + (key === "arrowleft" ? -1 : 1));
  }
});
function init() {
  ready = true;
  selectors();
  sync();
  resize();
  playback(playing);
}
init();
