"""The identity swap page takes the people off a health insurance card: the member, the dependents
the card lists, the member ID, the group number and the employer the plan is written for are
swapped, the barcode on its back is blanked, and what the card prints of the insurer (its phone
numbers, its claims address, its RxBIN and payer ID) is left as it is.

A card is drawn here, front and back side by side as a member's portal prints them, at 300 dpi: its
print set by pdfium in the standard faces, and on the back a code drawn the way a PDF417 code is
(a start bar, rows of codewords of 17 modules, a stop bar), from random modules. Every name and
number on it is invented. tests/identity_swap_id_card_probe.js runs web/ in node over a folder
holding it, through the page's own read, find and choose, and swap and check, with the OCR engines
taken out of the built page. What is held:

  * the picture is told for a health card (not a driver licence), and its barcode is found where it
    was drawn, start and stop bars included
  * the member, every dependent, the member ID, the group number (printed with a space in it), the
    birth date and the employer are found from the card as read
  * the insurer's phone numbers, claims address, RxBIN, payer ID and plan name are not swapped
  * the copy is written with every check passed; read again apart from those checks it holds none
    of the people or their numbers, and no ink of the barcode is left
  * every pixel outside the painted words and the barcode is the card's own

Skipped where node is absent. Takes a minute or two: Tesseract runs in one thread.
"""

import json
import os
import shutil
import subprocess

import numpy as np
import pypdfium2
import pytest
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PROBE = os.path.join(ROOT, "tests", "identity_swap_id_card_probe.js")
PAGE = os.path.join(ROOT, "identity-swap.html")

W, H = 2100, 780
FRONT, BACK = (20, 110, 1032, 748), (1068, 110, 2080, 748)
MODULE, ROW = 4, 12                 # the barcode's module and row, in pixels
BAR_AT = (1110, 150)                # its top left corner
OLD = ["TOMAS", "WEXLER", "LENA", "OWEN", "IRIS", "948217360", "512377", "BRIGHTWATER", "04/19/1981"]
INSURER = ["866-555-0134", "888-555-0172", "7781", "Salt Lake", "610279", "87726", "Summit"]
PRINT = [
    # (x, baseline y from the top, font, size, colour, text)
    (40, 44, "F1", 30, "K", "Tomas Wexler's Medical ID Card as of 03/01/2027"),
    (40, 88, "F1", 26, "K", "DOB 04/19/1981"),
    (50, 175, "F1", 40, "B", "Summit Health"),
    (50, 240, "F2", 22, "B", "Member:"), (200, 240, "F1", 30, "K", "TOMAS K WEXLER"),
    (50, 290, "F2", 22, "B", "Member ID:"), (200, 290, "F1", 30, "K", "948217360"),
    (560, 290, "F2", 22, "B", "Group Number:"), (760, 290, "F1", 30, "K", "512 377"),
    (50, 340, "F2", 22, "B", "Dependents"),
    (50, 380, "F1", 28, "K", "LENA WEXLER"), (560, 380, "F2", 24, "K", "Brightwater Holdings, Inc."),
    (50, 420, "F1", 28, "K", "OWEN T WEXLER"),
    (50, 460, "F1", 28, "K", "IRIS M WEXLER"), (560, 460, "F2", 24, "B", "Eff Dt 01/01/2027  Payer ID 87726"),
    (560, 510, "F2", 22, "B", "RxBIN: 610279"),
    (560, 545, "F2", 22, "B", "RxPCN: 9999"),
    (560, 580, "F2", 22, "B", "RxGrp: SUMMIT"),
    (50, 630, "F2", 24, "K", "Summit Choice Plus-HSA"),
    (50, 670, "F2", 18, "K", "Underwritten by Summit Health Insurance Company"),
    (50, 715, "F2", 18, "K", "THE QUICK BROWN FOX JUMPS OVER THE LAZY DOG 0123456789"),
    (1100, 300, "F2", 22, "K", "This card does not guarantee coverage. Call or visit to verify benefits."),
    (1100, 350, "F2", 24, "B", "For Members:"), (1320, 350, "F2", 24, "K", "summithealth.example"), (1800, 350, "F2", 24, "K", "866-555-0134"),
    (1100, 400, "F2", 24, "B", "Medical Claims:"), (1320, 400, "F2", 24, "K", "PO Box 7781, Salt Lake City UT 84106-3932"),
    (1100, 450, "F2", 24, "B", "For Pharmacists:"), (1320, 450, "F2", 24, "K", "888-555-0172"),
    (1100, 620, "F2", 18, "K", "PACK MY BOX WITH FIVE DOZEN LIQUOR JUGS  pack my box with five dozen liquor jugs"),
    (1100, 660, "F2", 18, "K", "the quick brown fox jumps over the lazy dog 0123456789"),
]
COLOURS = {"B": "0.12 0.22 0.58", "K": "0.08 0.08 0.12"}


