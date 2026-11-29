// 介面動畫（純畫面，不碰遊戲邏輯）：扣血／加錢飄字、升星爆光、羈絆啟動、選項選中飛入徽章列
(() => {
  const FA = window.FA = window.FA || {};
  const reduce = () => document.body.classList.contains('fa-rm') || (FA.settings && FA.settings.reduceMotion) || matchMedia('(prefers-reduced-motion: reduce)').matches;
  const num = el => { const m = (el.textContent || '').match(/-?\d+/); return m ? +m[0] : null; };

  // 在元素旁邊飄一段字
  function floatText(el, txt, cls) {
    if (!el || reduce()) return;
    const r = el.getBoundingClientRect(); if (!r.width) return;
    const f = document.createElement('div');
    f.className = 'fx-float ' + cls + (r.top < 70 ? ' fx-down' : ''); f.textContent = txt; // 靠頂端的（血量）往下飄，免得飄出畫面
    f.style.left = (r.left + r.width / 2) + 'px'; f.style.top = (r.top + r.height / 2) + 'px';
    document.body.appendChild(f); setTimeout(() => f.remove(), 1100);
  }
  function pulse(el, cls) { if (!el || reduce()) return; el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); setTimeout(() => el.classList.remove(cls), 700); }

  // 金幣從某點飛向金幣欄
  function coinsTo(target, n, from) {
    if (!target || reduce()) return;
    const t = target.getBoundingClientRect(); if (!t.width) return;
    const sx = from ? from.x : innerWidth / 2, sy = from ? from.y : innerHeight / 2;
    for (let i = 0; i < Math.min(8, Math.max(2, n)); i++) {
      const c = document.createElement('div'); c.className = 'fx-coin';
      c.style.left = sx + 'px'; c.style.top = sy + 'px';
      document.body.appendChild(c);
      const dx = (Math.random() - .5) * 80, dy = (Math.random() - .5) * 50;
      c.animate([{ transform: 'translate(-50%,-50%) scale(.6)', opacity: 0 }, { transform: `translate(calc(-50% + ${dx}px),calc(-50% + ${dy}px)) scale(1)`, opacity: 1, offset: .35 }, { transform: `translate(calc(-50% + ${t.left + t.width / 2 - sx}px),calc(-50% + ${t.top + t.height / 2 - sy}px)) scale(.5)`, opacity: .9 }],
        { duration: 650 + i * 60, easing: 'cubic-bezier(.5,0,.6,1)', fill: 'forwards' }).onfinish = () => c.remove();
    }
  }

  // 監看數字變化：血量、金幣
  function watchNum(id, onDelta) {
    const el = document.getElementById(id); if (!el) return;
    let last = num(el);
    new MutationObserver(() => { const v = num(el); if (v == null) return; if (last != null && v !== last) onDelta(v - last, el); last = v; })
      .observe(el, { childList: true, characterData: true, subtree: true });
  }
  watchNum('tHp', (d, el) => {
    if (d < 0) { floatText(el, d, 'fx-dmg'); pulse(el, 'fx-hp-hit'); const s = document.getElementById('shop'); pulse(s, 'fx-shake'); }
    else { floatText(el, '+' + d, 'fx-heal'); pulse(el, 'fx-hp-heal'); }
  });
  watchNum('tGold', (d, el) => {
    const host = el.closest('button') || el;
    if (d > 0) { floatText(host, '+' + d, 'fx-gold'); pulse(host, 'fx-gold-up'); coinsTo(host, d); }
    else floatText(host, d, 'fx-spend');
  });

  // 羈絆列新啟動時閃一下
  const tr = document.getElementById('traits');
  if (tr) {
    let on = new Set();
    new MutationObserver(() => {
      const now = new Set([...tr.querySelectorAll('.tr.act')].map(e => e.dataset.tr || e.dataset.fa));
      tr.querySelectorAll('.tr.act').forEach(e => { const k = e.dataset.tr || e.dataset.fa; if (!on.has(k)) pulse(e, 'fx-tr-on'); });
      on = now;
    }).observe(tr, { childList: true, subtree: true });
  }

  // 升星：攔截音效事件，在棋盤中央爆光
  const hookSound = () => {
    if (!FA.sound || FA.sound._animHooked) return;
    const play = FA.sound.play.bind(FA.sound); FA.sound._animHooked = true;
    FA.sound.play = (name, ...a) => {
      if (name === 'starup' && !reduce()) {
        const b = document.querySelector('#shop .board') || document.getElementById('shop');
        if (b && b.offsetParent) { const r = b.getBoundingClientRect(); const f = document.createElement('div'); f.className = 'fx-starup'; f.innerHTML = '<span>★ 升星 ★</span>'; f.style.left = (r.left + r.width / 2) + 'px'; f.style.top = (r.top + r.height / 2) + 'px'; document.body.appendChild(f); setTimeout(() => f.remove(), 1200); }
      }
      return play(name, ...a);
    };
  };
  hookSound(); addEventListener('load', hookSound); setTimeout(hookSound, 1500);

  // 選項卡（投資環境／策略／補給…）選中：複製一張飛向右上徽章列並縮小
  document.addEventListener('click', e => {
    const c = e.target.closest('#modal .choice[data-c]'); if (!c || reduce()) return;
    const r = c.getBoundingClientRect(), dst = document.getElementById('badges') || document.getElementById('bBrief');
    const g = c.cloneNode(true); g.className += ' fx-ghost'; g.removeAttribute('data-c');
    Object.assign(g.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
    document.body.appendChild(g);
    const d = dst && dst.getBoundingClientRect(), tx = d && d.width ? d.left + d.width / 2 : innerWidth - 60, ty = d && d.width ? d.top + d.height / 2 : 20;
    g.animate([{ transform: 'none', opacity: 1, filter: 'brightness(1.25)' }, { transform: 'scale(1.08)', opacity: 1, offset: .25 },
      { transform: `translate(${tx - r.left - r.width / 2}px,${ty - r.top - r.height / 2}px) scale(.12)`, opacity: .2 }],
      { duration: 620, easing: 'cubic-bezier(.4,0,.7,1)', fill: 'forwards' }).onfinish = () => g.remove();
  }, true);

  // 買角色：卡片縮小飛向備戰欄第一個空位
  document.addEventListener('click', e => {
    const c = e.target.closest('#shopRow .card:not(.empty)'); if (!c || reduce()) return;
    const slot = [...document.querySelectorAll('[data-z=bench]')].find(el => !el.querySelector('img,.unit,canvas')) || document.querySelector('[data-z=bench]');
    if (!slot) return;
    const r = c.getBoundingClientRect(), d = slot.getBoundingClientRect(), g = c.cloneNode(true);
    g.className += ' fx-buy'; Object.assign(g.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
    document.body.appendChild(g);
    g.animate([{ transform: 'none', opacity: 1 }, { transform: `translate(${d.left + d.width / 2 - r.left - r.width / 2}px,${d.top + d.height / 2 - r.top - r.height / 2}px) scale(${Math.max(.35, d.width / r.width)})`, opacity: .3 }],
      { duration: 380, easing: 'cubic-bezier(.3,0,.5,1)', fill: 'forwards' }).onfinish = () => { g.remove(); pulse(slot, 'fx-land'); };
  }, true);

  // 撲滿／遭遇等金幣獎勵從畫面中央飛入：給其他程式呼叫
  FA.fx = { floatText, pulse, coinsTo };
})();
