// Redmi Smart Band 3 transport. Adapted from LeopardLink's N69 engine, AGPL-3.0.
// Commands use the device protocol. Only the Studio watch face slot is writable.
"use strict";
const Band = (() => {
  const { md5, sjcl } = globalThis.WireLib;
  const bytes = (...numbers) => Uint8Array.of(...numbers);
  const text = (s) => new TextEncoder().encode(s);
  const decode = (b) => new TextDecoder().decode(b);
  function join(...parts) {
    const result = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let i = 0;
    for (const p of parts) {
      result.set(p, i);
      i += p.length;
    }
    return result;
  }
  function check(
    ok,
    detail = "Unexpected band response. Disconnect and try again.",
  ) {
    if (!ok) throw Error(detail);
  }
  const le16 = (n) => bytes(n, n >>> 8),
    le32 = (n) => bytes(n, n >>> 8, n >>> 16, n >>> 24);
  const u16 = (p, i) => p[i] | (p[i + 1] << 8);
  const empty = bytes();
  // Minimal protobuf wire codec. Accept unknown fields, reject truncated messages.
  function variable(n) {
    const a = [];
    while (n > 127) {
      a.push((n & 127) | 128);
      n >>>= 7;
    }
    return Uint8Array.from([...a, n]);
  }
  function field(id, value) {
    if (typeof value === "number")
      return join(variable(id * 8), variable(value));
    const b = typeof value === "string" ? text(value) : value;
    return join(variable(id * 8 + 2), variable(b.length), b);
  }
  function read(b = empty) {
    let i = 0;
    const fields = new Map();
    function number() {
      let n = 0;
      for (let k = 0; k < 10; k++) {
        check(i < b.length);
        const v = b[i++];
        n += (v & 127) * 2 ** (k * 7);
        if (v < 128) return n;
      }
      throw Error("Invalid reply from the band.");
    }
    while (i < b.length) {
      const tag = number(),
        id = tag >>> 3,
        type = tag & 7;
      check(id > 0);
      let v;
      if (type === 0) v = number();
      else {
        const size =
          type === 2 ? number() : type === 5 ? 4 : type === 1 ? 8 : -1;
        check(size >= 0 && size <= b.length - i);
        v = b.subarray(i, i + size);
        i += size;
      }
      if (!fields.has(id)) fields.set(id, []);
      fields.get(id).push(v);
    }
    const get = (id) => fields.get(id)?.[0];
    return {
      get,
      all: (id) => fields.get(id) || [],
      str: (id) => decode(get(id) || empty),
      sub: (id) => read(get(id)),
    };
  }
  const command = (a, b, body = empty) => join(field(1, a), field(2, b), body);
  function checksum(data) {
    let value = 0;
    for (const v of data) {
      value ^= v;
      for (let j = 0; j < 8; j++)
        value = (value >>> 1) ^ (value & 1 ? 0xa001 : 0);
    }
    return value;
  }
  function crc32(data) {
    let value = 0xffffffff;
    for (const v of data) {
      value ^= v;
      for (let j = 0; j < 8; j++)
        value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0);
    }
    return ~value >>> 0;
  }
  function packet(type, seq, body = empty) {
    return join(
      bytes(165, 165, type, seq),
      le16(body.length),
      le16(checksum(body)),
      body,
    );
  }
  const start = packet(
    2,
    0,
    bytes(
      1,
      1,
      3,
      0,
      1,
      0,
      0,
      2,
      2,
      0,
      0,
      252,
      3,
      2,
      0,
      32,
      0,
      4,
      2,
      0,
      16,
      39,
    ),
  );
  const getKey = (key, algo, usage) =>
    crypto.subtle.importKey("raw", key, algo, false, [usage]);
  async function ctr(key, data) {
    const material = await getKey(key, "AES-CTR", "encrypt");
    return new Uint8Array(
      await crypto.subtle.encrypt(
        { name: "AES-CTR", counter: key, length: 128 },
        material,
        data,
      ),
    );
  }
  const hmac = { name: "HMAC", hash: "SHA-256" };
  async function pair(secret, host, peer, proof) {
    check(
      peer?.length === 16 && proof?.length === 32,
      "Invalid pairing response.",
    );
    const master = await getKey(secret, "HKDF", "deriveBits");
    const material = new Uint8Array(
      await crypto.subtle.deriveBits(
        {
          name: "HKDF",
          hash: "SHA-256",
          salt: join(host, peer),
          info: text("miwear-auth"),
        },
        master,
        512,
      ),
    );
    const incoming = material.slice(0, 16),
      outgoing = material.slice(16, 32);
    const key = await getKey(incoming, hmac, "verify");
    check(
      await crypto.subtle.verify(hmac, key, proof, join(peer, host)),
      "Auth key does not match this band.",
    );
    const reply = new Uint8Array(
      await crypto.subtle.sign(
        hmac,
        await getKey(outgoing, hmac, "sign"),
        join(host, peer),
      ),
    );
    const device = join(
      field(1, 0),
      bytes(21, 0, 0, 8, 66),
      field(3, "N69 Studio"),
      field(4, 224),
      field(5, "CN"),
    );
    const toBits = sjcl.codec.bytes.toBits;
    const encrypted = sjcl.mode.ccm.encrypt(
      new sjcl.cipher.aes(toBits(outgoing)),
      toBits(device),
      toBits(join(material.slice(36, 40), new Uint8Array(8))),
      [],
      32,
    );
    const auth = field(
      3,
      field(
        32,
        join(
          field(1, reply),
          field(2, Uint8Array.from(sjcl.codec.bytes.fromBits(encrypted))),
        ),
      ),
    );
    return { incoming, outgoing, auth };
  }
  function deadline(ms, reason) {
    let resolve, reject;
    const promise = new Promise((yes, no) => {
      resolve = yes;
      reject = no;
    });
    const timer = setTimeout(() => reject(Error(reason)), ms);
    promise.then(
      () => clearTimeout(timer),
      () => clearTimeout(timer),
    );
    return { promise, resolve, reject };
  }
  async function limit(p, ms) {
    const d = deadline(
      ms,
      "Bluetooth timed out. Disconnect the phone and try again.",
    );
    try {
      return await Promise.race([p, d.promise]);
    } finally {
      d.resolve();
    }
  }
  function deviceCheck(model, firmware) {
    check(
      [
        "m2434b1",
        "miwear.watch.n69cn",
        "n69cn",
        "leopard",
        "redmi smart band 3",
      ].includes(model.trim().toLowerCase()),
      "Unsupported model. Use a Redmi Smart Band 3 (M2434B1).",
    );
    check(
      firmware.trim() === "1.3.150",
      "Unsupported firmware. This build requires 1.3.150.",
    );
  }
  const builtin = (r) => ["101", "102"].includes(r.id) && !r.removable;
  function installed(rows) {
    return rows.find((r) => r.id === "65");
  }
  function builtinActive(rows) {
    return (
      rows.filter((r) => r.active).length === 1 &&
      rows.some((r) => builtin(r) && r.active)
    );
  }
  function plan(rows) {
    check(
      rows.length &&
        new Set(rows.map((r) => r.id)).size === rows.length &&
        rows.every((r) => r.id),
      "Could not verify the watch face list.",
    );
    check(rows.some(builtin), "Built-in watch face 101 or 102 is missing.");
    const old = installed(rows);
    check(!old || old.removable, "Slot 65 is protected. Upload stopped.");
    return {
      old,
      builtIn: rows.find((r) => builtin(r) && r.active) || rows.find(builtin),
      switchFirst: !builtinActive(rows),
    };
  }
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  class Session {
    constructor(device, onDisconnect = () => {}) {
      this.device = device;
      this.pending = new Map();
      this.tx = Promise.resolve();
      this.rx = Promise.resolve();
      this.seq = 0;
      this.buffer = empty;
      this.closed = false;
      this.onDisconnect = onDisconnect;
      this.lost = () =>
        this.close(
          Error(
            "Band disconnected. Check the face on your band before retrying.",
          ),
        );
      this.receive = (e) => {
        const v = e.target.value,
          part = new Uint8Array(v.buffer, v.byteOffset, v.byteLength).slice();
        this.rx = this.rx
          .then(() => this.consume(part))
          .catch((err) => this.close(err));
      };
    }
    close(error = Error("Disconnected.")) {
      if (this.closed) return;
      this.closed = true;
      for (const d of this.pending.values()) d.reject(error);
      this.pending.clear();
      this.keys = null;
      this.buffer = empty;
      this.notify?.removeEventListener(
        "characteristicvaluechanged",
        this.receive,
      );
      this.device.removeEventListener("gattserverdisconnected", this.lost);
      if (this.device.gatt.connected) this.device.gatt.disconnect();
      this.onDisconnect(error);
    }
    async connect(secret, progress) {
      this.device.addEventListener("gattserverdisconnected", this.lost);
      try {
        progress("Connecting…");
        const server = await limit(this.device.gatt.connect(), 20000);
        const service = await limit(server.getPrimaryService(0xfe95), 12000);
        this.notify = await limit(service.getCharacteristic(0x005e), 8000);
        this.write = await limit(service.getCharacteristic(0x005f), 8000);
        check(
          this.write.properties.writeWithoutResponse,
          "The band does not support this transfer mode.",
        );
        this.notify.addEventListener(
          "characteristicvaluechanged",
          this.receive,
        );
        await limit(this.notify.startNotifications(), 8000);
        progress("Checking pairing…");
        await this.exchange("session", start, 10000);
        const host = crypto.getRandomValues(new Uint8Array(16));
        const reply = await this.ask(
          1,
          26,
          field(3, field(30, field(1, host))),
        );
        const watch = reply.sub(3).sub(31);
        this.keys = await pair(secret, host, watch.get(1), watch.get(2));
        const ok = await this.ask(1, 27, this.keys.auth);
        check(!ok.get(100), "Pairing failed. Check your auth key.");
        this.authenticated = true;
        progress("Checking model and firmware…");
        await this.identify();
        return await this.list();
      } catch (e) {
        this.close(e);
        throw e;
      } finally {
        secret.fill(0);
      }
    }
    async identify() {
      const info = (await this.ask(2, 2)).sub(4).sub(3);
      deviceCheck(info.str(4), info.str(2));
      this.verified = true;
    }
    send(data) {
      const job = this.tx.then(async () => {
        // Serialize entire SPP packets, including asynchronous notification ACKs.
        for (let i = 0; i < data.length; i += 244) {
          check(!this.closed, "Band disconnected.");
          await this.write.writeValueWithoutResponse(data.subarray(i, i + 244));
        }
      });
      this.tx = job.catch((e) => this.close(e));
      return limit(job, 12500);
    }
    async consume(part) {
      this.buffer = join(this.buffer, part);
      while (!this.closed && this.buffer.length >= 8) {
        const b = this.buffer,
          size = u16(b, 4) + 8;
        check(u16(b, 0) === 0xa5a5, "Invalid Bluetooth frame.");
        if (b.length < size) return;
        const content = b.slice(8, size);
        this.buffer = b.slice(size);
        check(
          checksum(content) === u16(b, 6),
          "Bluetooth transfer integrity check failed.",
        );
        const type = b[2] & 15;
        if (type === 2 && content[0] === 2)
          this.pending.get("session")?.resolve();
        if (type !== 3) continue;
        this.send(packet(1, b[3])).catch((err) => this.close(err));
        if ((content[0] & 15) !== 1) continue;
        let payload = content.slice(2);
        if (content[1] === 2) {
          check(this.keys);
          payload = await ctr(this.keys.incoming, payload);
        }
        const m = read(payload),
          name = m.get(1) + "," + (m.get(2) || 0);
        if (name === "4,5" && m.sub(6).sub(7).str(1) !== "65") continue;
        this.pending.get(name)?.resolve(m);
      }
    }
    async exchange(name, data, timeout) {
      check(!this.pending.has(name), "A request is already in progress.");
      const d = deadline(
        timeout,
        "No reply from the band. Disconnect the phone and try again.",
      );
      this.pending.set(name, d);
      try {
        await this.send(data);
        return await d.promise;
      } finally {
        this.pending.delete(name);
        d.resolve();
      }
    }
    async ask(a, b, body = empty) {
      let data = command(a, b, body);
      if (this.authenticated) data = await ctr(this.keys.outgoing, data);
      const msg = packet(
        3,
        this.seq++,
        join(bytes(1, this.authenticated ? 2 : 1), data),
      );
      return this.exchange(a + "," + b, msg, 10000);
    }
    async list() {
      const list = (await this.ask(4, 0))
        .sub(6)
        .sub(1)
        .all(1)
        .map((b) => {
          const item = read(b);
          return {
            id: item.str(1),
            active: item.get(3) === 1,
            removable: item.get(4) === 1,
          };
        });
      check(list.length, "The band returned an empty watch face list.");
      return list;
    }
    async restore() {
      check(this.verified && !this.closed, "Connect a compatible band first.");
      const rows = await this.list(),
        target = rows.find(builtin);
      check(target, "No compatible built-in watch face found.");
      if (!builtinActive(rows))
        await this.ask(4, 1, field(6, field(2, target.id)));
      const after = await this.list();
      check(builtinActive(after), "Could not confirm a built-in watch face.");
      return after;
    }
    async upload(data, replace, progress) {
      check(this.verified && !this.closed, "Connect a compatible band first.");
      check(data.length === 395252 && data[116] === 65, "Invalid watch face.");
      await this.identify();
      const before = plan(await this.list());
      check(
        !before.old || replace,
        "Face 65 is already installed. Confirm replacement first.",
      );
      if (before.switchFirst) {
        progress("Switching to a built-in face…", 0);
        await this.restore();
      }
      if (before.old) {
        const rows = await this.list();
        check(
          builtinActive(rows) && plan(rows).old?.removable,
          "Cannot safely replace face 65.",
        );
        progress("Replacing face 65…", 0);
        await this.ask(4, 2, field(6, field(2, "65")));
      }
      const clean = await this.list();
      check(
        !installed(clean) && builtinActive(clean),
        "Choose a built-in face and remove face 65 before uploading.",
      );
      const finish = deadline(
        120000,
        "Installation timed out. Check the band.",
      );
      this.pending.set("4,5", finish);
      try {
        await this.transfer(data, progress);
        progress("Waiting for installation…", 99);
        const ack = await limit(finish.promise, 45000);
        check(
          ack.sub(6).sub(7).get(2) === 2,
          "The band rejected this watch face.",
        );
        let found = false;
        for (let n = 0; n < 3 && !found; n++) {
          if (n) await wait(800);
          found = !!installed(await this.list());
        }
        check(found, "Installation unconfirmed. Check the band.");
        await this.ask(4, 1, field(6, field(2, "65")));
        const rows = await this.list();
        check(
          installed(rows)?.active,
          "Installed. Select face 65 on the band to activate it.",
        );
        progress("Installed and active", 100);
        return rows;
      } finally {
        this.pending.delete("4,5");
        finish.resolve();
      }
    }
    async transfer(data, progress) {
      const begin = field(
        6,
        field(6, join(field(1, "65"), field(2, data.length))),
      );
      const reply = (await this.ask(4, 4, begin)).sub(6),
        meta = reply.sub(9);
      check(
        !reply.get(5) && meta.str(1) === "65",
        "The band refused to start installation.",
      );
      const sum = md5(data); // Required by the watch face transfer format.
      const request = field(
        24,
        field(1, join(field(1, 16), field(2, sum), field(3, data.length))),
      );
      const ack = (await this.ask(22, 0, request)).sub(24).sub(2);
      const offset = ack.get(4) ?? 0,
        size = ack.get(5) ?? meta.get(4);
      check(
        ack.get(2) === 0 &&
          Number.isInteger(offset) &&
          offset >= 0 &&
          offset <= data.length &&
          Number.isInteger(size) &&
          size > 4 &&
          size <= 65525,
        "Invalid transfer settings from the band.",
      );
      const echo = ack.get(1);
      check(
        !echo || (echo.length === 16 && sum.every((v, i) => echo[i] === v)),
        "Transfer file mismatch.",
      );
      const head = join(
        bytes(0, 16),
        sum,
        le32(data.length),
        data.subarray(offset),
      );
      const payload = join(head, le32(crc32(head))),
        len = size - 4,
        total = Math.ceil(payload.length / len);
      check(total <= 65535);
      for (let i = 0; i < total; i++) {
        const body = join(
          bytes(2, 1),
          le16(total),
          le16(i + 1),
          payload.subarray(i * len, (i + 1) * len),
        );
        await this.send(packet(3, this.seq++, body));
        progress("Uploading…", Math.floor((98 * (i + 1)) / total));
      }
    }
  }
  return {
    Session,
    plan,
    deviceCheck,
    codec: {
      join,
      bytes,
      field,
      read,
      command,
      checksum,
      crc32,
      packet,
      start,
      ctr,
      pair,
    },
  };
})();
if (typeof module !== "undefined") module.exports = Band;
