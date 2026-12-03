// 設定頁、更新紀錄、加到主畫面提示、語言結構（v1.0）
// 設定存在 FA.settings（main.js 讀寫 localStorage 'fa_settings'）；音效／音樂開關沿用 FA.sound（'fa_sound'、'fa_music'）
(function (g) {
  const FA = g.FA, $ = id => document.getElementById(id);
  const VERSION = FA.VERSION = '1.1';
  const S = FA.settings, save = () => FA.saveSettings && FA.saveSettings();
  // 設定值損毀（手改、舊版、寫一半）時逐項回預設：型別或選項不合就換掉；字串／陣列被展開出的 "0","1"… 也清掉
  (function sanitize() {
    const OK = { vibrate: 'b', reduceMotion: 'b', onboard: 'b', shopFold: 'b', speed: [1, 2], aim: ['short', 'long'], hand: ['left', 'right'], lang: ['zh-Hant'] };
    const DEF = { vibrate: true, onboard: true, shopFold: true, speed: 1, aim: 'short', hand: 'right', lang: 'zh-Hant',
      reduceMotion: !!(g.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) };
    let bad = false;
    Object.keys(S).forEach(k => { if (/^\d+$/.test(k)) { delete S[k]; bad = true; } });
    Object.keys(OK).forEach(k => {
      const ok = OK[k] === 'b' ? typeof S[k] === 'boolean' : OK[k].includes(S[k]);
      if (!ok) { S[k] = DEF[k]; bad = true; }
    });
    if (bad) { save(); try { FA.ui && FA.ui.setBtns && FA.ui.setBtns(); } catch (e) { } }
  })();

  // ---------- 語言：目前只有繁中；新增語言＝在 LANGS 加一項、在 STR 加同 key 的字串表，介面文字逐步改用 FA.t(key) ----------
  const LANGS = { 'zh-Hant': '繁體中文' };
  const STR = { 'zh-Hant': {} };
  FA.i18n = { langs: LANGS, strings: STR };
  FA.t = (key, fallback) => { const d = STR[S.lang] || STR['zh-Hant']; return d[key] != null ? d[key] : fallback != null ? fallback : key; };

  // ---------- 更新紀錄（玩家看得懂的版本，依 git log 整理）----------
  const LOG = [
    { v: '1.1', d: '2026-12-02', items: ['介面照貨幣戰爭重排：右下商店展開 5 張卡、23 節點路線、投資策略與環境卡、圖鑑三態', '戰鬥照豹豹碰碰：自己回合撞人只有對方受傷、力道不影響傷害、輕碰也有傷害，棋子下方顯示 ♥生命 ⚔傷害', '每隻角色專屬大招，能量滿自動放', '果凍彈性動畫、商店／扣血／金幣動畫、一局結束畫面重做', '取消開局詞綴；同名角色不能同時上場；商店可追蹤羈絆', '畫面減法：面板統一奶油色、棋子放大、數字自動錯開不重疊', '本輪已出手的棋子變暗；橫屏時飄字改成往上飄', '前台沒人按出戰會自動上場；備戰欄滿了買的角色直接上場；人數旁提醒「還能上 N 隻」', '一局結束可直接再來一局；連線大廳改奶油色', '圖片改 WebP，第一次載入少約 13MB', '修首領分裂時可能當掉的問題'] },
    { v: '1.0', d: '2026-11-27', items: ['新手引導重做：提示只在第一次用到時出現，可跳過，📘 教學可挑章節重看', '第一場戰鬥前有練習關：手指示範怎麼拉射', '新增 ⚙ 設定：音樂、音效、震動、播放速度、瞄準線長短、左右手、減少動態效果、清除存檔', '第一次開啟提示「加入主畫面」，像 App 一樣全螢幕玩', '羈絆加上圖示和 ✓，不用靠顏色分辨；按鈕放大、小字放大', '連線失敗、房號錯、房間滿的訊息更清楚'] },
    { v: '0.9', d: '2026-11-27', items: ['連線自走棋：換手機也能接著玩、淘汰後可觀戰', '6 隻高操作角色：甜蜜點、撞球、花式反彈、節奏，還有飛行中點畫面引爆／分身', '機械、火花平衡調整'] },
    { v: '0.8', d: '2026-11-26', items: ['新模式「連線自走棋」：2～4 人各自經營、兩兩對戰、扣血淘汰', '8 隻新角色＋狙擊、幽影羈絆；圖鑑顯示羈絆剋制', '美術全面升級：2.5D 陰影、壓扁回彈；6 首背景音樂與新音效'] },
    { v: '0.7', d: '2026-11-26', items: ['連線對戰：4 碼房號、每發限時 30 秒（超時 AI 代打）', '每場隨機決定先手', '水上擂台場地、9 種大招特效'] },
    { v: '0.6', d: '2026-11-26', items: ['戰鬥改成「總動數」：每彈 -1、被打倒 -3，對方先歸零就贏', '⚡大招、泳圈柱與尖刺柱、直式場地', '投資環境與策略擴充、等級上限 7'] },
    { v: '0.5', d: '2026-11-26', items: ['敵人詞綴、道具、補給、次元撲滿、羈絆抽獎、陣營、徽章', '羈絆改為湊越多越強', '商店拖曳／長按、戰鬥 2 倍速、結算統計'] },
    { v: '0.2', d: '2026-11-25', items: ['17 隻角色各有能力、武器、位面節點、開局詞綴、投資策略', '瞄準線改成物理預演（顯示反彈與被撞方向）'] },
    { v: '0.1', d: '2026-11-25', items: ['第一版：彈射戰鬥、商店經濟、升星、前台／後台、羈絆、離線可玩'] }
  ];

  // ---------- 共用 ----------
  const modal = (h, b) => FA.ui.modal(h, b);
  function applyBody() {
    document.body.classList.toggle('fa-left', S.hand === 'left');
    document.body.classList.toggle('fa-rm', !!S.reduceMotion);
    document.documentElement.lang = S.lang || 'zh-Hant';
  }
  const KEYS_PROGRESS = ['flick_autochess_save_v2', 'fa_tut', 'fa_a2hs', 'fa_meta', 'fa_onboard'];

  // ---------- 設定頁 ----------
  const seg = (k, opts) => `<div class="seg" role="radiogroup">${opts.map(([v, t]) => `<button role="radio" aria-checked="${S[k] === v}" class="${S[k] === v ? 'on' : ''}" data-sk="${k}" data-sv="${v}">${S[k] === v ? '✓ ' : ''}${t}</button>`).join('')}</div>`;
  const tog = (id, on) => `<button class="tg ${on ? 'on' : ''}" role="switch" aria-checked="${on}" data-tg="${id}">${on ? '開' : '關'}</button>`;
  const row = (lbl, ctl, hint) => `<div class="setrow"><div><b>${lbl}</b>${hint ? `<div class="lbl">${hint}</div>` : ''}</div>${ctl}</div>`;
  function settings(back, scrollTop = 0) {
    const snd = FA.sound || {};
    $('modalBox').className = 'box setbox';
    $('modalBox').innerHTML = `<h2>⚙ 設定</h2><div class="setbody">` +
      row('🎵 音樂', tog('music', !!snd.musicOn)) + row('🔊 音效', tog('sound', !!snd.on)) + row('📳 震動', tog('vibrate', !!S.vibrate), 'iPhone Safari 不支援網頁震動') +
      row('⏩ 播放速度預設', seg('speed', [[1, '1x'], [2, '2x']])) +
      row('🎯 瞄準線', seg('aim', [['short', '短'], ['long', '長']]), '短：一小段方向線＋箭頭，長度隨力道；長：畫到第一次碰撞（都不畫反彈後）') +
      row('✋ 慣用手', seg('hand', [['left', '左手'], ['right', '右手']]), '出戰等按鈕移到慣用手那側') +
      row('💡 新手提示', tog('onboard', S.onboard !== false), '結算原因、前後台標籤、被擊倒泡泡、手指示範（連線模式不顯示）') +
      row('🌀 減少動態效果', tog('reduceMotion', !!S.reduceMotion), '關掉震動畫面、閃光與裝飾動畫') +
      row('🌐 語言', `<select id="setLang" aria-label="語言">${Object.entries(LANGS).map(([k, n]) => `<option value="${k}" ${S.lang === k ? 'selected' : ''}>${n}</option>`).join('')}</select>`) +
      `<button data-act="fb">💬 建議／Bug 回報</button><button data-act="log">📝 更新紀錄</button><button data-act="wipe" class="danger">🗑 清除存檔</button>` +
      `<div class="lbl ver">彈射自走棋 v${VERSION}</div></div><footer class="setfooter"><button data-act="close" class="go">完成</button></footer>`;
    $('modal').classList.remove('hidden');
    const body = $('modalBox').querySelector('.setbody');
    body.scrollTop = scrollTop;
    $('setLang').onchange = e => { S.lang = e.target.value; save(); applyBody(); };
    $('modalBox').onclick = e => {
      const t = e.target.closest('button'); if (!t) return;
      if (t.dataset.tg) {
        const k = t.dataset.tg;
        if (k === 'music') { if (FA.sound) { FA.sound.init && FA.sound.init(); FA.sound.toggleMusic(); } }
        else if (k === 'sound') { if (FA.sound) { FA.sound.init && FA.sound.init(); FA.sound.toggle(); } }
        else { S[k] = !S[k]; save(); if (k === 'vibrate' && S.vibrate) try { navigator.vibrate && navigator.vibrate(30); } catch (er) { } }
      } else if (t.dataset.sk) { const k = t.dataset.sk, v = t.dataset.sv; S[k] = k === 'speed' ? +v : v; save(); }
      else if (t.dataset.act === 'fb') return feedback(() => settings(back));
      else if (t.dataset.act === 'log') return changelog(() => settings(back));
      else if (t.dataset.act === 'wipe') return wipe(() => settings(back));
      else if (t.dataset.act === 'close') { $('modal').classList.add('hidden'); if (back) back(); return; }
      applyBody(); FA.ui.setBtns && FA.ui.setBtns(); settings(back, body.scrollTop);
    };
  }
  // 清除存檔：兩次確認
  function wipe(back) {
    modal('<h2>🗑 清除存檔？</h2><p>會刪除：進行中的單人局、局外進度、教學進度。<br>設定與連線名稱會保留。</p>', [
      { t: '繼續', f: () => modal('<h2>⚠ 確定刪除？</h2><p><b>刪除後無法復原。</b></p>', [
        { t: '永久刪除', cls: 'danger', f: () => { KEYS_PROGRESS.forEach(k => { try { localStorage.removeItem(k); } catch (e) { } }); location.reload(); } },
        { t: '取消', cls: 'go', f: back }]) },
      { t: '取消', cls: 'go', f: back }]);
  }
  function changelog(back) {
    modal(`<h2>📝 更新紀錄</h2><div class="clog">${LOG.map(L => `<div class="choice"><b>v${L.v}</b><span class="tier">${L.d}</span><ul>${L.items.map(x => `<li>${x}</li>`).join('')}</ul></div>`).join('')}</div>`, [{ t: back ? '返回' : '關閉', cls: 'go', f: back }]);
    $('modalBox').scrollTop = 0;
  }

  // ---------- 建議欄：寫進 Firebase feedback/（只能新增、不能讀；開發者在 Firebase 主控台看）----------
  const FB_CATS = [['bug', '🐞 Bug'], ['bal', '⚖ 平衡'], ['art', '🎨 美術'], ['idea', '💡 點子'], ['other', '其他']];
  const FB_MAX = 500;
  // Bug 回報自動附：裝置、畫面、最近 5 筆錯誤
  const ERRS = [];
  const logErr = m => { ERRS.push(new Date().toISOString().slice(11, 19) + ' ' + String(m).slice(0, 300)); if (ERRS.length > 5) ERRS.shift(); };
  addEventListener('error', e => logErr((e.message || 'error') + (e.filename ? ' @' + e.filename.split('/').pop() + ':' + e.lineno : '')));
  addEventListener('unhandledrejection', e => logErr('promise: ' + (e.reason && (e.reason.message || e.reason))));
  const devInfo = () => { const sc = [...document.querySelectorAll('.screen')].find(x => x.offsetParent); return `${navigator.userAgent.slice(0, 200)} | ${innerWidth}x${innerHeight}@${devicePixelRatio} | ${standalone() ? 'PWA' : '瀏覽器'} | ${sc ? sc.id : '?'}`; };
  function feedback(back) {
    let draft = ''; try { draft = localStorage.getItem('fa_fbdraft') || ''; } catch (e) { }
    let cat = 'bug', busy = false;
    modal(`<h2>💬 建議／Bug 回報</h2><div class="seg fbcat" role="radiogroup">${FB_CATS.map(([v, t]) => `<button role="radio" data-fc="${v}">${t}</button>`).join('')}</div>` +
      `<div class="lbl" id="fbHint"></div><textarea id="fbText" maxlength="${FB_MAX}" placeholder="匿名送出。Bug 請寫：在哪個畫面、做了什麼、發生什麼事"></textarea><div class="lbl" id="fbMsg"></div>`,
      [{ t: '送出', cls: 'go', keep: 1, f: send }, { t: back ? '返回' : '關閉', f: back }]);
    const ta = $('fbText'), msg = $('fbMsg');
    ta.value = draft;
    const cnt = () => { msg.textContent = `${ta.value.length} / ${FB_MAX}`; msg.className = 'lbl'; };
    const pick = v => { cat = v; $('modalBox').querySelectorAll('[data-fc]').forEach(b => { const on = b.dataset.fc === v; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); }); $('fbHint').textContent = v === 'bug' ? '會自動附上機型、螢幕大小、目前畫面與最近的錯誤訊息' : ''; };
    $('modalBox').querySelectorAll('[data-fc]').forEach(b => b.onclick = () => pick(b.dataset.fc));
    ta.oninput = () => { cnt(); try { localStorage.setItem('fa_fbdraft', ta.value); } catch (e) { } };
    pick(cat); cnt();
    function send() {
      const t = ta.value.trim();
      if (busy) return;
      if (!t) { msg.textContent = '先寫點內容再送出'; msg.className = 'lbl netwarn'; return; }
      const U = FA.online && FA.online.util, x = U && U.configured() && U.ensureDb();
      if (!x) { msg.textContent = '連線元件沒載入，請確認網路後再試（內容已保留）'; msg.className = 'lbl netwarn'; return; }
      busy = true; msg.textContent = '送出中…'; msg.className = 'lbl';
      const to = new Promise((_, rj) => setTimeout(() => rj(new Error('timeout')), 10000));
      Promise.race([x.db.ref('feedback').push().set(Object.assign({ t: t.slice(0, FB_MAX), c: cat, v: VERSION, at: x.TS }, cat === 'bug' ? { d: devInfo().slice(0, 400), e: ERRS.join('\n').slice(0, 1600) } : {})), to]).then(() => {
        try { localStorage.removeItem('fa_fbdraft'); } catch (e) { }
        modal('<h2>✅ 收到了</h2><p>謝謝你的建議！</p>', [{ t: back ? '返回' : '關閉', cls: 'go', f: back }]);
      }).catch(() => { busy = false; msg.textContent = '送出失敗：請確認網路後再試（內容已保留）'; msg.className = 'lbl netwarn'; });
    }
  }

  // ---------- 加到主畫面：手機瀏覽器、非全螢幕、只提示一次 ----------
  const standalone = () => navigator.standalone || (window.matchMedia && matchMedia('(display-mode: standalone)').matches);
  const isIOS = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isMobile = () => isIOS() || /Android/i.test(navigator.userAgent);
  FA.a2hs = (after, force) => {
    let seen = false; try { seen = !!localStorage.getItem('fa_a2hs'); } catch (e) { }
    if (!force && (seen || standalone() || !isMobile())) return false;
    try { localStorage.setItem('fa_a2hs', '1'); } catch (e) { }
    const ios = force === 'ios' || (force !== 'android' && isIOS());
    const shareIc = '<svg class="a2ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12M8 7l4-4 4 4M6 11H5v9h14v-9h-1" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    const steps = ios ? [`點 Safari 下方的「分享」${shareIc}`, '往下滑，點「<b>加入主畫面</b>」', '點右上「<b>加入</b>」，之後從主畫面圖示開啟']
      : ['點瀏覽器右上「⋮」選單', '點「<b>加到主畫面</b>」或「安裝應用程式」', '之後從主畫面圖示開啟'];
    modal(`<h2>📲 加到主畫面</h2><p>像 App 一樣<b>全螢幕</b>、可<b>離線</b>玩，存檔也比較不會被清掉。</p><ol class="a2steps">${steps.map(s => `<li>${s}</li>`).join('')}</ol><div class="lbl">這個提示只出現一次。</div>`,
      [{ t: '知道了', cls: 'go', f: after }]);
    return true;
  };

  // ---------- 標題：版本號、⚙ 設定、📝 更新紀錄 ----------
  const title = $('title');
  if (title) {
    const v = document.createElement('button'); v.id = 'verTag'; v.className = 'vertag'; v.textContent = 'v' + VERSION; v.setAttribute('aria-label', `版本 ${VERSION}，看更新紀錄`);
    v.onclick = () => changelog(); title.appendChild(v);
  }
  if ($('btnSet')) $('btnSet').onclick = () => settings();
  if ($('btnLog')) $('btnLog').onclick = () => changelog();
  if ($('btnFb')) $('btnFb').onclick = () => feedback();
  FA.settingsUI = { open: settings, changelog, feedback, refresh: applyBody };
  applyBody();
})(globalThis);
