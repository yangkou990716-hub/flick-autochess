#!/usr/bin/env python3
"""風格板量測：分析 assets/art/ 下角色、首領、介面、圖示素材的外框、色盤、明暗、飽和度、圓角、構圖。

用法：python3 docs/art/analyze_style.py  → 輸出 docs/art/style-metrics.csv
只讀素材，不改任何檔案。數值以「畫布寬 = 512」換算（outline_px512），方便不同尺寸比較。
"""
import csv, glob, os, sys, colorsys
import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'docs', 'art', 'style-metrics.csv')

GROUPS = [
    ('unit', 'assets/art/units/*.png'),
    ('boss', 'assets/art/bosses/*.png'),
    ('ui', 'assets/art/ui/*.png'),
    ('icon', 'assets/art/icons/*.png'),
    ('arena', 'assets/art/arena/pillar-*.png'),
]


def lum(rgb):
    return rgb[..., 0] * 0.299 + rgb[..., 1] * 0.587 + rgb[..., 2] * 0.114


def hexc(c):
    return '#%02X%02X%02X' % tuple(int(round(v)) for v in c[:3])


def kmeans(px, k=5, it=12, seed=0):
    rng = np.random.default_rng(seed)
    if len(px) > 20000:
        px = px[rng.choice(len(px), 20000, replace=False)]
    cen = px[rng.choice(len(px), k, replace=False)].astype(float)
    for _ in range(it):
        d = ((px[:, None, :] - cen[None]) ** 2).sum(-1)
        lab = d.argmin(1)
        for j in range(k):
            if (lab == j).any():
                cen[j] = px[lab == j].mean(0)
    cnt = np.bincount(lab, minlength=k) / len(lab)
    order = np.argsort(-cnt)
    return [(cen[j], cnt[j]) for j in order]


