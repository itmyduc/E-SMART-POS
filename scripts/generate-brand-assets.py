#!/usr/bin/env python3
"""
Single-source brand asset generator for E-SMART POS.

Generates:
  1. Web / PWA icons:
     - public/icon.svg
     - public/icon-monochrome.svg
     - public/favicon-32x32.png
     - public/apple-touch-icon.png (180x180 opaque square for iOS)
     - public/pwa-192x192.png (192x192 squircle)
     - public/pwa-512x512.png (512x512 squircle)
     - public/pwa-maskable-512x512.png (512x512 full-bleed opaque safe-zone)
  2. Android APK resources (android-apk/res/):
     - mipmap-{mdpi,hdpi,xhdpi,xxhdpi,xxxhdpi}/ic_launcher.png
     - mipmap-{mdpi,hdpi,xhdpi,xxhdpi,xxxhdpi}/ic_launcher_round.png
     - mipmap-{mdpi,hdpi,xhdpi,xxhdpi,xxxhdpi}/ic_launcher_foreground.png
     - mipmap-anydpi-v26/ic_launcher.xml
     - mipmap-anydpi-v26/ic_launcher_round.xml
     - drawable/ic_launcher_background.xml
     - drawable/ic_launcher_monochrome.xml
     - drawable/splash_logo.png
     - drawable/splash.png
     - drawable-port-{xxhdpi,xxxhdpi}/splash.png
     - drawable-land-{xxhdpi,xxxhdpi}/splash.png
     - values/ic_launcher_background.xml

All assets derive from the exact same geometric emblem (512x512 coordinate space):
  - Apple-inspired tech-blue-to-cyan gradient (#0A4D9E -> #0284C7 -> #00A1A8)
  - Crisp geometric white "E" receipt-spine emblem + contactless smart-pay arcs
  - Zero Xanh SM / GSM / legacy car / yellow elements
"""

from __future__ import annotations

import math
import os
import struct
import subprocess
import tempfile
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PUBLIC_DIR = ROOT / "public"
ANDROID_RES_DIR = ROOT / "android-apk" / "res"

# Master Palette — E-SMART POS Official Tech Blue
COLOR_TOP = (10, 77, 158)       # #0A4D9E
COLOR_MID = (2, 132, 199)       # #0284C7
COLOR_BOT = (0, 161, 168)       # #00A1A8
COLOR_WHITE = (255, 255, 255)   # #FFFFFF
COLOR_BLACK = (15, 23, 42)      # #0F172A

# Canonical 512x512 emblem primitives (centered around 256, 256)
# Bold rounded geometric "E" representing E-SMART + digital receipt lines,
# paired with two crisp contactless NFC payment arcs nestled in the E pocket.
BAR_SPINE = (132.0, 128.0, 188.0, 384.0, 28.0)    # x1, y1, x2, y2, r
BAR_TOP = (132.0, 128.0, 344.0, 182.0, 27.0)
BAR_MID = (132.0, 229.0, 286.0, 283.0, 27.0)
BAR_BOT = (132.0, 330.0, 358.0, 384.0, 27.0)

# Smart contactless payment arcs centered at (302, 256) facing right
ARC_CX = 302.0
ARC_CY = 256.0
ARC_1_R = 34.0
ARC_2_R = 68.0
ARC_HALF_THICK = 11.5
ARC_HALF_ANGLE = math.radians(44.0)


def clamp(v: float, lo: float = 0.0, hi: float = 1.0) -> float:
    return lo if v < lo else (hi if v > hi else v)


def smoothstep(edge0: float, edge1: float, x: float) -> float:
    t = clamp((x - edge0) / (edge1 - edge0))
    return t * t * (3.0 - 2.0 * t)


def sd_rounded_box(px: float, py: float, x1: float, y1: float, x2: float, y2: float, r: float) -> float:
    cx = (x1 + x2) * 0.5
    cy = (y1 + y2) * 0.5
    hw = (x2 - x1) * 0.5 - r
    hh = (y2 - y1) * 0.5 - r
    qx = abs(px - cx) - hw
    qy = abs(py - cy) - hh
    ox = qx if qx > 0.0 else 0.0
    oy = qy if qy > 0.0 else 0.0
    inside = max(qx, qy)
    if inside > 0.0:
        inside = 0.0
    return math.hypot(ox, oy) + inside - r


