"""把專案內的地圖圖資轉成「外框＋樓高」建物圖磚，只讀本機檔案，不連網。

來源（raw/，不進版控）
  osm/taiwan-latest.osm.pbf            建物外框、樓高、樓層（© OpenStreetMap 貢獻者，ODbL）
  dsm/DSMg_tawiwan_20m_20240627_g14.tif  內政部 20 公尺地表高度（含建物）
  dem/DEM_tawiwan_V2025.tif              內政部 20 公尺地面高度
輸出：public/buildings/14/{x}/{y}.pbf，圖層 building
  h 樓高（公尺）　k 高度來源：0 樓高標籤、1 樓層換算、2 地表減地面推估、3 不明
執行：uv run --no-project --with osmium --with numpy --with pillow --with scipy --with shapely python scripts/build_buildings.py
"""
import math, re, shutil
from pathlib import Path

import numpy as np
import osmium
import shapely
from PIL import Image

from build_terrain import to_tm2

Image.MAX_IMAGE_PIXELS = None
ROOT = Path(__file__).resolve().parent.parent
RAW, OUT = ROOT / "raw", ROOT / "public" / "buildings"
WEST, SOUTH, EAST, NORTH = 120.90, 24.68, 121.13, 24.88
Z, EXTENT = 14, 8192  # 每格約 0.27 公尺
FLOOR = 3.5           # 每層高度：範圍內同時標了樓高與樓層的 105 棟中位數
UNKNOWN = 3           # 高度不明時只畫一層高

# 左上角座標取自同名 .tfw
load = lambda name: np.array(Image.open(RAW / name), dtype=np.float32)
dsm, DSM_X, DSM_Y = load("dsm/DSMg_tawiwan_20m_20240627_g14.tif"), 148340, 2801720
dem, DEM_X, DEM_Y = load("dem/DEM_tawiwan_V2025.tif"), 150980, 2799160


def number(text):
    m = re.match(r"\s*\d+(\.\d+)?", text or "")
    return float(m[0]) if m else 0


