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
  p.on("pageerror", (e) => console.error("pageerror", e.message));
  await p.goto("file://" + path.resolve(__dirname, "..", "identity-swap.html"));
  await p.evaluate(() => { window.showDirectoryPicker = undefined; });
  await p.click("[data-mode=swap]");
  await p.setInputFiles("#pickInput", path.resolve(folder));
  await p.waitForFunction(() => !document.querySelector("#step3").classList.contains("locked") && document.querySelector("#runControls button.teal"), null, { timeout: 900000 });
  console.log("read:", (await p.textContent("#readOut")).replace(/\s+/g, " ").slice(0, 400));
  const [dl] = await Promise.all([p.waitForEvent("download"), p.click("#runControls button.teal")]);
  await dl.saveAs(path.join(out, "swapped.zip"));
  await p.waitForFunction(() => /Done in|Stopped/.test(document.querySelector("#runProgress").textContent), null, { timeout: 900000 });
  console.log("result:", (await p.textContent("#runResults")).replace(/\s+/g, " ").slice(0, 1500));
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
