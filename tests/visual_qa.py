"""Landscape UI checks. Start python3 -m http.server 8891, then run this file.

Notch sizes emulate iPhone safe-area insets.
Use --screenshots DIR to save each screen and --size WIDTHxHEIGHT to run one viewport.
"""
import argparse
import os
from pathlib import Path
import shutil

from playwright.sync_api import sync_playwright

SIZES = [(844, 390), (667, 375), (932, 430), (568, 320)]
# iPhone landscape safe-area (left, right, bottom) for notch / Dynamic Island sizes.
SAFE = {(844, 390): (47, 47, 21), (932, 430): (59, 59, 21)}
SAVE = "flick_autochess_save_v2"
AUDIT = r"""([rootSelector, [insetLeft, insetRight, insetBottom]]) => {
  const root = document.querySelector(rootSelector);
  const control = 'button, a[href], input:not([type=hidden]), select, textarea, summary, '
    + '[role=button], [data-c], [data-tab], .cx-card, [data-b], [data-z]:not(.lock), '
    + '[data-tr], [data-fa], [data-it], [data-wp], [data-equip], #shop [data-cs]';
  const name = el => (el.id ? '#' + el.id : el.tagName.toLowerCase() + '.' +
    [...el.classList].slice(0, 2).join('.')) + ' ' +
    (el.getAttribute('aria-label') || el.textContent.trim()).slice(0, 42);
  const visible = el => {
    if (!el.checkVisibility({checkVisibilityCSS: true, checkOpacity: true})) return false;
    return !el.closest('.hidden, details:not([open]) > :not(summary)');
  };
  const issues = new Set();
  const controls = [];
  const text = [];
  for (const el of root.querySelectorAll('*')) {
    if (!visible(el)) continue;
    const rect = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    const clickable = el.matches(control);
    if (el.matches('.choice') && style.overflowY === 'hidden' && el.scrollHeight > el.clientHeight)
      issues.add(`clipped card ${el.scrollHeight}>${el.clientHeight} ${name(el)}`);
    if (clickable) {
      if (rect.width < 35.99 || rect.height < 35.99)
        issues.add(`target ${rect.width.toFixed(1)}×${rect.height.toFixed(1)} ${name(el)}`);
      controls.push({el, rect});
    }
    const nodes = [...el.childNodes].filter(node => node.nodeType === Node.TEXT_NODE && node.textContent.trim());
    if (!nodes.length && !el.matches('select, input[type=text], input:not([type])')) continue;
    if (el.clientWidth && el.scrollWidth > el.clientWidth)
      issues.add(`overflow ${el.scrollWidth}>${el.clientWidth} ${name(el)}`);
    if (parseFloat(style.fontSize) < 10 && parseFloat(style.fontSize) !== 0)
      issues.add(`font ${style.fontSize} ${name(el)}`);
    for (const node of nodes) {
      if (!parseFloat(style.fontSize)) continue; // icon hidden by the layout
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const r of range.getClientRects()) if (r.width && r.height) text.push({el, rect: r});
    }
  }
  // Scrolling panels can put their offscreen content behind fixed controls.
  const clip = ({el, rect}) => {
    let {left, top, right, bottom} = rect;
    for (let parent = el.parentElement; parent; parent = parent.parentElement) {
      const style = getComputedStyle(parent);
      const bounds = parent.getBoundingClientRect();
      if (style.overflowX !== 'visible') {
        left = Math.max(left, bounds.left + parent.clientLeft);
        right = Math.min(right, bounds.left + parent.clientLeft + parent.clientWidth);
      }
      if (style.overflowY !== 'visible') {
        top = Math.max(top, bounds.top + parent.clientTop);
        bottom = Math.min(bottom, bounds.top + parent.clientTop + parent.clientHeight);
      }
    }
    return {el, rect: {left, top, right, bottom}};
  };
  const visibleControls = controls.map(clip);
  const visibleText = text.map(clip);
  // Controls and text must stay inside the iPhone safe area.
  for (const {el, rect} of [...visibleControls, ...visibleText]) {
    if (rect.right - rect.left < 1 || rect.bottom - rect.top < 1) continue;
    if (rect.left < insetLeft - 0.5 || rect.right > innerWidth - insetRight + 0.5 ||
        rect.bottom > innerHeight - insetBottom + 0.5)
      issues.add(`safe-area ${name(el)}`);
  }
  const overlaps = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
    Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
  const independent = (a, b) => !a.contains(b) && !b.contains(a) &&
    // The shop drawer is an intentional overlay above the board.
    a.closest('#shopDrawer') === b.closest('#shopDrawer') &&
    // The wrapping difficulty readout is drawn on its native select.
    !(a.id === 'selAsc' && b.id === 'ascValue');
  for (let i = 0; i < visibleControls.length; i++) {
    const a = visibleControls[i];
    for (const b of visibleControls.slice(i + 1)) {
      if (independent(a.el, b.el) && overlaps(a.rect, b.rect))
        issues.add(`overlap ${name(a.el)} / ${name(b.el)}`);
    }
    for (const b of visibleText) {
      if (independent(a.el, b.el) && overlaps(a.rect, b.rect))
        issues.add(`covered text ${name(a.el)} / ${name(b.el)}`);
    }
  }
  return [...issues];
}"""


