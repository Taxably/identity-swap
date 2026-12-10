// Runs the built page's folder swap in Chromium (Playwright) over the given pictures and saves the
// swapped copies, so what a preparer would be handed can be looked at.
//
//   node bench/page_swap.js <out folder> <folder of pictures>
const fs = require("fs"), path = require("path");
const { chromium } = require(require.resolve("playwright", { paths: [process.cwd(), "/usr/lib/node_modules", "/usr/local/lib/node_modules"] }));
(async () => {
  const [out, folder] = process.argv.slice(2);
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ acceptDownloads: true, viewport: { width: 1280, height: 900 } });
  const p = await ctx.newPage();
  p.on("console", (m) => { if (/^TRACE/.test(m.text())) console.log(m.text().slice(0, 700)); }); p.on("pageerror", (e) => console.error("pageerror", e.message));
  await p.goto("file://" + (process.env.PAGE || path.resolve(__dirname, "..", "identity-swap.html")));
  await p.evaluate((t) => { window.showDirectoryPicker = undefined; if (t) window.PDFSWAP_TRACE = 1; }, !!process.env.TRACE);
  await p.click("[data-mode=swap]");
  await p.setInputFiles("#pickInput", path.resolve(folder));
  await p.waitForFunction(() => !document.querySelector("#step3").classList.contains("locked") && document.querySelector("#runControls button.teal"), null, { timeout: 900000 });
  console.log("read:", (await p.textContent("#readOut")).replace(/\s+/g, " ").slice(0, 400));
  const review = await p.$$eval("#reviewOut tbody tr", (rs) => rs.map((r) => r.innerText.replace(/\s+/g, " ").trim()));
  // MASK=1: kinds and counts only, never a value (for a client's own documents)
  if (process.env.MASK) { const k = {}; for (const r of review) { const kind = r.split(" ")[0]; k[kind] = (k[kind] || 0) + 1; if (kind === "Handwriting") { const m = /Handwritten (\w+) (\d+), .*? #\w+\] handwriting under a (\w+) header/.exec(r); if (m) k["  hand:" + m[3]] = (k["  hand:" + m[3]] || 0) + 1; } } console.log("review kinds:", JSON.stringify(k)); }
  else console.log("review:", review.join(" | ").slice(0, 1800));
  const [dl] = await Promise.all([p.waitForEvent("download", { timeout: 1200000 }), p.click("#runControls button.teal")]);
  await dl.saveAs(path.join(out, "swapped.zip"));
  await p.waitForFunction(() => /Done in|Stopped/.test(document.querySelector("#runProgress").textContent), null, { timeout: 900000 });
  const result = (await p.textContent("#runResults")).replace(/\s+/g, " ");
  console.log("result:", process.env.MASK ? result.replace(/[A-Za-z0-9._-]*\.(pdf|jpg|png)/gi, "<file>").slice(0, 1500) : result.slice(0, 1500));
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
