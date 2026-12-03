"""Generate TPanel extension icons (pure Python stdlib, anti-aliased RGBA PNGs)."""
import math
import os
import struct
import zlib

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "assets")
SIZES = [16, 32, 48, 128]
SS = 4  # supersampling factor

C1 = (79, 70, 229)    # indigo
C2 = (6, 182, 212)    # cyan
WHITE = (255, 255, 255)


def rounded_rect_inside(x, y, x0, y0, x1, y1, r):
    if x < x0 or x > x1 or y < y0 or y > y1:
        return False
    cx = min(max(x, x0 + r), x1 - r)
    cy = min(max(y, y0 + r), y1 - r)
    return (x - cx) ** 2 + (y - cy) ** 2 <= r * r


def in_triangle(px, py, a, b, c):
    def sign(p1, p2, p3):
        return (p1[0] - p3[0]) * (p2[1] - p3[1]) - (p2[0] - p3[0]) * (p1[1] - p3[1])
    d1 = sign((px, py), a, b)
    d2 = sign((px, py), b, c)
    d3 = sign((px, py), c, a)
    neg = d1 < 0 or d2 < 0 or d3 < 0
    pos = d1 > 0 or d2 > 0 or d3 > 0
    return not (neg and pos)


def sample(u, v):
    """u, v in [0,1]. Returns RGBA tuple."""
    # Background rounded square with diagonal gradient
    if not rounded_rect_inside(u, v, 0.0, 0.0, 1.0, 1.0, 0.22):
        return (0, 0, 0, 0)
    t = (u + v) / 2.0
    bg = tuple(int(C1[i] + (C2[i] - C1[i]) * t) for i in range(3))

    # Back bubble (left/top, white translucent) with tail
    if rounded_rect_inside(u, v, 0.14, 0.16, 0.64, 0.56, 0.1) or in_triangle(
        u, v, (0.22, 0.52), (0.34, 0.52), (0.2, 0.66)
    ):
        # "A" glyph cut out in back bubble
        ax, ay = 0.39, 0.36
        dx, dy = u - ax, v - ay
        on_glyph = False
        if 0.24 <= v <= 0.48:
            half = (v - 0.24) * 0.55
            if abs(abs(dx) - half) < 0.035:
                on_glyph = True
            if abs(v - 0.40) < 0.025 and abs(dx) < half:
                on_glyph = True
        if on_glyph:
            return bg + (255,)
        return WHITE + (255,)

    # Front bubble (right/bottom, white outline) with tail
    fx0, fy0, fx1, fy1 = 0.40, 0.46, 0.88, 0.82
    inside_front = rounded_rect_inside(u, v, fx0, fy0, fx1, fy1, 0.1) or in_triangle(
        u, v, (0.70, 0.78), (0.82, 0.78), (0.84, 0.92)
    )
    if inside_front:
        inner = rounded_rect_inside(u, v, fx0 + 0.05, fy0 + 0.05, fx1 - 0.05, fy1 - 0.05, 0.06)
        if inner:
            # three dots inside front bubble
            for cx in (0.53, 0.64, 0.75):
                if (u - cx) ** 2 + (v - 0.64) ** 2 < 0.035 ** 2:
                    return WHITE + (255,)
            return bg + (255,)
        return WHITE + (255,)
    return bg + (255,)


def render(size):
    rows = []
    n = size * SS
    for y in range(size):
        row = bytearray([0])
        for x in range(size):
            acc = [0, 0, 0, 0]
            for sy in range(SS):
                for sx in range(SS):
                    u = (x * SS + sx + 0.5) / n
                    v = (y * SS + sy + 0.5) / n
                    r, g, b, a = sample(u, v)
                    acc[0] += r * a
                    acc[1] += g * a
                    acc[2] += b * a
                    acc[3] += a
            cnt = SS * SS
            a = acc[3] / cnt
            if acc[3] > 0:
                r = acc[0] / acc[3]
                g = acc[1] / acc[3]
                b = acc[2] / acc[3]
            else:
                r = g = b = 0
            row += bytes([int(r), int(g), int(b), int(round(a))])
        rows.append(bytes(row))
    return b"".join(rows)


def png_bytes(size, raw):
    def chunk(tag, data):
        c = struct.pack(">I", len(data)) + tag + data
        return c + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    ihdr = struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)
    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", ihdr)
        + chunk(b"IDAT", zlib.compress(raw, 9))
        + chunk(b"IEND", b"")
    )


def main():
    os.makedirs(OUT, exist_ok=True)
    for s in SIZES:
        path = os.path.join(OUT, "icon-%d.png" % s)
        with open(path, "wb") as f:
            f.write(png_bytes(s, render(s)))
        print("wrote", path)


if __name__ == "__main__":
    main()
