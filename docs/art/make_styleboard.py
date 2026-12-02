#!/usr/bin/env python3
"""產生 docs/art/styleboard.png：合格樣本 vs 問題素材並排，加上標準球規格、色票、外框與構圖量測。
先跑 analyze_style.py 產生 style-metrics.csv。字型用系統 Noto Sans CJK（TC）。"""
import csv, os
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
ART = os.path.join(ROOT, 'assets', 'art')
OUT = os.path.join(ROOT, 'docs', 'art', 'styleboard.png')
FONT = '/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc'
M = {r['file'].split('/')[-1][:-4]: r for r in csv.DictReader(open(os.path.join(ROOT, 'docs', 'art', 'style-metrics.csv'), encoding='utf-8')) if r['group'] in ('unit', 'boss')}

CREAM, INK, BLUEINK, CORAL, SEA, MINT, GOLD = '#FFF3DC', '#4E2A2E', '#4E2A2E', '#F0765A', '#2F86C6', '#57C2A0', '#F2B93B'
RED = '#D83A3A'


def F(s):
    return ImageFont.truetype(FONT, s, index=3)


W = 2000
img = Image.new('RGB', (W, 2700), CREAM)
d = ImageDraw.Draw(img)


def text(xy, s, size=22, fill=INK, anchor='la'):
    d.text(xy, s, font=F(size), fill=fill, anchor=anchor)


def sprite(path, x, y, size, bg=None):
    im = Image.open(path).convert('RGBA').resize((size, size), Image.LANCZOS)
    if bg:
        d.rounded_rectangle((x, y, x + size, y + size), 12, fill=bg)
    img.paste(im, (x, y), im)


def hitbox(x, y, size):
    """碰撞圓 = 畫布 66.7%（render.js PIECE_SCALE 1.5）"""
    r = size / 3
    cx, cy = x + size / 2, y + size / 2
    d.ellipse((cx - r, cy - r, cx + r, cy + r), outline='#2F86C6', width=2)


text((40, 28), '風格板：方向 A 地中海度假泳池（手繪水粉、球形可愛角色）', 40)
text((40, 84), '藍圈＝碰撞圓（畫布 66.7%，render.js PIECE_SCALE=1.5）；紅字＝與多數不一致的量測值。數值來源 docs/art/style-metrics.csv', 22, '#7a5a50')

# ---- 1. 合格樣本 ----
y0 = 140
text((40, y0), '① 合格樣本（照這些畫）', 30)
good = ['angel', 'comet', 'icy', 'piggy', 'thunder', 'captain', 'jelly', 'drill', 'spring']
for i, k in enumerate(good):
    x = 40 + i * 214
    sprite(os.path.join(ART, 'units', k + '.png'), x, y0 + 50, 200, '#F6E7CC')
    hitbox(x, y0 + 50, 200)
    m = M[k]
    text((x + 100, y0 + 258), k, 22, INK, 'ma')
    text((x + 100, y0 + 286), '線 %spx  球 %s%%' % (m['outline_px'], m['core_diam_pct']), 18, '#5b4a46', 'ma')

# ---- 2. 問題素材 ----
y1 = y0 + 340
text((40, y1), '② 不統一素材（依優先順序，詳見 不統一素材清單.md）', 30)
bad = [
    ('eel', ['P1 非球形（魚形）', '球 48%、線 9px']),
    ('trick', ['P1 人形小身體', '球 52%、線 9px']),
    ('relay', ['P1 人形＋拳頭', '右緣切圖殘渣']),
    ('spider', ['P1 球太小 52%', '留白 48px']),
    ('phantom', ['P1 無深色外框', '煙霧邊緣糊']),
    ('shadow', ['P1 太暗 V0.60', '球 52%']),
    ('cue', ['P2 畫太小', '留白 51px、線 9px']),
    ('illusion', ['P2 球 56%', '線 9px、留白 43px']),
    ('ironball', ['P3 已縮到 68%', '偏暗未提亮']),
]
for i, (k, notes) in enumerate(bad):
    x = 40 + i * 214
    sprite(os.path.join(ART, 'units', k + '.png'), x, y1 + 50, 200, '#F6E7CC')
    hitbox(x, y1 + 50, 200)
    d.rounded_rectangle((x, y1 + 50, x + 200, y1 + 250), 12, outline=RED, width=3)
    text((x + 100, y1 + 258), k, 22, INK, 'ma')
    for j, n in enumerate(notes):
        text((x + 100, y1 + 286 + j * 24), n, 17, RED, 'ma')