def sd_arc(px: float, py: float, cx: float, cy: float, radius: float, half_angle: float, half_thick: float) -> float:
    dx = px - cx
    dy = abs(py - cy)
    sc_sin = math.sin(half_angle)
    sc_cos = math.cos(half_angle)
    if sc_cos * dx - sc_sin * dy < 0.0:
        # Nearest endpoint (plus rounded cap)
        ex = cx + radius * sc_cos
        ey = cy + radius * sc_sin
        return math.hypot(px - ex, (cy + dy) - ey) - half_thick
    return abs(math.hypot(dx, dy) - radius) - half_thick


def sd_emblem(px: float, py: float, scale: float = 1.0, offset_y: float = 0.0) -> float:
    """Signed distance to the canonical E-SMART POS emblem in 512x512 coordinates."""
    # Map canvas pixel into canonical 512x512 space centered at (256, 256)
    ux = (px - 256.0) / scale + 256.0
    uy = (py - 256.0 - offset_y) / scale + 256.0

    # Union of rounded E bars
    d = min(
        sd_rounded_box(ux, uy, *BAR_SPINE),
        sd_rounded_box(ux, uy, *BAR_TOP),
        sd_rounded_box(ux, uy, *BAR_MID),
        sd_rounded_box(ux, uy, *BAR_BOT),
    )
    # Union with contactless smart-pay arcs
    d_arc1 = sd_arc(ux, uy, ARC_CX, ARC_CY, ARC_1_R, ARC_HALF_ANGLE, ARC_HALF_THICK)
    d_arc2 = sd_arc(ux, uy, ARC_CX, ARC_CY, ARC_2_R, ARC_HALF_ANGLE, ARC_HALF_THICK)
    d = min(d, d_arc1, d_arc2)
    return d * scale


def gradient_rgb(nx: float, ny: float) -> tuple[float, float, float]:
    """Smooth 3-stop diagonal tech-blue-to-cyan Apple gradient with subtle top sheen."""
    t = clamp(nx * 0.42 + ny * 0.58)
    if t < 0.5:
        u = t * 2.0
        r = COLOR_TOP[0] + (COLOR_MID[0] - COLOR_TOP[0]) * u
        g = COLOR_TOP[1] + (COLOR_MID[1] - COLOR_TOP[1]) * u
        b = COLOR_TOP[2] + (COLOR_MID[2] - COLOR_TOP[2]) * u
    else:
        u = (t - 0.5) * 2.0
        r = COLOR_MID[0] + (COLOR_BOT[0] - COLOR_MID[0]) * u
        g = COLOR_MID[1] + (COLOR_BOT[1] - COLOR_MID[1]) * u
        b = COLOR_MID[2] + (COLOR_BOT[2] - COLOR_MID[2]) * u

    # Subtle Apple-like top radial specular glow (no heavy 3D)
    dx = nx - 0.42
    dy = ny - 0.14
    glow = max(0.0, 1.0 - math.hypot(dx, dy) / 0.62)
    glow = glow * glow * 0.15
    r = r + (255.0 - r) * glow
    g = g + (255.0 - g) * glow
    b = b + (255.0 - b) * glow

    # Very subtle bottom-right depth vignette
    dx2 = nx - 0.92
    dy2 = ny - 0.92
    vig = max(0.0, 1.0 - math.hypot(dx2, dy2) / 0.55)
    vig = vig * vig * 0.08
    r *= (1.0 - vig)
    g *= (1.0 - vig)
    b *= (1.0 - vig)
    return (r, g, b)


def write_png_rgba(path: Path, width: int, height: int, rgba_bytes: bytes) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    stride = width * 4
    raw = bytearray((stride + 1) * height)
    for y in range(height):
        raw[y * (stride + 1)] = 0
        start = y * stride
        raw[y * (stride + 1) + 1 : (y + 1) * (stride + 1)] = rgba_bytes[start : start + stride]

    def chunk(ctype: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + ctype + data + struct.pack(">I", zlib.crc32(ctype + data) & 0xFFFFFFFF)

    ihdr = struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)
    idat = zlib.compress(bytes(raw), level=9)
    png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", idat) + chunk(b"IEND", b"")
    path.write_bytes(png)


