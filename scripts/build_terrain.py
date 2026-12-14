"""把內政部 20 公尺數值地形（DTM，2025 版）轉成網頁地形圖磚。

用法：python3 scripts/build_terrain.py
來源：raw/dem/DEM_*.tif（專案內，不進版控）
輸出：public/terrain/{z}/{x}/{y}.webp（Terrarium 編碼，無損）與 index.json
只有陸地所在的圖磚會輸出；海面與無資料處為 0 公尺。需要 numpy、Pillow、scipy。

2025 版在新竹五峰一帶（約 12.6 × 13.4 公里）沒有資料，這塊改用全球地形（Terrarium）補，
並把接邊高度校正到與周圍一致。
"""
import json, math, shutil
import io
import urllib.request
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

Image.MAX_IMAGE_PIXELS = None
ZMAX, ZMIN, N = 13, 5, 256
STEP = 0.25  # 高度取整到 0.25 公尺，小於資料本身的誤差（0.79 公尺），可大幅縮小檔案
ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "raw" / "dem"
OUT = ROOT / "public" / "terrain"
SETS = [("DEM_tawiwan_V2025.tif", 121), ("DEM_Penghu_V2025.tif", 119), ("DEM_KinMen_V2025.tif", 119)]


WORLD = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium"


def to_lonlat(E, Nn, cm):
    """二度分帶 → 經緯度，用正算反覆逼近（誤差遠小於一格）"""
    lon, lat = cm + (E - 250000) / 101000, Nn / 110700
    for _ in range(6):
        e, n = to_tm2(lon, lat, cm)
        lon, lat = lon + (E - e) / 101000, lat + (Nn - n) / 110700
    return lon, lat


def patch(a, hole, e0, n0, cm):
    """大範圍缺口：全球地形＋接邊差值"""
    r, c = np.where(hole)
    m = 60
    r0, r1, c0, c1 = max(r.min() - m, 0), r.max() + m, max(c.min() - m, 0), c.max() + m
    rr, cc = np.mgrid[r0:r1, c0:c1]
    lon, lat = to_lonlat(e0 + (cc + 0.5) * 20, n0 - (rr + 0.5) * 20, cm)
    n = 2**ZMAX * N
    px = (lon + 180) / 360 * n - 0.5
    py = (1 - np.arcsinh(np.tan(np.radians(lat))) / np.pi) / 2 * n - 0.5
    x0, x1, y0, y1 = int(px.min()) // N, int(px.max() + 1) // N, int(py.min()) // N, int(py.max() + 1) // N
    mosaic = np.zeros(((y1 - y0 + 1) * N, (x1 - x0 + 1) * N))
    for x in range(x0, x1 + 1):
        for y in range(y0, y1 + 1):
            with urllib.request.urlopen(f"{WORLD}/{ZMAX}/{x}/{y}.png", timeout=30) as res:
                t = np.array(Image.open(io.BytesIO(res.read())).convert("RGB"), dtype=float)
            mosaic[(y - y0) * N:(y - y0 + 1) * N, (x - x0) * N:(x - x0 + 1) * N] = t @ [256, 1, 1 / 256] - 32768
    world = ndimage.map_coordinates(ndimage.gaussian_filter(mosaic, 1), [py - y0 * N, px - x0 * N], order=1)
    h, box = hole[r0:r1, c0:c1], a[r0:r1, c0:c1]
    ok = box > -1000
    diff = ndimage.gaussian_filter(np.where(ok, box - world, 0), 12) / np.maximum(ndimage.gaussian_filter(ok.astype(float), 12), 1e-6)
    idx = ndimage.distance_transform_edt(~ok, return_distances=False, return_indices=True)
    diff = ndimage.gaussian_filter(np.where(ok, box - world, diff[tuple(idx)]), 6)
    box[h] = (world + diff)[h]


def load(path, cm):
    im = Image.open(path)
    e0, n0 = im.tag_v2[33922][3:5]
    a = np.array(im, dtype=np.float32)
    bad = a < -1000
    # 外海與邊框相連的無資料視為海面；內陸的小缺口用最近的地面補，避免變成深坑
    label, _ = ndimage.label(bad)
    edge = np.unique(np.concatenate([label[0], label[-1], label[:, 0], label[:, -1]]))
    sea = np.isin(label, edge[edge > 0])
    holes = bad & ~sea
    count = int(holes.sum())
    sizes = np.bincount(label[holes]) if count else np.zeros(1, int)
    for i in np.flatnonzero(sizes > 5000):
        patch(a, label == i, e0, n0, cm)
    bad = a < -1000
    holes = bad & ~sea
    if holes.any():
        idx = ndimage.distance_transform_edt(bad, return_distances=False, return_indices=True)
        a[holes] = a[tuple(idx)][holes]
    a[sea] = 0
    return a, ~sea, e0, n0, count


