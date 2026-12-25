// Run in the repository root with npm dependencies installed.
const fs = require("node:fs");
const path = require("node:path");
const core = path.join(path.dirname(require.resolve("sjcl")), "core");
const sjcl = ["sjcl", "bitArray", "codecBytes", "aes", "ccm"]
  .map((f) => fs.readFileSync(path.join(core, f + ".js"), "utf8"))
  .join("\n");
require("esbuild").buildSync({
  stdin: {
    contents:
      sjcl +
      '\nimport {md5} from "@noble/hashes/legacy";globalThis.WireLib={md5,sjcl};',
    resolveDir: path.dirname(require.resolve("sjcl")),
  },
  bundle: true,
  minify: true,
  outfile: "docs/wire-lib.js",
  banner: {
    js: "/* SJCL 1.0.8 (BSD) and @noble/hashes 1.8.0 (MIT). See licenses/. */",
  },
});
