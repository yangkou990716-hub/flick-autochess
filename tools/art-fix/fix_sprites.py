#!/usr/bin/env python3
"""角色／首領圖檔修正（美術第三步，見 docs/art/風格板.md、不統一素材清單.md）。

做三件事，都直接改 assets/art/ 下的原圖，再由原圖重新輸出遊戲實際載入的縮圖：
1. 外框換色：深色外框（含臉、內部線用的同色墨線）從各自的冷色深線（多數 #433F57 藍灰）換成介面暖棕 #4E2A2E。
   - 每張先量外緣一圈的深色中位數當「這張的墨色 O」；外框已是暖色（berserker、spark 等）的不動。
   - 跟 O 顏色接近的像素＝墨線本體：逐色版乘 T/O，保留水粉顆粒的深淺。
   - 墨線旁的抗鋸齒像素：用最近的非墨線顏色 C 反推墨線比例 a（p ≈ C + a(O−C)），只加 a(T−O)，不動內部上色。
2. 清切圖殘渣：hawk、comet、javelin 右緣 x≥470 不屬於主體的小塊（舊圖集切割留下的細條）。
3. 球畫太大的 6 隻在畫布內等比縮小（以畫布中心為準，premultiplied alpha 縮放）。

輸出（保持原格式、尺寸、透明度）：
- assets/art/units/<id>.png（512）→ units/s/<id>.png（160，LANCZOS）＋ units/s/<id>.webp（160，q88 method6）
- assets/art/bosses/<id>.png（768）→ bosses/<id>.webp（768，q85 method6）
（縮圖參數是比對舊檔反推的：舊 s/*.png = LANCZOS 縮放逐像素相同；webp 用這組參數檔案大小與舊檔相同。）

用法：python3 tools/art-fix/fix_sprites.py [--dry] [--debug 目錄] [id ...]
只能跑一次（第二次跑時外框已是暖色，第 1 步會自動跳過，但縮放會再縮一次）；要重跑先 git checkout assets/art。
"""
import argparse, colorsys, glob, os, sys
import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
ART = os.path.join(ROOT, 'assets', 'art')
T = np.array([0x4E, 0x2A, 0x2E], float)  # 介面外框暖棕
DEFAULT_O = np.array([0x43, 0x3F, 0x57], float)
RESIDUE = ('hawk', 'comet', 'javelin')
SCALE = {'magnet': 0.78, 'barrel': 0.80, 'ironball': 0.81, 'shield': 0.80, 'feather': 0.82, 'boomer': 0.87}
LW = np.array([0.299, 0.587, 0.114])


def ink_ref(rgb, alpha):
    """外緣 5px（@512）內的深色、冷色相像素中位數；不夠多就回 None（外框不是冷色墨線）。"""
    m = alpha > 128
    d = ndimage.distance_transform_edt(m)
    ring = (d > 0) & (d <= 5 * rgb.shape[1] / 512)
    px = rgb[ring]
    L = px @ LW
    hsv = np.array([colorsys.rgb_to_hsv(*(p / 255)) for p in px[L < 110]]) if (L < 110).any() else np.zeros((0, 3))
    if len(hsv) == 0:
        return None
    cool = (hsv[:, 0] * 360 > 190) & (hsv[:, 0] * 360 < 300)
    sel = px[L < 110][cool]
    if len(sel) < 0.3 * ring.sum():
        return None
    return np.median(sel, 0)


