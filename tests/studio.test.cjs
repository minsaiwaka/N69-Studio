const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { createHash } = require("node:crypto");
require("../docs/wire-lib.js");
require("../docs/layout.js");
const Native = require("../docs/native.js");
const { Session, plan, deviceCheck, codec } = require("../docs/band.js");
const { field, command, packet, ctr, read, join, bytes, pair } = codec;
const hex = (a) => Buffer.from(a).toString("hex");
const range = (start) => Uint8Array.from({ length: 16 }, (_, i) => start + i);

test("synthetic pairing and wire frames match the reference Python client", async () => {
  // Generated with the arrays [0..15], [16..31] and [32..47].
  const v = require("./vectors.json");
  const proof = Buffer.from(v.proof, "hex");
  const keys = await pair(range(0), range(16), range(32), proof);
  assert.equal(hex(codec.start), v.start);
  assert.equal(hex(command(1, 27, keys.auth)), v.reply);
  const m = command(
    4,
    4,
    field(6, field(6, join(field(1, "65"), field(2, 395252)))),
  );
  assert.equal(
    hex(packet(3, 12, join(bytes(1, 2), await ctr(keys.outgoing, m)))),
    v.packet,
  );
  await assert.rejects(
    pair(range(1), range(16), range(32), proof),
    /does not match/,
  );
});
test("model, firmware and slot guards", () => {
  assert.throws(() => deviceCheck("M2434B1", "0.0.0"));
  assert.throws(() => deviceCheck("Other band", "1.3.150"));
  deviceCheck("M2434B1", "1.3.150");
  assert.throws(() => plan([]));
  assert.throws(() => plan([{ id: "101" }, { id: "65", removable: false }]));
  assert.throws(() => plan([{ id: "101" }, { id: "101" }]));
  assert.equal(plan([{ id: "101", active: true }]).switchFirst, false);
});
test("CRC and indexed image boundaries", () => {
  assert.equal(Native.crc(Buffer.from("123456789")), 0x31c3);
  assert.equal(codec.crc32(Buffer.from("123456789")), 0xcbf43926);
  const rgba = Uint8Array.from({ length: 4000 }, (_, i) =>
    i % 4 === 3 ? 255 : (i * 71) % 251,
  );
  const { indices } = Native.indexed(rgba, 176);
  assert.equal(indices.length, 1000);
  assert.ok(indices.every((i) => i >= 1 && i < 176));
  assert.equal(Native.indexed(bytes(255, 255, 255, 0), 2).indices[0], 0);
});
const data = new Uint8Array(395252);
data[116] = 65;
function peer({
  old = false,
  reject = false,
  invalid = false,
  disconnect = false,
} = {}) {
  const s = new Session({
    gatt: { connected: false },
    removeEventListener() {},
  });
  s.verified = true;
  s.identify = async () => deviceCheck("M2434B1", "1.3.150");
  let active = old ? "65" : "101",
    hasFace = old;
  const calls = [],
    parts = [];
  s.list = async () => [
    { id: "101", active: active === "101", removable: false },
    ...(hasFace
      ? [{ id: "65", active: active === "65", removable: true }]
      : []),
  ];
  s.ask = async (a, b, body) => {
    calls.push([a, b]);
    const m = read(body);
    if (a === 4 && b === 1) {
      active = m.sub(6).str(2);
      return;
    }
    if (a === 4 && b === 2) {
      assert.equal(active, "101");
      assert.equal(m.sub(6).str(2), "65");
      hasFace = false;
      return;
    }
    if (a === 4 && b === 4) {
      assert.equal(m.sub(6).sub(6).get(2), data.length);
      return read(
        field(6, field(9, join(field(1, "65"), field(2, 0), field(4, 1024)))),
      );
    }
    if (a === 22 && b === 0) {
      const req = m.sub(24).sub(1);
      assert.equal(req.get(1), 16);
      assert.equal(
        hex(req.get(2)),
        createHash("md5").update(data).digest("hex"),
      );
      return read(
        field(
          24,
          field(
            2,
            join(
              field(1, req.get(2)),
              field(2, 0),
              field(4, invalid ? 999999 : 0),
              field(5, 1024),
            ),
          ),
        ),
      );
    }
    throw Error("Unexpected command");
  };
  s.write = { async writeValueWithoutResponse() {} };
  s.send = async (p) => {
    if (p[2] === 1) return;
    if (disconnect) throw Error("disconnected");
    const b = Buffer.from(p);
    assert.equal(b[3], parts.length % 256);
    assert.equal(b[8], 2);
    assert.equal(b[9], 1);
    assert.equal(b.readUInt16LE(12), parts.length + 1);
    parts.push(b.subarray(14));
    if (parts.length === b.readUInt16LE(10)) {
      hasFace = !reject;
      const finish = (id, status) =>
        packet(
          3,
          2,
          join(
            bytes(1, 1),
            command(
              4,
              5,
              field(6, field(7, join(field(1, id), field(2, status)))),
            ),
          ),
        );
      // A notification for another slot must be ignored. The matching one can
      // arrive fragmented before the final write promise settles.
      const buf = join(finish("49", 2), finish("65", reject ? 3 : 2));
      await s.consume(buf.slice(0, 5));
      await s.consume(buf.slice(5));
    }
  };
  return { s, calls, parts };
}
test("full 388-part upload, wraparound, early receipt and confirmed activation", async () => {
  const { s, parts, calls } = peer({ old: true });
  const result = await s.upload(data, true, () => {});
  assert.ok(result[1].active);
  assert.equal(parts.length, 388);
  const payload = Buffer.concat(parts);
  assert.deepEqual(payload.subarray(22, -4), Buffer.from(data));
  assert.equal(
    payload.readUInt32LE(payload.length - 4),
    codec.crc32(payload.subarray(0, -4)),
  );
  assert.deepEqual(calls, [
    [4, 1],
    [4, 2],
    [4, 4],
    [22, 0],
    [4, 1],
  ]);
});
test("no deletion without explicit replacement consent", async () => {
  const { s, calls } = peer({ old: true });
  await assert.rejects(
    s.upload(data, false, () => {}),
    /Confirm replacement/,
  );
  assert.equal(calls.length, 0);
});
for (const failure of ["invalid", "reject", "disconnect"]) {
  test("never activate after " + failure, async () => {
    const { s, calls } = peer({ [failure]: true });
    await assert.rejects(s.upload(data, false, () => {}));
    assert.deepEqual(calls, [
      [4, 4],
      [22, 0],
    ]);
  });
}
test("GATT writes are serialized and bounded", async () => {
  const s = new Session({});
  const writes = [];
  s.write = {
    async writeValueWithoutResponse(p) {
      writes.push([p[0], p.length]);
    },
  };
  await Promise.all([s.send(new Uint8Array(500).fill(1)), s.send(bytes(2))]);
  assert.deepEqual(writes, [
    [1, 244],
    [1, 244],
    [1, 12],
    [2, 1],
  ]);
});
test("reject incompatible base before applying edits", async () =>
  await assert.rejects(Native.neutral(data)));
if (process.env.N69_BASE)
  test("validate neutral base and both output modules", async () => {
    const assets = {};
    for (const [key, [, width, height]] of Object.entries(N69Layout.slots)) {
      assets[key] = {
        width,
        height,
        getContext() {
          return {
            getImageData() {
              return { data: new Uint8Array(width * height * 4) };
            },
          };
        },
      };
    }
    const result = Buffer.from(
      await Native.build(
        new Uint8Array(fs.readFileSync(process.env.N69_BASE)),
        assets,
      ),
    );
    for (const off of [256, 332]) {
      let start = result.readUInt32LE(off + 4),
        size = result.readUInt32LE(off + 8);
      assert.equal(
        result.readUInt32LE(off),
        Native.crc(result.subarray(start, start + size)),
      );
    }
  });
