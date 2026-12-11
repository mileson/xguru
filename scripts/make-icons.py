"""把图标源图去掉外圈白底（只从四角向内填充，不影响徽章内的白色箭头），裁边后导出 16/32/48/128 PNG。

用法：python3 scripts/make-icons.py <源图> <输出目录>
"""
import sys
from collections import deque
from pathlib import Path

from PIL import Image


def remove_outer_white(img, tol=40):
    img = img.convert("RGBA")
    w, h = img.size
    px = img.load()
    seen = bytearray(w * h)
    q = deque([(0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1)])
    is_bg = lambda c: c[0] > 255 - tol and c[1] > 255 - tol and c[2] > 255 - tol
    while q:
        x, y = q.popleft()
        i = y * w + x
        if seen[i]:
            continue
        seen[i] = 1
        if not is_bg(px[x, y]):
            continue
        px[x, y] = (255, 255, 255, 0)
        for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
            if 0 <= nx < w and 0 <= ny < h and not seen[ny * w + nx]:
                q.append((nx, ny))
    return img


def main(src, out_dir):
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    img = remove_outer_white(Image.open(src))
    img = img.crop(img.getbbox())
    side = max(img.size)
    pad = round(side * 0.04)
    canvas = Image.new("RGBA", (side + 2 * pad, side + 2 * pad), (0, 0, 0, 0))
    canvas.paste(img, (pad + (side - img.size[0]) // 2, pad + (side - img.size[1]) // 2))
    for s in (16, 32, 48, 128):
        canvas.resize((s, s), Image.LANCZOS).save(out / f"icon{s}.png")
    canvas.resize((512, 512), Image.LANCZOS).save(out / "icon512.png")
    print("ok", [f"icon{s}.png" for s in (16, 32, 48, 128, 512)])


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