def to_tm2(lon, lat, cm):
    """WGS84 經緯度（度）→ TWD97 二度分帶（公尺）"""
    a, f, k0 = 6378137.0, 1 / 298.257222101, 0.9999
    e2 = f * (2 - f)
    ep2 = e2 / (1 - e2)
    p, l = np.radians(lat), np.radians(lon - cm)
    s, c, t = np.sin(p), np.cos(p), np.tan(p)
    nu = a / np.sqrt(1 - e2 * s * s)
    T, C, A = t * t, ep2 * c * c, l * c
    M = a * ((1 - e2 / 4 - 3 * e2**2 / 64 - 5 * e2**3 / 256) * p
             - (3 * e2 / 8 + 3 * e2**2 / 32 + 45 * e2**3 / 1024) * np.sin(2 * p)
             + (15 * e2**2 / 256 + 45 * e2**3 / 1024) * np.sin(4 * p) - 35 * e2**3 / 3072 * np.sin(6 * p))
    E = 250000 + k0 * nu * (A + (1 - T + C) * A**3 / 6 + (5 - 18 * T + T * T + 72 * C - 58 * ep2) * A**5 / 120)
    Nn = k0 * (M + nu * t * (A * A / 2 + (5 - T + 9 * C + 4 * C * C) * A**4 / 24
                             + (61 - 58 * T + T * T + 600 * C - 330 * ep2) * A**6 / 720))
    return E, Nn


def tile_lonlat(z, x, y):
    n = 2**z
    px = (np.arange(N) + 0.5) / N
    lon = (x + px) / n * 360 - 180
    lat = np.degrees(np.arctan(np.sinh(np.pi * (1 - 2 * (y + px) / n))))
    return np.meshgrid(lon, lat)


def save(z, x, y, h):
    v = np.round(h / STEP) * STEP + 32768
    rgb = np.stack([v // 256, np.floor(v % 256), np.floor((v % 1) * 256)], -1).astype(np.uint8)
    p = OUT / str(z) / str(x)
    p.mkdir(parents=True, exist_ok=True)
    Image.fromarray(rgb, "RGB").save(p / f"{y}.webp", lossless=True, method=4, exact=True)


def main():
    tiles = {}
    for name, cm in SETS:
        a, land, e0, n0, holes = load(SRC / name, cm)
        print(f"{name}：最高 {a.max():.1f} 公尺，補內陸缺值 {holes} 格", flush=True)
        # 用資料範圍估圖磚範圍（二度分帶每度約 101 公里，抓寬一點再由陸地遮罩篩掉）
        h, w = a.shape
        lon = [cm + (e - 250000) / 100000 * 1.0 for e in (e0, e0 + 20 * w)]
        lat = [n / 110700 for n in (n0 - 20 * h, n0)]
        n = 2**ZMAX
        xs = [int((v + 180) / 360 * n) for v in (min(lon) - 0.1, max(lon) + 0.1)]
        ys = [int((1 - math.asinh(math.tan(math.radians(v))) / math.pi) / 2 * n) for v in (max(lat) + 0.1, min(lat) - 0.1)]
        for x in range(xs[0], xs[1] + 1):
            for y in range(ys[0], ys[1] + 1):
                E, Nn = to_tm2(*tile_lonlat(ZMAX, x, y), cm)
                c, r = (E - e0) / 20 - 0.5, (n0 - Nn) / 20 - 0.5
                if c.max() < 0 or r.max() < 0 or c.min() > w or r.min() > h:
                    continue
                ci, ri = np.clip(c.round().astype(int), 0, w - 1), np.clip(r.round().astype(int), 0, h - 1)
                if not land[ri, ci].any():
                    continue
                t = ndimage.map_coordinates(a, [r, c], order=1, mode="constant", cval=0)
                tiles[x, y] = np.maximum(tiles[x, y], t) if (x, y) in tiles else t.astype(np.float32)
    if OUT.exists():
        shutil.rmtree(OUT)
    index = {}
    with ProcessPoolExecutor() as pool:
        for z in range(ZMAX, ZMIN - 1, -1):
            index[z] = sorted(f"{x}/{y}" for x, y in tiles)
            keys = list(tiles)
            list(pool.map(save, [z] * len(keys), *zip(*keys), tiles.values(), chunksize=16))
            up = {}
            for (x, y), t in tiles.items():
                m = up.setdefault((x // 2, y // 2), np.zeros((N, N), np.float32))
                m[y % 2 * 128:y % 2 * 128 + 128, x % 2 * 128:x % 2 * 128 + 128] = t.reshape(128, 2, 128, 2).mean((1, 3))
            tiles = up
            print(f"第 {z} 級：{len(keys)} 張", flush=True)
    (OUT / "index.json").write_text(json.dumps(index, separators=(",", ":")))


if __name__ == "__main__":
    main()