def render_master_png(
    out_path: Path,
    size: int = 512,
    shape: str = "squircle",  # 'squircle' | 'square' | 'circle' | 'transparent'
    emblem_scale: float = 1.02,
) -> None:
    """Render crisp analytically anti-aliased RGBA PNG."""
    buf = bytearray(size * size * 4)
    inv_s = 1.0 / (size - 1)
    coord_scale = 512.0 / size
    aa_px = 0.85 * coord_scale  # crisp 1px screen-space feather

    corner_r = 114.0
    for py in range(size):
        cy = (py + 0.5) * coord_scale
        ny = py * inv_s
        row_off = py * size * 4
        for px in range(size):
            cx = (px + 0.5) * coord_scale
            nx = px * inv_s

            # Shape mask alpha
            if shape == "square":
                bg_alpha = 1.0
            elif shape == "squircle":
                d_bg = sd_rounded_box(cx, cy, 0.0, 0.0, 512.0, 512.0, corner_r)
                bg_alpha = clamp(0.5 - d_bg / aa_px)
            elif shape == "circle":
                d_bg = math.hypot(cx - 256.0, cy - 256.0) - 255.0
                bg_alpha = clamp(0.5 - d_bg / aa_px)
            else:
                bg_alpha = 0.0

            # Emblem mask alpha (only evaluate inside rough bounding box for speed)
            if 52.0 < cx < 460.0 and 52.0 < cy < 460.0:
                d_em = sd_emblem(cx, cy, scale=emblem_scale)
                em_alpha = clamp(0.5 - d_em / aa_px)
            else:
                em_alpha = 0.0

            if shape == "transparent":
                r, g, b, a = 255.0, 255.0, 255.0, em_alpha
            else:
                if bg_alpha <= 0.001:
                    r, g, b, a = 0.0, 0.0, 0.0, 0.0
                else:
                    br, bg_, bb = gradient_rgb(nx, ny)
                    # Subtle crisp soft shadow directly beneath white emblem
                    shadow_alpha = 0.0
                    if em_alpha < 0.999 and 52.0 < cx < 460.0 and 60.0 < cy < 476.0:
                        d_sh = sd_emblem(cx, cy - 8.0, scale=emblem_scale)
                        shadow_alpha = clamp(1.0 - max(0.0, d_sh) / 18.0) * 0.14
                    sr = br * (1.0 - shadow_alpha) + 6.0 * shadow_alpha
                    sg = bg_ * (1.0 - shadow_alpha) + 40.0 * shadow_alpha
                    sb = bb * (1.0 - shadow_alpha) + 84.0 * shadow_alpha
                    # Composite pure white emblem
                    r = sr * (1.0 - em_alpha) + 255.0 * em_alpha
                    g = sg * (1.0 - em_alpha) + 255.0 * em_alpha
                    b = sb * (1.0 - em_alpha) + 255.0 * em_alpha
                    a = bg_alpha

            idx = row_off + px * 4
            buf[idx] = int(clamp(r, 0.0, 255.0) + 0.5)
            buf[idx + 1] = int(clamp(g, 0.0, 255.0) + 0.5)
            buf[idx + 2] = int(clamp(b, 0.0, 255.0) + 0.5)
            buf[idx + 3] = int(clamp(a * 255.0, 0.0, 255.0) + 0.5)

    write_png_rgba(out_path, size, size, bytes(buf))


def resize_png(src: Path, dst: Path, width: int, height: int) -> None:
    dst.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(
        [
            "convert",
            str(src),
            "-filter",
            "Lanczos",
            "-resize",
            f"{width}x{height}!",
            f"PNG32:{dst}",
        ],
        check=True,
    )


