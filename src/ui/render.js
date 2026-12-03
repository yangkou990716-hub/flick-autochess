// 戰鬥畫面：Canvas 手繪素材＋爽感回饋（頓幀、震動、粒子、分級傷害數字、層次爆炸、連鎖計數、牆面閃光）
// 手繪棋子載入失敗時用 FA.sprites 當備援
(function (g) {
  const FA = g.FA = g.FA || {};
  const SND = (n, k) => n && FA.sound && FA.sound.play(n, k);
  const PIECE_SCALE = 1.5; // 只放大渲染，物理半徑維持 o.r。
  const CREAM = '#FFF1D6', INK = '#343B50', POOL = '#6CABA7', POOL_DEEP = '#2E6469';
  const GOLD = '#E9B64D', CORAL = '#EF795B', MINT = '#72C7B2';
  const TAU = Math.PI * 2, FONT = '-apple-system,"PingFang TC","Noto Sans TC",sans-serif';
  const V = FA.view = { trails: {}, bolts: [], parts: [], texts: [], rings: [], flashes: [], decals: [], walls: [], fx: [], ripples: [], shake: 0, banner: null, cutin: null, edge: null, shrinkT: 0, chainShow: 0, chainN: 0, chainPulse: 0, screenFlash: 0 };
  let cv, ctx, W, H, RW, RH, VW, VH, dpr, S, CX, CY, bgCache = null, lastB = null, pillarCache = {}, battleArt = null;
  let aimPreview = null, fastFrames = 0, lastDraw = 0, labelWarmup = null, lastPaint = 0, idleDt = 0, idleSig = '';
  const dead = {}, hpLag = {}, spawnIn = {}, ghosts = {}, ripT = {}, pHit = {}, emitT = {}, vis = {}; // vis：棋子的視覺變形（壓扁回彈、跳起高度），不影響物理
  const motionPreference = g.matchMedia && g.matchMedia('(prefers-reduced-motion: reduce)');
  const reducedMotion = () => !!(FA.settings?.reduceMotion || motionPreference?.matches);
  const fullFx = () => !V.lowFx && !reducedMotion();
  const playbackRate = () => cv?.id === 'cv' && FA.settings?.speed > 1 ? 2 : 1;
  let shot = null, bestDamage = 0, record = null, koTime = 0, koHold = false;
  const shotEnds = new WeakMap();
  const endShot = FA.battle.endShot;
  FA.battle.endShot = function (b) {
    // endShot 還會帶入下一回合的砲擊、毒傷等事件。記下結算前的事件邊界。
    const visible = shot?.bodies === b.bodies || lastB === b;
    const boundary = visible ? b.events.length : 0;
    const result = endShot.apply(this, arguments);
    if (visible) shotEnds.set(b.bodies, { n: b.shotCount, boundary });
    return result;
  };
  const BGP = 12; // 背景快取外擴（震動時不露邊）
  // 9 種大招的配色／圖示
  const ULT = {
    nova: { col: '#ff8a3d', c2: '#fff3c4', rgb: '255,138,61', icon: '💥' },
    vortex: { col: '#9b6bff', c2: '#e3d6ff', rgb: '155,107,255', icon: '🌀' },
    bulwark: { col: '#ffd54f', c2: '#fff8e1', rgb: '255,213,79', icon: '🛡️' },
    phase: { col: '#4dfcff', c2: '#e0ffff', rgb: '77,252,255', icon: '💨' },
    quake: { col: '#e09a4a', c2: '#ffe0b2', rgb: '224,154,74', icon: '🌋' },
    plague: { col: '#8bd346', c2: '#e6ffc2', rgb: '139,211,70', icon: '☣️' },
    ricochet: { col: '#ff4dd2', c2: '#ffd1f3', rgb: '255,77,210', icon: '🔁' },
    overdrive: { col: '#ff3b3b', c2: '#fff176', rgb: '255,59,59', icon: '⚡' },
    heal: { col: '#fff0a0', c2: '#ffffff', rgb: '235,180,50', icon: '✨' },
    deadeye: { col: '#ff5370', c2: '#ffd6de', rgb: '255,83,112', icon: '🎯' },
    eclipse: { col: '#9575cd', c2: '#e8dcff', rgb: '149,117,205', icon: '🌑' }
  };
  const ULT0 = ULT.nova;

  V.init = c => { cv = c; ctx = c.getContext('2d'); V.resize(); addEventListener('resize', V.resize); };
  const canvasDpr = () => Math.min(V.lowFx ? 1 : 2, devicePixelRatio || 1);
  function resizeCanvas(ratio) {
    dpr = ratio;
    cv.width = RW * dpr; cv.height = RH * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    pillarCache = {};
  }
  V.resize = () => {
    if (RW !== innerWidth || RH !== innerHeight) bgCache = null;
    W = RW = innerWidth; H = RH = innerHeight;
    resizeCanvas(canvasDpr());
    const A = FA.DATA.config.arena;
    // 橫向：世界座標不變，畫面層把場地轉 90°（我方在左、敵方在右）；VW×VH 是轉回直式後的虛擬畫布
    V.rot = RW > RH;
    if (V.rot) { VW = RH; VH = RW; S = Math.min((VW - 16) / (A.w + 10), (VH - Math.max(230, VH * 0.27)) / (A.h + 10)); CX = VW / 2; CY = VH / 2; }
    else { VW = RW; VH = RH; S = Math.min((W - 28) / (A.w + 10), (H - 190) / (A.h + 10)); CX = W / 2; CY = H / 2 + 18; }
    // 給 HUD 排版用：場地在螢幕上的左右邊界（CSS 變數）
    const half = (V.rot ? (A.h / 2 + 5) : (A.w / 2 + 5)) * S, de = document.documentElement.style;
    de.setProperty('--arena-l', Math.max(0, Math.round(RW / 2 - half)) + 'px'); de.setProperty('--arena-r', Math.max(0, Math.round(RW / 2 - half)) + 'px');
  };
  // 世界 → 螢幕（轉向後）、螢幕 → 世界
  V.toScreen = (x, y) => V.rot ? { x: RW - (CY + y * S), y: CX + x * S } : { x: CX + x * S, y: CY + y * S };
  V.scale = () => S;
  const RA = () => (V.rot ? Math.PI / 2 : 0);
  // 在 (x,y) 附近畫「要保持正立」的東西（棋子、文字、血條）：繞該點反轉回來
  const up = (x, y) => { if (V.rot) { ctx.translate(x, y); ctx.rotate(-Math.PI / 2); ctx.translate(-x, -y); } };
  // 反轉框架內要畫另一個世界點 (px,py)（虛擬座標）時，換算成框架內座標
  const upPt = (cx, cy, px, py) => V.rot ? [cx - (py - cy), cy + (px - cx)] : [px, py];
  // ---- 二次操作 ----：飛行中提示文字
  V.tapHint = b => { const mv = b.bodies[b.mover], k = FA.battle.tapAbility(mv); return k === 'boom' ? '👆 點畫面任一處：引爆！' : k === 'split' ? '👆 點想讓幻影衝去的位置！' : ''; };
  V.toWorld = (x, y) => V.rot ? { x: (y - CX) / S, y: (RW - x - CY) / S } : { x: (x - CX) / S, y: (y - CY) / S };
  V.reset = () => {
    shot = record = null; bestDamage = koTime = 0; koHold = false;
    battleArt = aimPreview = labelWarmup = null;
    if (fastFrames >= 120 && V.drawMs < 3) V.lowFx = false;
    lastDraw = fastFrames = lastPaint = idleDt = 0; idleSig = '';
    lastB = null;
    if (ctx) ctx.clearRect(0, 0, RW, RH);
    V.trails = {}; V.bolts = []; V.parts = []; V.texts = []; V.rings = []; V.flashes = []; V.decals = []; V.walls = []; V.fx = []; V.ripples = [];
    V.shake = 0; V.hitstop = 0; V.banner = null; V.cutin = null; V.edge = null; V.shrinkT = 0; V.chainN = 0; V.chainShow = 0; V.chainPulse = 0; V.screenFlash = 0;
    [dead, hpLag, spawnIn, ghosts, ripT, pHit, emitT, vis].forEach(o => { for (const k in o) delete o[k]; });
  };
  // 測試用：己方可彈棋子的螢幕座標
  V._own = () => {
    if (lastB?.phase !== 'aim' || lastB.turn !== 0) return null;
    const o = FA.battle.avail(lastB, 0)[0];
    if (!o) return null;
    const q = V.toScreen(o.x, o.y);
    return [q.x, q.y];
  };
  Object.defineProperty(V, '_lastB', { get: () => lastB });
  V._vis = vis; // 測試用：視覺變形狀態

  // ---- 粒子 ----
  // 粒子上限：一般 420；低階手機減少同時合成的粒子。
  const MAXP = 420, MAXP_LOW = 72, MAXT = 32; // MAXT：同時顯示的飄字上限
  V.lowFx = false; V.drawMs = 0;
  let hitstop = 0;
  Object.defineProperty(V, 'hitstop', {
    get: () => fullFx() ? hitstop : 0,
    set: value => { hitstop = fullFx() ? value : 0; }
  });
  const flash = f => { if (fullFx() && V.flashes.length < 48) V.flashes.push(f); };
  const particleLimit = () => V.lowFx ? MAXP_LOW : MAXP;
  // upv：往螢幕上方飄的速度（橫屏時場地轉 90°，上方是 -x，原本的橫向亂數改當成左右飄）
  const upify = p => { if (p.upv) { if (V.rot) { p.vy = p.vx || 0; p.vx = -p.upv; } else p.vy = -p.upv; } return p; };
  const add = p => { if (V.parts.length < particleLimit()) V.parts.push(upify(p)); };
  const burst = (x, y, col, n, sp, o) => {
    const count = Math.min(V.lowFx ? Math.ceil(n * 0.65) : n, particleLimit() - V.parts.length);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * TAU, s = sp * (0.3 + Math.random());
      V.parts.push(upify(Object.assign({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.5 + Math.random() * 0.4, max: 0.9, col, k: 'dot', sz: 2 + Math.random() * 2.5, drag: 0.9 }, o)));
    }
  };
  const sparks = (x, y, col, n, sp) => burst(x, y, col, n, sp, { k: 'streak', life: 0.25 + Math.random() * 0.2, max: 0.45, drag: 0.86, add: true });
  const smoke = (x, y, r, n) => { for (let i = 0; i < n; i++) { const a = Math.random() * TAU, d = Math.random() * r * 0.5, s = 30 + Math.random() * 60; add({ x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 20, life: 0.7 + Math.random() * 0.6, max: 1.3, col: '#5a5068', k: 'smoke', sz: r * (0.18 + Math.random() * 0.15), drag: 0.95 }); } };
  const vib = ms => { try { if (!(FA.settings && FA.settings.vibrate === false)) navigator.vibrate && navigator.vibrate(ms); } catch (e) { } };
  const ring = (x, y, r, col, life, o) => {
    if (V.rings.length < (V.lowFx ? 36 : 96)) V.rings.push(Object.assign({ x, y, r, life, max: life, col, w: 4 }, o));
  };

  const ripple = (x, y, r, life, a) => { if (V.ripples.length < (V.lowFx ? 12 : 48)) V.ripples.push({ x, y, r, life, max: life, a: a || 0.5 }); };
  const fx = o => { if (V.fx.length < 60) V.fx.push(o); };
  const nearPillar = (b, x, y) => { let k = -1, bd = 1e9; (b.pillars || []).forEach((p, i) => { const d = Math.hypot(p.x - x, p.y - y) - p.r; if (d < bd) { bd = d; k = i; } }); return bd < 30 ? k : -1; };
  const textPush = (x, y, txt, col, size, life, o) => { const up = Array.isArray(y) ? y[1] : 0; if (Array.isArray(y)) y = y[0]; return V.texts.push(Object.assign({ x, y, up, txt, life, max: life, col, size, tier: 1, vy: 32 }, o)); }; // up：往螢幕上方的位移（橫屏時場地轉 90°，不能直接減 y）
  const capTexts = () => { if (V.texts.length > MAXT) V.texts.splice(0, V.texts.length - MAXT); }; // 連鎖爆炸一次冒幾十個數字：留最新的

  // ---- 大招發動特效 ----
  function ultBurst(b, o, type, x, y) {
    const U = ULT[type] || ULT0, col = U.col, c2 = U.c2;
    flash({ x, y, r: 90, life: 0.18, max: 0.18, col: '#ffffff' });
    ring(x, y, 150, col, 0.6, { w: 6 }); ring(x, y, 110, c2, 0.45, { w: 3, nofill: true, dl: 0.12 });
    if (type === 'nova') {
      flash({ x, y, r: 130, life: 0.5, max: 0.5, col: '#ff7a1a', fire: true, grow: true });
      for (let k = 0; k < 3; k++) ring(x, y, 120 + k * 60, k ? '#ffb347' : '#fff3c4', 0.55, { w: 5 - k, nofill: k > 0, dl: k * 0.1 });
      sparks(x, y, '#ffd27a', 26, 520); burst(x, y, '#ff5a1f', 16, 160, { k: 'ember', life: 1, max: 1, drag: 0.96, add: true });
    } else if (type === 'vortex') {
      for (let k = 0; k < 3; k++) ring(x, y, 200 - k * 40, k ? '#c9b3ff' : '#7a4dff', 0.6, { inward: true, w: 4 - k, dl: k * 0.12 });
      for (let k = 0; k < 36; k++) { const a = k / 36 * TAU, d = 120 + Math.random() * 60; add({ x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, vx: -Math.cos(a) * d * 1.6 - Math.sin(a) * 260, vy: -Math.sin(a) * d * 1.6 + Math.cos(a) * 260, life: 0.55, max: 0.55, col: k % 3 ? '#b28cff' : '#fff', k: 'streak', drag: 0.94, add: true }); }
    } else if (type === 'bulwark') {
      b.bodies.forEach(q => { if (q.alive && !q.temp && q.team === o.team) { fx({ k: 'hex', x: q.x, y: q.y, r: q.r * 1.7, life: 0.9, max: 0.9, col }); sparks(q.x, q.y, '#fff8e1', 6, 200); } });
      burst(x, y, '#ffe082', 14, 240, { k: 'shard', add: true });
    } else if (type === 'phase') {
      for (let k = 0; k < 14; k++) { const a = k / 14 * TAU; add({ x: x + Math.cos(a) * 20, y: y + Math.sin(a) * 20, vx: Math.cos(a) * 900, vy: Math.sin(a) * 900, life: 0.22, max: 0.22, col: '#bffcff', k: 'streak', drag: 0.9, add: true }); }
      flash({ x, y, r: 70, life: 0.25, max: 0.25, col: '#4dfcff' });
    } else if (type === 'quake') {
      fx({ k: 'crack', x, y, r: 150, life: 1.4, max: 1.4, seed: Math.random() * 1000, n: 9 });
      smoke(x, y, 120, 10); burst(x, y, '#a1774a', 18, 300, { k: 'shard', drag: 0.9 }); V.shake = Math.max(V.shake, 20); vib(40);
    } else if (type === 'plague') {
      for (let k = 0; k < 12; k++) { const a = Math.random() * TAU, d = Math.random() * 60, s = 40 + Math.random() * 80; add({ x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 1.1, max: 1.1, col: '#6fae2a', k: 'smoke', sz: 30 + Math.random() * 20, drag: 0.95 }); }
      burst(x, y, '#c5ef8a', 16, 180, { k: 'bubble', life: 1, max: 1, drag: 0.93 });
    } else if (type === 'ricochet') {
      for (let k = 0; k < 4; k++) ring(x, y, 70 + k * 35, k % 2 ? '#ffd1f3' : '#ff4dd2', 0.4, { w: 3, nofill: true, dl: k * 0.07 });
      sparks(x, y, '#ff8ae6', 22, 480);
    } else if (type === 'overdrive') {
      for (let k = 0; k < 6; k++) { const a = k / 6 * TAU + Math.random() * 0.5, d = 90 + Math.random() * 60; V.bolts.push({ x1: x, y1: y, x2: x + Math.cos(a) * d, y2: y + Math.sin(a) * d, life: 0.35, seed: Math.random() * 1000 }); }
      sparks(x, y, '#fff176', 18, 420); burst(x, y, '#ff3b3b', 12, 260, { add: true });
    } else if (type === 'deadeye') { // 準星收縮
      for (let k = 0; k < 3; k++) ring(x, y, 140 - k * 35, k ? '#ffd6de' : '#ff5370', 0.5, { inward: true, w: 3, nofill: true, dl: k * 0.08 });
      for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2; add({ x: x + Math.cos(a) * 120, y: y + Math.sin(a) * 120, vx: -Math.cos(a) * 500, vy: -Math.sin(a) * 500, life: 0.24, max: 0.24, col: '#ff5370', k: 'streak', drag: 0.9, add: true }); }
    } else if (type === 'eclipse') { // 暗影擴散
      flash({ x, y, r: 120, life: 0.5, max: 0.5, col: '#2a1a4a', grow: true });
      burst(x, y, '#7e57c2', 18, 200, { k: 'smoke', sz: 18, life: 0.9, max: 0.9, drag: 0.94 });
    } else if (type === 'heal') {
      fx({ k: 'beam', x, y, r: 46, life: 0.9, max: 0.9, rgb: '255,240,170' });
      burst(x, y, '#fff6c2', 18, 160, { k: 'plus', upv: 90, drag: 0.94, life: 1, max: 1 }); burst(x, y, '#ffffff', 10, 220, { k: 'feather', life: 1.2, max: 1.2, drag: 0.95 });
    }
  }
  // 大招移動中：光暈＋拖尾粒子（每幀呼叫，依 dt 噴發）
  function ultAura(o, x, y, r, t, dt) {
    const type = o.ultOn, U = ULT[type] || ULT0, sp = Math.hypot(o.vx, o.vy), mv = sp > 40;
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const glow = r * (2 + Math.sin(t * 12) * 0.16);
    ctx.globalAlpha = 0.75;
    ctx.drawImage(glowSprite(U.rgb), x - glow, y - glow, glow * 2, glow * 2);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = U.col; ctx.lineWidth = 2;
    if (type === 'vortex') { for (let k = 0; k < 3; k++) { const a0 = t * 7 + k * TAU / 3; ctx.globalAlpha = 0.8; ctx.beginPath(); for (let j = 0; j <= 10; j++) { const f = j / 10, a = a0 + f * 2.2, rr = r * (1.9 - f * 0.9); j ? ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr) : ctx.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } ctx.stroke(); } }
    else if (type === 'bulwark') { ctx.globalAlpha = 0.85; ctx.lineWidth = 3; hexPath(x, y, r * 1.55, t * 1.5); ctx.stroke(); ctx.globalAlpha = 0.35; ctx.lineWidth = 1.5; hexPath(x, y, r * 1.85, -t); ctx.stroke(); }
    else if (type === 'overdrive') { ctx.lineJoin = 'round'; const sd = Math.floor(t * 20) * 7.3 + o.i; for (let k = 0; k < 3; k++) { const a = sd * 1.7 + k * 2.1, a2 = a + 0.9; ctx.globalAlpha = 0.9; ctx.strokeStyle = k ? '#fff176' : '#ffffff'; ctx.lineWidth = 1.6; lightning(x + Math.cos(a) * r * 1.1, y + Math.sin(a) * r * 1.1, x + Math.cos(a2) * r * 1.7, y + Math.sin(a2) * r * 1.7, sd + k * 31, 10); ctx.stroke(); } }
    else if (type === 'heal') { ctx.globalAlpha = 0.9; ctx.strokeStyle = '#fff8d0'; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(x, y - r * 1.35, r * 0.6, r * 0.18, 0, 0, TAU); ctx.stroke(); }
    else if (type === 'nova') { ctx.globalAlpha = 0.5 + Math.sin(t * 30) * 0.2; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(x, y, r * (1.3 + Math.sin(t * 18) * 0.08), 0, TAU); ctx.stroke(); }
    else if (type === 'quake') { ctx.globalAlpha = 0.8; ctx.lineWidth = 3; ctx.setLineDash([10, 6]); ctx.lineDashOffset = t * 80; ctx.beginPath(); ctx.arc(x + (Math.random() - 0.5) * 2, y + (Math.random() - 0.5) * 2, r * 1.4, 0, TAU); ctx.stroke(); ctx.setLineDash([]); ctx.lineDashOffset = 0; }
    else if (type === 'plague') { ctx.fillStyle = '#9ccc65'; for (let k = 0; k < 6; k++) { const a = t * 2.5 + k * TAU / 6, d = r * (1.45 + Math.sin(t * 4 + k) * 0.1); ctx.globalAlpha = 0.75; ctx.beginPath(); ctx.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, r * 0.14, 0, TAU); ctx.fill(); } }
    else if (type === 'phase') { ctx.globalAlpha = 0.7; ctx.lineWidth = 1.5; for (let k = 0; k < 2; k++) { ctx.beginPath(); ctx.arc(x, y, r * (1.25 + k * 0.25 + ((t * 3) % 1) * 0.2), 0, TAU); ctx.stroke(); } }
    else if (type === 'deadeye') { ctx.globalAlpha = 0.9; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, r * 1.5, 0, TAU); ctx.stroke(); for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + t * 2; ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * r * 1.2, y + Math.sin(a) * r * 1.2); ctx.lineTo(x + Math.cos(a) * r * 1.85, y + Math.sin(a) * r * 1.85); ctx.stroke(); } }
    else if (type === 'eclipse') { ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 0.45; ctx.fillStyle = '#1a1030'; ctx.beginPath(); ctx.arc(x + r * 0.35 * Math.cos(t * 3), y + r * 0.35 * Math.sin(t * 3), r * 1.35, 0, TAU); ctx.fill(); ctx.globalAlpha = 0.8; ctx.strokeStyle = '#b39ddb'; ctx.beginPath(); ctx.arc(x, y, r * 1.35, 0, TAU); ctx.stroke(); }
    else if (type === 'ricochet') { ctx.globalAlpha = 0.85; ctx.setLineDash([6, 6]); ctx.lineDashOffset = -t * 60; ctx.beginPath(); ctx.arc(x, y, r * 1.45, 0, TAU); ctx.stroke(); ctx.setLineDash([]); ctx.lineDashOffset = 0; }
    ctx.restore();
    if (!mv || !dt || V.lowFx) return;
    // 噴粒子（節流）
    const k = 'u' + o.i; emitT[k] = (emitT[k] || 0) + dt; if (emitT[k] < 0.025) return; emitT[k] = 0;
    const bx = o.x - o.vx / sp * o.r * 0.8, by = o.y - o.vy / sp * o.r * 0.8, j = () => (Math.random() - 0.5) * o.r;
    if (type === 'nova') { add({ x: bx + j(), y: by + j(), vx: j() * 3, vy: j() * 3, life: 0.5, max: 0.5, col: Math.random() < 0.5 ? '#ffb347' : '#ff5a1f', k: 'ember', drag: 0.9, add: true }); }
    else if (type === 'vortex') { const a = Math.random() * TAU, d = o.r * 2.4; add({ x: o.x + Math.cos(a) * d, y: o.y + Math.sin(a) * d, vx: -Math.cos(a) * d * 4 + o.vx * 0.8, vy: -Math.sin(a) * d * 4 + o.vy * 0.8, life: 0.25, max: 0.25, col: '#c9b3ff', k: 'streak', drag: 1, add: true }); }
    else if (type === 'bulwark') { add({ x: bx + j(), y: by + j(), vx: j() * 2, vy: j() * 2, life: 0.6, max: 0.6, col: '#ffe082', k: 'shard', drag: 0.9, add: true }); }
    else if (type === 'phase') { add({ x: o.x + j() * 1.5, y: o.y + j() * 1.5, vx: -o.vx * 0.3, vy: -o.vy * 0.3, life: 0.2, max: 0.2, col: '#bffcff', k: 'streak', drag: 0.9, add: true }); }
    else if (type === 'quake') { add({ x: bx + j(), y: by + j(), vx: j() * 4, vy: j() * 4, life: 0.6, max: 0.6, col: '#a1774a', k: 'shard', drag: 0.88 }); if (Math.random() < 0.15) fx({ k: 'crack', x: o.x, y: o.y, r: 40, life: 1, max: 1, seed: Math.random() * 1000, n: 4 }); }
    else if (type === 'plague') { add({ x: bx + j(), y: by + j(), vx: j(), vy: j() - 10, life: 0.9, max: 0.9, col: '#6fae2a', k: 'smoke', sz: 14 + Math.random() * 10, drag: 0.95 }); if (Math.random() < 0.4) add({ x: bx + j(), y: by + j(), vx: j(), vy: -40, life: 0.7, max: 0.7, col: '#c5ef8a', k: 'bubble', sz: 2 + Math.random() * 3, drag: 0.95 }); }
    else if (type === 'ricochet') { add({ x: bx + j(), y: by + j(), vx: j() * 3, vy: j() * 3, life: 0.35, max: 0.35, col: Math.random() < 0.5 ? '#ff4dd2' : '#fff176', k: 'dot', sz: 3, drag: 0.9, add: true }); }
    else if (type === 'overdrive') { add({ x: bx + j(), y: by + j(), vx: j() * 5, vy: j() * 5, life: 0.3, max: 0.3, col: '#fff176', k: 'streak', drag: 0.85, add: true }); }
    else if (type === 'deadeye') { add({ x: bx + j() * 0.5, y: by + j() * 0.5, vx: -o.vx * 0.2, vy: -o.vy * 0.2, life: 0.25, max: 0.25, col: '#ff8fa6', k: 'streak', drag: 0.9, add: true }); }
    else if (type === 'eclipse') { add({ x: bx + j(), y: by + j(), vx: j(), vy: j(), life: 0.7, max: 0.7, col: '#4a3a6a', k: 'smoke', sz: 12 + Math.random() * 8, drag: 0.95 }); }
    else if (type === 'heal') { add({ x: bx + j(), y: by + j(), vx: j(), upv: 50, life: 0.8, max: 0.8, col: '#fff6c2', k: Math.random() < 0.5 ? 'plus' : 'feather', drag: 0.95, add: true }); }
  }
  function hexPath(x, y, r, rot) { ctx.beginPath(); for (let k = 0; k < 6; k++) { const a = rot + k * Math.PI / 3; k ? ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r) : ctx.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } ctx.closePath(); }

  function drawCutin(c) {
    const U = ULT[c.type] || ULT0, age = c.max - c.life;
    const foe = c.team !== 0, width = Math.min(360, W - 24), height = 106;
    const slide = fullFx() ? Math.pow(1 - Math.min(1, age / 0.13), 3) : 0;
    const x = W / 2 + slide * width * (foe ? 1 : -1);
    const y = V.rot ? RH * 0.27 : RH * 0.32;
    ctx.save();
    ctx.globalAlpha = Math.min(1, c.life / 0.13);
    ctx.translate(x, y);
    const panel = ctx.createLinearGradient(-width / 2, 0, width / 2, 0);
    panel.addColorStop(0, '#101329');
    panel.addColorStop(0.5, `rgba(${U.rgb},0.82)`);
    panel.addColorStop(1, '#101329');
    rrect(-width / 2, -height / 2, width, height, 10);
    ctx.fillStyle = panel; ctx.fill();
    ctx.strokeStyle = U.col; ctx.lineWidth = 2; ctx.stroke();
    const px = -width / 2 + 35;
    ctx.beginPath(); ctx.arc(px, 0, 24, 0, TAU);
    ctx.fillStyle = '#15162c'; ctx.fill(); ctx.stroke();
    if (c.unit) {
      ctx.save(); ctx.clip();
      const portrait = images.get(c.portrait)?.image;
      if (portrait) ctx.drawImage(portrait, px - 30, -30, 60, 60);
      else if (FA.sprites) FA.sprites.draw(ctx, c.unit, px, 0, 19, 0, null, true);
      ctx.restore();
    } else outTextC(U.icon, px, 8, 21, U.c2, 3);
    outTextC(foe ? '敵方大招' : '我方大招', 32, -30, 12, U.c2, 3);
    outTextC(c.name, 32, -5, 23, '#fff', 4);
    if (c.desc) {
      const maxChars = Math.max(9, Math.floor((width - 80) / 12));
      const rows = c.desc.match(new RegExp('.{1,' + maxChars + '}', 'g'));
      rows.forEach((line, i) => outTextC(line, 32, 14 + i * 14, 12, '#fff', 3));
    }
    ctx.restore();
  }

  const traitTier = (b, o, key) => o?.traits.includes(key) ? b.sides[o.team].traits[key]?.n || 0 : 0;

  // 線上座位 1 的事件座標已翻轉，棋子仍保留原座標。
  function bodyAtContact(b, e, flipped) {
    const x = flipped ? -e.x : e.x, y = flipped ? -e.y : e.y;
    let closest = null, error = 24;
    for (const o of b.bodies) {
      if (!o.alive) continue;
      const d = Math.abs(Math.hypot(o.x - x, o.y - y) - o.r);
      if (d < error) { error = d; closest = o; }
    }
    return closest;
  }

  function flippedView() {
    if (cv?.id === 'netcv') return FA.online?.state().mySeat === 1;
    if (cv?.id === 'lgcv') {
      const { pairs, pid, view } = FA.leagueNet.state();
      return pairs.some(pair => pair.i === view && pair.b === pid);
    }
    return false;
  }

  function finishShotFX() {
    if (shot.damage > bestDamage) {
      const first = bestDamage === 0; // 第一發必定是紀錄，不提示，避免每場開頭都跳
      bestDamage = shot.damage;
      if (!first) record = { damage: Math.round(bestDamage), life: 1.25 };
      if (!first) SND('record');
    }
    shot = null;
  }

  function skillStars(x, y, tier) {
    if (tier < 2) return;
    const strong = tier >= 4;
    burst(x, y, '#ffe480', strong && fullFx() ? 14 : 6, strong ? 290 : 160,
      { k: 'star', life: 0.58, max: 0.58, sz: strong ? 10 : 7, drag: 0.91 });
  }

  function showHits(b, x, y) {
    if (!shot || b.hits <= shot.hits) return;
    const first = Math.max(2, shot.hits + 1, b.hits - 5);
    for (let n = first; n <= b.hits; n++) {
      // 連擊文字（x2 x3）已拿掉：每次撞擊改顯示傷害數字（dmgText）
    }
    if (b.hits >= 2) SND('hitChain', b.hits);
    shot.hits = b.hits;
  }

  // ---- 傷害數字分級 ----
  const KCOL = { hit: '#ffffff', blast: '#ffb347', reflect: '#9df', spike: '#f6a', poison: '#a5e05a', burn: '#ff8a3d', zap: '#fff176', magnet: '#9fb4ff' };
  function dmgText(e) {
    const a = e.amt, tier = a >= 80 ? 3 : a >= 45 ? 2 : a >= 18 ? 1 : 0;
    const base = KCOL[e.kind] || '#fff';
    // 同一位置短時間多個數字：依附近還在的數字個數往上疊、左右交錯，不重疊
    const near = V.texts.filter(q => q.dmg && q.life > q.max * 0.35 && Math.abs(q.x - e.x) < 44 && Math.abs(q.y - e.y) < 44).length;
    const ox = near ? (near % 2 ? 1 : -1) * (10 + near * 4) : (Math.random() - .5) * 14, oy = near * (11 + tier * 3);
    V.texts.push({ dmg: 1, x: V.rot ? e.x : e.x + ox, y: V.rot ? e.y + ox : e.y, up: 12 + oy, txt: Math.round(a) + (tier === 3 ? '!' : ''), life: [0.7, 0.85, 1, 1.2][tier], max: [0.7, 0.85, 1, 1.2][tier],
      col: tier === 3 ? '#ff5a3c' : tier === 2 ? (e.kind === 'hit' ? '#ffe066' : base) : base, size: [13, 16, 22, 30][tier], tier, rot: tier >= 2 ? (Math.random() - .5) * 0.3 : 0, vy: [38, 45, 55, 30][tier] });
    return tier;
  }

  // ---- 消化戰鬥事件 ----
  V.consume = b => {
    const launch = b.events.find(e => e.t === 'launch');
    const caster = launch ? b.bodies[launch.i] : b.bodies[b.mover];
    const flipped = launch ? flippedView() : shot?.flipped;
    const end = shotEnds.get(b.bodies);
    const boundary = end?.n === b.shotCount ? end.boundary : b.events.length;
    if (end) shotEnds.delete(b.bodies);
    let impact = null;
    for (let index = 0; index < b.events.length; index++) {
      const e = b.events[index], inShot = index < boundary;
      if (inShot && (e.t === 'bump' || e.t === 'pierce' || e.t === 'dodge' || (e.t === 'dmg' && e.kind === 'hit'))) impact = e;
      if (inShot && e.t === 'dmg' && shot && shot.team !== e.team) shot.damage += e.amt;
      if (e.t === 'dmg') { SND(e.kind === 'hit' ? (e.amt >= 45 ? 'hit' : 'hitS') : e.kind === 'poison' ? 'poison' : e.kind === 'spike' ? null : 'bump');
        const tier = dmgText(e), col = e.team === 0 ? '#7cf' : '#f87';
        burst(e.x, e.y, col, [4, 7, 12, 18][tier], [130, 170, 240, 300][tier]);
        if (e.kind === 'hit') { flash({ x: e.x, y: e.y, r: 14 + tier * 8, life: 0.12, max: 0.12, col: '#ffffff' }); sparks(e.x, e.y, '#fff2b0', 3 + tier * 3, 260 + tier * 60); }
        if (tier >= 2) { V.hitstop = Math.max(V.hitstop, tier === 3 ? 0.09 : 0.06); V.shake = Math.max(V.shake, tier === 3 ? 12 : 8); vib(tier === 3 ? 25 : 15); }
        if (tier === 3) { ring(e.x, e.y, 70, '#ffffff', 0.25, { w: 3 }); V.screenFlash = Math.max(V.screenFlash, 0.12); }
      } else if (e.t === 'boom') { SND('boom');
        const ice = e.n === 0;
        flash({ x: e.x, y: e.y, r: e.r * 0.7, life: 0.1, max: 0.1, col: '#ffffff' });
        flash({ x: e.x, y: e.y, r: e.r, life: 0.38, max: 0.38, col: ice ? '#8fd8ff' : '#ff7a1a', fire: !ice, grow: true });
        ring(e.x, e.y, e.r * 1.25, ice ? '#e1f5fe' : '#fff3c4', 0.4, { w: 3, nofill: true });
        ring(e.x, e.y, e.r, ice ? '#81d4fa' : '#ff8a3d', 0.35);
        sparks(e.x, e.y, ice ? '#e1f5fe' : '#ffd27a', 16, 420); burst(e.x, e.y, ice ? '#bdf' : '#ffb347', 12, 300, { add: true });
        burst(e.x, e.y, ice ? '#fff' : '#ff5a1f', 8, 120, { k: 'ember', life: 0.9, max: 0.9, drag: 0.96, add: true });
        if (!ice) { smoke(e.x, e.y, e.r, 7); V.decals.push({ x: e.x, y: e.y, r: e.r * 0.55, life: 5, max: 5 }); if (V.decals.length > 14) V.decals.shift(); }
        V.shake = Math.max(V.shake, 10 + Math.min(8, (e.n || 0) * 2)); V.screenFlash = Math.max(V.screenFlash, 0.08);
        if (e.n >= 2) { V.chainN = e.n; V.chainShow = 1.4; V.chainPulse = 1; vib(10 + e.n * 4); }
      } else if (e.t === 'pull') { const mv = b.bodies[b.mover], ut = mv && mv.ultOn;
        if (ut === 'vortex') { fx({ k: 'vortex', x: e.x, y: e.y, r: e.r, life: 1, max: 1 }); for (let k = 0; k < 30; k++) { const a = Math.random() * TAU, d = e.r * (0.5 + Math.random() * 0.5); add({ x: e.x + Math.cos(a) * d, y: e.y + Math.sin(a) * d, vx: -Math.cos(a) * d * 2.2 - Math.sin(a) * 200, vy: -Math.sin(a) * d * 2.2 + Math.cos(a) * 200, life: 0.5, max: 0.5, col: '#c9b3ff', k: 'streak', drag: 0.97, add: true }); } V.shake = Math.max(V.shake, 10); }
        else if (ut === 'plague') { ring(e.x, e.y, e.r, '#8bd346', 0.7, { w: 5 }); for (let k = 0; k < 14; k++) { const a = Math.random() * TAU, s = 60 + Math.random() * 160; add({ x: e.x, y: e.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 1.3, max: 1.3, col: '#5e9e22', k: 'smoke', sz: 34 + Math.random() * 20, drag: 0.96 }); } burst(e.x, e.y, '#c5ef8a', 18, 260, { k: 'bubble', life: 1, max: 1, drag: 0.93 }); }
        else { ring(e.x, e.y, e.r, '#6b8cff', 0.45, { inward: true }); ring(e.x, e.y, e.r * 0.7, '#a9b8ff', 0.35, { inward: true, w: 2 }); } }
      else if (['rampPlaced', 'rampBounce', 'ropePlaced', 'ropeCatch', 'relayEnergy', 'confiscate'].includes(e.t)) {
        const label = { rampPlaced: '墊角', rampBounce: '斜面反彈', ropePlaced: '浮繩', ropeCatch: '浮繩截停', relayEnergy: `交棒 +${e.amount} 能量`, confiscate: '扣押' }[e.t];
        const col = e.t.startsWith('ramp') ? '#ffd693' : e.t === 'confiscate' ? '#c2c6db' : '#a4f2ff';
        V.texts.push({ x: e.x, y: e.y, up: 20, txt: label, life: 0.85, max: 0.85, col, size: 14, tier: 1, vy: 28 });
        sparks(e.x, e.y, col, 5, 150);
      }
      else if (e.t === 'launch') {
        SND('launch');
        if (shot) finishShotFX();
        const team = b.bodies[e.i]?.team;
        shot = { n: b.shotCount - (b.phase === 'moving' ? 0 : 1), bodies: b.bodies,
          team: flipped ? 1 - team : team, flipped, hits: 0, damage: 0 };
      }
      else if (e.t === 'freeze') { SND('freeze'); V.texts.push({ x: e.x, y: e.y, up: 24, txt: '❄ 冰凍', life: 0.9, max: 0.9, col: '#8df', size: 14, tier: 1, vy: 30 }); burst(e.x, e.y, '#dff4ff', 14, 200); ring(e.x, e.y, 34, '#bdf', 0.3); }
      else if (e.t === 'poison') { SND('poison'); burst(e.x, e.y, '#9ccc65', 8, 110, { k: 'bubble', life: 0.8, max: 0.8, drag: 0.92 }); }
      else if (e.t === 'bolt') { SND('zap'); V.bolts.push({ x1: e.x1, y1: e.y1, x2: e.x2, y2: e.y2, life: 0.28, seed: Math.random() * 1000 }); sparks(e.x2, e.y2, '#fff59d', 6, 260); }
      else if (e.t === 'heal') { SND('heal'); V.texts.push({ x: e.x, y: e.y, up: 22, txt: '+治療', life: 0.9, max: 0.9, col: '#7f7', size: 14, tier: 1, vy: 35 }); burst(e.x, e.y, '#7f7', 10, 120, { k: 'plus', upv: 60, drag: 0.94 }); }
      else if (e.t === 'revive') { SND('revive'); V.banner = { txt: '復活！', life: 1.1, max: 1.1, col: '#fff3c4' }; burst(e.x, e.y, '#fff3c4', 30, 300, { add: true }); ring(e.x, e.y, 90, '#fff3c4', 0.6); }
      else if (e.t === 'ult') {
        const o = e.i == null ? caster : b.bodies[e.i], type = e.type || 'nova';
        SND('ult_' + (ULT[type] ? type : 'nova'));
        V.cutin = { name: e.name, desc: e.desc, team: e.team, type, x: e.x, y: e.y, life: 1.45, max: 1.45,
          portrait: o && bodyArt({ ...o, id: e.id || o.id }), unit: o && { ...o, id: e.id || o.id, hurt: 0, poison: null, stunned: false } };
        if (fullFx()) V.hitstop = Math.max(V.hitstop, 0.14 * playbackRate());
        ultBurst(b, o || { team: e.team }, type, e.x, e.y);
      }
      else if (e.t === 'ring') { sparks(e.x, e.y, '#7fd3ff', 10, 320); V.texts.push({ x: e.x, y: e.y, up: 22, txt: '加速！攻擊+20%', life: 0.8, max: 0.8, col: '#7fd3ff', size: 13, tier: 1, vy: 35 }); }
      else if (e.t === 'movecost') { const own = e.team === 0, col = own ? '#ff5a5a' : '#5dff9a'; SND(own ? 'moveLose' : 'moveGain');
        V.texts.push({ x: e.x, y: e.y, up: 34, txt: `💀 動數 -${e.n}`, life: 1.7, max: 1.7, col, size: 24, tier: 2, vy: 22, pill: col });
        ring(e.x, e.y, 70, col, 0.5, { w: 5, nofill: true }); V.edge = { col: own ? '255,60,60' : '80,255,150', life: 0.7, max: 0.7 }; V.shake = Math.max(V.shake, 8); }
      else if (e.t === 'respawn') { SND('revive'); const o = b.bodies.find(q => q.alive && q.sx === e.x && q.sy === e.y);
        if (o) { spawnIn[o.i] = 0.7; delete dead[o.i]; hpLag[o.i] = 1; V.trails[o.i] = []; delete ghosts[o.i]; }
        fx({ k: 'beam', x: e.x, y: e.y, r: (o ? o.r : 26) * 1.1, life: 1, max: 1, rgb: e.team === 0 ? '90,210,255' : '255,110,110' });
        ring(e.x, e.y, 60, e.team === 0 ? '#7cf' : '#f87', 0.5, { w: 4, dl: 0.25 }); sparks(e.x, e.y, '#fff', 10, 260); ripple(e.x, e.y, 50, 0.9, 0.7);
        burst(e.x, e.y, e.team === 0 ? '#bdf' : '#fbb', 14, 60, { upv: 120, k: 'ember', life: 0.9, max: 0.9, drag: 0.97, add: true });
        textPush(e.x, [e.y, 40], '復活', e.team === 0 ? '#9fe3ff' : '#ffb0b0', 15, 1, { vy: 26 }); }
      else if (e.t === 'death') {
        SND('death');
        const hard = fullFx();
        burst(e.x, e.y, e.color, hard ? 26 : 12, 380, { k: 'shard' });
        sparks(e.x, e.y, '#fff2ba', hard ? 12 : 4, 480);
        ring(e.x, e.y, 88, '#ffca72', 0.4, { w: 5, nofill: true });
        textPush(e.x, [e.y, 27], 'KO', '#ffd070', 34, 0.76, { tier: 3, vy: 24 });
        if (inShot && hard && shot && shot.team !== e.team) koTime = 0.25;
        V.shake = Math.max(V.shake, 14); vib(30);
      }
      else if (e.t === 'combo') { SND('combo'); V.texts.push({ x: e.x, y: e.y, up: 34, txt: '聯動！' + e.name, life: 1.5, max: 1.5, col: '#ffe066', size: 22, tier: 2, vy: 25 }); ring(e.x, e.y, 120, '#ffe066', 0.5, { w: 5 }); sparks(e.x, e.y, '#ffe066', 20, 420); V.hitstop = 0.12; V.shake = 12; V.screenFlash = 0.15; }
      else if (e.t === 'shieldbreak') { ring(e.x, e.y, 40, '#8ef', 0.3); burst(e.x, e.y, '#bff', 10, 220, { k: 'shard' }); }
      else if (e.t === 'wall') { SND(e.kind === 'ring' ? 'ring' : e.kind === 'spike' ? 'spike' : 'wall');
        if (e.kind === 'ring' || e.kind === 'spike') { const k = nearPillar(b, e.x, e.y); if (k >= 0) pHit[k] = 0.6; if (e.kind === 'spike') { sparks(e.x, e.y, '#ff6a7a', 9, 300); ring(e.x, e.y, 34, '#ff3d5a', 0.3, { w: 3, nofill: true }); } else ripple(e.x, e.y, 40, 0.6, 0.7); }
        else { sparks(e.x, e.y, '#e0dcff', 5, 200); V.walls.push({ x: e.x, y: e.y, life: 0.4, max: 0.4 }); if (V.walls.length > 12) V.walls.shift(); ripple(e.x, e.y, 30, 0.5, 0.5); }
        if (e.kind === 'wall') {
          const actor = bodyAtContact(b, e, flipped);
          const tier = traitTier(b, actor, 'bounce');
          if (tier >= 2) {
            ring(e.x, e.y, tier >= 4 ? 83 : 59, '#73f6df', 0.4, { w: 3, nofill: true });
            if (tier >= 4) ring(e.x, e.y, 63, '#b7fff0', 0.44, { w: 2, nofill: true, dl: 0.08 });
          }
        }
        const mv = b.bodies[b.mover]; if (mv && mv.ultOn === 'ricochet') { sparks(e.x, e.y, '#ff8ae6', 12, 420); ring(e.x, e.y, 50, '#ff4dd2', 0.3, { w: 4, nofill: true }); textPush(e.x, [e.y, 16], '反彈 ×' + (mv.wallHits || 1), '#ff8ae6', 15 + Math.min(10, mv.wallHits || 1), 0.7, { tier: 2 }); } }
      else if (e.t === 'bump') {
        SND('imp', e.s);
        if (e.s > 150) sparks(e.x, e.y, '#fff', Math.min(10, e.s / 70 | 0), 120 + e.s * 0.4);
        if (e.s > 300) {
          const power = Math.min(1, (e.s - 300) / 650);
          ring(e.x, e.y, 56 + 80 * power, '#fff0bd', 0.23 + 0.12 * power, { w: 2 + power * 4, nofill: true });
          V.shake = Math.max(V.shake, 7 + 11 * power);
          if (power > 0.45) vib(18 + power * 12);
        }
      }
      else if (e.t === 'zap') { SND('zap'); ring(e.x, e.y, 40, '#ffe066', 0.3); burst(e.x, e.y, '#ffe066', 10, 220, { add: true }); V.bolts.push({ x1: e.x, y1: e.y - 160, x2: e.x, y2: e.y, life: 0.22, seed: Math.random() * 1000 }); }
      else if (e.t === 'split' || e.t === 'stick' || e.t === 'pierce') { if (e.t === 'pierce') SND('imp', 400); V.texts.push({ x: e.x, y: e.y, up: 22, txt: { split: '分裂！', stick: '黏住！', pierce: '穿透！' }[e.t], life: 0.8, max: 0.8, col: '#cff', size: 14, tier: 1, vy: 35 }); }
      else if (e.t === 'bossSplit') { SND('boss'); V.banner = { txt: '首領分裂了！', life: 1.4, max: 1.4, col: '#ff8fb0' }; V.shake = 16; burst(e.x, e.y, '#c9a', 40, 400); ring(e.x, e.y, 140, '#ff4d6d', 0.5, { w: 6 }); }
      // ---- 第七輪擴充：狙擊／幽影等新能力 ----
      else if (e.t === 'snipe') { SND('zap'); const sy = (e.team === 0 ? 1 : -1) * (b.hh + 30); V.bolts.push({ x1: e.x * 0.3, y1: sy, x2: e.x, y2: e.y, life: 0.22, seed: Math.random() * 1000 }); ring(e.x, e.y, 30, '#ff5370', 0.35, { w: 3, nofill: true, inward: true }); textPush(e.x, [e.y, 26], '🎯 狙擊', '#ff8fa6', 14, 0.8); }
      else if (e.t === 'crit') { textPush(e.x, [e.y, 30], '致命一擊！', '#ff5370', 20, 1, { tier: 2 }); ring(e.x, e.y, 60, '#ff5370', 0.35, { w: 5 }); sparks(e.x, e.y, '#ffd6de', 16, 480); V.hitstop = Math.max(V.hitstop, 0.08); V.shake = Math.max(V.shake, 10); }
      else if (e.t === 'dodge') { textPush(e.x, [e.y, 24], '閃避', '#d1c4e9', 15, 0.8); burst(e.x, e.y, '#9575cd', 8, 140, { k: 'smoke', sz: 10, life: 0.5, max: 0.5, drag: 0.92 }); }
      else if (e.t === 'veil') { ring(e.x, e.y, 34, '#b39ddb', 0.5, { w: 2, nofill: true }); textPush(e.x, [e.y, 24], '隱身', '#d1c4e9', 13, 0.8); }
      else if (e.t === 'decoy') { V.banner = { txt: '替身！', life: 1, max: 1, col: '#d1c4e9' }; burst(e.x, e.y, '#b39ddb', 20, 260, { k: 'feather', life: 1, max: 1, drag: 0.94 }); ring(e.x, e.y, 70, '#b39ddb', 0.5); }
      else if (e.t === 'fear') { if (!e.used) { textPush(e.x, [e.y, 24], '😱 恐懼', '#b388ff', 14, 0.9); burst(e.x, e.y, '#4527a0', 8, 120, { k: 'smoke', sz: 10, life: 0.6, max: 0.6, drag: 0.92 }); } else textPush(e.x, [e.y, 24], '恐懼：力道下降', '#b388ff', 12, 0.9); }
      else if (e.t === 'pin') { textPush(e.x, [e.y, 22], '📌 釘住', '#ffcc80', 14, 0.8); ring(e.x, e.y, 26, '#ffab40', 0.3, { w: 3, nofill: true }); }
      else if (e.t === 'home') { V.bolts.push({ x1: e.x, y1: e.y, x2: e.x2, y2: e.y2, life: 0.18, seed: Math.random() * 1000 }); textPush(e.x, [e.y, 22], '鎖定！', '#ffd6de', 14, 0.7); }
      else if (e.t === 'blink' || e.t === 'swap') { const x1 = e.t === 'blink' ? e.x : e.x1, y1 = e.t === 'blink' ? e.y : e.y1, x2 = e.x2, y2 = e.y2; [[x1, y1], [x2, y2]].forEach(([px, py]) => { burst(px, py, '#7e57c2', 10, 160, { k: 'smoke', sz: 12, life: 0.6, max: 0.6, drag: 0.93 }); ring(px, py, 40, '#b39ddb', 0.35, { w: 3, nofill: true }); }); if (e.t === 'swap') { textPush(x2, y2 - 30, '影換！', '#d1c4e9', 18, 1, { tier: 2 }); V.shake = Math.max(V.shake, 8); } }
      else if (e.t === 'tether') textPush(e.x, [e.y, 22], '⚡ 拴住', '#80deea', 14, 0.8);
      else if (e.t === 'tetherPull') { ring(e.x2, e.y2, 36, '#26c6da', 0.4, { w: 3, inward: true }); sparks(e.x2, e.y2, '#b2ebf2', 10, 300); }
      else if (e.t === 'web') { ring(e.x, e.y, e.r, '#e0e0e0', 0.4, { w: 2, nofill: true }); }
      else if (e.t === 'webhit') { textPush(e.x, [e.y, 22], '🕸 黏網', '#eeeeee', 13, 0.7); }
      else if (e.t === 'expose') { V.texts.push({ x: e.x, y: e.y, up: 22, txt: '破甲！', life: 0.8, max: 0.8, col: '#ffb74d', size: 14, tier: 1, vy: 35 }); sparks(e.x, e.y, '#ffb74d', 8, 300); }
      else if (e.t === 'boost' && b.bodies[b.mover] && b.bodies[b.mover].ultOn === 'overdrive') { SND('zap'); textPush(e.x, [e.y, 24], '超載衝刺！', '#ff6a5a', 17, 0.9, { tier: 2 }); for (let k = 0; k < 4; k++) { const a = Math.random() * TAU; V.bolts.push({ x1: e.x, y1: e.y, x2: e.x + Math.cos(a) * 80, y2: e.y + Math.sin(a) * 80, life: 0.3, seed: Math.random() * 1000 }); } ring(e.x, e.y, 80, '#ff3b3b', 0.35, { w: 4 }); V.shake = Math.max(V.shake, 8); }
      else if (e.t === 'boost') { V.texts.push({ x: e.x, y: e.y, up: 22, txt: '加速！', life: 0.8, max: 0.8, col: '#cff', size: 14, tier: 1, vy: 35 }); sparks(e.x, e.y, '#cff', 8, 300); }
      // ---- 羈絆抽獎 ----
      else if (e.t === 'lotto') {
        const LR = FA.DATA.lotteryRules, big = e.prize === 'shot' || e.prize === 'gold', none = e.prize === 'none';
        const txt = '🎰 ' + (e.prize === 'dmg' ? `傷害+${Math.round(e.val * 100)}%` : (e.prize === 'stack' ? '小獎！' : '') + LR.name[e.prize]);
        V.texts.push({ x: e.x, y: e.y, up: 30, txt, life: none ? 0.7 : 1.4, max: none ? 0.7 : 1.4, col: none ? '#9a97b0' : big ? '#ffd54f' : '#b2ff59', size: none ? 11 : big ? 19 : 14, tier: big ? 2 : 1, vy: 28 });
        if (big) { SND('combo'); ring(e.x, e.y, 70, '#ffd54f', 0.45, { w: 4 }); sparks(e.x, e.y, '#ffd54f', 16, 360); if (e.prize === 'shot') V.banner = { txt: '🎰 大獎！多 1 動', life: 1.2, max: 1.2, col: '#ffd54f' }; }
        else if (!none) sparks(e.x, e.y, '#b2ff59', 6, 220);
      }
      // ---- 次元撲滿 ----
      else if (e.t === 'piggold') { SND('coin'); V.texts.push({ x: e.x, y: e.y, up: 26, txt: `+${e.n}💰`, life: 1.1, max: 1.1, col: '#ffd54f', size: 16, tier: 1, vy: 40 }); burst(e.x, e.y, '#ffd54f', 10, 220, { k: 'ember', life: 0.8, max: 0.8, add: true }); }
      else if (e.t === 'pighop') { V.texts.push({ x: e.x, y: e.y, up: 24, txt: '蹦！', life: 0.6, max: 0.6, col: '#f8a5c2', size: 12, tier: 1, vy: 30 }); ring(e.x, e.y, 30, '#f8a5c2', 0.25, { w: 2, nofill: true }); }
      else if (e.t === 'pigflee') { burst(e.x, e.y, '#ffe0ec', 6, 160); }
      // ---- 神技 ----
      else if (e.t === 'sweet') { SND('full'); V.texts.push({ x: e.x, y: e.y, up: 42, txt: '🎯 甜蜜點！', life: 1, max: 1, col: '#69f0ae', size: 22, tier: 2, vy: 30 }); ring(e.x, e.y, 60, '#69f0ae', 0.35, { w: 4 }); sparks(e.x, e.y, '#b9f6ca', 12, 360); }
      else if (e.t === 'skill') { const bad = e.bad, sm = e.small; V.texts.push({ x: e.x, y: e.y, up: 34, txt: e.txt, life: sm ? 0.8 : 1.2, max: sm ? 0.8 : 1.2, col: bad ? '#9a97b0' : '#ffd740', size: sm ? 13 : 20, tier: sm ? 1 : 2, vy: 30 }); if (!sm && !bad && !V.lowFx) { ring(e.x, e.y, 46, '#ffd740', 0.32, { w: 4 }); sparks(e.x, e.y, '#fff3b0', 10, 300); } // 角色能力觸發：金色光環＋火花
        if (!sm) { skillStars(e.x, e.y, traitTier(b, caster, 'finesse')); SND('combo'); ring(e.x, e.y, 64, '#ffd740', 0.4, { w: 4 }); sparks(e.x, e.y, '#fff59d', 14, 380); V.shake = Math.max(V.shake, 7); } }
      else if (e.t === 'tap') { skillStars(e.x, e.y, traitTier(b, caster, 'finesse')); vib(20); ring(e.x, e.y, 46, '#ffffff', 0.3, { w: 3, nofill: true }); if (e.kind === 'split') { sparks(e.x, e.y, '#c5cae9', 16, 420); V.bolts.push({ x1: e.x, y1: e.y, x2: e.x2, y2: e.y2, life: 0.18, seed: Math.random() * 1000 }); } }
      else if (e.t === 'carom') { SND('hit'); V.texts.push({ x: e.x, y: e.y, up: 26, txt: '連撞！', life: 0.9, max: 0.9, col: '#fff', size: 16, tier: 2, vy: 30 }); ring(e.x, e.y, 40, '#ffffff', 0.25, { w: 3 }); }
      else if (e.t === 'over') SND(e.winner === 0 ? 'win' : 'lose');
      else if (e.t === 'fullpower') { SND('full'); V.texts.push({ x: e.x, y: e.y, up: 42, txt: '全力！', life: 1, max: 1, col: '#ff5', size: 24, tier: 2, vy: 30 }); ring(e.x, e.y, 70, '#ffe066', 0.35, { w: 5 }); sparks(e.x, e.y, '#ffe066', 14, 380); V.shake = Math.max(V.shake, 6); }
      else if (e.t === 'shrink') { V.banner = { txt: '⚠ 場地縮小！', life: 1.2, max: 1.2, col: '#ff8a8a' }; V.shrinkT = 1.4; V.shake = Math.max(V.shake, 6); }
      else if (e.t === 'round') V.banner = { txt: e.extra ? '加時！' : `第 ${e.n} 輪${e.start ? (e.team === 0 ? '・我方先手' : '・敵方先手') : ''}`, life: e.start ? 1.4 : 1.0, max: e.start ? 1.4 : 1.0 };
      else if (e.t === 'skip') V.banner = { txt: (e.team === 0 ? '我方' : '敵方') + '全員暈眩，跳過', life: 1.2, max: 1.2 };
    }
    if (shot && impact) showHits(b, impact.x, impact.y);
    if (shot && b.shotCount > shot.n) finishShotFX();
    if (b.events.length) b.events = [];
    capTexts();
  };

  // 原地移除過期項目（不每幀配置新陣列）
  const keep = a => { let n = 0; for (let i = 0; i < a.length; i++) if (a[i].life > 0) a[n++] = a[i]; a.length = n; return a; };
  V.update = dt => {
    for (const p of V.parts) { p.x += p.vx * dt; p.y += p.vy * dt; const d = Math.pow(p.drag, dt * 60); p.vx *= d; p.vy *= d; if (p.k === 'ember') { if (V.rot) p.vx -= 40 * dt; else p.vy -= 40 * dt; } p.life -= dt; } // 火星往螢幕上方飄（橫屏時上方是 -x）
    keep(V.parts);
    if (V.parts.length > particleLimit()) V.parts.length = particleLimit();
    // 新飄字（非傷害數字）若跟還在畫面上的飄字疊在一起，往上錯開一行（用螢幕方向比較：橫屏時「上」是 -x）
    const tV = t => (V.rot ? t.x : t.y) - (t.up || 0), tH = t => V.rot ? t.y : t.x;
    for (let i = 0; i < V.texts.length; i++) { const t = V.texts[i]; if (t.dmg || t.sep) continue; t.sep = 1;
      const lh = (t.size || 14) * 1.15 / Math.max(0.3, S);
      for (let n = 0; n < 4; n++) { const q = V.texts.find(o => o !== t && !o.dmg && o.sep && Math.abs(tH(o) - tH(t)) < 60 / Math.max(0.3, S) && Math.abs(tV(o) - tV(t)) < lh); if (!q) break; t.up = (t.up || 0) + (tV(t) - (tV(q) - lh)); } }
    for (const t of V.texts) { t.up = (t.up || 0) + t.vy * dt; t.life -= dt; } keep(V.texts);
    const dec = a => { for (const r of a) r.life -= dt; return keep(a); };
    for (const r of V.rings) if (r.dl > 0) { r.dl -= dt; r.life += dt; }
    V.rings = dec(V.rings); V.bolts = dec(V.bolts); V.flashes = dec(V.flashes); V.decals = dec(V.decals); V.walls = dec(V.walls); V.fx = dec(V.fx); V.ripples = dec(V.ripples);
    for (const k in spawnIn) if ((spawnIn[k] -= dt) <= 0) delete spawnIn[k];
    for (const k in pHit) if ((pHit[k] -= dt) <= 0) delete pHit[k];
    const elapsed = dt / playbackRate();
    if (V.cutin && (V.cutin.life -= elapsed) <= 0) V.cutin = null;
    if (record && (record.life -= elapsed) <= 0) record = null;
    if (fullFx() && koTime > 0) {
      // 播放迴圈既有的 hitstop 閘門交替略過畫格，模擬固定步長保持原樣。
      koHold = !koHold;
      V.hitstop = koHold ? Number.EPSILON : 0;
      koTime -= elapsed;
    } else { koTime = 0; koHold = false; }
    if (V.edge && (V.edge.life -= dt) <= 0) V.edge = null;
    V.shrinkT = Math.max(0, V.shrinkT - dt);
    V.shake *= Math.pow(0.02, dt); V.chainShow -= dt; V.chainPulse = Math.max(0, V.chainPulse - dt * 4); V.screenFlash = Math.max(0, V.screenFlash - dt);
    if (!fullFx()) { V.screenFlash = 0; V.flashes.length = 0; V.hitstop = 0; }
    if (reducedMotion()) V.shake = 0;
    if (V.banner) { V.banner.life -= dt; if (V.banner.life <= 0) V.banner = null; }
  };

  // 預測反彈線（舊版，保留相容）
  V.path = (b, o, ang, pw) => {
    let px = o.x, py = o.y, dx = Math.cos(ang), dy = Math.sin(ang), left = 250 + 700 * pw;
    const pts = [[px, py]], R = b.R - o.r;
    for (let k = 0; k <= o.bounces && left > 0; k++) {
      const bb = px * dx + py * dy, cc = px * px + py * py - R * R, tw = -bb + Math.sqrt(Math.max(0, bb * bb - cc));
      let tb = 1e9;
      b.bodies.forEach(q => {
        if (!q.alive || q === o) return;
        const fx = px - q.x, fy = py - q.y, rr = o.r + q.r, B = fx * dx + fy * dy, Cq = fx * fx + fy * fy - rr * rr, disc = B * B - Cq;
        if (disc >= 0) { const t = -B - Math.sqrt(disc); if (t > 0.5 && t < tb) tb = t; }
      });
      const t = Math.min(tw, tb, left);
      px += dx * t; py += dy * t; left -= t; pts.push([px, py]);
      if (tb <= tw || left <= 0) break;
      const nx = px / Math.hypot(px, py), ny = py / Math.hypot(px, py), dn = dx * nx + dy * ny;
      dx -= 2 * dn * nx; dy -= 2 * dn * ny;
    }
    return pts;
  };

  const ART = 'assets/art/';
  // 戰鬥資料的首領共用 id: 'boss'，以 data/enemies.js 的名稱區分。
  const BOSS_ART = new Map([
    ['圓環魔王', 'ring-lord'], ['毒沼領主', 'swamp-lord'],
    ['磁極女王', 'magnet-queen'], ['冰霜巨獸', 'frost-beast'],
    ['分裂巨像', 'split-colossus'], ['雷霆君王', 'thunder-king']
  ]);
  const BOSS_ICON = 'icons/skull.png';
  const PIG_ART = 'units/s/piggy.webp';
  const PILLAR_ART = { ring: 'arena/pillar-swim-ring-top.webp', spike: 'arena/pillar-spikes-top.webp' }; // 俯視版
  const arenaArt = boss => 'arena/' + (boss ? 'arena-boss-dusk-top' : 'arena-riviera-top') + '.webp'; // 正上方俯視版：戰場轉 90° 也不會歪
  const images = new Map();

  function bodyArt(o) {
    if (o.practiceTarget) return null;
    if (o.id === 'piggy') return PIG_ART;
    if (o.id === 'boss') {
      const name = BOSS_ART.get(o.name.replace(/分身$/, ''));
      return name && 'bosses/' + name + '.webp';
    }
    return Object.prototype.hasOwnProperty.call(FA.DATA.units, o.id) ? 'units/s/' + o.id + '.webp' : null;
  }

  // 由 Blob 解碼成 ImageBitmap，避免 Canvas 首次繪製時再同步解碼大型 PNG。
  // Safari 的解碼備援與 4 秒逾時仍允許慢網路用程式繪圖先開打。
  function loadArt(path) {
    let entry = images.get(path);
    if (entry) return entry;
    entry = { ready: false, image: null, lit: null, flash: null };
    images.set(path, entry);
    let tries = 0;
    const timeout = setTimeout(() => { entry.ready = true; }, 4000);
    const ok = img => {
      clearTimeout(timeout);
      if (path.startsWith('units/') || path.startsWith('bosses/') || path.startsWith('arena/pillar-')) entry.lit = lightSprite(img);
      entry.image = img;
      entry.ready = true;
    };
    const loadImage = url => {
      const img = new Image();
      img.onload = () => { if (img.decode) img.decode().then(() => ok(img), () => ok(img)); else ok(img); };
      img.onerror = () => { if (++tries <= 2) setTimeout(start, 800 * tries); else { clearTimeout(timeout); entry.ready = true; } };
      if (path === PIG_ART) img.fetchPriority = 'high';
      img.src = url;
    };
    const start = () => {
      const url = ART + path + (tries ? '?r=' + tries : '');
      if (typeof g.createImageBitmap !== 'function') return loadImage(url);
      fetch(url, path === PIG_ART ? { priority: 'high' } : undefined).then(response => {
        if (!response.ok) throw new Error('Battle art unavailable');
        return response.blob();
      }).then(blob => g.createImageBitmap(blob)).then(ok, () => loadImage(url));
    };
    start();
    return entry;
  }

  // 撲滿通常是單人第一戰，進到備戰前就先下載並解碼。
  loadArt(PIG_ART);

  function lightSprite(img) {
    const c = document.createElement('canvas'), scale = Math.min(1, 256 / Math.max(img.width, img.height));
    c.width = Math.max(1, Math.round(img.width * scale));
    c.height = Math.max(1, Math.round(img.height * scale));
    const x = c.getContext('2d'), light = x.createLinearGradient(0, 0, c.width, c.height);
    light.addColorStop(0, CREAM + '5C');
    light.addColorStop(0.48, CREAM + '00');
    light.addColorStop(1, INK + '46');
    x.drawImage(img, 0, 0, c.width, c.height);
    x.globalCompositeOperation = 'source-atop';
    x.fillStyle = light;
    x.fillRect(0, 0, c.width, c.height);
    return c;
  }

  function preloadBattleArt(b) {
    const boss = b.bodies.some(o => o.boss);
    const paths = [arenaArt(boss), ...b.bodies.map(bodyArt)];
    if (boss) paths.push(BOSS_ICON);
    for (const p of b.pillars || []) paths.push(PILLAR_ART[p.kind]);
    // 先啟動所有請求，再檢查有沒有仍在載入的圖片。
    // 撲滿若還在載入，先畫原有粉紅豬備援，避免阻擋首次瞄準。
    return [...new Set(paths.filter(path => path && path !== PIG_ART))].map(loadArt);
  }

  let practiceArt;
  function practiceSprite() {
    if (practiceArt) return practiceArt;
    const c = document.createElement('canvas'), x = c.getContext('2d');
    c.width = c.height = 120;
    x.translate(60, 60);
    const disk = (radius, fill, stroke, width) => {
      x.beginPath();
      x.arc(0, 0, radius, 0, TAU);
      x.fillStyle = fill;
      x.fill();
      x.strokeStyle = stroke;
      x.lineWidth = width;
      x.stroke();
    };
    const wood = x.createLinearGradient(-40, -40, 40, 40);
    wood.addColorStop(0, '#F1CA8E');
    wood.addColorStop(1, '#B1734E');
    disk(47, '#916347', INK, 3);
    disk(41, wood, '#6D4B39', 2);
    [16, 26, 34].forEach(r => {
      x.beginPath();
      x.ellipse(1, 1, r, r * 0.91, -0.3, 0.65, 6.18);
      x.strokeStyle = '#88573D99';
      x.lineWidth = 2;
      x.stroke();
    });
    x.beginPath();
    x.moveTo(-40, 14); x.lineTo(-21, 10); x.lineTo(-15, 17);
    x.moveTo(28, -29); x.lineTo(17, -15); x.lineTo(19, -6);
    x.strokeStyle = '#6D4B39';
    x.stroke();
    x.beginPath();
    x.arc(0, 0, 38, 3.55, 4.9);
    x.strokeStyle = CREAM + 'AB';
    x.stroke();
    return practiceArt = c;
  }

  function drawPiece(o, x, y, r, t, deadK) {
    const path = bodyArt(o), entry = path && loadArt(path);
    const art = o.practiceTarget ? practiceSprite() : entry?.lit || entry?.image;
    if (!art) {
      if (FA.sprites) FA.sprites.draw(ctx, o, x, y, r, t, deadK, !fullFx());
      else plainBody(o, x, y, r);
      return;
    }
    const width = r * (o.id === 'boss' ? 2.3 : 2.5);
    const hurt = Math.max(0, o.hurt || 0);
    ctx.save();
    ctx.translate(x, y);
    if (deadK != null) {
      ctx.globalAlpha *= 1 - deadK;
      const scale = 1 + deadK * 0.5;
      ctx.scale(scale, scale);
      ctx.rotate(deadK * 0.6 * (o.i % 2 ? 1 : -1));
      ctx.translate(0, -deadK * r * 0.6);
    } else {
      if (o.stunned) ctx.translate(Math.sin(t * 40 + o.i) * r * 0.03, 0);
      if (hurt > 0) {
        const squash = 0.18 * Math.sin(hurt * 14) * hurt;
        ctx.scale(1 + squash, 1 - squash);
      }
    }
    ctx.drawImage(art, -width / 2, -width / 2, width, width);
    if (deadK == null && o.poison) {
      ctx.fillStyle = `rgba(110,200,40,${0.22 + Math.sin(t * 4) * 0.06})`;
      ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill();
    }
    if (deadK == null && o.stunned) {
      ctx.fillStyle = '#b3e5fc66'; ctx.strokeStyle = '#e1f5fe'; ctx.lineWidth = Math.max(1.5, r * 0.07);
      ctx.beginPath(); ctx.arc(0, 0, r * 1.08, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = '#ffffffaa'; ctx.lineWidth = Math.max(1, r * 0.04);
      ctx.beginPath(); ctx.moveTo(-r * 0.6, -r * 0.6); ctx.lineTo(-r * 0.2, -r * 0.1);
      ctx.lineTo(-r * 0.45, r * 0.3); ctx.moveTo(r * 0.5, -r * 0.7); ctx.lineTo(r * 0.3, -r * 0.3); ctx.stroke();
    }
    if (entry && deadK == null && hurt > 0.4 && fullFx()) {
      if (!entry.flash) {
        const c = document.createElement('canvas');
        c.width = c.height = 160;
        const mask = c.getContext('2d');
        mask.drawImage(entry.image, 0, 0, c.width, c.height);
        mask.globalCompositeOperation = 'source-in';
        mask.fillStyle = '#fff';
        mask.fillRect(0, 0, c.width, c.height);
        entry.flash = c;
      }
      ctx.globalAlpha *= Math.min(1, (hurt - 0.4) * 1.3);
      ctx.drawImage(entry.flash, -width / 2, -width / 2, width, width);
    }
    ctx.restore();
  }

  function rotateField(target) {
    if (!V.rot) return;
    target.translate(RW / 2, RH / 2);
    target.rotate(Math.PI / 2);
    target.translate(-VW / 2, -VH / 2);
  }

  // 將場地預先畫成螢幕方向的快取，避免每幀重做大圖旋轉。
  function buildBg(b, boss) {
    const P = BGP, c = document.createElement('canvas');
    c.width = RW + P * 2; c.height = RH + P * 2;
    const x = c.getContext('2d'); x.translate(P, P);
    rotateField(x);
    const hw = b.hw * S, hh = b.hh * S, hw0 = b.hw0 * S, hh0 = b.hh0 * S, L = CX - hw, T = CY - hh, L0 = CX - hw0, T0 = CY - hh0, rad = 18;
    const rr = (xx, yy, w, h, r) => { x.beginPath(); x.moveTo(xx + r, yy); x.arcTo(xx + w, yy, xx + w, yy + h, r); x.arcTo(xx + w, yy + h, xx, yy + h, r); x.arcTo(xx, yy + h, xx, yy, r); x.arcTo(xx, yy, xx + w, yy, r); x.closePath(); };
    x.fillStyle = boss ? '#403749' : CREAM;
    x.fillRect(-P, -P, VW + P * 2, VH + P * 2);
    const art = images.get(arenaArt(boss))?.image;
    // 素材的池面約佔 x=8%–92%、y=18%–87%，其餘是池畔。
    const aw = hw0 * 2 / 0.84, ah = hh0 * 2 / 0.69;
    if (art) {
      x.globalAlpha = boss ? 0.32 : 0.28;
      x.drawImage(art, CX - aw / 2, T0 - ah * 0.18, aw, ah);
      x.globalAlpha = 1;
    }
    x.save();
    rr(L0, T0, hw0 * 2, hh0 * 2, rad);
    x.clip();
    x.fillStyle = boss ? POOL_DEEP : POOL;
    x.fillRect(L0, T0, hw0 * 2, hh0 * 2);
    if (art) {
      // 壓低羅盤與水紋，保留首領場的暮色和一般場的淺水感。
      x.globalAlpha = boss ? 0.48 : 0.4;
      x.drawImage(art, CX - aw / 2, T0 - ah * 0.18, aw, ah);
    }
    x.restore();
    const buoy = boss ? [CORAL + 'B3', CREAM + '99'] : [GOLD + 'AB', CREAM + 'AB'];
    // 中線：浮標水道繩
    x.strokeStyle = INK + '4D'; x.lineWidth = 1.5; x.beginPath(); x.moveTo(L0, CY + 1); x.lineTo(L0 + hw0 * 2, CY + 1); x.stroke();
    const nb = Math.max(10, Math.round(hw0 * 2 / 13)), bs = hw0 * 2 / nb;
    for (let k = 0; k < nb; k++) { const px = L0 + (k + 0.5) * bs, c0 = buoy[(k >> 1) & 1];
      x.fillStyle = INK + '30'; x.beginPath(); x.ellipse(px + 1, CY + 2, bs * 0.34, 2.8, 0, 0, TAU); x.fill();
      x.fillStyle = c0; x.beginPath(); x.ellipse(px, CY, bs * 0.34, 2.8, 0, 0, TAU); x.fill();
      x.fillStyle = CREAM + '72'; x.beginPath(); x.ellipse(px - bs * 0.08, CY - 1, bs * 0.14, 0.8, 0, 0, TAU); x.fill(); }
    // 縮小後的危險區：紅色斜紋
    if (b.hw < b.hw0) {
      x.save(); rr(L - 1, T - 1, hw * 2 + 2, hh * 2 + 2, rad); x.rect(L0, T0, hw0 * 2, hh0 * 2); x.clip('evenodd');
      x.fillStyle = 'rgba(40,0,10,0.55)'; x.fillRect(L0, T0, hw0 * 2, hh0 * 2);
      x.strokeStyle = 'rgba(255,60,80,0.35)'; x.lineWidth = 5; x.beginPath();
      for (let k = -hh0 * 2; k < hw0 * 2 + hh0 * 2; k += 16) { x.moveTo(L0 + k, T0); x.lineTo(L0 + k - hh0 * 2, T0 + hh0 * 2); } x.stroke(); x.restore();
    }
    // 擂台邊（目前範圍）
    rr(L - 1, T - 1, hw * 2 + 2, hh * 2 + 2, rad); x.lineWidth = 6; x.strokeStyle = INK + '72'; x.stroke();
    x.lineWidth = 2; x.strokeStyle = boss ? '#ffc1bf' : CREAM; x.stroke();
    if (b.rules.includes('spikes')) { // 牆面尖刺
      x.fillStyle = '#f6a';
      const tooth = (px, py, dx, dy) => { x.beginPath(); x.moveTo(px - dy * 6, py + dx * 6); x.lineTo(px + dx * 10, py + dy * 10); x.lineTo(px + dy * 6, py - dx * 6); x.fill(); };
      for (let k = 0; k <= 14; k++) { const px = L + 8 + k * (hw * 2 - 16) / 14; tooth(px, T, 0, 1); tooth(px, T + hh * 2, 0, -1); }
      for (let k = 0; k <= 20; k++) { const py = T + 8 + k * (hh * 2 - 16) / 20; tooth(L, py, 1, 0); tooth(L + hw * 2, py, -1, 0); }
    }
    return c;
  }
  function drawRipples(b) {
    if (!V.ripples.length) return;
    const L = CX - b.hw * S, T = CY - b.hh * S, w = b.hw * S * 2, h = b.hh * S * 2;
    ctx.save();
    rrect(L, T, w, h, 18); ctx.clip(); ctx.lineWidth = 1.5; ctx.strokeStyle = '#dff8ff';
    for (const r of V.ripples) {
      const k = 1 - r.life / r.max, e = 1 - Math.pow(1 - k, 2), rad = Math.max(1, (0.25 + 0.75 * e) * r.r * S), px = CX + r.x * S, py = CY + r.y * S;
      ctx.globalAlpha = r.a * (1 - k); ctx.beginPath(); ctx.ellipse(px, py, rad, rad * 0.86, 0, 0, TAU); ctx.stroke();
      if (!V.lowFx && k < 0.7) { ctx.globalAlpha *= 0.6; ctx.beginPath(); ctx.ellipse(px, py, rad * 0.62, rad * 0.53, 0, 0, TAU); ctx.stroke(); }
    }
    ctx.restore();
  }
  // 場地縮小：邊界警示
  function drawShrinkWarn(b, t) {
    const shr = b.hw < b.hw0 - 0.5, st = V.shrinkT / 1.4; if (!shr && st <= 0) return;
    const L = CX - b.hw * S, T = CY - b.hh * S, w = b.hw * S * 2, h = b.hh * S * 2, pul = 0.5 + 0.5 * Math.sin(t * 6);
    ctx.save(); ctx.strokeStyle = `rgba(255,60,80,${Math.min(1, 0.3 + 0.3 * pul + st * 0.7)})`; ctx.lineWidth = 2.5 + st * 6; rrect(L - 2, T - 2, w + 4, h + 4, 19); ctx.stroke();
    if (st > 0) { // 向內箭頭
      const o = (1 - st) * 14 + Math.sin(t * 14) * 3; ctx.fillStyle = `rgba(255,90,100,${Math.min(1, st * 1.6)})`;
      const arw = (px, py, dx, dy) => { ctx.beginPath(); ctx.moveTo(px + dx * 10, py + dy * 10); ctx.lineTo(px - dy * 9, py + dx * 9); ctx.lineTo(px + dy * 9, py - dx * 9); ctx.closePath(); ctx.fill(); };
      [-0.3, 0.3].forEach(f => { arw(CX + f * w, T - 16 + o, 0, 1); arw(CX + f * w, T + h + 16 - o, 0, -1); });
      [-0.3, 0, 0.3].forEach(f => { arw(L - 16 + o, CY + f * h, 1, 0); arw(L + w + 16 - o, CY + f * h, -1, 0); });
    }
    ctx.restore();
  }

  // 障礙柱（快取圖）
  function pillarSprite(kind, r) {
    const key = kind + '|' + Math.round(r * 4), art = images.get(PILLAR_ART[kind])?.lit;
    const cached = pillarCache[key];
    if (cached && cached.art === art) return cached;
    const sz = Math.ceil(r * 3.2), c = document.createElement('canvas'); c.width = c.height = Math.ceil(sz * dpr); const x = c.getContext('2d'); x.scale(dpr, dpr); x.translate(sz / 2, sz / 2);
    if (art) {
      // 裁掉透明邊，讓手繪柱身維持比例並以碰撞點為中心。
      // 俯視圓形：泳圈外圈＝碰撞圓；尖刺座的尖刺略超出碰撞圓
      const d = r * (kind === 'ring' ? 2.25 : 2.6);
      x.drawImage(art, -d / 2, -d / 2, d, d);
      return pillarCache[key] = { c, sz, art };
    }
    if (kind === 'ring') { // 泳圈：紅白相間、中空透出水面
      const ri = r * 0.5;
      for (let s = 0; s < 8; s++) { x.fillStyle = s % 2 ? '#fbfbff' : '#ff4f63'; x.beginPath(); x.arc(0, 0, r, s / 8 * TAU, (s + 1) / 8 * TAU); x.arc(0, 0, ri, (s + 1) / 8 * TAU, s / 8 * TAU, true); x.closePath(); x.fill(); }
      const sh = x.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.2, 0, 0, r * 1.05); sh.addColorStop(0, 'rgba(255,255,255,0.35)'); sh.addColorStop(0.55, 'rgba(255,255,255,0)'); sh.addColorStop(1, 'rgba(0,0,30,0.35)');
      x.fillStyle = sh; x.beginPath(); x.arc(0, 0, r, 0, TAU); x.arc(0, 0, ri, 0, TAU, true); x.fill();
      x.strokeStyle = '#0005'; x.lineWidth = 1.5; x.beginPath(); x.arc(0, 0, r, 0, TAU); x.stroke(); x.beginPath(); x.arc(0, 0, ri, 0, TAU); x.stroke();
      x.strokeStyle = 'rgba(255,255,255,0.85)'; x.lineCap = 'round'; x.lineWidth = Math.max(1.5, r * 0.11); x.beginPath(); x.arc(0, 0, r * 0.76, Math.PI * 1.1, Math.PI * 1.45); x.stroke();
      x.fillStyle = 'rgba(130,220,255,0.25)'; x.beginPath(); x.arc(0, 0, ri, 0, TAU); x.fill();
    } else { // 尖刺柱：金屬刺球
      for (let s = 0; s < 12; s++) { const a = s / 12 * TAU, p = [[Math.cos(a - 0.22) * r * 0.85, Math.sin(a - 0.22) * r * 0.85], [Math.cos(a) * r * 1.42, Math.sin(a) * r * 1.42], [Math.cos(a + 0.22) * r * 0.85, Math.sin(a + 0.22) * r * 0.85]];
        x.fillStyle = '#5a5f74'; x.beginPath(); x.moveTo(p[0][0], p[0][1]); x.lineTo(p[1][0], p[1][1]); x.lineTo(p[2][0], p[2][1]); x.fill();
        x.fillStyle = '#b9bdcc'; x.beginPath(); x.moveTo(p[0][0], p[0][1]); x.lineTo(p[1][0], p[1][1]); x.lineTo(Math.cos(a) * r * 0.85, Math.sin(a) * r * 0.85); x.fill(); }
      const g = x.createRadialGradient(-r * 0.3, -r * 0.35, 1, 0, 0, r); g.addColorStop(0, '#e4e7f0'); g.addColorStop(0.5, '#8a8fa3'); g.addColorStop(1, '#3c4052'); x.fillStyle = g; x.beginPath(); x.arc(0, 0, r, 0, TAU); x.fill();
      x.strokeStyle = '#2a2d3a'; x.lineWidth = 1.5; x.stroke();
      x.strokeStyle = '#ff4d6d'; x.lineWidth = Math.max(1.5, r * 0.1); x.beginPath(); x.arc(0, 0, r * 0.55, 0, TAU); x.stroke();
      x.fillStyle = '#ffffffcc'; x.beginPath(); x.ellipse(-r * 0.35, -r * 0.4, r * 0.22, r * 0.12, -0.6, 0, TAU); x.fill();
    }
    return pillarCache[key] = { c, sz, art };
  }
  function drawPillars(b, t, dt) {
    (b.pillars || []).forEach((p, k) => {
      const x = CX + p.x * S, y = CY + p.y * S, r = p.r * S, h = (pHit[k] || 0) / 0.6, sp = pillarSprite(p.kind, r);
      ctx.save(); up(x, y);
      contactShadow(x, y + r * 0.64, r, 0.68);
      ctx.restore();
      if (p.kind === 'ring') {
        const bob = Math.sin(t * 2.2 + k * 1.7) * r * 0.08, rot = Math.sin(t * 1.3 + k) * 0.2, sq = h > 0 ? Math.sin(h * Math.PI * 5) * 0.22 * h : 0;
        if (dt) { const rk = 'p' + k; ripT[rk] = (ripT[rk] == null ? k * 0.5 : ripT[rk]) - dt; if (ripT[rk] <= 0) { ripT[rk] = 1.5; ripple(p.x, p.y, p.r * 1.9, 1.6, 0.35); } }
        ctx.save(); up(x, y); ctx.translate(x, y + bob - h * r * 0.25); ctx.rotate(rot); ctx.scale(1 + sq, 1 - sq); ctx.drawImage(sp.c, -sp.sz / 2, -sp.sz / 2, sp.sz, sp.sz); ctx.restore();
        if (h > 0) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; const g = ctx.createRadialGradient(x, y, r * 0.5, x, y, r * 1.8); g.addColorStop(0, `rgba(127,211,255,${0.55 * h})`); g.addColorStop(1, 'rgba(127,211,255,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r * 1.8, 0, TAU); ctx.fill(); ctx.restore(); }
      } else {
        const jx = h > 0 ? Math.sin(t * 90) * r * 0.08 * h : 0;
        ctx.save(); up(x, y); ctx.drawImage(sp.c, x + jx - sp.sz / 2, y - sp.sz / 2, sp.sz, sp.sz); ctx.restore();
        if (h > 0) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; const g = ctx.createRadialGradient(x, y, 0, x, y, r * 1.6); g.addColorStop(0, `rgba(255,40,60,${0.9 * h})`); g.addColorStop(1, 'rgba(255,40,60,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r * 1.6, 0, TAU); ctx.fill(); ctx.restore();
          ctx.strokeStyle = `rgba(255,70,90,${h})`; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x, y, r * (1.45 + (1 - h) * 0.4), 0, TAU); ctx.stroke(); }
      }
    });
  }

  // ---- 大招／復活等地面與上層特效 ----
  function drawFx(t, layer) {
    for (const f of V.fx) {
      const k = 1 - f.life / f.max, px = CX + f.x * S, py = CY + f.y * S, R = f.r * S;
      if (layer === 0 && f.k === 'crack') { // 地裂
        let s = f.seed; const rn = () => (s = (s * 9301 + 49297) % 233280) / 233280, grow = Math.min(1, (f.max - f.life) / 0.15), a = Math.min(1, f.life / f.max * 2.5);
        ctx.lineJoin = 'round'; ctx.lineCap = 'round';
        for (let i = 0; i < f.n; i++) { let a0 = i / f.n * TAU + rn() * 0.5, cx = px, cy = py; const pts = [[cx, cy]], len = R * (0.6 + rn() * 0.4) * grow;
          for (let j = 1; j <= 4; j++) { a0 += (rn() - 0.5) * 0.8; cx = px + Math.cos(a0) * len * j / 4; cy = py + Math.sin(a0) * len * j / 4; pts.push([cx, cy]); }
          ctx.globalAlpha = a * 0.8; ctx.strokeStyle = '#1c0f05'; ctx.lineWidth = 4; ctx.beginPath(); pts.forEach((q, j) => j ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])); ctx.stroke();
          ctx.globalAlpha = a * (0.4 + 0.4 * Math.sin(t * 10 + i)); ctx.strokeStyle = '#ffb35a'; ctx.lineWidth = 1.3; ctx.stroke(); }
        ctx.globalAlpha = 1; ctx.lineCap = 'butt';
      }
      if (layer !== 1) continue;
      if (f.k === 'hex') { ctx.save(); ctx.globalAlpha = 1 - k; ctx.strokeStyle = f.col; ctx.lineWidth = 4 * (1 - k) + 1; hexPath(px, py, R * (0.75 + 0.35 * (1 - Math.pow(1 - k, 3))), k * 1.5); ctx.stroke(); ctx.globalAlpha *= 0.25; ctx.fillStyle = f.col; ctx.fill(); ctx.restore(); }
      else if (f.k === 'vortex') { // 黑洞
        const rr = R * (1 - k * 0.55), a = Math.min(1, f.life / f.max * 2);
        const g = ctx.createRadialGradient(px, py, 0, px, py, rr); g.addColorStop(0, `rgba(20,0,40,${0.7 * a})`); g.addColorStop(0.5, `rgba(60,20,120,${0.35 * a})`); g.addColorStop(1, 'rgba(60,20,120,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(px, py, rr, 0, TAU); ctx.fill();
        ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = '#b28cff'; ctx.lineWidth = 3;
        for (let i = 0; i < 4; i++) { const a0 = -t * 9 + i * TAU / 4; ctx.globalAlpha = a * 0.8; ctx.beginPath(); for (let j = 0; j <= 14; j++) { const q = j / 14, an = a0 + q * 3, d = rr * (1 - q * 0.9); j ? ctx.lineTo(px + Math.cos(an) * d, py + Math.sin(an) * d) : ctx.moveTo(px + Math.cos(an) * d, py + Math.sin(an) * d); } ctx.stroke(); }
        ctx.restore();
      } else if (f.k === 'beam') { // 光柱
        const a = k < 0.15 ? k / 0.15 : (1 - k) / 0.85, bw = R * 2 * (1 - k * 0.4);
        ctx.save(); ctx.globalCompositeOperation = 'lighter';
        const g = ctx.createLinearGradient(0, -BGP, 0, py); g.addColorStop(0, `rgba(${f.rgb},0)`); g.addColorStop(1, `rgba(${f.rgb},${0.45 * a})`); ctx.fillStyle = g; ctx.fillRect(px - bw * 0.8, -BGP, bw * 1.6, py + BGP);
        const g2 = ctx.createLinearGradient(0, -BGP, 0, py); g2.addColorStop(0, 'rgba(255,255,255,0)'); g2.addColorStop(1, `rgba(255,255,255,${0.75 * a})`); ctx.fillStyle = g2; ctx.fillRect(px - bw * 0.18, -BGP, bw * 0.36, py + BGP);
        const g3 = ctx.createRadialGradient(px, py, 0, px, py, bw * 1.2); g3.addColorStop(0, `rgba(${f.rgb},${0.7 * a})`); g3.addColorStop(1, `rgba(${f.rgb},0)`); ctx.fillStyle = g3; ctx.beginPath(); ctx.ellipse(px, py, bw * 1.2, bw * 0.7, 0, 0, TAU); ctx.fill();
        ctx.restore();
      }
    }
  }

  // ---- 地板物件 ----
  function drawBattleLine(z, b, preview) {
    const x = CX + z.x * S, y = CY + z.y * S, dx = z.ux * z.len * S / 2, dy = z.uy * z.len * S / 2;
    const ramp = z.kind === 'ramp', col = ramp ? '#ffd183' : z.team === 0 ? '#95ebff' : '#ffa6aa';
    ctx.save();
    ctx.beginPath(); ctx.rect(CX - b.hw * S, CY - b.hh * S, 2 * b.hw * S, 2 * b.hh * S); ctx.clip();
    ctx.globalAlpha = preview ? 0.55 : 1;
    ctx.beginPath(); ctx.moveTo(x - dx, y - dy); ctx.lineTo(x + dx, y + dy);
    ctx.lineWidth = ramp ? 10 : 5; ctx.lineCap = 'round'; ctx.strokeStyle = '#11253e'; ctx.stroke();
    if (preview || !ramp) ctx.setLineDash([5, 4]);
    ctx.strokeStyle = col; ctx.lineWidth = ramp ? 6 : 3; ctx.stroke();
    ctx.fillStyle = col;
    for (const sign of [-1, 1]) { ctx.beginPath(); ctx.arc(x + sign * dx, y + sign * dy, ramp ? 3 : 4, 0, TAU); ctx.fill(); }
    ctx.restore();
  }

  function drawZones(b, t) {
    (b.zones || []).forEach((z, zi) => {
      if (z.kind === 'ramp' || z.kind === 'rope') { if (z.left > 0) drawBattleLine(z, b, false); return; }
      const zx = CX + z.x * S, zy = CY + z.y * S, zr = (z.r || 10) * S;
      if (z.kind === 'mine') {
        const col = z.team === 0 ? '#4fd2ff' : '#ff5a5a', rr = 8;
        ctx.fillStyle = '#2b2b33'; for (let k = 0; k < 6; k++) { const a = k / 6 * TAU; ctx.beginPath(); ctx.moveTo(zx + Math.cos(a - .35) * rr, zy + Math.sin(a - .35) * rr); ctx.lineTo(zx + Math.cos(a) * rr * 1.55, zy + Math.sin(a) * rr * 1.55); ctx.lineTo(zx + Math.cos(a + .35) * rr, zy + Math.sin(a + .35) * rr); ctx.fill(); }
        ctx.beginPath(); ctx.arc(zx, zy, rr, 0, TAU); ctx.fillStyle = '#3d3d48'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = col; ctx.stroke();
        const on = Math.sin(t * 8 + zi) > 0; ctx.fillStyle = on ? col : '#222'; ctx.beginPath(); ctx.arc(zx, zy, 3, 0, TAU); ctx.fill();
        if (on) { ctx.globalAlpha = 0.35; ctx.beginPath(); ctx.arc(zx, zy, 7, 0, TAU); ctx.fill(); ctx.globalAlpha = 1; }
        return;
      }
      if (z.kind === 'web') { // 蛛網：放射線＋同心多邊形
        ctx.save(); ctx.globalAlpha = 0.55 + 0.1 * Math.sin(t * 3 + zi); ctx.strokeStyle = z.team === 0 ? '#e3f2fd' : '#ffcdd2'; ctx.lineWidth = 1.2;
        for (let k = 0; k < 8; k++) { const a = k / 8 * TAU + zi; ctx.beginPath(); ctx.moveTo(zx, zy); ctx.lineTo(zx + Math.cos(a) * zr, zy + Math.sin(a) * zr); ctx.stroke(); }
        for (let q = 1; q <= 3; q++) { ctx.beginPath(); for (let k = 0; k <= 8; k++) { const a = k / 8 * TAU + zi, rr = zr * q / 3; k ? ctx.lineTo(zx + Math.cos(a) * rr, zy + Math.sin(a) * rr) : ctx.moveTo(zx + Math.cos(a) * rr, zy + Math.sin(a) * rr); } ctx.stroke(); }
        ctx.restore(); return;
      }
      if (z.kind === 'pool') {
        const gr = ctx.createRadialGradient(zx, zy, 0, zx, zy, zr); gr.addColorStop(0, '#7cb342aa'); gr.addColorStop(0.75, '#558b2f77'); gr.addColorStop(1, '#33691e22');
        ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(zx, zy, zr, 0, TAU); ctx.fill(); ctx.strokeStyle = '#9ccc6588'; ctx.lineWidth = 2; ctx.stroke();
        for (let k = 0; k < 4; k++) { const ph = (t * 0.6 + k * 0.25 + zi * 0.1) % 1, a = k * 1.9 + zi; ctx.globalAlpha = 1 - ph; ctx.strokeStyle = '#c5e1a5'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(zx + Math.cos(a) * zr * 0.5, zy + Math.sin(a) * zr * 0.5, 2 + ph * 4, 0, TAU); ctx.stroke(); }
        ctx.globalAlpha = 1; return;
      }
      // 火焰地板
      const mine = z.team === 0, fl = 0.85 + Math.sin(t * 13 + zi) * 0.08 + Math.sin(t * 7.3) * 0.05;
      const gr = ctx.createRadialGradient(zx, zy, 0, zx, zy, zr * fl); gr.addColorStop(0, mine ? '#ffd27a88' : '#ff8a7a88'); gr.addColorStop(0.5, mine ? '#ff8a3d55' : '#ff3d3d55'); gr.addColorStop(1, '#ff3d0000');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(zx, zy, zr, 0, TAU); ctx.fill();
      ctx.strokeStyle = mine ? '#ff8a3d66' : '#ff3d3d66'; ctx.lineWidth = 1.5; ctx.setLineDash([4, 5]); ctx.stroke(); ctx.setLineDash([]);
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (let k = 0; k < 5; k++) { const a = k / 5 * TAU + zi, d = zr * 0.45, fx = zx + Math.cos(a) * d, fy = zy + Math.sin(a) * d, h = 8 + Math.sin(t * 10 + k * 2) * 3;
        ctx.fillStyle = '#ff7a1a99'; ctx.beginPath(); ctx.moveTo(fx - 4, fy); ctx.quadraticCurveTo(fx - 3, fy - h * 0.6, fx, fy - h); ctx.quadraticCurveTo(fx + 3, fy - h * 0.6, fx + 4, fy); ctx.fill(); }
      ctx.restore();
    });
  }

  function lightning(x1, y1, x2, y2, seed, jit) {
    let s = seed; const r = () => (s = (s * 9301 + 49297) % 233280) / 233280 - 0.5;
    ctx.beginPath(); ctx.moveTo(x1, y1); const n = 7; for (let k = 1; k < n; k++) { const f = k / n; ctx.lineTo(x1 + (x2 - x1) * f + r() * jit, y1 + (y2 - y1) * f + r() * jit); } ctx.lineTo(x2, y2);
  }

  // ---- 2.5D 視覺變形 ----：由速度變化推回碰撞法線（Δv 方向），彈簧回彈；起步沿速度拉長並小跳；停下微彈
  let shadowC = null;
  function shadowSprite() {
    if (shadowC) return shadowC; const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, INK + 'D9');
    gr.addColorStop(0.45, INK + '99');
    gr.addColorStop(1, INK + '00');
    x.fillStyle = gr;
    x.fillRect(0, 0, 64, 64);
    return shadowC = c;
  }
  // 以螢幕方向往右下短移，橫屏轉場時光源也從左上照。
  function contactShadow(x, y, r, alpha, stretch = 1) {
    const w = r * 1.15 * stretch, h = r * 0.46;
    ctx.globalAlpha = alpha;
    ctx.drawImage(shadowSprite(), x + r * 0.14 - w, y - h, w * 2, h * 2);
    ctx.globalAlpha = 1;
  }
  function deform(o, dt) {
    const vx = o.vx || 0, vy = o.vy || 0, sp = Math.hypot(vx, vy);
    let v = vis[o.i]; if (!v) v = vis[o.i] = { pvx: vx, pvy: vy, q: 0, qv: 0, ang: 0, z: 0, zv: 0, mv: false };
    if (!dt) return v;
    const dvx = vx - v.pvx, dvy = vy - v.pvy, dv = Math.hypot(dvx, dvy), ps = Math.hypot(v.pvx, v.pvy);
    if (dv > 140) {
      if (ps < 40 && sp > 150) { v.ang = Math.atan2(vy, vx); v.q = -0.34; v.qv = 0; v.zv = Math.min(160, 40 + sp * 0.12); } // 起步：拉長＋小跳
      else { v.ang = Math.atan2(dvy, dvx); v.q = Math.min(0.44, Math.max(v.q, 0.1 + dv / 1300)); v.qv = 0; } // 撞擊：沿法線壓扁
    }
    if (sp > 60) v.mv = true; else if (sp < 8 && v.mv) { v.mv = false; if (Math.abs(v.q) < 0.06) { v.ang = Math.atan2(v.pvy, v.pvx) || 0; v.q = 0.14; v.qv = 0; } } // 停下微彈
    const h = Math.min(dt, 1 / 30), w = 17, zeta = 0.15; // 軟彈：頻率低、阻尼小，壓扁後會晃 2～3 下（像豹豹碰碰的果凍感）
    v.qv += (-w * w * v.q - 2 * zeta * w * v.qv) * h; v.q += v.qv * h; if (Math.abs(v.q) < 0.002 && Math.abs(v.qv) < 0.05) v.q = v.qv = 0;
    if (v.z > 0 || v.zv > 0) { v.zv -= 1100 * h; v.z += v.zv * h; if (v.z <= 0) { v.z = 0; if (v.zv < -120) { v.zv = -v.zv * 0.28; v.q = Math.max(v.q, 0.14); v.ang = Math.PI / 2; } else v.zv = 0; } }
    v.pvx = vx; v.pvy = vy; return v;
  }

  // 簡易棋子（sprites.js 未載入時）
  function plainBody(o, x, y, r) {
    ctx.fillStyle = o.color; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = o.team === 0 ? '#5cf' : '#f55'; ctx.stroke();
    ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(x - r * .3, y - 2, r * .1, 0, TAU); ctx.arc(x + r * .3, y - 2, r * .1, 0, TAU); ctx.fill();
  }

  // 棋子名字標籤（描邊文字）快取成小圖：每幀十幾次 strokeText＋fillText 在低階手機很貴
  const labelCache = new Map();
  const textDpr = Math.min(2, devicePixelRatio || 1);
  let measureCtx, textBuilds = 0;
  const widthCache = new Map(); // 血量數字反覆出現：量過的寬度直接用
  function textWidth(font, text) {
    const k = font + '|' + text; let w = widthCache.get(k);
    if (w !== undefined) return w;
    if (!measureCtx) measureCtx = document.createElement('canvas').getContext('2d');
    measureCtx.font = font;
    w = measureCtx.measureText(text).width;
    if (widthCache.size >= 600) widthCache.delete(widthCache.keys().next().value);
    widthCache.set(k, w);
    return w;
  }
  function bodyLabel(o) {
    const name = o.name + (o.star > 1 ? '★'.repeat(o.star) : '');
    return labelSprite(name, o.star >= 3 ? '#ffe066' : o.star === 2 ? '#e3f2fd' : '#fff');
  }
  const statCache = new Map(), statIc = {};
  ['heart', 'swords'].forEach(n => { const im = new Image(); im.onload = () => { statIc[n] = im; statCache.clear(); }; im.src = 'assets/art/icons/' + n + '.png'; });
  // 數值標籤大小：跟棋子一樣放大 1.5 倍，但小螢幕（短邊 < 390）跟著縮，避免標籤比場地還擠（最小 0.75 倍）
  const labScale = () => PIECE_SCALE * Math.max(0.75, Math.min(1, Math.min(RW, RH) / 390));
  function statSprite(hp, atk) {
    if (atk === '—') atk = '隨撞速';
    const k = hp + '|' + atk; let L = statCache.get(k);
    if (!L) {
      if (statCache.size >= 300) statCache.delete(statCache.keys().next().value);
      // 有手繪圖示就畫圖示（♥／劍），沒載好先用文字
      const hi = statIc.heart, si = statIc.swords, I = 11, f = `900 10px ${FONT}`, t1 = (hi ? '' : '♥') + hp, t2 = (si ? '' : '⚔') + atk;
      const noAtk = !atk, w1 = textWidth(f, t1) + (hi ? I + 1 : 0), w2 = noAtk ? 0 : textWidth(f, t2) + (si ? I + 1 : 0), gap = noAtk ? 0 : 5, w = Math.ceil(w1 + w2 + gap + 8), h = 16;
      const c = document.createElement('canvas'); c.width = Math.ceil(w * textDpr); c.height = Math.ceil(h * textDpr);
      const q = c.getContext('2d'); q.scale(textDpr, textDpr); q.font = f; q.textAlign = 'left'; q.textBaseline = 'alphabetic'; q.lineJoin = 'round'; q.strokeStyle = '#000d'; q.lineWidth = 3;
      let x0 = 4; if (hi) { q.drawImage(hi, x0, 2, I, I); x0 += I + 1; } q.strokeText(t1.replace('♥', '♥'), x0, 12); q.fillStyle = '#ffb0b0'; q.fillText(t1, x0, 12);
      x0 = 4 + w1 + gap; if (!noAtk) { if (si) { q.drawImage(si, x0, 2, I, I); x0 += I + 1; } q.strokeText(t2, x0, 12); q.fillStyle = '#ffe08a'; q.fillText(t2, x0, 12); } // 不會攻擊的（撲滿）只顯示生命
      statCache.set(k, L = { c, w, h });
    }
    return L;
  }
  function labelSprite(txt, col) {
    const k = txt + '|' + col; let L = labelCache.get(k);
    if (!L) {
      if (labelCache.size >= 200) labelCache.delete(labelCache.keys().next().value);
      const w = Math.ceil(textWidth(`700 10px ${FONT}`, txt) + 8), h = 16, c = document.createElement('canvas'); c.width = Math.ceil(w * textDpr); c.height = Math.ceil(h * textDpr);
      const x = c.getContext('2d'); x.scale(textDpr, textDpr); x.font = `700 10px ${FONT}`; x.textAlign = 'center'; x.textBaseline = 'alphabetic'; x.lineJoin = 'round'; x.strokeStyle = '#000c'; x.lineWidth = 3;
      x.strokeText(txt, w / 2, 12); x.fillStyle = col; x.fillText(txt, w / 2, 12);
      labelCache.set(k, L = { c, w, h });
    }
    return L;
  }
  function rrect(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  // 棋子身上的小標（👆、♪3、☠2…）：內容少、每幀都畫，快取成小圖（emoji 文字描邊在低階手機特別貴）
  const otCache = new Map();
  function outTextC(txt, x, y, size, col, lw) {
    if (!txt) return;
    const k = txt + '|' + size + '|' + col + '|' + lw; let L = otCache.get(k);
    if (!L) {
      // 同幀多個事件可能都要新字圖，逐幀建立讓文字量測和描邊不集中。
      if (textBuilds >= 1) return;
      textBuilds++;
      if (otCache.size >= 120) otCache.delete(otCache.keys().next().value);
      const f = `900 ${size}px ${FONT}`;
      const pad = Math.ceil((lw || 3) + 2), w = Math.ceil(textWidth(f, txt) + pad * 2), h = Math.ceil(size * 1.5 + pad * 2), c = document.createElement('canvas');
      c.width = Math.ceil(w * textDpr); c.height = Math.ceil(h * textDpr); const q = c.getContext('2d'); q.scale(textDpr, textDpr);
      q.font = f; q.textAlign = 'center'; q.textBaseline = 'alphabetic'; q.lineJoin = 'round'; q.strokeStyle = '#000'; q.lineWidth = lw || Math.max(3, size / 5);
      const by = pad + size * 1.1; q.strokeText(txt, w / 2, by); q.fillStyle = col; q.fillText(txt, w / 2, by);
      otCache.set(k, L = { c, w, h, by });
    }
    ctx.drawImage(L.c, x - L.w / 2, y - L.by, L.w, L.h);
  }
  // 能量滿的光暈：預先畫好的放射漸層小圖（每幀 12 個放射漸層填色 → 12 次貼圖）
  const glowCache = {};
  function glowSprite(rgb) {
    let c = glowCache[rgb]; if (c) return c;
    c = glowCache[rgb] = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 64 * 0.41, 64, 64, 64);
    g.addColorStop(0, `rgba(${rgb},0.6)`); g.addColorStop(1, `rgba(${rgb},0)`); x.fillStyle = g; x.fillRect(0, 0, 128, 128); return c;
  }
  let decalC = null; // 焦痕：預先畫好的放射漸層（每幀每個焦痕建一個漸層 → 貼圖＋透明度）
  function decalSprite() {
    if (decalC) return decalC;
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const x = c.getContext('2d'), gr = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(10,5,5,0.45)'); gr.addColorStop(1, 'rgba(10,5,5,0)'); x.fillStyle = gr; x.beginPath(); x.arc(64, 64, 64, 0, TAU); x.fill();
    return decalC = c;
  }
  const flashCache = new Map();
  function flashSprite(f) {
    const key = f.fire ? 'fire' : f.col;
    if (flashCache.has(key)) return flashCache.get(key);
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const x = c.getContext('2d'), gr = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    if (f.fire) {
      gr.addColorStop(0, '#fff0c8');
      gr.addColorStop(0.35, '#ffaa3ce6');
      gr.addColorStop(0.7, '#e63c1499');
      gr.addColorStop(1, '#78140000');
    } else { gr.addColorStop(0, f.col); gr.addColorStop(1, f.col + '00'); }
    x.fillStyle = gr; x.fillRect(0, 0, 128, 128);
    flashCache.set(key, c);
    return c;
  }

  function drawTraits(b, o, x, y, r, speed, t, quiet) {
    for (const key of o.traits) {
      const tier = b.sides[o.team].traits[key]?.n || 0;
      if (tier < 2 || key === 'heavy' || key === 'bounce' || key === 'finesse') continue;
      const strong = tier >= 4;
      if (key === 'shade') {
        const trail = V.trails[o.i];
        if (speed < 120 || trail.length < 4) continue;
        const portrait = images.get(bodyArt(o))?.image;
        const reach = strong ? (quiet ? 6 : 9) : 3;
        for (let k = 3; k < trail.length && k <= reach; k += 3) {
          const [px, py] = trail[trail.length - 1 - k];
          const [gx, gy] = upPt(x, y, CX + px * S, CY + py * S);
          ctx.globalAlpha = (strong ? 0.48 : 0.3) - k * 0.028;
          if (portrait) ctx.drawImage(portrait, gx - r, gy - r, r * 2, r * 2);
          else drawPiece(o, gx, gy, r, t);
        }
        ctx.globalAlpha = 1;
        continue;
      }
      if (key === 'swift' && speed < 90) continue;
      const sprite = FA.sprites.traitFx(key);
      const size = r * (strong ? 4.05 : 3.5);
      ctx.globalAlpha = strong ? 0.93 : 0.65;
      if (key === 'swift' || (!quiet && key === 'mech')) {
        ctx.save(); ctx.translate(x, y);
        ctx.rotate(key === 'swift' ? Math.atan2(o.vy, o.vx) + RA() : t * (strong ? 1.75 : 1));
        ctx.drawImage(sprite, -size / 2, -size / 2, size, size);
        ctx.restore();
      } else ctx.drawImage(sprite, x - size / 2, y - size / 2, size, size);
      ctx.globalAlpha = 1;
    }
  }

  function outText(txt, x, y, size, col, lw) { ctx.font = `900 ${size}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#000'; ctx.lineWidth = lw || Math.max(3, size / 5); ctx.strokeText(txt, x, y); ctx.fillStyle = col; ctx.fillText(txt, x, y); }

  V.draw = (b, ui, dt) => {
    // reset() 隨戰場切換呼叫；連線翻面每幀都會給一份新的 b。
    if (!battleArt) {
      battleArt = preloadBattleArt(b);
      labelWarmup = [];
      const seen = new Set();
      for (const o of b.bodies) {
        const key = o.name + '|' + o.star;
        if (!o.boss && !o.temp && !seen.has(key)) {
          seen.add(key);
          labelWarmup.push(o);
        }
      }
    }
    const t0 = performance.now(), gap = lastDraw ? t0 - lastDraw : 0;
    lastDraw = t0;
    const ratio = canvasDpr();
    if (dpr !== ratio) resizeCanvas(ratio);
    if (labelWarmup.length) {
      // 冷啟動時分散字型量測與棋子名牌的 Canvas 建立。
      do { bodyLabel(labelWarmup.pop()); } while (labelWarmup.length && performance.now() - t0 < 3);
      if (performance.now() - t0 > 12) V.lowFx = true;
      return;
    }
    if (battleArt.some(entry => !entry.ready)) return;
    const bossArena = b.bodies.some(o => o.boss), bgArt = images.get(arenaArt(bossArena))?.image;
    const bgKey = bossArena + '|' + b.hw0 + 'x' + b.hh0 + '|' + b.hw + 'x' + b.hh + '|' + b.rules.join();
    if (!bgCache || bgCache.key !== bgKey || bgCache.art !== bgArt) {
      bgCache = { key: bgKey, art: bgArt, c: buildBg(b, bossArena), painted: false };
      return;
    }
    if (!bgCache.painted) {
      // 第一張背景先單獨送到 Canvas，讓合成器完成初次光柵化。
      ctx.drawImage(bgCache.c, -BGP, -BGP);
      bgCache.painted = true;
      if (performance.now() - t0 > 12) V.lowFx = true;
      return;
    }
    // 省電：瞄準階段畫面靜止（沒有粒子、飄字、移動、變形、受擊、拖曳）時只畫 30fps；
    // 只有呼吸類循環動畫會變慢一半，畫面內容不變。跳過的 dt 累積到下一張再一起推進。
    if (dt) idleDt += dt;
    const sig = (ui.selIdx ?? '') + '|' + (ui.msg || '') + '|' + b.turn + '|' + b.shotCount + '|' + V.lowFx;
    if (sig === idleSig && t0 - lastPaint < 28 && isIdle(b, ui)) return;
    idleSig = sig; lastPaint = t0;
    dt = dt ? idleDt : 0; idleDt = 0;
    textBuilds = 0;
    drawFrame(b, ui, dt, bossArena);
    const ms = performance.now() - t0;
    V.drawMs += (ms - V.drawMs) * (ms > V.drawMs ? 0.15 : 0.03);
    // JS 計時不含 Canvas 合成。飛行中遇到慢幀也降特效，回升則等換場。
    fastFrames = gap > 0 && gap < 24 && ms < 6 ? fastFrames + 1 : 0;
    if (V.drawMs > 12 || (gap > 42 && dt > 0 && b.phase === 'moving')) V.lowFx = true;
  };
  function isIdle(b, ui) {
    if (b.phase !== 'aim' || ui.aim || V.parts.length || V.texts.length || V.rings.length || V.flashes.length || V.bolts.length || V.fx.length || V.walls.length) return false;
    if (V.cutin || V.banner || V.edge || record || V.chainShow > 0 || V.shake > 0.5 || V.screenFlash > 0 || koTime > 0 || shot) return false;
    for (const k in spawnIn) return false;
    for (const k in pHit) return false;
    // 瞄準階段不跑物理：殘留速度、拖尾只會畫成固定的樣子，不算在動
    for (const o of b.bodies) {
      if (o.hurt > 0) return false;
      const v = vis[o.i];
      if (v && (v.q || v.qv || v.z || v.zv)) return false;
      if (!o.alive) { if (!o.temp && (dead[o.i] == null || dead[o.i] < 0.55)) return false; continue; }
      if (hpLag[o.i] == null || hpLag[o.i] > Math.max(0, o.hp / o.maxHp)) return false;
    }
    return true;
  }
  function drawFrame(b, ui, dt, bossArena) {
    lastB = b;
    if (shot && b.shotCount > shot.n) finishShotFX(); // 線上預演結束後換回已結算的棋盤
    const quiet = !fullFx();
    const t = performance.now() / 1000;
    W = VW; H = VH; // 場地層用虛擬（直式）座標
    ctx.save();
    const cinematic = !quiet && V.cutin;
    if (cinematic) {
      const p = V.toScreen(cinematic.x, cinematic.y);
      const zoom = 1 + 0.055 * Math.sin(Math.PI * cinematic.life / cinematic.max);
      const x = (p.x + RW / 2) / 2, y = (p.y + RH / 2) / 2;
      ctx.translate(x, y); ctx.scale(zoom, zoom); ctx.translate(-x, -y);
    }
    if (!reducedMotion() && V.shake > 0.5) ctx.translate((Math.random() - .5) * V.shake, (Math.random() - .5) * V.shake);
    ctx.drawImage(bgCache.c, -BGP, -BGP); // 外擴，避免震動露邊
    rotateField(ctx);
    drawRipples(b);
    // 首領戰：外框脈動
    if (bossArena) {
      ctx.globalAlpha = 0.35 + Math.sin(t * 2.5) * 0.15;
      ctx.strokeStyle = '#ff1f4a'; ctx.lineWidth = 3;
      rrect(CX - b.hw * S - 4, CY - b.hh * S - 4, b.hw * S * 2 + 8, b.hh * S * 2 + 8, 20);
      ctx.stroke(); ctx.globalAlpha = 1;
    }
    drawShrinkWarn(b, t);
    // 焦痕
    if (V.decals.length) { const dc = decalSprite(); V.decals.forEach(d => { const rr = d.r * S; ctx.globalAlpha = Math.min(1, d.life / 1.5); ctx.drawImage(dc, CX + d.x * S - rr, CY + d.y * S - rr, rr * 2, rr * 2); }); ctx.globalAlpha = 1; }
    // 牆面閃光
    if (fullFx() && V.walls.length) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
      V.walls.forEach(w => { const k = w.life / w.max, g = ctx.createRadialGradient(CX + w.x * S, CY + w.y * S, 0, CX + w.x * S, CY + w.y * S, 30 * (1.4 - k)); g.addColorStop(0, `rgba(220,210,255,${0.8 * k})`); g.addColorStop(1, 'rgba(220,210,255,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(CX + w.x * S, CY + w.y * S, 30 * (1.4 - k), 0, TAU); ctx.fill(); });
      ctx.restore(); }
    drawFx(t, 0);
    drawZones(b, t);
    drawPillars(b, t, dt);

    // 已選的己方棋子（輪到我方、還沒拖）：轉動的虛線圈，提示「在哪裡拖都可以瞄準它」
    if (!ui.aim && ui.selIdx != null && b.phase === 'aim' && b.turn === 0) {
      const so = b.bodies[ui.selIdx];
      if (so && so.alive && FA.battle.avail(b, 0).includes(so)) { ctx.save(); ctx.strokeStyle = "#fff6"; ctx.lineWidth = 2.5; ctx.setLineDash([6, 5]); ctx.lineDashOffset = -t * 20; ctx.beginPath(); ctx.arc(so.x, so.y, so.r * (typeof PIECE_SCALE === 'number' ? PIECE_SCALE : 1) + 8, 0, TAU); ctx.stroke(); ctx.restore(); }
    }
    // 瞄準線
    let aimO = null;
    if (ui.aim) {
      const o = aimO = b.bodies[ui.aim.idx], k = ui.aim.angle.toFixed(3) + '|' + ui.aim.power.toFixed(3) + '|' + ui.aim.idx;
      let pr = ui.aim.enemy ? ui.pred : null;
      if (!ui.aim.enemy) {
        if (!aimPreview || aimPreview.key !== k || aimPreview.shot !== b.shotCount) {
          aimPreview = { key: k, shot: b.shotCount, job: FA.ai.predictAsync(b, ui.aim.idx, ui.aim.angle, ui.aim.power) };
        }
        if (aimPreview.job.step(3)) pr = aimPreview.job.result;
      }
      const col = ui.aim.enemy ? '#ff9e8a' : CREAM;
      const shortAim = !ui.aim.enemy && FA.settings && FA.settings.aim === 'short'; // 設定：瞄準線「短」＝只畫到第一次碰撞前、不畫被撞去向
      if (pr) {
        // 豹豹碰碰式：只從棋子往前畫一段方向線＋箭頭，碰到第一個棋子或牆就停；不畫反彈後路線與被撞棋子去向。
        // 「短」（預設）：長度隨力道、最長約場地寬 1/3；「長」：畫到第一次碰撞為止。
        const maxLen = shortAim ? (2 * b.hw / 3) * Math.min(1, 0.3 + ui.aim.power * 0.7) : Infinity;
        const pts = []; let acc = 0;
        for (let i = 0; i <= pr.cut && i < pr.pts.length; i++) {
          const q = pr.pts[i];
          if (i) { const pq = pr.pts[i - 1], seg = Math.hypot(q[0] - pq[0], q[1] - pq[1]); if (acc + seg > maxLen) { const f = (maxLen - acc) / seg; pts.push([pq[0] + (q[0] - pq[0]) * f, pq[1] + (q[1] - pq[1]) * f]); acc = maxLen; break; } acc += seg; }
          pts.push(q);
        }
        if (pts.length > 1) {
          const L = (arr) => { ctx.beginPath(); arr.forEach((q, i) => i ? ctx.lineTo(CX + q[0] * S, CY + q[1] * S) : ctx.moveTo(CX + q[0] * S, CY + q[1] * S)); ctx.stroke(); };
          ctx.lineCap = 'round'; ctx.lineJoin = 'round';
          ctx.strokeStyle = INK + 'B3'; ctx.lineWidth = 5; L(pts);
          ctx.strokeStyle = col; ctx.lineWidth = 2.5; ctx.setLineDash([8, 7]); ctx.lineDashOffset = quiet ? 0 : -t * 40; L(pts); ctx.setLineDash([]); ctx.lineDashOffset = 0;
          const e1 = pts[pts.length - 1], e0 = pts[Math.max(0, pts.length - 2)], an = Math.atan2(e1[1] - e0[1], e1[0] - e0[0]), ax = CX + e1[0] * S, ay = CY + e1[1] * S, hs = Math.max(9, 14 * S);
          ctx.fillStyle = ui.aim.enemy ? col : GOLD; ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.beginPath();
          ctx.moveTo(ax + Math.cos(an) * hs * 0.9, ay + Math.sin(an) * hs * 0.9);
          ctx.lineTo(ax + Math.cos(an + 2.5) * hs, ay + Math.sin(an + 2.5) * hs);
          ctx.lineTo(ax + Math.cos(an - 2.5) * hs, ay + Math.sin(an - 2.5) * hs); ctx.closePath(); ctx.fill(); ctx.stroke();
          ctx.lineCap = 'butt'; ctx.lineJoin = 'miter';
        }
      }
      if (!ui.aim.enemy) { // 拉弓線
        const ox = CX + o.x * S, oy = CY + o.y * S, ex = CX + (o.x - Math.cos(ui.aim.angle) * 140 * ui.aim.power) * S, ey = CY + (o.y - Math.sin(ui.aim.angle) * 140 * ui.aim.power) * S;
        ctx.strokeStyle = '#ffffff55'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(ox, oy); ctx.lineTo(ex, ey); ctx.stroke();
        ctx.fillStyle = '#ffffff88'; ctx.beginPath(); ctx.arc(ex, ey, 4, 0, TAU); ctx.fill();
      }
    } else aimPreview = null;

    // 拖尾
    ctx.lineCap = 'round';
    b.bodies.forEach(o => {
      const tr = V.trails[o.i] = V.trails[o.i] || [], sp = Math.abs(o.vx) + Math.abs(o.vy);
      if (o.alive && sp > 120) tr.push([o.x, o.y]); else if (tr.length) tr.shift();
      const trailLimit = V.lowFx ? 7 : 14;
      while (tr.length > trailLimit) tr.shift();
      if (tr.length > 1) {
        ctx.strokeStyle = o.color;
        if (V.lowFx) {
          ctx.globalAlpha = 0.29; ctx.lineWidth = o.r * S * 0.84;
          ctx.beginPath(); ctx.moveTo(CX + tr[0][0] * S, CY + tr[0][1] * S);
          for (let k = 1; k < tr.length; k++) ctx.lineTo(CX + tr[k][0] * S, CY + tr[k][1] * S);
          ctx.stroke();
        } else for (let k = 1; k < tr.length; k++) { ctx.globalAlpha = k / tr.length * 0.45; ctx.lineWidth = o.r * S * (k / tr.length) * 1.4; ctx.beginPath(); ctx.moveTo(CX + tr[k - 1][0] * S, CY + tr[k - 1][1] * S); ctx.lineTo(CX + tr[k][0] * S, CY + tr[k][1] * S); ctx.stroke(); }
        if (!quiet && sp > 700) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = '#ffffff'; for (let k = Math.max(1, tr.length - 6); k < tr.length; k++) { ctx.globalAlpha = (k / tr.length) * 0.35; ctx.lineWidth = o.r * S * 0.35 * (k / tr.length); ctx.beginPath(); ctx.moveTo(CX + tr[k - 1][0] * S, CY + tr[k - 1][1] * S); ctx.lineTo(CX + tr[k][0] * S, CY + tr[k][1] * S); ctx.stroke(); } ctx.restore(); }
        ctx.globalAlpha = 1;
      }
    });
    ctx.lineCap = 'butt';

    // 棋子：先更新視覺變形，再畫地面投影（跳越高影子越小越淡、越偏；速度越快影子沿速度拉長）
    b.bodies.forEach(o => { if (!o.alive) return; const wasAirborne = vis[o.i]?.z > 0, v = deform(o, dt), x = CX + o.x * S, y = CY + o.y * S, r = o.r * S, z = v.z * S, k = 1 / (1 + z / (r * 1.1)), sp = Math.hypot(o.vx, o.vy);
      if (wasAirborne && v.z === 0) {
        const tier = traitTier(b, o, 'heavy');
        if (tier >= 2) {
          const count = tier >= 4 && !quiet ? 9 : 5;
          burst(o.x, o.y, '#d9b18a', count, 125, { k: 'smoke', sz: tier >= 4 ? 15 : 10, life: 0.42, max: 0.42 });
          ring(o.x, o.y, o.r * (tier >= 4 ? 2.8 : 1.9), '#d9b18a', 0.26, { w: 2, nofill: true });
        }
      }
      ctx.save(); up(x, y);
      if (!V.lowFx) {
        ctx.save(); ctx.translate(x + z * 0.4, y + r * 0.92 + z * 0.55);
        if (sp > 60) { const a = Math.atan2(o.vy * 0.36, o.vx) + RA(), st = Math.min(0.3, sp / 3500); ctx.rotate(a); ctx.scale(1 + st, 1 - st * 0.3); ctx.rotate(-a); }
        contactShadow(0, 0, r * k, 0.8 * k, 1 + Math.max(0, v.q) * 0.5);
        ctx.restore();
      }
      ctx.strokeStyle = o.team === 0 ? MINT : CORAL;
      ctx.fillStyle = (o.team === 0 ? POOL_DEEP : CORAL) + '5C';
      ctx.lineWidth = Math.max(2, r * 0.11);
      ctx.beginPath(); ctx.ellipse(x, y + r * 0.72, r * 1.08, r * 0.47, 0, 0, TAU);
      ctx.fill(); ctx.stroke(); ctx.restore();
    });
    ctx.globalAlpha = 1;
    const SP = FA.sprites, canSel = b.phase === 'aim' && b.turn === 0 ? FA.battle.avail(b, 0) : null;
    // 數值標籤避讓：標籤彼此、標籤與棋子、標籤與大招名都不重疊；被擋的往下（到底就往上）錯開
    const labPos = {}, ultDy = {};
    { // 用螢幕座標算（橫屏時場地轉 90°，標籤在 up() 框架內的位移＝螢幕位移）
      const PS = PIECE_SCALE, SH = RH, SW = RW, boxes = [];
      const live = b.bodies.filter(o => o.alive && !o.temp).map(o => { const p = V.toScreen(o.x, o.y); return { o, x: p.x, y: p.y, r: o.r * S * PS }; });
      live.forEach(q => boxes.push({ x0: q.x - q.r * 1.02, x1: q.x + q.r * 1.02, y0: q.y - q.r * 1.1, y1: q.y + q.r + 8 }));
      boxes.push({ x0: 0, x1: 200, y0: 0, y1: 64 }, { x0: SW - 110, x1: SW, y0: 0, y1: 58 }); // 左上 HUD、右上按鈕
      const hit = a => boxes.find(q => a.x0 < q.x1 && a.x1 > q.x0 && a.y0 < q.y1 && a.y1 > q.y0);
      const place = (a, dir) => { for (let n = 0; n < 6; n++) { const q = hit(a); if (!q) break; const d = dir > 0 ? q.y1 - a.y0 + 1 : q.y0 - a.y1 - 1; a.y0 += d; a.y1 += d; if (a.y1 > SH - 2 || a.y0 < 2) dir = -dir; } boxes.push(a); return a; };
      live.filter(q => !q.o.boss).sort((p, q) => p.y - q.y).forEach(q => {
        const o = q.o, lb = statSprite(Math.max(0, Math.ceil(o.hp)), FA.battle.collisionStat(o)), w = lb.w * labScale(), h = lb.h * labScale();
        const y0 = q.y + q.r + 5 + 4 * PS - 1, up0 = q.y - q.r - h - 2, hh = h * 0.8;
        const area = (cx, ty) => ({ x0: cx - w / 2, x1: cx + w / 2, y0: ty, y1: ty + hh });
        // 下方、上方都被鄰近棋子蓋住時（例如小螢幕的撲滿列），靠血條外側顯示。
        const side = w / 2 + Math.max(q.r * 1.1, 13 * PS) + 3, sideY = q.y + q.r + 5 - hh / 3;
        const outward = q.x < SW / 2 ? -1 : 1;
        const candidates = [area(q.x, y0), area(q.x, up0), area(q.x, y0 + hh + 1), area(q.x, up0 - hh - 1),
          area(q.x + outward * side, sideY), area(q.x - outward * side, sideY)];
        const a = candidates.find(v => v.x0 > 2 && v.x1 < SW - 2 && v.y0 > 2 && v.y1 < SH - 2 && !hit(v)) ??
          area(q.x, y0 + h > SH - 2 ? up0 : y0);
        boxes.push(a);
        labPos[o.i] = { dx: a.x0 + w / 2 - q.x, dy: a.y0 - y0 };
      });
      live.filter(q => !q.o.boss && !q.o.ultOn && FA.battle.ultReady(b, q.o)).forEach(q => {
        const yc = q.y - q.r - 10, w = 13 * ((FA.battle.ultFor(q.o).name || '').length + 1);
        const a = place({ x0: q.x - w / 2, x1: q.x + w / 2, y0: yc - 8, y1: yc + 8 }, -1); if (a.y0 < 2) { a.y0 = 2; } ultDy[q.o.i] = a.y0 - (yc - 8);
      });
    }
    b.bodies.forEach(o => { ctx.save(); up(CX + o.x * S, CY + o.y * S); drawBody(o); ctx.restore(); });
    function drawBody(o) {
      if (o.hurt > 0) o.hurt -= dt * 3;
      const x = CX + o.x * S, y = CY + o.y * S, baseR = o.r * S * PIECE_SCALE;
      let r = baseR;
      if (!o.alive) { // 陣亡：淡出飄起（之後到復活前不畫）
        if (dead[o.i] == null) dead[o.i] = 0; dead[o.i] += dt;
        if (dead[o.i] < 0.55 && !o.temp) drawPiece(o, x, y, r, t, dead[o.i] / 0.55);
        return;
      }
      const si = spawnIn[o.i]; if (si) { const k = 1 - si / 0.7, q = k - 1; r = Math.max(1, r * (1 + 2.70158 * q * q * q + 1.70158 * q * q)); }
      const sp0 = Math.hypot(o.vx, o.vy); if (dt && !V.lowFx && sp0 > 200) { ripT[o.i] = (ripT[o.i] || 0) + dt; if (ripT[o.i] > 0.08) { ripT[o.i] = 0; ripple(o.x, o.y, o.r * 1.6, 0.6, 0.3); } }
      const sel = !!canSel && o.team === 0 && !o.temp && canSel.includes(o);
      if (sel && aimO !== o) { // 可彈提示：旋轉虛線圈
        ctx.strokeStyle = '#ffe066aa'; ctx.lineWidth = 2; ctx.setLineDash([5, 5]); ctx.lineDashOffset = -t * 20; ctx.beginPath(); ctx.arc(x, y, r + 6 + Math.sin(t * 5) * 1.5, 0, TAU); ctx.stroke(); ctx.setLineDash([]); ctx.lineDashOffset = 0;
      }
      if (aimO === o && ui.aim && !ui.aim.enemy) { // 蓄力光
        const pw = ui.aim.power, full = pw >= FA.DATA.config.fullPowerAt, col = full ? '255,70,50' : pw > 0.6 ? '255,180,70' : '120,240,90';
        const rr = r * (1.35 + pw * 0.7 + (full ? Math.sin(t * 20) * 0.08 : 0)), gr = ctx.createRadialGradient(x, y, r * 0.8, x, y, rr);
        gr.addColorStop(0, `rgba(${col},${0.25 + pw * 0.45})`); gr.addColorStop(1, `rgba(${col},0)`); ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(x, y, rr, 0, TAU); ctx.fill();
        if (full && Math.random() < 0.7) { const a = Math.random() * TAU, d = o.r * 2.6; add({ x: o.x + Math.cos(a) * d, y: o.y + Math.sin(a) * d, vx: -Math.cos(a) * d * 3.2, vy: -Math.sin(a) * d * 3.2, life: 0.3, max: 0.3, col: '#ffd27a', k: 'streak', drag: 1, add: true }); }
        ctx.strokeStyle = `rgba(${col},0.9)`; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(x, y, r + 5, -Math.PI / 2, -Math.PI / 2 + TAU * pw); ctx.stroke();
      }
      if (o.ab && !o.temp) { // ---- 神技 ----：可二次操作👆、節奏層數♪
        if (o.ab.tap && (sel || (b.phase === 'moving' && b.mover === o.i && !o.tapUsed))) { const mv = b.phase === 'moving'; ctx.globalAlpha = mv ? 0.6 + 0.4 * Math.sin(t * 12) : 0.85; outTextC('👆', x + r * 0.9, y - r * 0.9, mv ? 18 : 13, '#fff', 3); ctx.globalAlpha = 1;
          if (mv) { ctx.strokeStyle = '#ffffffaa'; ctx.lineWidth = 2; ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.arc(x, y, r + 8 + Math.sin(t * 12) * 2, 0, TAU); ctx.stroke(); ctx.setLineDash([]); } }
        if (o.ab.type === 'rhythm' && o.stacks) outTextC('♪' + o.stacks, x - r * 0.9, y - r * 0.9, 13, o.stacks >= o.ab.boomAt ? '#ffd740' : '#fff', 3);
        if (o.ab.type === 'sweetSpot' && sel && aimO !== o) outTextC('🎯', x + r * 0.9, y - r * 0.9, 12, '#fff', 3);
      }
      const UM = FA.DATA.config.ult.max, en = Math.min(1, (o.energy || 0) / UM), full = !o.ultOn && FA.battle.ultReady(b, o), foe = o.team !== 0, pul = 0.5 + 0.5 * Math.sin(t * 7 + o.i);
      const ecol = foe ? '255,70,90' : '255,215,80';
      if (full && !quiet) { const R2 = r * (1.8 + pul * 0.3); ctx.globalAlpha = (0.3 + pul * 0.3) / 0.6; ctx.drawImage(glowSprite(ecol), x - R2, y - R2, R2 * 2, R2 * 2); ctx.globalAlpha = 1; }
      if (!quiet && o.ultOn === 'phase') { const tr = V.trails[o.i] || []; ctx.save(); for (let j = tr.length - 3, n = 0; j >= 0 && n < 3; j -= 3, n++) { ctx.globalAlpha = 0.28 - n * 0.08; const q = upPt(x, y, CX + tr[j][0] * S, CY + tr[j][1] * S); drawPiece(o, q[0], q[1], r, t); } ctx.restore(); ctx.globalAlpha = 1; }
      if (!o.temp) drawTraits(b, o, x, y, r, sp0, t, quiet);
      if (o.ultOn && !quiet) ultAura(o, x, y, r, t, dt);
      { // 2.5D：跳起位移＋速度拉伸＋碰撞壓扁回彈（只是畫面，碰撞判定不變）
        const v = vis[o.i] || { q: 0, z: 0, ang: 0 }, lift = Math.min(r * 0.3, v.z * S);
        ctx.save(); ctx.translate(x, y - lift);
        if (sp0 > 60) { const a = Math.atan2(o.vy, o.vx) + RA(), k = Math.min(0.15, sp0 / 7000); ctx.rotate(a); ctx.scale(1 + k, 1 - k * 0.7); ctx.rotate(-a); }
        if (ui && ui.aim && ui.aim.idx === o.i && sp0 < 5) { // 拉弓：沿拉的方向被扯長、往後退一點，力道越大越長，還會微微抖
          const p = ui.aim.power, a = ui.aim.angle + RA(), jig = Math.sin(t * 22) * 0.025 * p;
          ctx.rotate(a); ctx.translate(-r * 0.16 * p, 0); ctx.scale(1 + 0.3 * p + jig, 1 - 0.17 * p - jig); ctx.rotate(-a);
        }
        if (Math.abs(v.q) > 0.004) { ctx.rotate(v.ang + RA()); ctx.scale(1 - v.q, 1 + v.q * 0.65); ctx.rotate(-v.ang - RA()); }
        if (r !== baseR) ctx.scale(r / baseR, r / baseR); // 復活彈出：縮放畫固定半徑（sprites 依半徑快取，半徑每幀變會一直重建）
        if (o.ultArrow) {
          ctx.strokeStyle = '#ffdb8c'; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.moveTo(-r, 0); ctx.lineTo(r, 0);
          ctx.lineTo(r * 0.35, -r * 0.55); ctx.moveTo(r, 0); ctx.lineTo(r * 0.35, r * 0.55); ctx.stroke();
        } else drawPiece(o, 0, 0, baseR, t);
        ctx.restore();
      }
      if (o.acted && !o.boss && !o.temp && b.phase !== 'over') { ctx.fillStyle = 'rgba(40,24,28,0.38)'; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); } // 本輪已出手：變暗（照豹豹碰碰，一眼看出誰還能動）
      if (si && fullFx()) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = si / 0.7; ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); ctx.restore(); }
      if (!o.temp && !o.boss || o.boss) { // 能量環
        ctx.lineWidth = 2.5; ctx.strokeStyle = '#0008'; ctx.beginPath(); ctx.arc(x, y, r + 3, 0, TAU); ctx.stroke();
        if (full) {
          const fc = foe ? '#ff4d6d' : '#ffd54f'; ctx.lineWidth = 3 + pul * 1.5; ctx.strokeStyle = fc; ctx.beginPath(); ctx.arc(x, y, r + 3, 0, TAU); ctx.stroke();
          if (!quiet) {
            ctx.globalAlpha = 1 - pul; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, r + 5 + pul * 6, 0, TAU); ctx.stroke(); ctx.globalAlpha = 1;
            ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineJoin = 'round'; const sd = Math.floor(t * 12) * 13 + o.i * 7;
            for (let j = 0; j < 2; j++) { const a = (sd * 0.37 + j * 3.1) % TAU, a2 = a + 0.9, R1 = r + 3; ctx.strokeStyle = `rgba(${ecol},0.6)`; ctx.lineWidth = 3; lightning(x + Math.cos(a) * R1, y + Math.sin(a) * R1, x + Math.cos(a2) * R1, y + Math.sin(a2) * R1, sd + j * 31, r * 0.5); ctx.stroke(); ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.2; ctx.stroke(); }
            ctx.restore();
          }
          const name = FA.battle.ultFor(o).name;
          outTextC(name, Math.max(38, Math.min(W - 38, x)), y - r - 10 + (ultDy[o.i] || 0), 12, fc, 3);
        } else { ctx.strokeStyle = o.ultOn ? (ULT[o.ultOn] || ULT0).col : foe ? '#ff9a7a' : '#7fd8ff'; ctx.beginPath(); ctx.arc(x, y, r + 3, -Math.PI / 2, -Math.PI / 2 + TAU * (o.ultOn ? 1 : en)); ctx.stroke(); }
      }
      if (o.shield > 0) { // 護盾泡泡
        const sr = r + 5; ctx.fillStyle = '#9ef2ff22'; ctx.beginPath(); ctx.arc(x, y, sr, 0, TAU); ctx.fill();
        ctx.strokeStyle = '#9ef'; ctx.lineWidth = 1.5 + Math.min(3, o.shield / 25); ctx.stroke();
        ctx.strokeStyle = '#ffffffaa'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, sr - 2, Math.PI * 1.15 + Math.sin(t * 2) * 0.2, Math.PI * 1.5 + Math.sin(t * 2) * 0.2); ctx.stroke();
      }
      if (o.temp) return;
      if (o.weapon && FA.DATA.weapons[o.weapon]) { if (SP && SP.badge) SP.badge(ctx, FA.DATA.weapons[o.weapon].icon, x + r * 0.9, y - r * 0.05, 7.5); else { ctx.font = `12px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.fillText(FA.DATA.weapons[o.weapon].icon, x + r * .95, y + r * .2); } }
      if (o.itemMuted && o.baseItem) {
        const item = FA.DATA.items[o.baseItem.id];
        if (item) {
          ctx.save(); ctx.globalAlpha = 0.48;
          outTextC(item.icon, x - r * 0.9, y - r * 0.15, 13, '#ddd', 3);
          ctx.restore();
        }
      }
      if (o.stunned) { ctx.font = `13px ${FONT}`; ctx.textAlign = 'center'; ctx.fillText('❄', x + Math.sin(t * 4) * 8, y - r * 1.45 - 6); }
      if (o.poison) { outTextC('☠' + o.poison.turns, x - r * 1.05, y - r * 0.6, 10, '#c5ef8a', 3); }
      if (o.fear) { outTextC('😱', x + r * 1.05, y - r * 0.6, 11, '#b388ff', 3); }
      if (o.veil) { ctx.save(); ctx.globalAlpha = 0.5 + 0.2 * Math.sin(t * 5 + o.i); ctx.strokeStyle = '#d1c4e9'; ctx.lineWidth = 2; ctx.setLineDash([3, 4]); ctx.beginPath(); ctx.arc(x, y, r + 6, 0, TAU); ctx.stroke(); ctx.restore(); }
      // 血條（含延遲白條）
      const hp = Math.max(0, o.hp / o.maxHp); if (hpLag[o.i] == null || hpLag[o.i] < hp) hpLag[o.i] = hp; else hpLag[o.i] = Math.max(hp, hpLag[o.i] - dt * 0.6);
      const bw = Math.max(26 * PIECE_SCALE, r * 2.1), bh = (o.boss ? 6 : 4) * PIECE_SCALE, bx = x - bw / 2, by = y + r + 5;
      rrect(bx - 1, by - 1, bw + 2, bh + 2, 3); ctx.fillStyle = '#000b'; ctx.fill();
      ctx.fillStyle = '#fff9'; ctx.fillRect(bx, by, bw * hpLag[o.i], bh);
      const hc = o.team === 0 ? (hp > 0.3 ? '#5fe36a' : '#ffcf3a') : '#ff5a5a'; ctx.fillStyle = hc; ctx.fillRect(bx, by, bw * hp, bh);
      ctx.fillStyle = '#ffffff40'; ctx.fillRect(bx, by, bw * hp, bh / 2);
      if (!o.boss) { // 照豹豹碰碰：血條下方顯示 ♥生命 ⚔攻擊（取代名字）
        const lb = statSprite(Math.max(0, Math.ceil(o.hp)), FA.battle.collisionStat(o));
        const w = lb.w * labScale(), h = lb.h * labScale();
        const pos = labPos[o.i];
        ctx.drawImage(lb.c, x - w / 2 + (pos?.dx || 0), by + bh - 1 + (pos?.dy || 0), w, h);
      }
    }

    drawFx(t, 1);
    // 特效：火球/閃光
    if (fullFx() && V.flashes.length) {
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (const f of V.flashes) {
        const k = 1 - f.life / f.max, x = CX + f.x * S, y = CY + f.y * S;
        const r = Math.max(1, (f.grow ? 0.35 + 0.65 * Math.sqrt(k) : 1 - k * 0.3) * f.r * S);
        ctx.globalAlpha = 1 - k;
        ctx.drawImage(flashSprite(f), x - r, y - r, r * 2, r * 2);
      }
      ctx.restore();
    }
    V.rings.forEach(rg => {
      const k = 1 - rg.life / rg.max, e = 1 - Math.pow(1 - k, 3), rr = (rg.inward ? (1 - k) : e) * rg.r * S;
      ctx.strokeStyle = rg.col; ctx.globalAlpha = rg.life / rg.max; ctx.lineWidth = rg.w * (rg.inward ? 1 : 1 - k * 0.6);
      ctx.beginPath(); ctx.arc(CX + rg.x * S, CY + rg.y * S, Math.max(1, rr), 0, TAU); ctx.stroke();
      if (!rg.inward && !rg.nofill) { ctx.globalAlpha *= 0.25; ctx.fillStyle = rg.col; ctx.fill(); }
    });
    ctx.globalAlpha = 1;
    // 閃電
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineJoin = 'round';
    V.bolts.forEach(z => { const sd = z.seed + Math.floor(t * 30), a = Math.min(1, z.life * 5), x1 = CX + z.x1 * S, y1 = CY + z.y1 * S, x2 = CX + z.x2 * S, y2 = CY + z.y2 * S;
      ctx.globalAlpha = a * 0.5; ctx.strokeStyle = '#fff176'; ctx.lineWidth = 7; lightning(x1, y1, x2, y2, sd, 16); ctx.stroke();
      ctx.globalAlpha = a; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2; lightning(x1, y1, x2, y2, sd, 16); ctx.stroke(); });
    ctx.restore();
    // 粒子：先畫一般混色、再一次切到疊加畫發光粒子（少切 globalCompositeOperation）
    for (let pass = 0; pass < 2; pass++) {
      if (pass && !quiet) ctx.globalCompositeOperation = 'lighter';
      for (const p of V.parts) {
        if (!p.add !== !pass) continue;
        const px = CX + p.x * S, py = CY + p.y * S, a = Math.min(1, p.life / p.max * 2);
        if (px < -40 || px > W + 40 || py < -40 || py > H + 40) continue;
        if (p.k === 'smoke') { ctx.globalAlpha = Math.min(0.35, p.life / p.max * 0.5); ctx.fillStyle = p.col; ctx.beginPath(); ctx.arc(px, py, p.sz * S * (1.6 - p.life / p.max), 0, TAU); ctx.fill(); continue; }
        ctx.globalAlpha = a;
        if (p.k === 'streak') { ctx.strokeStyle = p.col; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px - p.vx * S * 0.03, py - p.vy * S * 0.03); ctx.stroke(); }
        else if (p.k === 'star') { const sp = FA.sprites.traitFx('finesse'); ctx.drawImage(sp, px - p.sz, py - p.sz, p.sz * 2, p.sz * 2); }
        else if (p.k === 'bubble') { ctx.strokeStyle = p.col; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(px, py, p.sz, 0, TAU); ctx.stroke(); }
        else if (p.k === 'plus') { ctx.fillStyle = p.col; ctx.fillRect(px - 3, py - 1, 6, 2); ctx.fillRect(px - 1, py - 3, 2, 6); }
        else if (p.k === 'shard') { ctx.fillStyle = p.col; ctx.beginPath(); ctx.moveTo(px, py - 3); ctx.lineTo(px + 2, py); ctx.lineTo(px, py + 3); ctx.lineTo(px - 2, py); ctx.fill(); }
        else if (p.k === 'ember') { ctx.fillStyle = p.col; ctx.beginPath(); ctx.arc(px, py, 1.8, 0, TAU); ctx.fill(); }
        else { ctx.fillStyle = p.col; const s = p.sz * (0.4 + 0.6 * p.life / p.max); ctx.fillRect(px - s / 2, py - s / 2, s, s); }
      }
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    // 傷害數字
    V.texts.forEach(tx => {
      const age = tx.max - tx.life, pop = tx.tier >= 2 ? 1 + Math.max(0, 0.6 - age * 4) : 1 + Math.max(0, 0.3 - age * 3);
      const u = tx.up || 0, px = Math.max(tx.size * 1.3, Math.min(W - tx.size * 1.3, CX + (V.rot ? tx.x - u : tx.x) * S)), py = CY + (V.rot ? tx.y : tx.y - u) * S;
      ctx.save(); ctx.translate(px, py); if (V.rot) ctx.rotate(-Math.PI / 2); ctx.rotate(tx.rot || 0); ctx.scale(pop, pop); ctx.globalAlpha = Math.min(1, tx.life / tx.max * 3);
      if (tx.tier === 3 && (!V.lowFx || tx.txt === 'KO')) { // 暴擊：背後爆星
        ctx.fillStyle = '#ffcf3a'; ctx.strokeStyle = '#7a2a00'; ctx.lineWidth = 2; ctx.beginPath(); for (let k = 0; k < 16; k++) { const a = k / 16 * TAU + age * 2, rr = k % 2 ? tx.size * 0.55 : tx.size * 1.1; ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr - tx.size * 0.35); } ctx.closePath(); ctx.stroke(); ctx.fill();
      }
      if (tx.pill) { const pw = tx.pw ??= textWidth(`900 ${tx.size}px ${FONT}`, tx.txt) + tx.size; rrect(-pw / 2, -tx.size * 1.05, pw, tx.size * 1.45, tx.size * 0.7); ctx.fillStyle = 'rgba(0,0,0,0.62)'; ctx.fill(); ctx.strokeStyle = tx.pill; ctx.lineWidth = 2.5; ctx.stroke(); }
      outTextC(tx.txt, 0, 0, tx.size, tx.col, tx.tier >= 2 ? 5 : 3);
      if (tx.tier === 3 && !V.lowFx) { ctx.globalAlpha *= 0.6; ctx.font = `900 ${tx.size}px ${FONT}`; ctx.fillStyle = '#fff'; ctx.save(); ctx.beginPath(); ctx.rect(-80, -tx.size, 160, tx.size * 0.45); ctx.clip(); ctx.fillText(tx.txt, 0, 0); ctx.restore(); }
      ctx.restore();
    });
    ctx.globalAlpha = 1;
    // 力道條（畫在棋子上方）
    if (aimO && ui.aim && !ui.aim.enemy) {
      const o = aimO, fp = FA.DATA.config.fullPowerAt, pw = ui.aim.power, full = pw >= fp, bw = 76, bx = CX + o.x * S - bw / 2, by = CY + o.y * S - o.r * S * PIECE_SCALE * 1.6 - 30;
      ctx.save(); up(CX + o.x * S, CY + o.y * S);
      rrect(bx - 3, by - 3, bw + 6, 14, 7); ctx.fillStyle = '#000c'; ctx.fill(); ctx.strokeStyle = full ? '#ff5a3c' : '#ffffff44'; ctx.lineWidth = 1.5; ctx.stroke();
      const gr = ctx.createLinearGradient(bx, 0, bx + bw, 0); gr.addColorStop(0, '#7cf05a'); gr.addColorStop(0.6, '#ffb347'); gr.addColorStop(1, '#ff3b3b');
      ctx.save(); rrect(bx, by, bw, 8, 4); ctx.clip(); ctx.fillStyle = gr; ctx.fillRect(bx, by, bw * pw, 8); ctx.fillStyle = '#ffffff55'; ctx.fillRect(bx, by, bw * pw, 3);
      if (full) { ctx.fillStyle = `rgba(255,255,255,${0.3 + Math.sin(t * 25) * 0.3})`; ctx.fillRect(bx, by, bw, 8); } ctx.restore();
      ctx.fillStyle = '#fff'; ctx.fillRect(bx + bw * fp, by - 3, 2, 14);
      const ab = o.ab, sw = ab && ab.type === 'sweetSpot' && pw >= ab.lo && pw <= ab.hi;
      if (ab && ab.type === 'sweetSpot') { ctx.fillStyle = sw ? '#69f0ae' : '#69f0ae88'; ctx.fillRect(bx + bw * ab.lo, by - 4, bw * (ab.hi - ab.lo), 16); ctx.strokeStyle = '#0a3'; ctx.lineWidth = 1; ctx.strokeRect(bx + bw * ab.lo, by - 4, bw * (ab.hi - ab.lo), 16); } // 甜蜜點區間
      outText(sw ? '🎯 甜蜜點！' : full ? '全力！' : '力道 ' + Math.round(pw * 100) + '%', bx + bw / 2, by - 7, full || sw ? 15 : 12, sw ? '#69f0ae' : full ? '#ffe066' : '#fff', 3);
      const tk = FA.battle.tapAbility(o); if (tk) outText(tk === 'boom' ? '👆 飛行中點畫面引爆' : '👆 飛行中點畫面分身', bx + bw / 2, by + 26, 11, '#fff', 3);
      ctx.restore();
    }
    ctx.restore();
    const vCY = CY; W = RW; H = RH; // 以下是螢幕座標的 UI
    const CYs = V.rot ? RH / 2 : vCY;

    // ---- 不受震動影響的 UI ----
    if (ui.firstAim) {
      const { idx, start, end } = ui.firstAim;
      const radius = (b.bodies[idx]?.r || 12) * S * PIECE_SCALE + 5;
      ctx.save();
      ctx.strokeStyle = '#ffde70';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(start.x, start.y, radius, 0, TAU); ctx.stroke();
      if (end) {
        const angle = Math.atan2(end.y - start.y, end.x - start.x);
        ctx.beginPath();
        ctx.moveTo(start.x + Math.cos(angle) * radius, start.y + Math.sin(angle) * radius);
        ctx.lineTo(end.x, end.y); ctx.stroke();
        ctx.beginPath(); ctx.arc(end.x, end.y, 7, 0, TAU);
        ctx.fillStyle = '#704521'; ctx.fill(); ctx.stroke();
      }
      ctx.restore();
    }
    const launchFlash = cinematic ? Math.max(0, 0.13 - (cinematic.max - cinematic.life)) * 2.8 : 0;
    const flashAlpha = fullFx() ? Math.max(launchFlash, V.screenFlash) : 0;
    if (flashAlpha > 0) { ctx.fillStyle = `rgba(255,245,220,${flashAlpha})`; ctx.fillRect(0, 0, W, H); }
    const boss = b.bodies.find(o => o.boss && o.alive && !o.temp);
    const topY = V.rot ? 64 : CY - b.hh0 * S;
    if (boss) { // 首領大血條
      const bw = Math.min(300, W - 60), bx = W / 2 - bw / 2, by = Math.max(28, topY - 50), hp = Math.max(0, boss.hp / boss.maxHp), lag = hpLag[boss.i] != null ? hpLag[boss.i] : hp;
      const icon = images.get(BOSS_ICON)?.image;
      outText(boss.name, W / 2 + (icon ? 9 : 0), by - 6, 14, '#ffd0dc', 3);
      if (icon) ctx.drawImage(icon, W / 2 - ctx.measureText(boss.name).width / 2 - 11, by - 22, 17, 17);
      rrect(bx - 2, by - 2, bw + 4, 14, 7); ctx.fillStyle = '#000d'; ctx.fill(); ctx.strokeStyle = '#ff4d6d'; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.save(); rrect(bx, by, bw, 10, 5); ctx.clip(); ctx.fillStyle = '#fff8'; ctx.fillRect(bx, by, bw * lag, 10);
      const gr = ctx.createLinearGradient(bx, 0, bx + bw, 0); gr.addColorStop(0, '#ff1f4a'); gr.addColorStop(1, '#ff8a3d'); ctx.fillStyle = gr; ctx.fillRect(bx, by, bw * hp, 10); ctx.fillStyle = '#ffffff40'; ctx.fillRect(bx, by, bw * hp, 4); ctx.restore();
    }
    if (V.chainShow > 0 && V.chainN >= 2) { // 連鎖計數：每次 +1 都重拍
      const n = V.chainN, pul = 1 + V.chainPulse * 0.6, fade = Math.min(1, V.chainShow * 2), size = 26 + Math.min(22, n * 3);
      const col = n >= 5 ? '#ff4dd2' : n >= 4 ? '#ff4d4d' : n >= 3 ? '#ff7a2a' : '#ffb347';
      ctx.save(); ctx.translate(W / 2, topY - 14); ctx.scale(pul, pul); ctx.rotate(Math.sin(t * 18) * 0.03 * Math.min(1, n / 4)); ctx.globalAlpha = fade;
      ctx.fillStyle = col + '33'; ctx.beginPath(); ctx.ellipse(0, -size * 0.35, size * 2.6, size * 0.75, 0, 0, TAU); ctx.fill();
      outTextC('連鎖 ×' + n, 0, 0, size, col, 5);
      outTextC(n >= 5 ? '超級連鎖！' : n >= 4 ? '大連鎖！' : n >= 3 ? '好連鎖！' : '', 0, size * 0.62, 12, '#fff', 3);
      ctx.restore();
    }
    if (V.banner) { // 橫幅：滑入
      const bn = V.banner, mx = bn.max || 1.2, age = mx - bn.life, k = Math.min(1, age * 6), out = Math.min(1, bn.life * 4), bh = 46;
      ctx.save(); ctx.globalAlpha = out;
      const gr = ctx.createLinearGradient(0, 0, W, 0); gr.addColorStop(0, '#0000'); gr.addColorStop(0.2, '#000c'); gr.addColorStop(0.8, '#000c'); gr.addColorStop(1, '#0000');
      ctx.fillStyle = gr; ctx.fillRect(0, CYs - bh / 2 - 8, W, bh * k);
      ctx.fillStyle = (bn.col || '#ffe066') + '99'; ctx.fillRect(W * (1 - k) / 2, CYs - bh / 2 - 8, W * k, 2); ctx.fillRect(W * (1 - k) / 2, CYs + bh / 2 - 10, W * k, 2);
      outTextC(bn.txt, W / 2 + (1 - k) * 80, CYs + 7, 24, bn.col || '#fff', 5);
      ctx.restore();
    }
    if (V.edge) { const e = V.edge, a = e.life / e.max, g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.72); g.addColorStop(0, `rgba(${e.col},0)`); g.addColorStop(1, `rgba(${e.col},${0.55 * a})`); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); }
    if (record) {
      ctx.save(); ctx.globalAlpha = Math.min(1, record.life * 4);
      const y = V.rot ? RH - 69 : CY + b.hh0 * S + 5;
      rrect(W / 2 - 114, y - 23, 228, 31, 10);
      ctx.fillStyle = '#201729e8'; ctx.fill(); ctx.strokeStyle = '#ecb75f'; ctx.lineWidth = 1.5; ctx.stroke();
      outTextC('本場最強一發  ' + record.damage, W / 2, y - 2, 16, '#ffe39b', 3);
      ctx.restore();
    }
    if (V.cutin) drawCutin(V.cutin);
    if (ui.msg) {
      // 提示字：場地下方有空間就放下方；沒空間（橫屏）就放成底部膠囊，棋子靠近時變淡，不擋棋子
      const SH = V.rot ? RH : H, SW = V.rot ? RW : W, fb = V.rot ? CX + b.hw0 * S : CY + b.hh0 * S, my = Math.min(SH - 10, fb + 30), fs = 17;
      const tw = textWidth(`bold ${fs}px ${FONT}`, ui.msg), cramped = my - fb < 26;
      let al = 1;
      if (cramped) { const x0 = SW / 2 - tw / 2 - 14, x1 = SW / 2 + tw / 2 + 14, y0 = my - fs - 6, y1 = my + 8, pr = S * PIECE_SCALE;
        if (b.bodies.some(o => { if (!o.alive || o.temp) return false; const p = V.toScreen(o.x, o.y), r = o.r * pr; return p.x + r > x0 && p.x - r < x1 && p.y + r + 26 > y0 && p.y - r < y1; })) al = 0.25;
        ctx.globalAlpha = al * 0.85; rrect(x0, y0, x1 - x0, y1 - y0, (y1 - y0) / 2); ctx.fillStyle = '#3b2a20'; ctx.fill(); }
      ctx.font = `bold ${fs}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
      ctx.globalAlpha = al; ctx.strokeStyle = '#000a'; ctx.lineWidth = 4; ctx.lineJoin = 'round'; ctx.strokeText(ui.msg, SW / 2, my); ctx.fillStyle = ui.msgCol || '#fff'; ctx.fillText(ui.msg, SW / 2, my); ctx.globalAlpha = 1;
    }
  }
})(globalThis);