def _print_layer():
    def esc(t):
        return t.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
    ops = "".join("BT %s rg /%s %d Tf %d %d Td (%s) Tj ET\n" % (COLOURS[c], f, s, x, H - y, esc(t)) for x, y, f, s, c, t in PRINT)
    fonts = {"F1": "Helvetica-Bold", "F2": "Helvetica"}
    objs = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 %d %d] /Contents 4 0 R /Resources << /Font << " % (W, H)
        + b" ".join(b"/%s %d 0 R" % (k.encode(), 5 + i) for i, k in enumerate(fonts)) + b" >> >> >>",
        b"<< /Length %d >>\nstream\n%s\nendstream" % (len(ops), ops.encode("latin-1")),
    ] + [b"<< /Type /Font /Subtype /Type1 /BaseFont /%s /Encoding /WinAnsiEncoding >>" % v.encode() for v in fonts.values()]
    out, offsets = bytearray(b"%PDF-1.4\n"), []
    for n, body in enumerate(objs, 1):
        offsets.append(len(out))
        out += b"%d 0 obj\n%s\nendobj\n" % (n, body)
    xref = len(out)
    out += b"xref\n0 %d\n0000000000 65535 f \n" % (len(objs) + 1) + b"".join(b"%010d 00000 n \n" % o for o in offsets)
    out += b"trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n" % (len(objs) + 1, xref)
    page = pypdfium2.PdfDocument(bytes(out))[0]
    return page.render(scale=1, fill_color=(0, 0, 0, 0)).to_pil().convert("RGBA")


def _codeword(rng):
    """Eight bars and spaces, each one to six modules wide, seventeen modules in all."""
    while True:
        parts = rng.integers(1, 7, size=8)
        if parts.sum() == 17:
            return list(parts)


def _barcode(d):
    """A code drawn as PDF417 is: start bars, four codewords a row, stop bars. Returns its box."""
    rng = np.random.default_rng(417)
    start, stop = [8, 1, 1, 1, 1, 1, 1, 3], [7, 1, 1, 3, 1, 1, 1, 2, 1]
    x0, y0 = BAR_AT
    rows = 8
    for r in range(rows):
        x, dark = x0, True
        for part in start + sum((_codeword(rng) for _ in range(4)), []) + stop:
            if dark:
                d.rectangle((x, y0 + r * ROW, x + part * MODULE - 1, y0 + (r + 1) * ROW - 1), fill=(0, 0, 0))
            x += part * MODULE
            dark = not dark
    return (x0, y0, x, y0 + rows * ROW)


def _card():
    card = Image.new("RGB", (W, H), (255, 255, 255))
    d = ImageDraw.Draw(card)
    for box in (FRONT, BACK):
        d.rounded_rectangle(box, radius=24, outline=(60, 60, 60), width=3)
    bar = _barcode(d)
    card = card.convert("RGBA")
    card.alpha_composite(_print_layer())
    return card.convert("RGB"), bar


