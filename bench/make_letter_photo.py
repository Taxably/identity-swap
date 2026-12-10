"""A phone photo of a letter, invented: Vera at 11 pt on 200 dpi paper, a fold crease across it, a
lighting gradient, a 2.5 degree tilt, soft focus, grain, JPEG. letter.json holds the values and
their stand-ins (of other lengths, as real stand-ins are).

    python bench/make_letter_photo.py <folder>
"""
import io, json, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont
import reportlab

FONT = os.path.join(os.path.dirname(reportlab.__file__), "fonts", "Vera.ttf")
BOLD = os.path.join(os.path.dirname(reportlab.__file__), "fonts", "VeraBd.ttf")
LINES = [
    (60, 60, "Premier Title Agency", 1), (60, 100, "5188 Craycroft Cir", 0), (60, 130, "Chandler, AZ 85224", 0),
    (700, 60, "Date: October 3, 2024", 0), (700, 100, "Telephone: (520) 555-0227", 0), (700, 130, "Email: billing@brightpathvet.com", 0),
    (700, 160, "Escrow Number: A-450701", 0),
    (60, 300, "Virginia S Pantoja", 0), (60, 330, "5188 Craycroft Cir", 0), (60, 360, "Chandler, AZ 85224", 0),
    (60, 520, "We have completed the above numbered escrow and enclose the following items:", 0),
    (80, 570, "Wire in the amount of $1,673,740.78 representing seller's proceeds was sent on 10/1/2024", 0),
    (60, 700, "Thank you for giving us the opportunity to serve you.", 0),
    (700, 820, "Beatriz Betancourt", 0), (700, 850, "for Audrey Almonte", 0), (700, 880, "Escrow Officer", 0),
]
ROWS = [("Virginia", "Rosalind"), ("Pantoja", "Whitlock"), ("Betancourt", "Lindqvist"), ("Audrey", "Mae"), ("Almonte", "Brannigan"),
        ("Craycroft", "Larkspur"), ("(520) 555-0227", "(480) 555-0391"), ("billing@brightpathvet.com", "office@harborvet.net"),
        ("A-450701", "A-662148"), ("Chandler", "Mesa"), ("85224", "85201")]

def main(out):
    os.makedirs(out, exist_ok=True)
    W, H = 1500, 1000
    page = Image.new("RGB", (W, H), (244, 242, 240)); d = ImageDraw.Draw(page)
    for x, y, t, b in LINES: d.text((x, y), t, font=ImageFont.truetype(BOLD if b else FONT, 24 if not b else 28), fill=(20, 20, 24))
    a = np.asarray(page.rotate(2.5, resample=Image.BICUBIC, expand=True, fillcolor=(150, 148, 145)).filter(ImageFilter.GaussianBlur(1.0))).astype(float)
    h, w = a.shape[:2]
    a *= (np.linspace(0.72, 1.04, w)[None, :] * np.linspace(1.0, 0.9, h)[:, None])[..., None]
    yy = np.arange(h)[:, None]; crease = np.exp(-((yy - h * 0.55) / 5.0) ** 2) * 0.16
    a *= (1 - crease)[..., None]; a += np.random.default_rng(2).normal(0, 4, a.shape)
    im = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)); b = io.BytesIO(); im.save(b, "JPEG", quality=72)
    Image.open(io.BytesIO(b.getvalue())).convert("RGB").save(os.path.join(out, "letter.png"))
    json.dump({"rows": ROWS}, open(os.path.join(out, "letter.json"), "w")); print(w, h)
main(sys.argv[1])
