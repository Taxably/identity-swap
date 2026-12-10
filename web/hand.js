/* Handwriting on a picture: found by where it sits (under a printed column header such as Name,
 * Organization or Phone #), never by what a reader makes of it, then taken off the paper and
 * written again in a handwriting face (Kalam, SIL OFL, carried in the page) at the same size,
 * slant, tilt, pen colour and stroke weight. Nothing here reads the pen strokes: a cell the
 * readers turned to noise is caught as surely as one they read.
 *
 *   PDFSwapHand.find(res, up, prep, dpi)   -> the cells of handwriting under the headers
 *   PDFSwapHand.standInLength(h, kind)     -> about how many characters a cell holds
 *   PDFSwapHand.paint(img, prep, h, text, { erase, rand, how })  -> draws it (browser), or just erases
 */
const PDFSwapHand = (() => {
  const HEADERS = [
    ["name", ["name", "names", "client", "contact", "person"]],
    ["organization", ["organization", "organisation", "company", "agency", "employer", "firm", "affiliation", "org"]],
    ["phone", ["phone", "telephone", "tel", "cell", "mobile", "fax", "number"]],
    ["signature", ["signature", "signed", "sign"]],
    ["address", ["address", "street"]],
    ["email", ["email", "mail"]],
  ];
  const LABEL = { name: "Name", organization: "Organization", phone: "Phone", signature: "Signature", address: "Address", email: "Email" };
  // each kind of cell: how wide a character is as a share of the row's height (handwriting is
  // narrower in figures than in letters)
  const CHAR = { name: 0.42, organization: 0.4, phone: 0.43, signature: 0.5, address: 0.4, email: 0.38 };
  const edit = (a, b) => {
    const d = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) { let prev = d[0]; d[0] = i; for (let j = 1; j <= b.length; j++) { const t = d[j]; d[j] = Math.min(d[j] + 1, d[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = t; } }
    return d[b.length];
  };
  const wordText = (wd) => wd.syms.map((s) => s.c).join("").toLowerCase().replace(/[^a-z]/g, "");
  const kindOf = (t) => {
    if (t.length < 3) return null;
    for (const [kind, names] of HEADERS) for (const n of names) if (t === n || (t.length >= 5 && n.length >= 5 && edit(t, n) <= 1) || (t.length >= 8 && n.length >= 8 && edit(t, n) <= 2)) return kind;
    return null;
  };
  const median = (a) => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[s.length >> 1] : 0; };

  /** The printed headers of a table of handwritten entries: two or more on one line. */
  function headers(res) {
    // header words from every line, grouped by where they sit down the page (the readers cut a
    // header row into lines wherever a gap is wide)
    const all = [];
    for (const l of res.lines) for (const wd of l.words) { const k = kindOf(wordText(wd)); if (k && wd.conf >= 30) all.push({ kind: k, box: wd.box.slice() }); }
    all.sort((a, b) => a.box[1] - b.box[1]);
    const groups = [];
    for (const x of all) {
      const mid = (x.box[1] + x.box[3]) / 2, g = groups.find((q) => Math.abs(q.mid - mid) < (x.box[3] - x.box[1]) * 0.9);
      if (g) { g.hs.push(x); g.mid = (g.mid * (g.hs.length - 1) + mid) / g.hs.length; } else groups.push({ mid, hs: [x] });
    }
    const out = [];
    for (const g of groups) {
      const kinds = new Set(g.hs.map((x) => x.kind));
      if (kinds.size >= 2) out.push({ hs: g.hs.filter((x, i) => g.hs.findIndex((y) => y.kind === x.kind) === i), y1: Math.max(...g.hs.map((x) => x.box[3])) });
    }
    out.sort((a, b) => a.y1 - b.y1);
    return out[0] || null;
  }

  /** Long vertical rules (a grid or graph paper's, a margin line): ink that runs, within a pixel
   * either side, further down the page than any hand's stroke is tall. Marked as paper, like the
   * horizontal rules the reader's own pass removes. */
  function ruleColumns(prep, w, h, dpi) {
    const need = Math.max(40, Math.round(dpi * 0.35)), on = (x, y) => x >= 0 && x < w && prep.clean[y * w + x] < 170;
    const mark = new Uint8Array(w * h);
    for (let x = 0; x < w; x++) {
      let run = 0;
      for (let y = 0; y <= h; y++) {
        const hit = y < h && (on(x, y) || on(x - 1, y) || on(x + 1, y));
        if (hit) run++;
        else { if (run >= need) for (let k = y - run; k < y; k++) { for (let d = -1; d <= 1; d++) if (x + d >= 0 && x + d < w) mark[k * w + x + d] = 1; } run = 0; }
      }
    }
    return mark;
  }
  function withoutRules(prep, w, h, dpi) {
    if (prep._vr) return prep;
    const m = ruleColumns(prep, w, h, dpi);
    for (let k = 0; k < m.length; k++) if (m[k] && !prep.mask[k]) { prep.mask[k] = 1; prep.clean[k] = 255; }
    prep._vr = true;
    return prep;
  }

  function find(res, up, prep, dpi) {
    withoutRules(prep, up.w, up.h, dpi);
    const head = headers(res);
    if (!head) return [];
    const { w, h } = up, clean = prep.clean, hs = head.hs.sort((a, b) => a.box[0] - b.box[0]);
    // a Name header the readers lost (handwritten headers often are): the first column of a table
    // headed by an organization, phone or signature is the names
    if (!hs.some((x) => x.kind === "name") && hs[0].kind !== "name") {
      const y = Math.min(h - 1, head.y1 + 4);
      let left = w;
      for (let yy = y; yy < h; yy++) for (let x = 0; x < hs[0].box[0] - 4 && x < left; x++) if (clean[yy * w + x] < 150) { left = x; break; }
      const gap = hs[0].box[0] - left;
      if (left < w && gap > (hs[0].box[3] - hs[0].box[1]) * 3) hs.unshift({ kind: "name", box: [left, hs[0].box[1], left + (hs[0].box[2] - hs[0].box[0]) / 2, hs[0].box[3]], virtual: true });
    }
    const hh = median(hs.map((x) => x.box[3] - x.box[1])) || dpi * 0.1;
    const y0 = Math.min(h - 1, head.y1 + Math.round(hh * 0.3)), x0 = Math.max(0, Math.round(hs[0].box[0] - hh * 1.5));
    const ink = (x, y) => clean[y * w + x] < 150;
    // the column edges: where no ink falls from the first row to the last, between two headers
    const dens = new Float32Array(w);
    for (let y = y0; y < h; y++) for (let x = x0; x < w; x++) if (ink(x, y)) dens[x]++;
    const peak = Math.max(1, ...dens);
    const edges = [x0];
    for (let i = 1; i < hs.length; i++) {
      const a = hs[i - 1].box, b = hs[i].box, lo = Math.round(a[0] + (b[0] - a[0]) * 0.4), hi = Math.min(w - 1, Math.round(b[0] + (b[2] - b[0]) * 0.1));
      let best = -1, bestLen = 0, run = 0;
      for (let x = lo; x <= hi; x++) {
        if (dens[x] <= peak * 0.01) { run++; if (run > bestLen || (run === bestLen && x > best)) { bestLen = run; best = x - Math.floor(run / 2); } } else run = 0;
      }
      edges.push(bestLen >= Math.max(3, hh * 0.25) ? best : Math.round(b[0] - (b[0] - a[2]) * 0.4));
    }
    edges.push(w);
    const cells = [];
    hs.forEach((hd, c) => {
      const cx0 = edges[c], cx1 = edges[c + 1];
      const proj = new Float32Array(h);
      for (let y = y0; y < h; y++) { let n = 0; for (let x = cx0; x < cx1; x++) if (ink(x, y)) n++; proj[y] = n; }
      // rows: runs of inked scan lines, joined across a gap of a pixel or two
      const gap = Math.max(2, Math.round(hh * 0.12)), runs = [];
      let s = -1, last = -1;
      for (let y = y0; y <= h; y++) {
        const on = y < h && proj[y] > 0;
        if (on) { if (s < 0) s = y; last = y; } else if (s >= 0 && y - last > gap) { runs.push([s, last + 1]); s = -1; }
      }
      const med = median(runs.map((r) => r[1] - r[0]));
      // a run twice a row's height is two rows touching: cut at the thinnest scan line between
      const rows = [];
      for (const r of runs) {
        let parts = [r];
        if (med && r[1] - r[0] > 1.9 * med) {
          const n = Math.round((r[1] - r[0]) / med), pieces = [];
          let from = r[0];
          for (let k = 1; k < n; k++) {
            const c0 = Math.round(r[0] + ((r[1] - r[0]) * k) / n), win = Math.round(med * 0.35);
            let cut = c0, v = Infinity;
            for (let y = c0 - win; y <= c0 + win; y++) if (proj[y] < v) { v = proj[y]; cut = y; }
            pieces.push([from, cut]); from = cut;
          }
          pieces.push([from, r[1]]);
          parts = pieces;
        }
        rows.push(...parts);
      }
      const rowH = median(rows.map((r) => r[1] - r[0])) || hh;
      for (const [ry0, ry1] of rows) {
        // the ink's own box, without lone specks at either end
        const colInk = new Float32Array(cx1 - cx0);
        let total = 0;
        for (let y = ry0; y < ry1; y++) for (let x = cx0; x < cx1; x++) if (ink(x, y)) { colInk[x - cx0]++; total++; }
        let a = 0, b = colInk.length - 1;
        // a stroke stands several pixels tall in its column; a fragment of a tilted rule is two
        const solid2 = (i) => (colInk[i - 2] || 0) + (colInk[i - 1] || 0) + colInk[i] + (colInk[i + 1] || 0) + (colInk[i + 2] || 0) >= 12;
        while (a < b && !solid2(a)) a++;
        while (b > a && !solid2(b)) b--;
        if (b - a < Math.max(6, dpi * 0.05) || total < Math.max(20, 0.0006 * dpi * dpi) || ry1 - ry0 < Math.max(6, dpi * 0.03)) continue;
        let ty0 = ry1, ty1 = ry0;
        for (let y = ry0; y < ry1; y++) { let n = 0; for (let x = cx0 + a; x <= cx0 + b; x++) if (ink(x, y)) n++; if (n >= 3) { ty0 = Math.min(ty0, y); ty1 = Math.max(ty1, y + 1); } }
        if (ty1 - ty0 < 5) continue;
        const box = [cx0 + a, ty0, cx0 + b + 1, ty1];
        const bw = box[2] - box[0];
        cells.push({ kind: hd.kind, header: LABEL[hd.kind], box, rowH, col: c, ...describe(up, clean, ink, box, w) });
      }
    });
    // one writer's slant and pen colour hold down a column: each cell takes its column's median
    for (const c of cells) {
      const mates = cells.filter((o) => o.col === c.col);
      c.slant = Math.max(-15, Math.min(15, median(mates.map((o) => o.slant)))); c.stroke = median(mates.map((o) => o.stroke));
      c.ink = [0, 1, 2].map((k) => Math.round(median(mates.map((o) => o.ink[k]))));
      c.colXh = median(mates.map((o) => o.xh)); c.colRight = edges[c.col + 1]; c.dpi = dpi;
      // the writing follows the page's ruling: its tilt is one down the column
      c.tilt = median(mates.map((o) => o.tilt));
    }
    // a table the readers read nearly perfectly is typed (an incorporator's name and address, a
    // signature block), and the lettering path swaps what it holds: handwriting reads badly
    const words = res.lines.flatMap((l) => l.words);
    const confOf = (c) => { let t = 0, n = 0; for (const wd of words) { const b = wd.box; if (Math.min(b[2], c.box[2]) > Math.max(b[0], c.box[0]) && Math.min(b[3], c.box[3]) > Math.max(b[1], c.box[1])) { t += wd.conf * wd.syms.length; n += wd.syms.length; } } return n ? t / n : 0; };
    if (cells.length && median(cells.map(confOf)) >= 90) return [];
    cells.sort((p, q) => p.box[1] - q.box[1] || p.box[0] - q.box[0]);
    const seen = {};
    for (const c of cells) { seen[c.kind] = (seen[c.kind] || 0) + 1; c.n = seen[c.kind]; c.len = standInLength(c); }
    return cells;
  }

  /** What a cell's pen looks like: colour (the darkest fifth of its ink), stroke weight, slant
   * (how the ink's middle drifts from one scan line to the next) and the tilt of its baseline. */
  function describe(up, clean, ink, box, w) {
    const [x0, y0, x1, y1] = box, px = [];
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (ink(x, y)) px.push([clean[y * w + x], (y * w + x) * 4]);
    px.sort((p, q) => p[0] - q[0]);
    const dark = px.slice(0, Math.max(3, Math.round(px.length * 0.2))), col = [0, 0, 0];
    for (const [, i] of dark) { col[0] += up.data[i]; col[1] += up.data[i + 1]; col[2] += up.data[i + 2]; }
    const mid = [0, 0, 0], body = px.slice(0, Math.max(3, Math.round(px.length * 0.6)));
    for (const [, i] of body) { mid[0] += up.data[i]; mid[1] += up.data[i + 1]; mid[2] += up.data[i + 2]; }
    // the pen's own colour: the darkest ink, eased toward the body of its strokes (the darkest
    // pixels alone are the heaviest crossings and read blacker than the line looks)
    const color = col.map((v, k) => Math.round(0.6 * (v / dark.length) + 0.4 * (mid[k] / body.length)));
    // stroke: the shorter of the ink's run across and down, at a sample of its pixels
    const runs = [], step = Math.max(1, Math.floor(px.length / 400));
    for (let k = 0; k < px.length; k += step) {
      const i = px[k][1] / 4, x = i % w, y = (i - x) / w;
      let a = 1, b = 1;
      for (let d = 1; d < 14 && x - d >= 0 && ink(x - d, y); d++) a++;
      for (let d = 1; d < 14 && x + d < w && ink(x + d, y); d++) a++;
      for (let d = 1; d < 14 && y - d >= 0 && ink(x, y - d); d++) b++;
      for (let d = 1; d < 14 && y + d < up.h && ink(x, y + d); d++) b++;
      runs.push(Math.min(a, b));
    }
    const stroke = Math.max(1, median(runs));
    // slant: least squares of the ink's centre on its scan line
    let sw = 0, sy = 0, sx = 0, syy = 0, sxy = 0;
    for (let y = y0; y < y1; y++) { let n = 0, m = 0; for (let x = x0; x < x1; x++) if (ink(x, y)) { n++; m += x; } if (n >= 2) { const cx = m / n; sw += n; sy += n * y; sx += n * cx; syy += n * y * y; sxy += n * y * cx; } }
    const den = sw * syy - sy * sy, dxdy = den > 1e-6 ? (sw * sxy - sy * sx) / den : 0;
    const slant = Math.max(-25, Math.min(25, (Math.atan(-dxdy) * 180) / Math.PI));
    // baseline: the lowest ink in each slice, a robust line through the slices' medians
    const bins = [], bw = Math.max(6, Math.round((x1 - x0) / 12));
    for (let x = x0; x < x1; x += bw) { let low = -1; for (let y = y1 - 1; y >= y0 && low < 0; y--) for (let xx = x; xx < Math.min(x1, x + bw); xx++) if (ink(xx, y)) { low = y; break; } if (low >= 0) bins.push([x + bw / 2, low]); }
    const sl = [];
    for (let i = 0; i < bins.length; i++) for (let j = i + 1; j < bins.length; j++) sl.push((bins[j][1] - bins[i][1]) / (bins[j][0] - bins[i][0]));
    const tilt = Math.max(-12, Math.min(12, (Math.atan(median(sl)) * 180) / Math.PI));
    // x-height: the rows holding at least 40% of the busiest row's ink
    const rowInk = [];
    for (let y = y0; y < y1; y++) { let n = 0; for (let x = x0; x < x1; x++) if (ink(x, y)) n++; rowInk.push(n); }
    const top = Math.max(...rowInk) * 0.4, tall = rowInk.map((n, i) => (n >= top ? i : -1)).filter((i) => i >= 0);
    const xh = tall.length ? tall[tall.length - 1] - tall[0] + 1 : y1 - y0;
    // the baseline's height at the middle of the cell
    const lows = bins.map((b) => b[1]).sort((p, q) => p - q), baseY = lows.length ? lows[lows.length >> 1] : y1 - 1;
    return { ink: color, stroke, slant, tilt, xh, baseY };
  }

  /** About how many characters a cell holds, from its width and its column's row height. */
  function standInLength(c) {
    const n = (c.box[2] - c.box[0]) / (CHAR[c.kind] * c.rowH);
    return Math.max(3, Math.min(40, Math.round(n)));
  }

  // ---------------------------------------------------------------- drawing it again
  /** Erases the cell's ink (a texture taken from clean paper, the form's ruled lines kept) and,
   * in the browser with the face loaded, writes `text` in the same hand. Returns what it did. */
  function paint(img, prep, c, text, { erase, rand, how = "simulate", family = "IdSwapHand" }) {
    const W = img.w, H = img.h, padv = Math.max(3, Math.round(c.rowH * 0.14));
    withoutRules(prep, W, H, c.dpi || 130);
    const box = [Math.max(0, c.box[0] - padv), Math.max(0, c.box[1] - padv), Math.min(W, c.box[2] + padv), Math.min(H, c.box[3] + padv)];
    // the paper first: twice if ink is still there (a stroke the box's edge cut)
    const left = () => { let n = 0; for (let y = box[1]; y < box[3]; y++) for (let x = box[0]; x < box[2]; x++) { const k = y * W + x; if (prep.mask[k]) continue; const i = k * 4, v = (img.data[i] * 77 + img.data[i + 1] * 150 + img.data[i + 2] * 29) >> 8; if (v < prep.bg[k] - 70) n++; } return n; };
    eraseInk(img, prep, box, c, rand, 0);
    let leftInk = left();
    if (leftInk) { eraseInk(img, prep, box, c, rand, 2); leftInk = left(); }
    const out = { box, leftInk, drawn: false };
    if (how !== "simulate" || !text || typeof OffscreenCanvas === "undefined") return out;
    const ok = typeof document !== "undefined" && document.fonts && document.fonts.check("20px " + family);
    if (!ok) return out;
    const layer = draw(c, text, family, rand);
    if (!layer) return out;
    // multiply the pen's colour over the paper: the form's lines show through the strokes
    const ox = Math.round(c.box[0] - layer.padX), oy = Math.round(c.baseY - layer.base);
    // the new writing's own extent joins the box (the only place the picture may change)
    out.box = [Math.min(box[0], Math.max(0, ox + layer.ink[0])), Math.min(box[1], Math.max(0, oy + layer.ink[1])), Math.max(box[2], Math.min(W, ox + layer.ink[2] + 1)), Math.max(box[3], Math.min(H, oy + layer.ink[3] + 1))];
    for (let y = 0; y < layer.h; y++) for (let x = 0; x < layer.w; x++) {
      const a = layer.alpha[y * layer.w + x];
      if (a <= 0.01) continue;
      const X = ox + x, Y = oy + y;
      if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
      const i = (Y * W + X) * 4;
      for (let k = 0; k < 3; k++) img.data[i + k] = img.data[i + k] * (1 - 0.88 * a * (1 - c.ink[k] / 255));
    }
    out.drawn = true;
    return out;
  }

  /** The ink and its soft edge (not the box around it) given the paper's colour back: each pixel
   * from the paper either side of it on its own row (so the form's ruled lines carry on through
   * it), else above and below, with the paper's grain. Everything else on the page stays. */
  function eraseInk(img, prep, box, c, rand, grow) {
    const W = img.w, H = img.h, [x0, y0, x1, y1] = box, o = img.orig, d = img.data;
    const r = Math.max(2, Math.round(c.stroke * 0.9 + 1.5)) + grow, bw = x1 - x0, bh = y1 - y0;
    const lum = (i) => (o[i] * 77 + o[i + 1] * 150 + o[i + 2] * 29) >> 8, slope = Math.tan((c.tilt * Math.PI) / 180);
    const ink = new Uint8Array(bw * bh);
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const k = y * W + x; if (!prep.mask[k] && prep.clean[k] < 215) ink[(y - y0) * bw + (x - x0)] = 1; }
    const grown = new Uint8Array(bw * bh);
    for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) if (ink[y * bw + x]) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { const yy = y + dy, xx = x + dx; if (yy >= 0 && yy < bh && xx >= 0 && xx < bw && dx * dx + dy * dy <= r * r + 1) grown[yy * bw + xx] = 1; }
    const free = (x, y) => x >= 0 && y >= 0 && x < W && y < H && !(x >= x0 && x < x1 && y >= y0 && y < y1 && grown[(y - y0) * bw + (x - x0)]) && lum((y * W + x) * 4) >= prep.bg[y * W + x] - 26;
    // the paper's own colour near the ink (never grey: on blue, orange or green paper a grey
    // fill shows): the mean of the free pixels in and around the box, for where nothing nearer is
    const sum = [0, 0, 0];
    let np = 0;
    for (let y = Math.max(0, y0 - 12); y < Math.min(H, y1 + 12); y += 2) for (let x = Math.max(0, x0 - 12); x < Math.min(W, x1 + 12); x += 2) if (free(x, y) && !prep.mask[y * W + x]) { const i = (y * W + x) * 4; sum[0] += o[i]; sum[1] += o[i + 1]; sum[2] += o[i + 2]; np++; }
    const paperColor = np ? sum.map((v) => v / np) : [255, 255, 255];
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      if (!grown[(y - y0) * bw + (x - x0)]) continue;
      const out = [0, 0, 0];
      let have = 0;
      const take = (xx, yy) => { const i = (yy * W + xx) * 4; out[0] += o[i]; out[1] += o[i + 1]; out[2] += o[i + 2]; have++; };
      let L = -1, R = -1;
      // along the ruling's tilt, so a rule through the ink carries on through it
      const yAt = (k) => Math.round(y + k * slope);
      for (let k = 1; k <= 90 && L < 0; k++) if (free(x - k, yAt(-k))) L = k;
      for (let k = 1; k <= 90 && R < 0; k++) if (free(x + k, yAt(k))) R = k;
      if (L > 0 && R > 0 && L + R <= 120) {
        // between the two, blended by distance (the line's own paper, rule and all)
        const t = L / (L + R), a = ((yAt(-L) * W + x - L) * 4), b = ((yAt(R) * W + x + R) * 4);
        for (let k = 0; k < 3; k++) out[k] = o[a + k] * (1 - t) + o[b + k] * t;
        have = 1;
      } else {
        for (let k = 1; k <= 14 && have < 2; k++) { if (free(x, y - k)) take(x, y - k); if (free(x, y + k)) take(x, y + k); }
        if (!have) { out[0] = paperColor[0]; out[1] = paperColor[1]; out[2] = paperColor[2]; have = 1; }
      }
      const z = 0, i = (y * W + x) * 4;
      for (let k = 0; k < 3; k++) d[i + k] = Math.max(0, Math.min(255, out[k] / have + z));
    }
  }
  /** A signature signed again: the ink in `box` (a signature above a printed name) comes off the
   * paper and the stand-in name is written in its place, in the original's pen colour, slant and
   * tilt. The line it was signed on stays. Short signatures keep to an initial and the surname. */
  function sign(img, prep, dpi, box, text, { erase, rand, how = "simulate", family = "IdSwapHand" }) {
    const W = img.w, H = img.h;
    withoutRules(prep, W, H, dpi);
    const clean = prep.clean, ink = (x, y) => clean[y * W + x] < 150, raw = (x, y) => img.data[(y * W + x) * 4 + 1] < 150;
    let [x0, y0, x1, y1] = [Math.max(0, box[0]), Math.max(0, box[1]), Math.min(W, box[2]), Math.min(H, box[3])];
    // the line it was signed on: a row inked across nearly the whole width; the signature ends above it
    const rule = [];
    for (let y = y0; y < Math.min(H, y1 + Math.max(8, Math.round((y1 - y0) * 1.2))); y++) { let n = 0; for (let x = x0; x < x1; x++) if (raw(x, y)) n++; if (n >= 0.85 * (x1 - x0)) rule.push(y); }
    if (rule.length) y1 = Math.min(y1, rule[0]);
    let a = x1, b = x0, t = y1, d2 = y0, n = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (ink(x, y)) { n++; if (x < a) a = x; if (x > b) b = x; if (y < t) t = y; if (y > d2) d2 = y; }
    if (n < 15 || b - a < 6) return null;
    // the whole signature: the ink carries on past the marks the reader found (an initial and a
    // flourish found, the surname read as text), so the box grows along it, within the line it
    // was signed on and across gaps no wider than half its height
    {
      const gap = Math.max(14, Math.round((d2 - t) * 2.5)), tw0 = b - a;
      let lo = Math.max(0, a - Math.round(tw0 * 1.5)), hi = Math.min(W - 1, b + Math.round(tw0 * 1.5));
      if (rule.length) {
        const ry = rule[0]; let l = Math.round((a + b) / 2), r = l;
        while (l > 0 && (raw(l - 1, ry) || raw(l - 2, ry) || raw(l - 3, ry))) l--;
        while (r < W - 1 && (raw(r + 1, ry) || raw(r + 2, ry) || raw(r + 3, ry))) r++;
        lo = l; hi = r;
      }
      const col = (x) => { for (let y = t; y <= d2; y++) if (ink(x, y)) return true; return false; };
      for (let x = b + 1, quiet = 0; x <= hi && quiet <= gap; x++) { if (col(x)) { b = x; quiet = 0; } else quiet++; }
      for (let x = a - 1, quiet = 0; x >= lo && quiet <= gap; x--) { if (col(x)) { a = x; quiet = 0; } else quiet++; }
      // the surname stands taller than an initial: the box grows up (and down to the line) along ink
      // too, as far as a blank band as high as a fifth of the writing
      const row = (y) => { for (let x = a; x <= b; x++) if (ink(x, y)) return true; return false; }, bandMax = Math.max(6, Math.round((d2 - t) * 0.2));
      for (let y = t - 1, quiet = 0; y >= Math.max(0, t - 3 * (d2 - t)) && quiet <= bandMax; y--) { if (row(y)) { t = y; quiet = 0; } else quiet++; }
      for (let y = d2 + 1, quiet = 0; y < (rule.length ? rule[0] - 1 : y1) && quiet <= bandMax; y++) { if (row(y)) { d2 = y; quiet = 0; } else quiet++; }
      x0 = Math.min(x0, a); x1 = Math.max(x1, b + 1);
    }
    if (globalThis.PDFSWAP_TRACE) console.log("TRACE signbox in=" + box.map(Math.round).join(",") + " rules=" + rule.length + " rule0=" + (rule[0] || 0) + " tight=" + [a, t, b, d2].join(",") + " ruleX=" + (typeof lo !== "undefined" ? lo : ""));
    const tight = [a, t, b + 1, d2 + 1], tw = tight[2] - tight[0], th = tight[3] - tight[1];
    const c = { kind: "signature", box: tight, rowH: th, dpi, ...describe(img.orig ? { data: img.orig, h: H, w: W } : img, clean, ink, tight, W) };
    c.colXh = Math.max(c.xh, 0.42 * th); c.colRight = Math.min(W, tight[2] + tw * 0.2);
    // as long as the writing was: a full name where it had room, an initial and the surname where it did not
    const words = text.trim().split(/\s+/), full = words.join(" "), short = words.length > 1 ? words[0][0] + ". " + words[words.length - 1] : full;
    const fits = tw / (CHAR.signature * Math.max(th * 0.6, c.xh)) >= full.length * 0.8;
    const saved = rule.map((y) => [y, Array.from({ length: Math.min(W, x1 + 12) - Math.max(0, x0 - 12) }, (_, i) => { const k = (y * W + Math.max(0, x0 - 12) + i) * 4; return [img.data[k], img.data[k + 1], img.data[k + 2], img.data[k + 3]]; })]);
    const got = paint(img, prep, c, fits ? full : short, { erase, rand, how });
    // the line is as it was
    for (const [y, row] of saved) row.forEach((px, i) => { const k = (y * W + Math.max(0, x0 - 12) + i) * 4; img.data[k] = px[0]; img.data[k + 1] = px[1]; img.data[k + 2] = px[2]; img.data[k + 3] = px[3]; });
    return got;
  }

  const gauss = (rand) => { const u = rand() || 1e-9, v = rand(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };

  /** The text as handwriting: letter by letter with a little jitter, at the cell's height, slant
   * and stroke, as wide as the original, along its baseline's tilt. Alpha, soft-edged. */
  function draw(c, text, family, rand) {
    const bw = c.box[2] - c.box[0], cv = new OffscreenCanvas(8, 8), cx = cv.getContext("2d", { willReadFrequently: true });
    // one size down the whole column: the face's x-height is the column's median x-height
    cx.font = "100px " + family;
    const xr = Math.max(0.2, cx.measureText("x").actualBoundingBoxAscent / 100);
    let size = Math.max(6, (c.colXh || c.xh) / xr);
    const width = (px) => { cx.font = px + "px " + family; return cx.measureText(text).width; };
    // never past the column (the next column's writing starts there)
    const room = Math.max(bw, (c.colRight || c.box[2] + bw) - c.box[0] - 8);
    if (width(size) > room) size = Math.max(6, size * (room / width(size)));
    cx.font = size + "px " + family;
    const letters = [...text], adv = [];
    let prefix = "";
    for (const ch of letters) { const before = cx.measureText(prefix).width; prefix += ch; adv.push(cx.measureText(prefix).width - before); }
    const natural = adv.reduce((s2, v) => s2 + v, 0);
    // the spacing is the face's own, eased a little toward the original's width (never more than
    // 4% of the size a letter), so every line down the column is spaced alike
    const spread = letters.length > 1 ? Math.max(-size * 0.04, Math.min(size * 0.04, (bw - natural) / (letters.length - 1))) : 0;
    const pad = Math.ceil(size * 0.7), lw = Math.ceil(natural + spread * letters.length + pad * 2), lh = Math.ceil(size * 3 + pad * 2);
    cv.width = lw; cv.height = lh;
    const g = cv.getContext("2d", { willReadFrequently: true });
    g.clearRect(0, 0, lw, lh);
    g.font = size + "px " + family; g.fillStyle = "#000"; g.textBaseline = "alphabetic";
    const jit = Math.min(1.5, size * 0.05), tilt = (c.tilt * Math.PI) / 180, skew = Math.tan(((c.slant - 4) * Math.PI) / 180);
    const base = Math.round(pad + size * 1.6);
    let x = pad;
    letters.forEach((ch, i) => {
      g.save();
      const dy = (rand() * 2 - 1) * jit, rot = ((rand() * 2 - 1) * 1.5 * Math.PI) / 180;
      g.translate(x + adv[i] / 2, base + dy + (x - pad - natural / 2) * Math.tan(tilt));
      g.rotate(rot + tilt);
      g.transform(1, 0, -skew, 1, 0, 0);
      g.fillText(ch, -adv[i] / 2, 0);
      g.restore();
      x += adv[i] + spread;
    });
    // 0.5 px of softness, like a pen on paper
    const soft = new OffscreenCanvas(lw, lh), s2 = soft.getContext("2d", { willReadFrequently: true });
    s2.filter = "blur(0.5px)"; s2.drawImage(cv, 0, 0);
    const d = s2.getImageData(0, 0, lw, lh).data, alpha = new Float32Array(lw * lh);
    let a0 = lw, b0 = lh, a1 = 0, b1 = 0;
    for (let y = 0; y < lh; y++) for (let xx = 0; xx < lw; xx++) { const v = d[(y * lw + xx) * 4 + 3] / 255; alpha[y * lw + xx] = v; if (v > 0.1) { a0 = Math.min(a0, xx); a1 = Math.max(a1, xx); b0 = Math.min(b0, y); b1 = Math.max(b1, y); } }
    return { w: lw, h: lh, alpha, padX: pad, base, ink: [a0, b0, a1, b1] };
  }

  return { find, standInLength, paint, sign, headers, kindOf, LABEL };
})();
globalThis.PDFSwapHand = PDFSwapHand;
if (typeof module !== "undefined") module.exports = PDFSwapHand;
