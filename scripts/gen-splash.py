"""Generate branded Android splash PNGs (cream bg + rose circle 'L') for every splash.png in the Capacitor project."""
import glob
from PIL import Image, ImageDraw, ImageFont

CREAM = (253, 248, 245)
TOP, BOT = (216, 155, 165), (176, 104, 118)
GOLD = (201, 169, 110)

def font(size):
    for f in ["C:/Windows/Fonts/georgiab.ttf", "C:/Windows/Fonts/georgia.ttf"]:
        try:
            return ImageFont.truetype(f, size)
        except OSError:
            pass
    return ImageFont.load_default()

for path in glob.glob("mobile/android/app/src/main/res/drawable*/splash.png"):
    w, h = Image.open(path).size
    img = Image.new("RGB", (w, h), CREAM)
    d = min(w, h) * 0.28
    r = int(d / 2)
    cx, cy = w // 2, h // 2
    grad = Image.new("RGB", (2 * r, 2 * r))
    gd = ImageDraw.Draw(grad)
    for y in range(2 * r):
        t = y / max(1, 2 * r - 1)
        gd.line([(0, y), (2 * r, y)], fill=tuple(int(TOP[i] + (BOT[i] - TOP[i]) * t) for i in range(3)))
    mask = Image.new("L", (2 * r, 2 * r), 0)
    ImageDraw.Draw(mask).ellipse([0, 0, 2 * r - 1, 2 * r - 1], fill=255)
    img.paste(grad, (cx - r, cy - r), mask)
    dr = ImageDraw.Draw(img)
    ring = max(2, r // 18)
    dr.ellipse([cx - r + ring * 2, cy - r + ring * 2, cx + r - ring * 2, cy + r - ring * 2], outline=GOLD, width=ring)
    f = font(int(r * 1.1))
    dr.text((cx, cy + r * 0.04), "L", font=f, fill=CREAM, anchor="mm")
    img.save(path)
    print(path, w, h)
