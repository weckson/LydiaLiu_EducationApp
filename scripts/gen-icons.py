# -*- coding: utf-8 -*-
"""
生成 App 图标（网页 PWA + 安卓启动图标共用一套视觉）
  品牌：莫兰迪玫瑰渐变底 + 奶白衬线 "L" + 香槟金细环

用法：python scripts/gen-icons.py
输出：
  public/icons/icon-192.png, icon-512.png           (PWA，圆角方形)
  public/icons/icon-maskable-512.png                (PWA maskable，满底)
  mobile/android-icons/                             (安卓各密度 mipmap)
"""
import os
from PIL import Image, ImageDraw, ImageFont, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

ROSE_LIGHT = (216, 155, 165)   # #D89BA5
ROSE_DEEP = (176, 104, 118)    # #B06876
CREAM = (253, 248, 245)        # #FDF8F5
GOLD = (201, 169, 110)         # #C9A96E

FONT_CANDIDATES = [
    r"C:\Windows\Fonts\georgiab.ttf",
    r"C:\Windows\Fonts\timesbd.ttf",
    r"C:\Windows\Fonts\georgia.ttf",
]


def load_font(size):
    for p in FONT_CANDIDATES:
        if os.path.exists(p):
            return ImageFont.truetype(p, size)
    return ImageFont.load_default()


def gradient(size):
    """左上浅 → 右下深的对角渐变"""
    img = Image.new("RGB", (size, size))
    px = img.load()
    for y in range(size):
        for x in range(size):
            t = (x + y) / (2 * (size - 1))
            px[x, y] = tuple(int(a + (b - a) * t) for a, b in zip(ROSE_LIGHT, ROSE_DEEP))
    return img


def draw_mark(base, content_scale=1.0):
    """在底图中央画 L 和金环。content_scale<1 用于 maskable 安全区"""
    size = base.size[0]
    d = ImageDraw.Draw(base)
    c = size / 2
    r = size * 0.36 * content_scale
    ring_w = max(2, int(size * 0.012))
    d.ellipse([c - r, c - r, c + r, c + r], outline=GOLD, width=ring_w)

    font = load_font(int(size * 0.46 * content_scale))
    text = "L"
    bbox = d.textbbox((0, 0), text, font=font)
    w, h = bbox[2] - bbox[0], bbox[3] - bbox[1]
    # 轻微投影增加层次
    shadow = Image.new("RGBA", base.size, (0, 0, 0, 0))
    sd = ImageDraw.Draw(shadow)
    pos = (c - w / 2 - bbox[0], c - h / 2 - bbox[1])
    sd.text((pos[0], pos[1] + size * 0.01), text, font=font, fill=(90, 40, 50, 90))
    shadow = shadow.filter(ImageFilter.GaussianBlur(size * 0.01))
    base.paste(shadow, (0, 0), shadow)
    d = ImageDraw.Draw(base)
    d.text(pos, text, font=font, fill=CREAM)
    return base


def rounded_icon(size, radius_ratio=0.22):
    img = gradient(size).convert("RGBA")
    img = draw_mark(img)
    mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, size - 1, size - 1], radius=int(size * radius_ratio), fill=255)
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    out.paste(img, (0, 0), mask)
    return out


def full_bleed_icon(size, content_scale=0.8):
    img = gradient(size).convert("RGBA")
    return draw_mark(img, content_scale)


def round_icon(size):
    img = gradient(size).convert("RGBA")
    img = draw_mark(img)
    mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(mask).ellipse([0, 0, size - 1, size - 1], fill=255)
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    out.paste(img, (0, 0), mask)
    return out


def main():
    web = os.path.join(ROOT, "public", "icons")
    os.makedirs(web, exist_ok=True)
    rounded_icon(192).save(os.path.join(web, "icon-192.png"))
    rounded_icon(512).save(os.path.join(web, "icon-512.png"))
    full_bleed_icon(512).save(os.path.join(web, "icon-maskable-512.png"))

    # 安卓 mipmap：传统图标 + 圆形图标 + 自适应前景（108dp 画布，内容在中间 72dp）
    densities = {"mdpi": 48, "hdpi": 72, "xhdpi": 96, "xxhdpi": 144, "xxxhdpi": 192}
    out = os.path.join(ROOT, "mobile", "android-icons")
    for name, s in densities.items():
        d = os.path.join(out, "mipmap-" + name)
        os.makedirs(d, exist_ok=True)
        rounded_icon(s).save(os.path.join(d, "ic_launcher.png"))
        round_icon(s).save(os.path.join(d, "ic_launcher_round.png"))
        fg = int(s * 108 / 48)
        full_bleed_icon(fg, content_scale=0.62).save(os.path.join(d, "ic_launcher_foreground.png"))
    print("icons written to", web, "and", out)


if __name__ == "__main__":
    main()