def render_splash_png(out_path: Path, width: int, height: int, logo_src: Path) -> None:
    """Create clean full-bleed E-SMART POS gradient splash with centered white mark."""
    out_path.parent.mkdir(parents=True, exist_ok=True)
    logo_size = int(min(width, height) * 0.28)
    with tempfile.NamedTemporaryFile(suffix=".png", delete=False) as tf:
        bg_tmp = Path(tf.name)
    try:
        # Render low-res smooth gradient & upscale cleanly with bilinear/lanczos
        gw, gh = 64, 64
        buf = bytearray(gw * gh * 4)
        for py in range(gh):
            ny = py / (gh - 1)
            row = py * gw * 4
            for px in range(gw):
                nx = px / (gw - 1)
                r, g, b = gradient_rgb(nx, ny)
                i = row + px * 4
                buf[i] = int(clamp(r, 0, 255) + 0.5)
                buf[i + 1] = int(clamp(g, 0, 255) + 0.5)
                buf[i + 2] = int(clamp(b, 0, 255) + 0.5)
                buf[i + 3] = 255
        write_png_rgba(bg_tmp, gw, gh, bytes(buf))
        subprocess.run(
            [
                "convert",
                str(bg_tmp),
                "-resize",
                f"{width}x{height}!",
                "(",
                str(logo_src),
                "-filter",
                "Lanczos",
                "-resize",
                f"{logo_size}x{logo_size}",
                ")",
                "-gravity",
                "center",
                "-composite",
                f"PNG24:{out_path}",
            ],
            check=True,
        )
    finally:
        if bg_tmp.exists():
            bg_tmp.unlink()


def write_master_svgs() -> None:
    def arc_path(r: float, half_deg: float) -> str:
        rad = math.radians(half_deg)
        x1 = ARC_CX + r * math.cos(-rad)
        y1 = ARC_CY + r * math.sin(-rad)
        x2 = ARC_CX + r * math.cos(rad)
        y2 = ARC_CY + r * math.sin(rad)
        return f"M {x1:.2f} {y1:.2f} A {r:.2f} {r:.2f} 0 0 1 {x2:.2f} {y2:.2f}"

    emblem_paths = f"""
    <rect x="132" y="128" width="56" height="256" rx="28" fill="currentColor" />
    <rect x="132" y="128" width="212" height="54" rx="27" fill="currentColor" />
    <rect x="132" y="229" width="154" height="54" rx="27" fill="currentColor" />
    <rect x="132" y="330" width="226" height="54" rx="27" fill="currentColor" />
    <path d="{arc_path(ARC_1_R, 44)}" stroke="currentColor" stroke-width="{ARC_HALF_THICK * 2:.0f}" stroke-linecap="round" fill="none" />
    <path d="{arc_path(ARC_2_R, 44)}" stroke="currentColor" stroke-width="{ARC_HALF_THICK * 2:.0f}" stroke-linecap="round" fill="none" />
    """.strip()

    icon_svg = f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" fill="none" role="img" aria-label="E-SMART POS">
  <defs>
    <linearGradient id="esmartGrad" x1="0" y1="0" x2="512" y2="512" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#0A4D9E" />
      <stop offset="50%" stop-color="#0284C7" />
      <stop offset="100%" stop-color="#00A1A8" />
    </linearGradient>
    <radialGradient id="esmartSheen" cx="42%" cy="14%" r="62%">
      <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.16" />
      <stop offset="100%" stop-color="#FFFFFF" stop-opacity="0" />
    </radialGradient>
    <filter id="esmartDrop" x="-12%" y="-12%" width="124%" height="128%">
      <feDropShadow dx="0" dy="8" stdDeviation="8" flood-color="#062854" flood-opacity="0.18" />
    </filter>
  </defs>
  <rect width="512" height="512" rx="114" fill="url(#esmartGrad)" />
  <rect width="512" height="512" rx="114" fill="url(#esmartSheen)" />
  <g transform="translate(256 256) scale(1.02) translate(-256 -256)" color="#FFFFFF" filter="url(#esmartDrop)">
    {emblem_paths}
  </g>
</svg>
"""

    mono_svg = f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" fill="none" role="img" aria-label="E-SMART POS">
  <g transform="translate(256 256) scale(1.02) translate(-256 -256)" color="#0F172A">
    {emblem_paths}
  </g>
</svg>
"""

    (PUBLIC_DIR / "icon.svg").write_text(icon_svg, encoding="utf-8")
    (PUBLIC_DIR / "icon-monochrome.svg").write_text(mono_svg, encoding="utf-8")