# ---- 3. 標準球規格圖 ----
y2 = y1 + 380
text((40, y2), '③ 角色標準球（512×512 畫布）', 30)
bx, by, S = 60, y2 + 60, 420
d.rectangle((bx, by, bx + S, by + S), outline='#c9b49a', width=2)
for t in (0.04, 0.96):  # 安全邊
    pass
d.rectangle((bx + S * 0.045, by + S * 0.045, bx + S * 0.955, by + S * 0.955), outline='#c9b49a', width=1)
cx, cy, R = bx + S / 2, by + S / 2 + S * 0.01, S * 0.333
d.ellipse((cx - R, cy - R, cx + R, cy + R), fill='#5F78B8')  # 右下暗部
d.ellipse((cx - R, cy - R, cx + R * 0.86, cy + R * 0.86), fill='#7F9EDC')  # 亮面往左上偏 → 右下留月牙
d.ellipse((cx - R, cy - R, cx + R, cy + R), outline=BLUEINK, width=max(2, round(11 / 512 * S)))
d.ellipse((cx - R * 0.62, cy - R * 0.78, cx - R * 0.02, cy - R * 0.30), fill='#B9CDF0')  # 左上高光
d.ellipse((cx - R * 0.35, cy - R * 0.05, cx - R * 0.2, cy + R * 0.15), fill=BLUEINK)
d.ellipse((cx + R * 0.2, cy - R * 0.05, cx + R * 0.35, cy + R * 0.15), fill=BLUEINK)
d.arc((cx - R * 0.15, cy + R * 0.12, cx + R * 0.15, cy + R * 0.38), 10, 170, fill=BLUEINK, width=4)
d.line((bx + S * 0.08, by + S * 0.08, cx - R * 0.5, cy - R * 0.5), fill=GOLD, width=4)
text((bx + S * 0.08, by + S * 0.02), '光源 左上 135°', 18, '#9a6a10')
notes = [
    '主體球直徑 342px（66.7%，可 62–72%）= 碰撞圓',
    '外框 11px（可 10–13），色 #4E2A2E 深暖棕（與介面同色）',
    '四邊留白 ≥ 22px；配件可超出球，不碰邊',
    '球心 (256, 262)，下偏 0–3%',
    '高光：左上 1/4 的大塊淺色；暗部：右下薄月牙',
    '不畫地面投影、不加外光暈',
    '臉：兩顆深色豆眼＋小嘴，位於球中線下方',
    '內部平均飽和度 0.34–0.45、明度 0.72–0.88',
]
for i, n in enumerate(notes):
    text((bx + S + 40, by + 10 + i * 46), '• ' + n, 22)

# ---- 4. 色票 ----
y3 = y2 + 540
text((40, y3), '④ 色票（量測自 47 隻角色合併色盤＋介面程式色）', 30)
sw = [('#FFF1D6', '奶油白'), ('#F0765A', '珊瑚'), ('#EE954B', '柑橘'), ('#F2B93B', '金'),
      ('#2F86C6', '地中海藍'), ('#7F9EDC', '淺海藍'), ('#57C2A0', '薄荷'), ('#9A7CCF', '紫（暗影系）'),
      ('#4E2A2E', '外框（共用）'), ('#FFF1D6', '奶油亮部'), ('#F5E6D4', '球體底色'), ('#B7BDD4', '金屬灰藍')]
for i, (h, n) in enumerate(sw):
    x = 40 + (i % 12) * 160
    d.rounded_rectangle((x, y3 + 50, x + 140, y3 + 140), 14, fill=h, outline=INK, width=2)
    text((x + 70, y3 + 150), h, 18, INK, 'ma')
    text((x + 70, y3 + 174), n, 18, '#5b4a46', 'ma')

