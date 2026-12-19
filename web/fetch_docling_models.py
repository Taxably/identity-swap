"""Fetch the OCR models docling's RapidOCR engine runs, for build.py to put inside the page.

    python fetch_docling_models.py <folder>

Docling 2.159 reads scans with RapidOCR 3.10, whose default models are PP-OCRv6's small detector
and small recogniser. Each comes from RapidOCR 3.10.0's own model store, at the address its
default_models.yaml names, and is checked against the SHA-256 that file pins. PP-OCRv6 keeps the
recogniser's characters inside the model (its "character" metadata) rather than in a file beside
it, as RapidOCR reads them; they are written out here as ppocrv6_dict.txt, held to a SHA-256 pinned
here. A file already in the folder with the right digest is kept.
"""

from __future__ import annotations

import hashlib
import os
import sys
import urllib.request

STORE = "https://www.modelscope.cn/models/RapidAI/RapidOCR/resolve/v3.10.0/"
MODELS = {
    # PP-OCRv6's small detector: finds every line of text on a page
    "PP-OCRv6_det_small.onnx": ("onnx/PP-OCRv6/det/PP-OCRv6_det_small.onnx",
                                "090f04abcd9d9a7498bc4ebf677e4cb9bdce1fe4197ddb7e529f1ef44e1ff94f"),
    # PP-OCRv6's small recogniser (Latin and Chinese scripts, English among them)
    "PP-OCRv6_rec_small.onnx": ("onnx/PP-OCRv6/rec/PP-OCRv6_rec_small.onnx",
                                "6f327246b50388f3c176ae304bd95767ea6dc0c9ae92153ef8cbe210b3c14884"),
}
# the characters the recogniser reads, one a line, as its "character" metadata holds them
DICT = ("ppocrv6_dict.txt", "PP-OCRv6_rec_small.onnx", "f7aa897ca828a4c7c9e2739c30f9161a33306d532f020bcdb91dcfb664a5507e")


def digest(path: str) -> str:
    with open(path, "rb") as fh:
        return hashlib.sha256(fh.read()).hexdigest()


def _varint(b: bytes, i: int):
    n = s = 0
    while True:
        c = b[i]
        i += 1
        n |= (c & 0x7F) << s
        s += 7
        if c < 0x80:
            return n, i


def _fields(b: bytes):
    """The top-level fields of a protocol buffer message: (number, wire type, value)."""
    i = 0
    while i < len(b):
        key, i = _varint(b, i)
        num, wt = key >> 3, key & 7
        if wt == 0:
            v, i = _varint(b, i)
        elif wt == 1:
            v, i = b[i:i + 8], i + 8
        elif wt == 2:
            n, i = _varint(b, i)
            v, i = b[i:i + n], i + n
        elif wt == 5:
            v, i = b[i:i + 4], i + 4
        else:
            raise ValueError("unexpected wire type %d" % wt)
        yield num, wt, v


def metadata(onnx_path: str) -> dict:
    """An ONNX model's metadata_props (ModelProto field 14: key 1, value 2), read without onnx."""
    with open(onnx_path, "rb") as fh:
        data = fh.read()
    out = {}
    for num, wt, v in _fields(data):
        if num == 14 and wt == 2:
            kv = {n: x for n, w, x in _fields(v) if w == 2}
            out[kv.get(1, b"").decode("utf-8")] = kv.get(2, b"").decode("utf-8")
    return out


def main() -> int:
    if len(sys.argv) != 2:
        print(__doc__)
        return 2
    out = sys.argv[1]
    os.makedirs(out, exist_ok=True)
    for name, (rel, want) in MODELS.items():
        path = os.path.join(out, name)
        if os.path.exists(path) and digest(path) == want:
            continue
        with urllib.request.urlopen(STORE + rel) as r, open(path + ".part", "wb") as fh:
            fh.write(r.read())
        got = digest(path + ".part")
        if got != want:
            os.remove(path + ".part")
            raise SystemExit("%s is not the pinned file (sha256 %s, expected %s)" % (name, got, want))
        os.replace(path + ".part", path)
    name, model, want = DICT
    path = os.path.join(out, name)
    with open(path + ".part", "wb") as fh:
        fh.write(metadata(os.path.join(out, model))["character"].encode("utf-8"))
    got = digest(path + ".part")
    if got != want:
        os.remove(path + ".part")
        raise SystemExit("%s is not the pinned dictionary (sha256 %s, expected %s)" % (name, got, want))
    os.replace(path + ".part", path)
    print("%s: %s" % (out, ", ".join([*MODELS, name])))
    return 0


if __name__ == "__main__":
    sys.exit(main())