def recolor(rgba, dbg=None):
    a = rgba.astype(float)
    rgb, al = a[..., :3], a[..., 3]
    O = ink_ref(rgb, al)
    if O is None:
        return rgba, None, 0.0
    tol = max(42.0, np.linalg.norm(O - DEFAULT_O) * 0.6 + 36)  # 帶主色的深線（icy、comet）放寬一點
    L = rgb @ LW
    LO = O @ LW
    # 比 O 更深的墨（眼睛、線的重疊處）：跟「同亮度的 O」比色偏
    scaled = O[None, None] * np.clip(L / LO, 0, 1)[..., None]
    dist = np.minimum(np.linalg.norm(rgb - O, axis=-1), np.linalg.norm(rgb - scaled, axis=-1) * 1.3)
    vis = al > 0
    wcore = np.clip((tol - dist) / (tol * 0.35), 0, 1) * (L < LO + 32) * vis
    core = wcore > 0.5
    # 只要「線」：墨色的大面積填色（shadow 兜帽裡、blackhole 漩渦中心）是內部上色，不換；
    # 眼睛這種小塊（< 畫布 0.6%）算墨線一起換；零星顆粒（< 40px@512）不算。
    s = rgba.shape[1] / 512
    r = max(3, round(7 * s))
    yy, xx = np.mgrid[-r:r + 1, -r:r + 1]
    blob = ndimage.binary_opening(ndimage.binary_closing(core, iterations=2), structure=(xx ** 2 + yy ** 2) <= r * r)
    lab, n = ndimage.label(blob)
    if n:
        sz = ndimage.sum(blob, lab, range(1, n + 1))
        big = np.isin(lab, 1 + np.nonzero(sz > 0.006 * core.size)[0])
        fill = ndimage.binary_dilation(big, iterations=max(2, round(3 * s))) & (wcore > 0)
        # 外緣一圈（外框寬度內）一定是外框，不因為旁邊是深色填色就被排除
        edge = ndimage.distance_transform_edt(al > 128) <= 14 * s
        core &= ~(fill & ~edge)
    else:
        edge = ndimage.distance_transform_edt(al > 128) <= 14 * s
    # 留下：連到外框的墨線網，或像眼睛的實心小塊（外接框填滿 ≥ 50%）；
    # 內部零散的深色水粉斑（blackhole、frost-beast 的暗部紋理）不連外框也不實心 → 不換，避免變成褐色鏽斑。
    lab, n = ndimage.label(core, structure=np.ones((3, 3)))
    keep = np.zeros(n + 1, bool)
    if n:
        sz = ndimage.sum(core, lab, range(1, n + 1))
        touch = ndimage.maximum(edge, lab, range(1, n + 1))
        for i, sl in enumerate(ndimage.find_objects(lab)):
            bb = (sl[0].stop - sl[0].start) * (sl[1].stop - sl[1].start)
            if touch[i] and sz[i] >= 40 * s * s:
                keep[i + 1] = True
            elif 60 * s * s <= sz[i] <= 0.006 * core.size and sz[i] / bb >= 0.5:
                keep[i + 1] = True
    core = keep[lab] & core
    # 墨線裡較淺的顆粒孔洞也一起換，免得留下藍色雜點
    holes = ndimage.binary_closing(core, iterations=2) & ~core & vis & (L < LO + 60)
    wcore = np.maximum(wcore * ndimage.binary_dilation(core, iterations=1), holes.astype(float))
    core |= holes
    # 抗鋸齒帶：墨線外 3px 內
    near = ndimage.binary_dilation(core, iterations=3) & ~core & vis
    clean = ~ndimage.binary_dilation(core, iterations=2) & (al > 128) & (wcore == 0)
    _, (iy, ix) = ndimage.distance_transform_edt(~clean, return_indices=True)
    C = rgb[iy, ix]
    OC = O - C
    den = np.maximum((OC ** 2).sum(-1), 1.0)
    aa = np.clip(((rgb - C) * OC).sum(-1) / den, 0, 1)
    resid = np.linalg.norm(rgb - (C + aa[..., None] * OC), axis=-1)
    aa = np.where(near & (resid < 36) & (den > 900), aa, 0.0)
    # 墨線本體：乘 T/O（保留顆粒深淺）；抗鋸齒：加 a(T−O)
    mult = rgb * (T / O)
    out = rgb.copy()
    w = wcore[..., None]
    out = out + w * (mult - rgb)
    out = out + ((1 - wcore) * aa)[..., None] * (T - O)
    res = rgba.copy()
    res[..., :3] = np.clip(np.round(out), 0, 255).astype(np.uint8)
    frac = float(((wcore > 0) | (aa > 0)).sum() / max(1, (al > 128).sum()))
    if dbg is not None:
        vis_im = np.zeros(rgba.shape[:2] + (3,), np.uint8) + 255
        vis_im[wcore > 0] = (200, 0, 0)
        vis_im[(aa > 0) & (wcore == 0)] = (0, 160, 0)
        dbg.append(Image.fromarray(vis_im))
    return res, O, frac