# ---- 5. 球體大小分布 ----
y4 = y3 + 230
text((40, y4), '⑤ 47 隻角色主體球直徑（%畫布）：綠帶＝標準 62–72%', 30)
gx0, gx1, gy = 80, 1920, y4 + 120
lo, hi = 45, 90
X = lambda v: gx0 + (v - lo) / (hi - lo) * (gx1 - gx0)
d.rectangle((X(62), gy - 50, X(72), gy + 50), fill='#CFEBDD')
d.line((gx0, gy, gx1, gy), fill=INK, width=2)
for v in range(lo, hi + 1, 5):
    d.line((X(v), gy - 6, X(v), gy + 6), fill=INK, width=2)
    text((X(v), gy + 56), str(v), 18, INK, 'ma')
units = sorted([(float(r['core_diam_pct']), k) for k, r in M.items() if r['group'] == 'unit'])
stack = {}
for v, k in units:
    b = round(v)
    n = stack.get(b, 0)
    stack[b] = n + 1
    col = RED if (v < 58 or v > 78) else SEA
    yy = gy - 14 - n * 14 if n % 2 == 0 else gy - 14 - n * 14
    d.ellipse((X(v) - 6, yy - 6, X(v) + 6, yy + 6), fill=col)
    if v < 58 or v > 78:
        lab_i = stack['_red'] = stack.get('_red', -1) + 1
        ly = gy + 84 + (lab_i % 6) * 18
        d.line((X(v), gy + 8, X(v), ly), fill='#e8a0a0', width=1)
        text((X(v), ly), k, 15, RED, 'ma')

# ---- 6. 介面與首領 ----
y5 = y4 + 330
text((40, y5), '⑥ 介面（程式繪製）與首領', 30)
ui = ['node-battle', 'node-encounter', 'node-reward', 'node-supply', 'node-boss']
for i, k in enumerate(ui):
    sprite(os.path.join(ART, 'ui', k + '.png'), 40 + i * 120, y5 + 50, 110)
im = Image.open(os.path.join(ART, 'ui', 'shop-frame-5.png')).convert('RGBA').resize((128, 160))
img.paste(im, (660, y5 + 40), im)
im = Image.open(os.path.join(ART, 'ui', 'strategy-frame-gold.png')).convert('RGBA').resize((128, 160))
img.paste(im, (800, y5 + 40), im)
text((40, y5 + 205), '外框統一 #4E2A2E 暖棕（角色、首領、介面）；', 20)
text((40, y5 + 232), '128px 圖示線 7px（見風格板.md §2）', 20)
bosses = ['frost-beast', 'magnet-queen', 'ring-lord', 'split-colossus', 'swamp-lord', 'thunder-king']
for i, k in enumerate(bosses):
    x = 960 + i * 170
    sprite(os.path.join(ART, 'bosses', k + '.png'), x, y5 + 50, 160, '#F6E7CC')
    hitbox(x, y5 + 50, 160)
    text((x + 80, y5 + 215), k, 16, INK, 'ma')
text((960, y5 + 240), '首領顯示約角色 1.8 倍：768 畫布外框 9px ≈ 角色 11px，螢幕上等粗（合格）', 18)

# ---- 7. 切圖殘渣放大 ----
y6 = y5 + 290
text((40, y6), '⑦ 切圖殘渣（右緣 x=484 的細條）：hawk、comet、javelin 已清；relay 待 P1 重畫', 30)
for i, (k, sy) in enumerate([('hawk', 280), ('relay', 330), ('comet', 225), ('javelin', 157)]):
    im = Image.open(os.path.join(ART, 'units', k + '.png')).convert('RGBA').crop((420, sy - 80, 512, sy + 80)).resize((184, 320), Image.NEAREST)
    x = 40 + i * 400
    d.rectangle((x, y6 + 50, x + 184, y6 + 370), fill='#F6E7CC')
    img.paste(im, (x, y6 + 50), im)
    d.rectangle((x + 120, y6 + 50, x + 140, y6 + 370), outline=RED, width=2)
    text((x + 200, y6 + 60), k, 22)
    done = k != 'relay'
    text((x + 200, y6 + 92), '已清掉' if done else 'x=484 細條', 18, '#2a8a5a' if done else RED)
    text((x + 200, y6 + 118), '（fix_sprites.py）' if done else '待 P1 重畫', 18, '#2a8a5a' if done else RED)

img = img.crop((0, 0, W, y6 + 400))
img.convert('RGB').quantize(256, method=Image.MEDIANCUT, dither=Image.FLOYDSTEINBERG).save(OUT, optimize=True)  # 調色盤 PNG，約 0.5MB
print('寫入', OUT, img.size)