def write_android_xml_resources() -> None:
    def arc_path(cx: float, cy: float, r: float, half_deg: float, s: float) -> str:
        rad = math.radians(half_deg)
        sx = cx + (ARC_CX + r * math.cos(-rad) - 256.0) * s
        sy = cy + (ARC_CY + r * math.sin(-rad) - 256.0) * s
        ex = cx + (ARC_CX + r * math.cos(rad) - 256.0) * s
        ey = cy + (ARC_CY + r * math.sin(rad) - 256.0) * s
        rr = r * s
        return f"M{sx:.2f},{sy:.2f} A{rr:.2f},{rr:.2f} 0 0,1 {ex:.2f},{ey:.2f}"

    # Android adaptive icon canvas is 108dp x 108dp; safe zone is inner 66dp (61%).
    # Scale factor 0.140 maps canonical 256px emblem height to ~36dp centered (fits comfortably with zero clip).
    s = 0.140
    cx, cy = 54.0, 54.0

    def rrect_path(x1: float, y1: float, x2: float, y2: float, r: float) -> str:
        ax1 = cx + (x1 - 256.0) * s
        ay1 = cy + (y1 - 256.0) * s
        ax2 = cx + (x2 - 256.0) * s
        ay2 = cy + (y2 - 256.0) * s
        rr = r * s
        return (
            f"M{ax1 + rr:.2f},{ay1:.2f} "
            f"H{ax2 - rr:.2f} A{rr:.2f},{rr:.2f} 0 0,1 {ax2:.2f},{ay1 + rr:.2f} "
            f"V{ay2 - rr:.2f} A{rr:.2f},{rr:.2f} 0 0,1 {ax2 - rr:.2f},{ay2:.2f} "
            f"H{ax1 + rr:.2f} A{rr:.2f},{rr:.2f} 0 0,1 {ax1:.2f},{ay2 - rr:.2f} "
            f"V{ay1 + rr:.2f} A{rr:.2f},{rr:.2f} 0 0,1 {ax1 + rr:.2f},{ay1:.2f} Z"
        )

    bg_xml = """<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    xmlns:aapt="http://schemas.android.com/aapt"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="108"
    android:viewportHeight="108">
    <path android:pathData="M0,0h108v108h-108z">
        <aapt:attr name="android:fillColor">
            <gradient
                android:endX="108"
                android:endY="108"
                android:startX="0"
                android:startY="0"
                android:type="linear">
                <item android:color="#FF0A4D9E" android:offset="0" />
                <item android:color="#FF0284C7" android:offset="0.5" />
                <item android:color="#FF00A1A8" android:offset="1" />
            </gradient>
        </aapt:attr>
    </path>
</vector>
"""

    fg_paths = "\n    ".join(
        [
            f'<path android:fillColor="#FFFFFFFF" android:pathData="{rrect_path(*BAR_SPINE)}" />',
            f'<path android:fillColor="#FFFFFFFF" android:pathData="{rrect_path(*BAR_TOP)}" />',
            f'<path android:fillColor="#FFFFFFFF" android:pathData="{rrect_path(*BAR_MID)}" />',
            f'<path android:fillColor="#FFFFFFFF" android:pathData="{rrect_path(*BAR_BOT)}" />',
            f'<path android:strokeColor="#FFFFFFFF" android:strokeWidth="{ARC_HALF_THICK * 2 * s:.2f}" android:strokeLineCap="round" android:fillColor="#00000000" android:pathData="{arc_path(cx, cy, ARC_1_R, 44, s)}" />',
            f'<path android:strokeColor="#FFFFFFFF" android:strokeWidth="{ARC_HALF_THICK * 2 * s:.2f}" android:strokeLineCap="round" android:fillColor="#00000000" android:pathData="{arc_path(cx, cy, ARC_2_R, 44, s)}" />',
        ]
    )

    mono_xml = f"""<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="108"
    android:viewportHeight="108">
    {fg_paths}
</vector>
"""

    adaptive_xml = """<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@drawable/ic_launcher_background" />
    <foreground android:drawable="@mipmap/ic_launcher_foreground" />
    <monochrome android:drawable="@drawable/ic_launcher_monochrome" />
</adaptive-icon>
"""

    values_bg_xml = """<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="ic_launcher_background">#0A4D9E</color>
    <color name="esmart_splash_background">#0A4D9E</color>
</resources>
"""

    splash_drawable_xml = """<?xml version="1.0" encoding="utf-8"?>
<layer-list xmlns:android="http://schemas.android.com/apk/res/android">
    <item android:drawable="@drawable/ic_launcher_background" />
    <item
        android:width="128dp"
        android:height="128dp"
        android:gravity="center"
        android:drawable="@drawable/splash_logo" />
</layer-list>
"""

    for rel, content in [
        ("drawable/ic_launcher_background.xml", bg_xml),
        ("drawable/ic_launcher_monochrome.xml", mono_xml),
        ("drawable/splash_screen_layer.xml", splash_drawable_xml),
        ("mipmap-anydpi-v26/ic_launcher.xml", adaptive_xml),
        ("mipmap-anydpi-v26/ic_launcher_round.xml", adaptive_xml),
        ("values/ic_launcher_background.xml", values_bg_xml),
    ]:
        p = ANDROID_RES_DIR / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(content, encoding="utf-8")