def estimate(shape):
    """外框內的地表減地面。20 公尺格會混到空地，所以以最高格為主、面積加權平均修正。"""
    g = shapely.transform(shape, lambda p: np.c_[to_tm2(p[:, 0], p[:, 1], 121)])
    x0, y0, x1, y1 = g.bounds
    e, n = np.meshgrid(np.arange(x0 // 20 * 20, x1, 20), np.arange(y0 // 20 * 20, y1, 20))
    e, n = e.ravel(), n.ravel()
    w = shapely.area(shapely.intersection(g, shapely.box(e, n, e + 20, n + 20)))
    e, n, w = e[w > 0], n[w > 0], w[w > 0]
    at = lambda a, x, y: a[((y - n - 10) // 20).astype(int), ((e + 10 - x) // 20).astype(int)]
    rise = at(dsm, DSM_X, DSM_Y) - at(dem, DEM_X, DEM_Y)
    top = rise.max()
    if g.area >= 200:
        top = 0.7 * top + 0.3 * (rise * w).sum() / w.sum()
    return min(top, 3 * math.sqrt(g.area))  # 小房子旁邊的高樓不算在它頭上


def height(tags, shape):
    if h := number(tags.get("height")):
        return h, 0
    if f := number(tags.get("building:levels")):
        return f * FLOOR, 1
    h = estimate(shape)
    return (h, 2) if 2 <= h < 250 else (UNKNOWN, 3)


def varint(n):
    b = bytearray()
    while n > 127:
        b.append(n & 127 | 128)
        n >>= 7
    b.append(n)
    return bytes(b)


def field(no, data):
    return varint(no << 3 | 2) + varint(len(data)) + data


def zig(n):
    return varint(n << 1 if n >= 0 else (-n << 1) - 1)


def encode(items):
    """items：[(樓高公尺整數, 高度來源, [環…])]，環為圖磚座標；輸出一張向量圖磚。"""
    values = sorted({v for h, k, _ in items for v in (h, k)})
    index = {v: i for i, v in enumerate(values)}
    body = field(1, b"building") + varint(15 << 3) + varint(2) + varint(5 << 3) + varint(EXTENT)
    for h, k, rings in items:
        geo, px, py = b"", 0, 0
        for ring in rings:
            for n, (x, y) in enumerate(ring):
                if n == 0:
                    geo += varint(9)
                elif n == 1:
                    geo += varint((len(ring) - 1) << 3 | 2)
                geo += zig(x - px) + zig(y - py)
                px, py = x, y
            geo += varint(15)
        body += field(2, field(2, b"\0" + varint(index[h]) + b"\1" + varint(index[k])) + varint(3 << 3) + varint(3) + field(4, geo))
    body += field(3, b"h") + field(3, b"k") + b"".join(field(4, varint(5 << 3) + varint(v)) for v in values)
    return field(3, body)


def to_tile(lon, lat):
    n = 2**Z
    return (np.asarray(lon) + 180) / 360 * n, (1 - np.arcsinh(np.tan(np.radians(lat))) / math.pi) / 2 * n


def rings_of(polygon, tx, ty):
    out = []
    for k, r in enumerate([polygon.exterior, *polygon.interiors]):
        u, v = to_tile(*np.array(r.coords)[:-1].T)
        q = np.c_[np.rint((u - tx) * EXTENT), np.rint((v - ty) * EXTENT)].astype(int)
        q = q[np.any(q != np.roll(q, 1, 0), 1)]
        if len(q) < 3:
            continue
        s = np.roll(q, -1, 0)
        if ((q[:, 0] * s[:, 1] - s[:, 0] * q[:, 1]).sum() > 0) != (k == 0):
            q = q[::-1]  # 外環與內環方向相反
        out.append(q.tolist())
    return out


def main():
    only = osmium.filter.KeyFilter("building")
    wkb = osmium.geom.WKBFactory()
    tiles, kinds, checks = {}, [0, 0, 0, 0], []
    for o in osmium.FileProcessor(str(RAW / "osm/taiwan-latest.osm.pbf")).with_areas(only).with_filter(only):
        if not o.is_area() or (ring := next(iter(o.outer_rings()), None)) is None:
            continue
        if not (WEST <= ring[0].lon <= EAST and SOUTH <= ring[0].lat <= NORTH):
            continue
        shape = shapely.from_wkb(wkb.create_multipolygon(o))
        h, kind = height(o.tags, shape)
        kinds[kind] += 1
        if kind < 2:
            checks.append(abs(estimate(shape) - h))
        for g in shape.geoms:
            c = g.representative_point()
            tx, ty = (int(v) for v in to_tile(c.x, c.y))
            if rings := rings_of(g, tx, ty):
                tiles.setdefault((tx, ty), []).append((max(round(h), 1), kind, rings))
    shutil.rmtree(OUT, ignore_errors=True)
    (x0, y1), (x1, y0) = ([int(v) for v in to_tile(*p)] for p in ((WEST, SOUTH), (EAST, NORTH)))
    total = 0
    for x in range(x0, x1 + 1):
        (OUT / str(Z) / str(x)).mkdir(parents=True)
        for y in range(y0, y1 + 1):  # 沒有建物也寫空檔，避免地圖要不到檔
            data = encode(tiles[x, y]) if (x, y) in tiles else b""
            (OUT / str(Z) / str(x) / f"{y}.pbf").write_bytes(data)
            total += len(data)
    print(f"建物 {sum(kinds)} 棟：樓高標籤 {kinds[0]}、樓層換算 {kinds[1]}、推估 {kinds[2]}、不明 {kinds[3]}")
    print(f"推估誤差中位 {np.median(checks):.1f} 公尺（以 {len(checks)} 棟已知樓高檢驗）")
    print(f"{total / 1e6:.1f} MB，最大一張 {max(len(encode(t)) for t in tiles.values()) // 1024} KB，超出圖磚範圍 {sum(not (x0 <= x <= x1 and y0 <= y <= y1) for x, y in tiles)} 張")


if __name__ == "__main__":
    main()
