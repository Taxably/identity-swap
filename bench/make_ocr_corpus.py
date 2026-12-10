"""Makes the hard-input corpus bench/ocr.js reads: one invented tax page, set in three typefaces,
degraded the ways real client files arrive. Every picture is saved as an 8-bit PNG after the
damage (JPEG artefacts included), because the node bench decodes PNG only; the browser reads the
JPEG itself. truth.json holds the page's text and the values a reader must get right.

    python bench/make_ocr_corpus.py <folder>
"""
import importlib.util
import io
import json
import os
import sys

import numpy as np
from PIL import Image, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location("scan", os.path.join(HERE, "..", "tests", "test_the_identity_swap_reads_and_repaints_a_scan.py"))
scan = importlib.util.module_from_spec(spec)
spec.loader.exec_module(scan)

VALUES = ["481-27-3306", "6021-4419", "555-0143", "QUILLFEATHER", "MARISOL", "0123456789"]


def jpeg(img, q):
    b = io.BytesIO()
    img.convert("RGB").save(b, "JPEG", quality=q)
    return Image.open(io.BytesIO(b.getvalue())).convert("RGB")


def photo(base, deg, blur, shade, noise, q):
    im = base.rotate(deg, resample=Image.BICUBIC, expand=True, fillcolor=(190, 190, 190)).filter(ImageFilter.GaussianBlur(blur))
    a = np.asarray(im).astype(float)
    a *= np.linspace(1 - shade, 1.05, a.shape[1])[None, :, None]
    a += np.random.default_rng(3).normal(0, noise, a.shape)
    return jpeg(Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)), q)


def bilevel(im, scale, cut):
    sm = im.resize((int(im.width * scale), int(im.height * scale)), Image.LANCZOS).convert("L").point(lambda v: 255 if v > cut else 0)
    return sm


def faded(im):
    a = np.asarray(im.convert("L")).astype(float)
    return Image.fromarray(np.clip(150 + a * 0.28 + np.random.default_rng(5).normal(0, 7, a.shape), 0, 255).astype(np.uint8))


def main(out):
    os.makedirs(out, exist_ok=True)
    base = scan._scan(signed=False)  # 200 dpi
    cases = {
        "clean": (base, 200),
        "jpeg_q35": (jpeg(base, 35), 200),
        "jpeg_q15": (jpeg(base, 15), 200),
        "phone_skew3": (photo(base, 3, 1.1, 0.35, 6, 70), 200),
        "phone_skew7_dim": (photo(base, 7, 1.6, 0.55, 9, 55), 200),
        "fax_100dpi": (bilevel(base, 0.5, 150), 100),
        "fax_150dpi_heavy": (bilevel(base, 0.75, 110), 150),
        "small_72dpi": (base.resize((base.width * 36 // 100, base.height * 36 // 100), Image.LANCZOS), 72),
        "faded": (faded(base), 200),
        "rot90": (base.rotate(90, expand=True), 200),
        "upside": (base.rotate(180), 200),
    }
    meta = {}
    for name, (im, dpi) in cases.items():
        im.convert("L" if im.mode in ("L", "1") else "RGB").save(os.path.join(out, name + ".png"))
        meta[name] = {"dpi": dpi}
    text = " ".join(t for _, _, t in scan.LINES)
    json.dump({"text": text, "values": VALUES, "rows": scan.ROWS, "cases": meta}, open(os.path.join(out, "truth.json"), "w"))
    print(len(cases), "pictures in", out)


if __name__ == "__main__":
    main(sys.argv[1])