def clean_residue(rgba):
    al = rgba[..., 3]
    lab, n = ndimage.label(al > 0, structure=np.ones((3, 3)))
    if n == 0:
        return rgba, 0
    sizes = ndimage.sum(al > 0, lab, range(1, n + 1))
    main = int(np.argmax(sizes)) + 1
    kill = np.zeros(al.shape, bool)
    kill[:, 470:] = True
    kill &= (lab != main) & (lab > 0)
    # 整塊都清：跨進 x≥470 的非主體小塊
    ids = np.unique(lab[kill])
    kill = np.isin(lab, ids) & (lab != main) & (lab > 0)
    out = rgba.copy()
    out[kill] = 0
    return out, int(kill.sum())


def premul_resize(im, size):
    a = np.asarray(im).astype(float)
    pm = a.copy()
    pm[..., :3] *= a[..., 3:4] / 255
    chans = [Image.fromarray(pm[..., i].astype(np.float32), 'F').resize(size, Image.LANCZOS) for i in range(4)]
    r = np.stack([np.asarray(c) for c in chans], -1)
    al = np.clip(r[..., 3], 0, 255)
    rgb = np.where(al[..., None] > 0.5, r[..., :3] * 255 / np.maximum(al[..., None], 1e-6), 0)
    out = np.dstack([np.clip(rgb, 0, 255), al])
    return np.round(out).astype(np.uint8)


def shrink(rgba, k):
    H, W = rgba.shape[:2]
    nw, nh = round(W * k), round(H * k)
    small = premul_resize(Image.fromarray(rgba, 'RGBA'), (nw, nh))
    out = np.zeros_like(rgba)
    x0, y0 = (W - nw) // 2, (H - nh) // 2
    out[y0:y0 + nh, x0:x0 + nw] = small
    return out


def save_unit(uid, rgba):
    im = Image.fromarray(rgba, 'RGBA')
    im.save(os.path.join(ART, 'units', uid + '.png'), optimize=True)
    s = im.resize((160, 160), Image.LANCZOS)
    s.save(os.path.join(ART, 'units', 's', uid + '.png'), optimize=True)
    s.save(os.path.join(ART, 'units', 's', uid + '.webp'), quality=88, method=6)


def save_boss(bid, rgba):
    im = Image.fromarray(rgba, 'RGBA')
    im.save(os.path.join(ART, 'bosses', bid + '.png'), optimize=True)
    im.save(os.path.join(ART, 'bosses', bid + '.webp'), quality=85, method=6)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('ids', nargs='*')
    ap.add_argument('--dry', action='store_true')
    ap.add_argument('--debug')
    o = ap.parse_args()
    jobs = [('unit', f) for f in sorted(glob.glob(os.path.join(ART, 'units', '*.png')))]
    jobs += [('boss', f) for f in sorted(glob.glob(os.path.join(ART, 'bosses', '*.png')))]
    for kind, f in jobs:
        k = os.path.basename(f)[:-4]
        if o.ids and k not in o.ids:
            continue
        rgba = np.asarray(Image.open(f).convert('RGBA')).copy()
        note = []
        if kind == 'unit' and k in RESIDUE:
            rgba, n = clean_residue(rgba)
            note.append('清殘渣 %dpx' % n)
        dbg = [] if o.debug else None
        rgba, O, frac = recolor(rgba, dbg)
        note.append('外框 %s→#4E2A2E（%.1f%% 像素）' % ('#%02X%02X%02X' % tuple(int(v) for v in O), frac * 100) if O is not None else '外框非冷色，不換')
        if kind == 'unit' and k in SCALE:
            rgba = shrink(rgba, SCALE[k])
            note.append('縮 %.2f' % SCALE[k])
        print('%-16s %s' % (k, '；'.join(note)))
        if o.debug:
            os.makedirs(o.debug, exist_ok=True)
            Image.fromarray(rgba, 'RGBA').save(os.path.join(o.debug, k + '.png'))
            if dbg:
                dbg[0].save(os.path.join(o.debug, k + '_mask.png'))
        if not o.dry:
            (save_unit if kind == 'unit' else save_boss)(k, rgba)


if __name__ == '__main__':
    main()