def main() -> None:
    print("Generating E-SMART POS single-source brand assets...")
    write_master_svgs()
    write_android_xml_resources()

    with tempfile.TemporaryDirectory() as tmp:
        tmp_dir = Path(tmp)
        master_squircle = tmp_dir / "master_squircle_512.png"
        master_square = tmp_dir / "master_square_512.png"
        master_circle = tmp_dir / "master_circle_512.png"
        master_maskable = tmp_dir / "master_maskable_512.png"
        master_fg = tmp_dir / "master_fg_432.png"
        master_splash_logo = tmp_dir / "master_splash_logo_512.png"

        # 1. Master crisp renders
        render_master_png(master_squircle, size=512, shape="squircle", emblem_scale=1.02)
        render_master_png(master_square, size=512, shape="square", emblem_scale=1.02)
        render_master_png(master_circle, size=512, shape="circle", emblem_scale=0.96)
        render_master_png(master_maskable, size=512, shape="square", emblem_scale=0.82)
        # Adaptive icon foreground (432px = 108dp @ xxxhdpi; inner safe zone 66dp = 61%)
        render_master_png(master_fg, size=432, shape="transparent", emblem_scale=0.66)
        render_master_png(master_splash_logo, size=512, shape="transparent", emblem_scale=1.18)

        # 2. Web & PWA assets
        resize_png(master_squircle, PUBLIC_DIR / "favicon-32x32.png", 32, 32)
        resize_png(master_square, PUBLIC_DIR / "apple-touch-icon.png", 180, 180)
        resize_png(master_squircle, PUBLIC_DIR / "pwa-192x192.png", 192, 192)
        resize_png(master_squircle, PUBLIC_DIR / "pwa-512x512.png", 512, 512)
        resize_png(master_maskable, PUBLIC_DIR / "pwa-maskable-512x512.png", 512, 512)

        # 3. Android mipmap launcher icons (mdpi -> xxxhdpi)
        densities = {
            "mipmap-mdpi": (48, 108),
            "mipmap-hdpi": (72, 162),
            "mipmap-xhdpi": (96, 216),
            "mipmap-xxhdpi": (144, 324),
            "mipmap-xxxhdpi": (192, 432),
        }
        for folder, (launcher_px, fg_px) in densities.items():
            target_dir = ANDROID_RES_DIR / folder
            resize_png(master_squircle, target_dir / "ic_launcher.png", launcher_px, launcher_px)
            resize_png(master_circle, target_dir / "ic_launcher_round.png", launcher_px, launcher_px)
            resize_png(master_fg, target_dir / "ic_launcher_foreground.png", fg_px, fg_px)

        # 4. Android Splash Screen drawables
        resize_png(master_splash_logo, ANDROID_RES_DIR / "drawable" / "splash_logo.png", 512, 512)
        render_splash_png(ANDROID_RES_DIR / "drawable" / "splash.png", 1080, 1080, master_splash_logo)
        render_splash_png(ANDROID_RES_DIR / "drawable-port-xxhdpi" / "splash.png", 960, 1600, master_splash_logo)
        render_splash_png(ANDROID_RES_DIR / "drawable-port-xxxhdpi" / "splash.png", 1080, 1920, master_splash_logo)
        render_splash_png(ANDROID_RES_DIR / "drawable-land-xxhdpi" / "splash.png", 1600, 960, master_splash_logo)
        render_splash_png(ANDROID_RES_DIR / "drawable-land-xxxhdpi" / "splash.png", 1920, 1080, master_splash_logo)

    print("Done! All web, PWA, and Android APK brand resources generated.")


if __name__ == "__main__":
    main()
