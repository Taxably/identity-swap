// Identity Swap OCR benchmark: reads the hard-input corpus bench/make_ocr_corpus.py makes through the
// page's own picture reader (web/ocr.js, the engines taken out of identity-swap.html) and scores
// speed and accuracy, per picture and in total.
//
//   python bench/make_ocr_corpus.py <folder>
//   node bench/ocr.js <folder> [--json] [--no-docling]
//
// text accuracy: 100 - character error rate against what the page prints, over Tesseract's lines
// alone (the reader whose boxes the painting uses) and over every line either reader gave.
// values: how many of the page's six private values (SSN, account, phone, names, a long number)
// the page's text still holds, digits and letters compared with punctuation and spacing ignored.
"use strict";
const fs = require("fs"), path = require("path"), zlib = require("zlib");
const args = process.argv.slice(2);
const dir = args.find((a) => !a.startsWith("--"));
if (args.includes("--no-docling")) process.env.IDENTITY_SWAP_DOCLING = "0";
const P = require("../tests/identity_swap_ocr_probe.js");
const { O, pngDecode } = P;
const truth = JSON.parse(fs.readFileSync(path.join(dir, "truth.json"), "utf8"));
const flat = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
function lev(a, b) { let p = Array.from({ length: b.length + 1 }, (_, j) => j); for (let i = 1; i <= a.length; i++) { const c = [i]; for (let j = 1; j <= b.length; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = c; } return p[b.length]; }
const acc = (got) => Math.max(0, 100 - 100 * lev(flat(got), flat(truth.text)) / flat(truth.text).length);
const textOf = (res, only1) => O.pageText({ ...res, _text: null, lines: only1 ? res.lines.filter((l) => !l.dl) : res.lines }).map((l) => l.text).join(" ");

(async () => {
  const rd = await P.reader(path.join(__dirname, "..", "identity-swap.html"));
  const rows = [];
  for (const name of Object.keys(truth.cases)) {
    const file = path.join(dir, name + ".png");
    const svc = O.service({ reader: rd, decode: async (b) => pngDecode(Buffer.from(b)), encode: async () => new Uint8Array(0), deflate: async (b) => new Uint8Array(zlib.deflateSync(b)), renderer: null, marks: "keep" });
    const t = Date.now();
    const got = await svc.readPicture(new Uint8Array(fs.readFileSync(file)), file);
    const ms = Date.now() - t;
    const res = got.pictures[0].res, all = flat(textOf(res, false));
    rows.push({ name, ms, tess: +acc(textOf(res, true)).toFixed(1), all: +acc(textOf(res, false)).toFixed(1), values: truth.values.filter((v) => all.includes(flat(v))).length });
  }
  const sum = (k) => rows.reduce((n, r) => n + r[k], 0);
  if (args.includes("--json")) console.log(JSON.stringify({ rows, ms: sum("ms"), values: sum("values") }));
  else {
    console.log("picture".padEnd(18) + "ms".padStart(7) + "  tess%  all%  values");
    for (const r of rows) console.log(r.name.padEnd(18) + String(r.ms).padStart(7) + String(r.tess).padStart(7) + String(r.all).padStart(6) + (r.values + "/" + truth.values.length).padStart(8));
    console.log("total".padEnd(18) + String(sum("ms")).padStart(7) + "  mean " + (sum("tess") / rows.length).toFixed(1) + " / " + (sum("all") / rows.length).toFixed(1) + "  values " + sum("values") + "/" + rows.length * truth.values.length);
  }
})().catch((e) => { console.error(e); process.exit(1); });