def corner_radius(mask):
    """左上角圓角半徑：從上緣往下，左緣 x 縮回到最小值前經過的列數。"""
    ys, xs = np.nonzero(mask)
    if len(ys) == 0:
        return 0
    y0, x0 = ys.min(), xs.min()
    r = 0
    for y in range(y0, min(y0 + mask.shape[0] // 2, mask.shape[0])):
        row = np.nonzero(mask[y])[0]
        if len(row) and row.min() <= x0 + 1:
            break
        r += 1
    return r


def analyze(path, group):
    im = Image.open(path).convert('RGBA')
    W, H = im.size
    a = np.asarray(im).astype(float)
    rgb, al = a[..., :3], a[..., 3]
    mask = al > 128
    scale = 512.0 / W
    res = dict(file=os.path.relpath(path, ROOT), group=group, w=W, h=H)
    if mask.sum() == 0:
        return res
    # 透明邊、烙入背景
    res['corner_alpha'] = int(max(al[0, 0], al[0, -1], al[-1, 0], al[-1, -1]))
    res['semi_alpha_pct'] = round(float(((al > 10) & (al < 245)).sum() / max(1, (al > 10).sum()) * 100), 2)
    # 構圖
    ys, xs = np.nonzero(mask)
    bw, bh = xs.max() - xs.min() + 1, ys.max() - ys.min() + 1
    res['bbox_w_pct'] = round(bw / W * 100, 1)
    res['bbox_h_pct'] = round(bh / H * 100, 1)
    res['margin_min_px512'] = round(min(xs.min(), ys.min(), W - 1 - xs.max(), H - 1 - ys.max()) * scale, 1)
    cy, cx = ndimage.center_of_mass(mask)
    res['center_dx_pct'] = round((cx - W / 2) / W * 100, 1)
    res['center_dy_pct'] = round((cy - H / 2) / H * 100, 1)
    res['coverage_pct'] = round(mask.sum() / (W * H) * 100, 1)
    # 圓度：最大內切圓（主體球）直徑 / 畫布；填滿率 = 面積 / 外接圓
    dist = ndimage.distance_transform_edt(mask)
    res['core_diam_pct'] = round(dist.max() * 2 / W * 100, 1)
    lab, n = ndimage.label(mask)
    res['pieces'] = int(sum(1 for s in ndimage.sum(mask, lab, range(1, n + 1)) if s > mask.sum() * 0.01))
    perim = (mask & ~ndimage.binary_erosion(mask)).sum()
    res['circularity'] = round(float(4 * np.pi * mask.sum() / max(1, perim * 1.0) ** 2 * 0.81), 2)  # 0.81：像素周長校正
    # 外框：沿外緣往內的每一圈，深色像素比例 > 50% 的連續圈數
    L = lum(rgb)
    dark_thr = 95
    th = 0
    for d in range(1, 60):
        ring = (dist > d - 1) & (dist <= d)
        if ring.sum() < 20:
            break
        if (L[ring] < dark_thr).mean() > 0.5:
            th = d
        elif d > 2:
            break
    res['outline_px'] = th
    res['outline_px512'] = round(th * scale, 1)
    if th:
        ring = (dist > 0.5) & (dist <= max(1.5, th - 0.5)) & (L < dark_thr)
        oc = np.median(rgb[ring], 0) if ring.sum() else np.array([0, 0, 0])
        res['outline_hex'] = hexc(oc)
        res['outline_lum'] = round(float(lum(oc)), 0)
    # 內部
    inner = dist > th + 3
    if inner.sum() < 50:
        inner = mask
    px = rgb[inner]
    hsv = np.array([colorsys.rgb_to_hsv(*(p / 255)) for p in px[:: max(1, len(px) // 6000)]])
    res['sat_mean'] = round(float(hsv[:, 1].mean()), 2)
    res['val_mean'] = round(float(hsv[:, 2].mean()), 2)
    res['lum_std'] = round(float(L[inner].std()), 1)
    # 明暗方向：亮度加權重心相對幾何重心，角度 0=右、90=上（數學座標）
    Li = np.where(inner, L, 0)
    gy, gx = ndimage.center_of_mass(inner)
    ly, lx = ndimage.center_of_mass(Li)
    vx, vy = lx - gx, -(ly - gy)
    res['light_angle'] = round(float(np.degrees(np.arctan2(vy, vx))), 0)
    res['light_strength_pct'] = round(float(np.hypot(vx, vy) / W * 100), 2)
    # 暗部位置：最暗 15% 內部像素的重心方向
    thr = np.percentile(L[inner], 15)
    dk = inner & (L <= thr)
    dy_, dx_ = ndimage.center_of_mass(dk)
    res['shadow_angle'] = round(float(np.degrees(np.arctan2(-(dy_ - gy), dx_ - gx))), 0)
    # 明暗方向（較準）：同一色塊內，亮半部重心 − 暗半部重心，排除不同顏色造成的偏差
    pal = kmeans(px, 5)
    yy, xx = np.nonzero(inner)
    cen = np.array([c for c, _ in pal])
    labs = ((px[:, None, :] - cen[None]) ** 2).sum(-1).argmin(1)
    Lp = L[inner]
    vx2 = vy2 = wsum = 0.0
    for j, (c, p) in enumerate(pal):
        sel = labs == j
        if p < 0.08 or sel.sum() < 200:
            continue
        m = np.median(Lp[sel])
        br, dk2 = sel & (Lp > m), sel & (Lp <= m)
        if br.sum() < 50 or dk2.sum() < 50:
            continue
        vx2 += (xx[br].mean() - xx[dk2].mean()) * p
        vy2 += -(yy[br].mean() - yy[dk2].mean()) * p
        wsum += p
    # 主體球（最大內切圓 90%）裡做同樣的分色明暗比較 → light_ball_angle，是判定陰影方向的主要依據
    py, pxm = np.unravel_index(dist.argmax(), dist.shape)
    R = dist.max() * 0.9
    disk = (np.hypot(*np.mgrid[0:H, 0:W] - np.array([py, pxm])[:, None, None]) < R) & inner
    if disk.sum() > 500:
        dpx = rgb[disk]
        dl = ((dpx[:, None, :] - cen[None]) ** 2).sum(-1).argmin(1)
        dy3, dx3 = np.nonzero(disk)
        dL = L[disk]
        bx = by = bw = 0.0
        for j in range(len(cen)):
            sel = dl == j
            p = sel.mean()
            if p < 0.1:
                continue
            m = np.median(dL[sel])
            br, dk3 = sel & (dL > m), sel & (dL <= m)
            if br.sum() < 50 or dk3.sum() < 50:
                continue
            bx += (dx3[br].mean() - dx3[dk3].mean()) * p
            by += -(dy3[br].mean() - dy3[dk3].mean()) * p
            bw += p
        if bw:
            res['light_ball_angle'] = round(float(np.degrees(np.arctan2(by, bx))), 0)
            res['light_ball_strength_pct'] = round(float(np.hypot(bx, by) / bw / (2 * R) * 100), 1)
    if wsum:
        res['light2_angle'] = round(float(np.degrees(np.arctan2(vy2, vx2))), 0)
        res['light2_strength_pct'] = round(float(np.hypot(vx2, vy2) / wsum / W * 100), 2)
    # 色盤
    res['palette'] = ' '.join('%s:%d' % (hexc(c), round(p * 100)) for c, p in pal)
    res['main_hex'] = hexc(pal[0][0])
    if group in ('ui',):
        res['corner_r_px'] = corner_radius(mask)
    return res


def main():
    rows = []
    for g, pat in GROUPS:
        for f in sorted(glob.glob(os.path.join(ROOT, pat))):
            rows.append(analyze(f, g))
    keys = []
    for r in rows:
        for k in r:
            if k not in keys:
                keys.append(k)
    with open(OUT, 'w', newline='', encoding='utf-8') as fh:
        w = csv.DictWriter(fh, keys)
        w.writeheader()
        w.writerows(rows)
    print('寫入', OUT, len(rows), '列')


if __name__ == '__main__':
    main()