def visit(browser, base_url, size, output):
    width, height = size
    dimensions = f"{width}x{height}"
    context = browser.new_context(
        viewport={"width": width, "height": height}, device_scale_factor=1,
        is_mobile=True, has_touch=True, reduced_motion="reduce", service_workers="block",
    )
    context.add_init_script("""
      localStorage.setItem('fa_tut', '{"skip":1}');
      addEventListener('unhandledrejection', event => console.error(event.reason));
    """)
    page = context.new_page()
    insets = SAFE.get(size, (0, 0, 0))
    if any(insets):
        context.new_cdp_session(page).send("Emulation.setSafeAreaInsetsOverride", {"insets": {
            "top": 0, "left": insets[0], "right": insets[1], "bottom": insets[2]}})
    page.set_default_timeout(5000)
    errors = []
    page.on("pageerror", lambda error: errors.append(f"pageerror {error}"))
    page.on("console", lambda message: errors.append(f"console {message.text}")
            if message.type == "error" and not message.location.get("url", "").endswith("/favicon.ico") else None)

    def snapshot(label, root):
        page.locator(root).wait_for()
        page.evaluate("document.fonts.ready")
        page.evaluate("new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))")
        if output:
            page.screenshot(path=output / dimensions / f"{label}.png", animations="disabled")
        errors.extend(f"{label}: {issue}" for issue in page.evaluate(AUDIT, [root, list(insets)]))

    def click(selector):
        page.locator(selector).first.click()

    try:
        page.goto(f"{base_url}?qafast=1&netmock=1")
        page.wait_for_function("window.FA?.debug && FA.netMock")
        snapshot("01-title", "#title")
        page.select_option("#selAsc", "5")
        snapshot("02-difficulty", "#title")
        click("#btnSet")
        snapshot("03-settings", "#modalBox")
        click("[data-act=close]")

        click("#btnCodex")
        tabs = page.locator("#modalBox [data-tab]").evaluate_all("(tabs) => tabs.map(tab => tab.dataset.tab)")
        assert len(tabs) == 12, tabs
        for index, tab in enumerate(tabs, 1):
            click(f'#modalBox [data-tab="{tab}"]')
            snapshot(f"04-codex-{index:02}-{tab}", "#modalBox")
        click('#modalBox [data-tab="角色"]')
        click("#modalBox [data-cu]")
        snapshot("05-unit-detail", "#modalBox")
        click("#modalBox .go")
        click("#modalBox [data-close]")

        for button, root, label in (("btnNet", "net", "duel"), ("btnLeague", "lg", "league")):
            click(f"#{button}")
            snapshot(f"06-lobby-{label}", f"#{root}Box")
            click(f"#{root}Back")

        page.select_option("#selAsc", "0")
        page.evaluate("""() => {
          window.qaRestoreRandom = [Date.now, Math.random];
          Date.now = () => 1700000000000;
          Math.random = () => 0.42;
        }""")
        click("#btnNew")
        page.evaluate("() => { [Date.now, Math.random] = window.qaRestoreRandom; delete window.qaRestoreRandom; }")
        snapshot("07-environment", "#modalBox.pick-env")
        click("#modalBox [data-c]")
        snapshot("08-run-brief", "#modalBox.brief-box")
        click("#modalBox .go")
        snapshot("09-prep-folded", "#shop")
        click("#bShop")
        snapshot("10-prep-open", "#shop")
        card = page.locator("#shopRow [data-b]:not(.poor)").first
        card.hover()
        page.mouse.down()
        page.locator("#modalBox.ud-modal").wait_for()
        page.mouse.up()
        snapshot("11-prep-unit-detail", "#modalBox.ud-modal")
        click("#modalBox .mbtns button")
        page.wait_for_timeout(650)
        card.click()
        baseline = page.evaluate("""key => {
          const saved = JSON.parse(localStorage.getItem(key));
          const {run} = saved;
          if (!run.front.some(Boolean)) {
            const index = run.bench.findIndex(unit => unit && FA.DATA.units[unit.id].role !== 'back');
            if (index < 0 || !FA.run.move(run, {zone: 'bench', i: index}, {zone: 'front', i: 0}))
              throw new Error('QA save requires a front-line unit');
          }
          return saved;
        }""", SAVE)

        # Load a shop with one owned copy and two more available to buy.
        unit, trait = page.evaluate("""([key, baseline]) => {
          const {run} = baseline;
          const {units} = FA.DATA;
          const id = FA.run.shopIds().find(id => units[id].role !== 'back' && units[id].traits.length);
          const trait = units[id].traits[0];
          const match = FA.run.shopIds().find(other => other !== id && units[other].traits.includes(trait));
          const other = FA.run.shopIds().find(other => !units[other].traits.includes(trait));
          run.front.fill(null);
          run.back.fill(null);
          run.bench.fill(null);
          run.front[0] = {id, uid: run.uid++, star: 1, items: [], weapon: null};
          run.shop = [id, id, match, other, other];
          run.gold = 20;
          delete run.track;
          FA.ui.toTitle();
          localStorage.setItem(key, JSON.stringify(baseline));
          return [id, trait];
        }""", [SAVE, baseline])
        click("#btnCont")
        assert page.evaluate("FA.debug().run.track") == []
        if page.locator("#shopDrawer.hidden").count():
            click("#bShop")
        click(f'#traits [data-track="{trait}"]')
        assert page.locator("#traits .trait-row").first.locator("[data-tr]").get_attribute("data-tr") == trait
        assert "到下一階" in page.locator("#traits .trait-progress").first.inner_text()
        assert page.locator("#shopRow .tracked-card").count() == 3
        assert page.locator('#shopRow [data-b="0"] .owned-badge').inner_text() == "已有 1/3"
        snapshot("shop-tracked", "#shop")

        click('#shopRow [data-b="0"]')
        upgrade = page.locator('#shopRow [data-b="1"]')
        upgrade.hover()
        assert upgrade.locator(".star-badge").inner_text() == "★ 可升星"
        assert page.locator(f'#shop .slot.matching-copy[data-unit="{unit}"]').count() == 2
        snapshot("shop-upgrade", "#shop")
        click('#shopRow [data-b="1"]')
        assert page.evaluate("FA.debug().run.front[0].star") == 2

        click(f'#traits [data-tr="{trait}"]')
        assert page.locator("#modalBox.trait-shop-view .trait-detail").is_visible()
        click('#modalBox [aria-label="關閉羈絆詳情"]')
        assert page.locator("#modal").is_hidden()
        page.wait_for_function("!history.state?.flickTraitDetail")
        click("#bCodexIn")
        click(f'#modalBox [data-ct="{trait}"]')
        assert page.locator("#modalBox [data-detail-track]").get_attribute("aria-pressed") == "true"
        snapshot("codex-traits", "#modalBox")

        page.go_back()
        assert page.locator("#modalBox .trait-detail[data-trait]").count() == 0
        assert page.locator("#modalBox .trait-list").is_visible()
        others = page.locator(f'#modalBox [data-ct]:not([data-ct="{trait}"])')
        second = others.nth(0).get_attribute("data-ct")
        others.nth(0).click()
        click("#modalBox [data-detail-track]")
        assert page.evaluate("FA.debug().run.track") == [trait, second]
        others.nth(1).click()
        assert page.locator("#modalBox [data-detail-track]").is_disabled()
        page.locator("#modal").click(position={"x": 1, "y": 1})
        assert page.locator("#modalBox .trait-detail[data-trait]").count() == 0
        page.wait_for_function("!history.state?.flickTraitDetail")
        click(f'#modalBox [data-ct="{second}"]')
        click("#modalBox [data-detail-track]")
        page.evaluate("document.querySelector('#modalBox [aria-label=\"返回\"]').click()")  # 寬螢幕隱藏返回鍵，直接觸發
        assert page.locator("#modalBox .trait-detail[data-trait]").count() == 0
        page.wait_for_function("!history.state?.flickTraitDetail")
        click("#modalBox [data-close]")
        page.reload()
        click("#btnCont")
        assert page.evaluate("FA.debug().run.track") == [trait]
        click(f'#traits [data-track="{trait}"]')
        assert page.evaluate("FA.debug().run.track") == []

        def enter_node(step):
            # Use a valid saved run to reach later nodes independently of battle outcomes.
            page.evaluate("""([key, baseline, step]) => {
              const {run} = baseline;
              run.step = run.stage = step;
              run.gold = 50;
              run.pending = null;
              localStorage.setItem(key, JSON.stringify(baseline));
              FA.ui.toTitle();
            }""", [SAVE, baseline, step])
            click("#btnCont")

        enter_node(2)
        click("#bInvest")
        snapshot("12-strategy", "#modalBox.pick-strategy")
        enter_node(4)
        click("#bFight")
        click("#modalBox [data-c]")
        snapshot("13-supply", "#modalBox.pick-carrier, #modalBox.pick-supply")
        enter_node(6)
        click("#bFight")
        click("#modalBox [data-c]")
        snapshot("14-encounter", "#modalBox.pick-encounter")
        click("#modalBox [data-c]")
        page.wait_for_function("FA.debug().battle?.phase === 'aim'")
        page.wait_for_function("""() => {
          const canvas = document.querySelector('#cv');
          const context = canvas.getContext('2d');
          const x = Math.floor(canvas.width / 2);
          const y = Math.floor(canvas.height / 2);
          return context.getImageData(x, y, 1, 1).data[3] > 0;
        }""")
        snapshot("15-battle", "#battle")
        for _ in range(100):
            if page.locator("#modalBox.res:visible").count():
                break
            page.evaluate("""() => {
              const b = FA.debug().battle;
              if (b?.phase !== 'aim' || b.turn !== 0) return;
              const shot = FA.ai.choose(b, 0, FA.DATA.enemies.difficulty(8), {s: 7});
              if (shot) FA.battle.launch(b, shot.idx, shot.angle, shot.power, shot.ult, shot.tap);
            }""")
            page.wait_for_timeout(60)
        snapshot("16-result", "#modalBox.res")
        click("#modalBox .res-det")
        snapshot("17-result-detail", "#modalBox.res")
        click("#modalBox .mbtns .go")
        click("#bQuit")
        snapshot("18-title-continue", "#title")
    except Exception as error:
        errors.append(f"journey: {error}")
    finally:
        context.close()
    return sorted(set(errors))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--screenshots", type=Path)
    parser.add_argument("--size", choices=[f"{w}x{h}" for w, h in SIZES])
    args = parser.parse_args()
    url = f"http://localhost:{os.environ.get('PORT', '8891')}/index.html"
    sizes = [size for size in SIZES if not args.size or args.size == f"{size[0]}x{size[1]}"]
    failed = False
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=shutil.which("google-chrome") or shutil.which("chromium"))
        for size in sizes:
            issues = visit(browser, url, size, args.screenshots)
            print(f"{size[0]}x{size[1]}: {len(issues)} issues", flush=True)
            for issue in issues:
                print(f"  {issue}")
            failed |= bool(issues)
        browser.close()
    return int(failed)


if __name__ == "__main__":
    raise SystemExit(main())
