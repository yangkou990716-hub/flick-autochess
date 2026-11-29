# 連線 1v1 用「手機觸控」連續拖曳出手（模擬 iPhone）：雙方都要能連續拉好幾發（回歸測試：畫布缺 touch-action 時第二發會被當捲動取消）
import os, sys, time, shutil
from playwright.sync_api import sync_playwright
BASE = 'http://localhost:' + os.environ.get('PORT', '8851') + '/index.html?netmock=1&who='
sys.path.insert(0, os.path.dirname(__file__))
errors = []
def st(p): return p.evaluate('FA.online.state()')
def wait(cond, timeout=40, msg=''):
    t0 = time.time()
    while time.time() - t0 < timeout:
        v = cond()
        if v: return v
        time.sleep(0.15)
    raise AssertionError('逾時：' + msg)
def setup_run(p, k):
    p.click('#btnNew')
    if not p.evaluate('!!FA.debug().run'): p.click('#modalBox button.go')
    p.evaluate('''() => { const r = FA.debug().run; const ids = ['spark', 'mine', 'detonator', 'splitter', 'thunder', 'turret'];
      r.level = 3; r.front.fill(null); r.back.fill(null); r.bench.fill(null);
      for (let i = 0; i < 4; i++) r.front[i] = { id: ids[i], star: 1, items: [], weapon: null };
      document.getElementById('modal').classList.add('hidden'); }''')
    p.click('#bQuit')
def touch_drag(p, x, y, dx, dy):
    c = p.context.new_cdp_session(p)
    c.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x, 'y': y}]})
    for i in range(1, 9):
        c.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [{'x': x + dx * i / 8, 'y': y + dy * i / 8}]}); time.sleep(0.016)
    c.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []}); c.detach()
with sync_playwright() as pw:
    br = pw.chromium.launch(executable_path=shutil.which('google-chrome') or shutil.which('chromium'))
    ctx = br.new_context(viewport={'width': 844, 'height': 390}, has_touch=True, is_mobile=True, device_scale_factor=2)
    ctx.add_init_script("localStorage.setItem('fa_tut', JSON.stringify({skip: 1}))")
    pages = []
    for who in 'AB':
        p = ctx.new_page(); p.on('pageerror', lambda e: errors.append(str(e))); p.goto(BASE + who); p.wait_for_function('window.FA && FA.online && FA.netMock'); pages.append(p)
    a, b = pages
    a.evaluate('localStorage.clear(); localStorage.setItem("fa_tut", JSON.stringify({skip:1}))'); a.reload(); a.wait_for_function('window.FA && FA.online && FA.netMock')
    setup_run(a, 1); setup_run(b, 2)
    a.click('#btnNet'); a.click('#netCreate'); code = wait(lambda: st(a)['code'], 10, '建房')
    b.click('#btnNet'); b.fill('#netCode', code); b.click('#netJoin'); wait(lambda: len(st(a)['players']) == 2, 10, '加入')
    a.click('#netReady'); b.click('#netReady'); wait(lambda: st(a)['gen'] == 1 and st(b)['gen'] == 1, 15, '開戰')
    shots = {0: 0, 1: 0}
    for k in range(8):
        s = wait(lambda: (lambda sa, sb: sa['applied'] == sb['applied'] and sa['phase'] in ('aim', 'over') and sb['phase'] in ('aim', 'over') and sa)(st(a), st(b)), 40, '同步')
        if s['phase'] == 'over': break
        p = a if s['turn'] == 0 else b; n0 = s['applied']
        pos = p.wait_for_function('() => FA.online.state().myTurn && FA.view._own()', timeout=5000).json_value()
        touch_drag(p, pos[0], pos[1], -110, 10)
        wait(lambda: st(p)['applied'] > n0 or st(p)['phase'] == 'moving', 8, f'第 {k + 1} 發觸控拖曳沒出手（seat {s["turn"]}）')
        shots[s['turn']] += 1
    print('觸控出手次數', shots, '錯誤', errors[:3])
    assert shots[0] >= 2 and shots[1] >= 2, shots
    assert not errors, errors
    print('OK')
    br.close()
