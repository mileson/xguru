"""将 2×2 情绪图标雪碧图切分为透明背景的 128×128 PNG。

用法：python3 scripts/make-mood-icons.py <源图> <输出目录> [文件名1,文件名2,文件名3,文件名4]
"""
import sys
from collections import deque
from pathlib import Path

from PIL import Image

QUAD_NAMES = (
    ("mood-shock.png", 0, 0),
    ("mood-flex.png", 1, 0),
    ("mood-humble.png", 0, 1),
    ("mood-milestone.png", 1, 1),
)


def remove_outer_white(img, tol=32):
    """仅从四条外边界向内移除近白色背景，保留图形内部封闭白色五官。"""
    img = img.convert("RGBA")
    w, h = img.size
    px = img.load()
    seen = bytearray(w * h)
    q = deque()
    for x in range(w):
        q.append((x, 0))
        q.append((x, h - 1))
    for y in range(1, h - 1):
        q.append((0, y))
        q.append((w - 1, y))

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


def decontaminate_edge_fringe(img):
    """对紧邻透明背景的抗锯齿边缘像素做白底反混色，避免深色模式下出现白边。"""
    w, h = img.size
    px = img.load()
    edge_coords = []
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a == 0:
                continue
            touches_bg = False
            for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
                if 0 <= nx < w and 0 <= ny < h and px[nx, ny][3] == 0:
                    touches_bg = True
                    break
            if touches_bg:
                edge_coords.append((x, y))

    for x, y in edge_coords:
        r, g, b, a = px[x, y]
        # 从白底混合像素还原前景覆盖率：估计像素朝白色混合的程度
        min_c = min(r, g, b)
        if min_c > 245 and max(r, g, b) - min_c < 12:
            px[x, y] = (255, 255, 255, 0)
            continue
        # 若像素明显偏白，按背景白 (255,255,255) 反算 alpha 并还原前景色
        alpha_est = max(255 - min_c, max(r, g, b) - min_c) / 255.0
        alpha_est = max(0.15, min(1.0, alpha_est * 1.15))
        if alpha_est < 0.98 and min_c > 120:
            nr = max(0, min(255, round((r - 255 * (1.0 - alpha_est)) / alpha_est)))
            ng = max(0, min(255, round((g - 255 * (1.0 - alpha_est)) / alpha_est)))
            nb = max(0, min(255, round((b - 255 * (1.0 - alpha_est)) / alpha_est)))
            na = max(0, min(255, round(a * alpha_est)))
            px[x, y] = (nr, ng, nb, na)
    return img


def process_quadrant(tile, size=128):
    cleaned = remove_outer_white(tile)
    cleaned = decontaminate_edge_fringe(cleaned)
    bbox = cleaned.getbbox()
    if not bbox:
        raise ValueError("Empty quadrant after background removal")
    cropped = cleaned.crop(bbox)
    side = max(cropped.size)
    pad = round(side * 0.06)
    canvas = Image.new("RGBA", (side + 2 * pad, side + 2 * pad), (0, 0, 0, 0))
    canvas.paste(cropped, (pad + (side - cropped.size[0]) // 2, pad + (side - cropped.size[1]) // 2))
    return canvas.resize((size, size), Image.LANCZOS)


def main(src, out_dir, names_arg=None):
    sheet = Image.open(src).convert("RGBA")
    w, h = sheet.size
    mx, my = w // 2, h // 2
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    if names_arg:
        parts = [s.strip() for s in names_arg.split(",") if s.strip()]
        if len(parts) != 4:
            raise ValueError("Expected 4 comma-separated output filenames")
        quads = tuple((parts[i], col, row) for i, (_, col, row) in enumerate(QUAD_NAMES))
    else:
        quads = QUAD_NAMES
    saved = []
    for name, col, row in quads:
        box = (col * mx, row * my, (col + 1) * mx if col else mx, (row + 1) * my if row else my)
        icon = process_quadrant(sheet.crop(box), 128)
        icon.save(out / name)
        saved.append(name)
    print("ok", saved)


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2], sys.argv[3] if len(sys.argv) > 3 else None)