@pytest.fixture(scope="module")
def probe(tmp_path_factory):
    node = shutil.which("node")
    if not node:
        pytest.skip("node not installed - the page's reader cannot be run here")
    d = tmp_path_factory.mktemp("healthcard")
    folder = d / "in" / "Client 0417" / "2025"
    folder.mkdir(parents=True)
    card, bar = _card()
    card.save(folder / "insurance card.png", dpi=(300, 300))
    r = subprocess.run([node, PROBE, PAGE, str(d / "in"), str(d / "out")], capture_output=True, text=True, encoding="utf-8", timeout=1200)
    assert r.returncode == 0, r.stderr
    out = json.loads(r.stdout)
    out["original"] = str(folder / "insurance card.png")
    out["bar"] = bar
    return out


def _card_of(probe):
    return next(c for c in probe["cards"] if c["path"].endswith("insurance card.png"))


def test_the_card_is_told_for_a_health_card_and_its_barcode_is_found(probe):
    card = _card_of(probe)
    assert card["healthCard"] and not card["idCard"], card["text"]
    x0, y0, x1, y1 = probe["bar"]
    assert len(card["barcodes"]) == 1, card["barcodes"]
    b = card["barcodes"][0]
    # the whole code, start and stop bars too, and little of the card around it
    assert b[0] <= x0 and b[1] <= y0 and b[2] >= x1 and b[3] >= y1, (b, probe["bar"])
    assert b[0] >= x0 - 20 and b[1] >= y0 - 20 and b[2] <= x1 + 20 and b[3] <= y1 + 20, (b, probe["bar"])


def test_the_people_and_their_numbers_are_found(probe):
    found = {(i["kind"], i["display"]) for i in probe["items"]}
    names = {i["display"].upper() for i in probe["items"] if i["kind"] in ("name", "cardname")}
    assert {"TOMAS", "WEXLER", "LENA", "OWEN", "IRIS"} <= names, sorted(found)
    assert ("idnum", "948217360") in found, sorted(found)
    assert ("idnum", "512 377") in found, sorted(found)
    assert ("dob", "04/19/1981") in found, sorted(found)
    assert any(i["kind"] == "business" and i["display"] == "Brightwater" for i in probe["items"]), sorted(found)


def test_the_insurers_details_are_left_as_they_are(probe):
    finds = " | ".join(r["find"] for r in probe["rows"]).lower()
    kept = [v for v in INSURER if v.lower() in finds]
    assert not kept, kept


def test_the_copy_is_written_checked_and_holds_none_of_the_people(probe):
    card = _card_of(probe)
    assert card["result"] == "swapped", (card["result"], card["why"])
    assert all(c["passed"] for c in card["checks"]), card["checks"]
    assert any("barcode" in w for w in card["warnings"]), card["warnings"]
    again = card["reread"].upper().replace(" ", "")
    assert not [v for v in OLD if v in again], card["reread"]
    after = np.asarray(Image.open(card["written"]).convert("L")).astype(int)
    x0, y0, x1, y1 = probe["bar"]
    assert (after[y0:y1, x0:x1] < 128).sum() == 0, "ink of the barcode is left on the copy"


def test_nothing_outside_the_painted_words_and_the_barcode_moves(probe):
    card = _card_of(probe)
    before = np.asarray(Image.open(probe["original"]).convert("RGB")).astype(int)
    after = np.asarray(Image.open(card["written"]).convert("RGB")).astype(int)
    assert before.shape == after.shape
    allowed = np.zeros(before.shape[:2], bool)
    for o in card["occurrences"]:
        for _page, (x0, y0, x1, y1) in o["boxes"]:
            allowed[max(0, y0 - 4):y1 + 4, max(0, x0 - 4):x1 + 4] = True
    for x0, y0, x1, y1 in card["barcodes"]:
        allowed[max(0, y0):y1, max(0, x0):x1] = True
    moved = (before != after).any(axis=2)
    assert moved[allowed].any(), "nothing was painted"
    assert not moved[~allowed].any(), "%d pixels outside the painted words and the barcode changed" % moved[~allowed].sum()
