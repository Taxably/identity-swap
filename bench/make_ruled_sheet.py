"""A synthetic yellow legal pad: printed column headers (Name, Organization, Phone #) over rows
of pen-written entries that no reader can make out (warped, joined italic strokes), blue rules,
a tilt, paper grain and JPEG. Every name and number is made up.

    python bench/make_ruled_sheet.py <out folder>   ->  sheet.jpg and sheet.json (where the cells are)
"""
import json, os, random, sys
from PIL import Image, ImageDraw, ImageFont, ImageFilter, ImageChops
import numpy as np

ROWS = [("Kerry Reese", "Univ Idaho", "885-6435"), ("Wayne Minshall", "ISU", "236-2236"), ("Ernie Ables", "UI", "885-6441"),
        ("Ruth Monahan", "USFS Payette NF", "634-1457"), ("Bob Rieser", "USFS Payette", "634-1469"), ("Jim Peek", "UI", "885-6434"),
        ("Oz Garton", "UI", "885-7426"), ("Greg Hayward", "UI", "885-6434"), ("Steve Bunting", "UI", "885-7103")]


def hand(text, h, rnd, ink=(30, 40, 120)):
    f = ImageFont.truetype("/usr/share/fonts/truetype/freefont/FreeSerifItalic.ttf", int(h * 0.9))
    w = int(f.getlength(text)) + 30
    layer = Image.new("L", (w, h * 2), 0)
    x = 6
    for ch in text:
        g = Image.new("L", (int(h * 1.4), h * 2), 0)
        ImageDraw.Draw(g).text((4, h * 0.35 + rnd.uniform(-3, 3)), ch, font=f, fill=255)
        g = g.rotate(rnd.uniform(-14, 14), resample=Image.BICUBIC)
        layer.paste(255, (x, 0), g)
        x += int(f.getlength(ch) * rnd.uniform(0.72, 0.9))
    a = np.array(layer.crop((0, 0, x + 14, h * 2))).astype(float)
    # warp the strokes so they read as a hand, not a typeface
    rows = np.arange(a.shape[0])[:, None]; cols = np.arange(a.shape[1])[None, :]
    sh = (3.5 * np.sin(cols / 9.0 + rnd.uniform(0, 6)) + 2 * np.sin(cols / 3.1)).astype(int)
    out = np.zeros_like(a)
    for c in range(a.shape[1]):
        out[:, c] = np.roll(a[:, c], int(sh[0, c]))
    img = Image.fromarray(out.astype("uint8")).filter(ImageFilter.GaussianBlur(0.7))
    return img


PAPERS = {"yellow": ((250, 240, 130), (120, 150, 225)), "white": ((252, 252, 250), (120, 150, 225)), "blue": ((176, 206, 240), (90, 110, 170)),
          "orange": ((248, 196, 140), (190, 110, 80)), "green": ((190, 230, 180), (90, 150, 110)), "grid": ((250, 250, 246), (150, 190, 230))}


def main(out, kind="yellow"):
    PAPER, RULE = PAPERS[kind]
    rnd = random.Random(7)
    W, H = 1100, 1450
    paper = np.zeros((H, W, 3), float); paper[:] = PAPER
    paper += np.random.RandomState(3).normal(0, 4, (H, W, 1))
    img = Image.fromarray(np.clip(paper, 0, 255).astype("uint8"))
    d = ImageDraw.Draw(img)
    for y in range(200, H, 52): d.line([(0, y), (W, y)], fill=RULE, width=2)
    if kind == "grid":
        for x in range(40, W, 52): d.line([(x, 200), (x, H)], fill=RULE, width=1)
    d.line([(170, 0), (170, H)], fill=(220, 90, 90), width=2)
    pf = ImageFont.truetype("/usr/share/fonts/truetype/freefont/FreeSans.ttf", 34)
    heads = [("Name", 200), ("Organization", 520), ("Phone #", 860)]
    for t, x in heads: d.text((x, 120), t, font=pf, fill=(20, 20, 60))
    cells = []
    for r, row in enumerate(ROWS):
        y = 215 + r * 52 * 1
        for (t, x), val in zip(heads, row):
            lay = hand(val, 40, rnd)
            layer = Image.new("RGB", lay.size, (35, 45, 130))
            img.paste(layer, (x + 4, y - 30), lay.point(lambda v: int(v * 0.95)))
            cells.append({"kind": t.lower().split()[0].replace("phone", "phone"), "row": r, "value": val, "at": [x + 4, y - 30, x + 4 + lay.size[0], y + 40]})
    img = img.rotate(1.6, resample=Image.BICUBIC, fillcolor=PAPER)
    os.makedirs(out, exist_ok=True)
    img.save(os.path.join(out, "sheet_%s.jpg" % kind), quality=82)
    json.dump({"rows": ROWS, "cells": cells}, open(os.path.join(out, "sheet_%s.json" % kind), "w"))
    print("wrote", out)


if __name__ == "__main__":
    for name in (sys.argv[2:] or list(PAPERS)):
        main(sys.argv[1], name)
