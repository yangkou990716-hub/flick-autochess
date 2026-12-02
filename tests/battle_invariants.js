// 戰鬥不變量測試：node tests/battle_invariants.js [場數=300] [seed=7]
// 固定種子跑大量隨機戰鬥（隨機陣容／裝備／武器／環境／規則／首領／撲滿／詞綴／飛行中點擊），逐步檢查：
// 1. 可重現：同輸入跑兩次每發 hash 相同；JSON 快照（連線 resync）後接著跑也相同
// 2. 無 NaN／Infinity
// 3. 棋子不穿出場地、不卡進柱子（每發結束時檢查）
// 4. 動數用完的一方不能再出手；顯示用 shots 不為負（內部 moves 可因一發多隻陣亡扣成負數，用於同時歸零比大小，介面一律 max(0)）
// 5. 碰撞傷害（kind 'hit'）只打到非輪到的一方
// 6. 戰鬥一定結束（發數與物理步數有上限）
// 7. 瞄準階段（開場與每發結束後）所有棋子速度為 0（回合開始的炮擊擊退等不可殘留到下一發）
// 8. 定點案例：反傷打倒後不可再造成碰撞傷害；首領分身不繼承施放中的大招、分身撞人不當機
const path = require('path');
['data/config', 'data/units', 'data/ults', 'data/traits', 'data/items', 'data/enemies', 'data/run', 'src/core/battle', 'src/core/ai', 'src/core/run']
  .forEach(f => require(path.join(__dirname, '..', f + '.js')));
const FA = globalThis.FA, D = FA.DATA, BT = FA.battle, C = D.config;
const N = +process.argv[2] || 300, rs = { s: +process.argv[3] || 7 };
const R = () => FA.rng.next(rs), pick = a => FA.rng.pick(rs, a);
const ids = Object.keys(D.units).filter(k => !D.units[k].noShop), baseItems = Object.keys(D.items).filter(k => D.items[k].tier === 'base');
const ENV = [{}, { frictionMul: 0.5 }, { wallBonusMul: 1.6 }, { arenaMul: 0.8 }, { storm: 300 }, { enemyHp: 0.1 }, { radiusMul: 1.2 }, { frictionMul: 1.4 }, { fog: 0.02 }];
const RULES = [[], [], ['shrink'], ['spikes'], ['swamp']];
const AFFIX = Object.keys(D.enemies.affixes || {});

function unit(id) {
  const u = { id, star: R() < 0.25 ? 2 : R() < 0.1 ? 3 : 1, items: [], weapon: R() < 0.25 ? pick(Object.keys(D.weapons)) : null };
  if (R() < 0.08 && D.emblems) u.items.push(FA.run.makeItem({ rng: rs }, pick(Object.keys(D.emblems))));
  if (R() < 0.4) u.items.push(FA.run.makeItem({ rng: rs }, pick(baseItems)));
  return u;
}
function team(nf) {
  const front = [], back = [], used = new Set();
  while (front.length < nf) { const id = pick(ids); if (D.units[id].role !== 'back' && !used.has(id)) { used.add(id); front.push(unit(id)); } }
  const nb = FA.rng.int(rs, 3);
  while (back.length < nb) { const id = pick(ids); if (D.units[id].role !== 'front' && !used.has(id)) { used.add(id); back.push(unit(id)); } }
  return { front, back };
}
function scenario() {
  const A = team(1 + FA.rng.int(rs, 6)), kind = R();
  const o = { pFront: A.front, pBack: A.back, seed: FA.rng.int(rs, 1e9), env: pick(ENV), rules: pick(RULES).slice(), pExt: {}, eExt: {} };
  if (kind < 0.1) { // 撲滿
    o.eFront = [...Array(3 + FA.rng.int(rs, 3))].map(() => ({ id: 'piggy', star: 1, items: [] })); o.eBack = []; o.eNoShots = true;
  } else if (kind < 0.25) { // 首領
    const plane = 1 + FA.rng.int(rs, 3), B = team(FA.rng.int(rs, 3));
    o.eFront = [{ boss: true, plane, variant: FA.rng.int(rs, D.enemies.bosses[plane - 1].length) }].concat(B.front); o.eBack = B.back; o.extraMoves = C.bossMovesAdd;
  } else { const B = team(1 + FA.rng.int(rs, 6)); o.eFront = B.front; o.eBack = B.back; }
  if (kind >= 0.1 && R() < 0.25 && AFFIX.length && FA.run.affixExt) {
    const af = FA.run.affixExt([pick(AFFIX), pick(AFFIX)], { plane: 1 + FA.rng.int(rs, 3) });
    if (af) { o.eExt.affix = af; o.rules = o.rules.concat(af.rules || []); }
  }
  if (R() < 0.5) o.first = FA.rng.int(rs, 2);
  return o;
}

// 與 src/online.js hashB 相同
function hashB(b) {
  const r = v => Math.round(v * 10);
  let s = [b.turn, b.round, b.phase, b.winner, b.shotCount, b.moves.join(',')].join('|');
  b.bodies.forEach(o => { s += '|' + [o.id, o.team, o.alive ? 1 : 0, r(o.x), r(o.y), r(o.hp), r(o.shield), Math.round(o.energy), o.stunned ? 1 : 0, o.acted ? 1 : 0, o.stacks || 0].join(','); });
  b.sides.forEach(sd => (sd.supportUlts || []).forEach(o => { s += '|' + [o.id, o.energy].join(','); }));
  let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(16);
}
const snap = b => JSON.parse(JSON.stringify(b, (k, v) => k === 'events' ? [] : k === 'hurt' ? 0 : v)); // 照 online.js snapData

const fails = {}, firstFail = {};
function fail(key, msg) { fails[key] = (fails[key] || 0) + 1; if (!firstFail[key]) firstFail[key] = msg; }
function badNum(v, p, out) {
  if (typeof v === 'number') { if (!Number.isFinite(v)) out.push(p); return; }
  if (v && typeof v === 'object') for (const k in v) { if (k === 'events') continue; badNum(v[k], p + '.' + k, out); }
}
const EPS = 0.5;
function checkGeom(b, where) {
  for (const o of b.bodies) {
    if (!o.alive) continue;
    if (Math.abs(o.x) > b.hw - o.r + EPS || Math.abs(o.y) > b.hh - o.r + EPS) fail('出界', `${where} ${o.id} (${o.x.toFixed(1)},${o.y.toFixed(1)}) r=${o.r.toFixed(1)} hw=${b.hw} hh=${b.hh}`);
    // 柱子與牆的縫比棋子窄時無解：貼牆的棋子允許稍微壓到柱子（牆優先，不准出界）
    const onWall = Math.abs(o.x) > b.hw - o.r - EPS || Math.abs(o.y) > b.hh - o.r - EPS;
    for (const p of b.pillars) { const d = Math.hypot(o.x - p.x, o.y - p.y); if (d < p.r + o.r - (onWall ? o.r * 0.3 : EPS)) fail('卡進柱子', `${where} ${o.id} 侵入 ${(p.r + o.r - d).toFixed(1)}${onWall ? '（貼牆）' : ''}`); }
  }
}

// 跑一場；decide(b, rng) 給出手；check=true 時逐步檢查不變量。回傳每發 hash
function checkStill(b, where) {
  if (b.phase !== 'aim') return;
  for (const o of b.bodies) if (o.vx || o.vy) fail('瞄準階段有速度', `${where} ${o.id}${o.name ? '（' + o.name + '）' : ''} v=(${o.vx.toFixed(1)},${o.vy.toFixed(1)})`);
}

function play(o, check, tag) {
  const b = BT.create(JSON.parse(JSON.stringify(o)));
  if (check) checkStill(b, `${tag} 開場`);
  const drs = { s: o.seed ^ 0x1234 }, hashes = [];
  let shots = 0;
  while (b.phase !== 'over') {
    if (++shots > 120) { fail('不結束', `${tag} 超過 120 發仍未結束`); break; }
    const av = BT.avail(b, b.turn);
    if (!av.length) { fail('卡住', `${tag} 輪到 ${b.turn} 但沒有可動棋子 moves=${b.moves}`); break; }
    if (check && b.moves[b.turn] <= 0) fail('動數', `${tag} 動數 ${b.moves[b.turn]} 仍可出手`);
    const x = FA.rng.pick(drs, av), foes = BT.alive(b, 1 - b.turn);
    const tgt = foes.length && FA.rng.next(drs) < 0.8 ? FA.rng.pick(drs, foes) : null;
    const ang = tgt ? Math.atan2(tgt.y - x.y, tgt.x - x.x) + (FA.rng.next(drs) - 0.5) * 0.4 : FA.rng.next(drs) * 6.283;
    const pw = 0.2 + 0.8 * FA.rng.next(drs);
    const tap = BT.tapAbility(x) && FA.rng.next(drs) < 0.7 ? { t: 10 + FA.rng.int(drs, 80), x: (FA.rng.next(drs) - 0.5) * b.hw, y: (FA.rng.next(drs) - 0.5) * b.hh } : undefined;
    // 連線 resync：從 JSON 快照接著跑，結果必須一樣
    const alt = check && shots % 3 === 1 ? snap(b) : null;
    if (!BT.launch(b, x.i, ang, pw, undefined, tap)) { fail('launch 失敗', `${tag} ${x.id}`); break; }
    const turn = b.turn;
    let k = 0, done = false;
    for (; k < 3000; k++) {
      const ev0 = b.events.length, dead = check ? b.bodies.filter(q => !q.alive).map(q => [q, q.x, q.y]) : null;
      done = BT.step(b);
      if (check) {
        for (const [q, qx, qy] of dead) if (!q.alive && (q.x !== qx || q.y !== qy)) fail('陣亡棋子仍參與碰撞', `${tag} 第 ${shots} 發 ${q.id} 陣亡後被移動`);
        for (let e = ev0; e < b.events.length; e++) { const ev = b.events[e]; if (ev.t === 'dmg' && ev.kind === 'hit' && ev.team === turn) fail('非回合方撞傷', `${tag} 第 ${shots} 發 team ${turn} 的棋子受到碰撞傷害 ${ev.amt.toFixed(1)}`); }
      }
      if (done) break;
    }
    if (!done) fail('物理不停', `${tag} 第 ${shots} 發 ${k} 步仍未停`);
    BT.endShot(b);
    if (check) {
      const bad = []; badNum(b, 'b', bad); if (bad.length) fail('NaN/Inf', `${tag} ${bad.slice(0, 4).join(' ')}`);
      checkGeom(b, `${tag} 第 ${shots} 發後`);
      checkStill(b, `${tag} 第 ${shots} 發後`);
      if (b.shots.some(v => v < 0)) fail('動數', `${tag} shots 為負 ${b.shots}`);
    }
    b.events = [];
    hashes.push(hashB(b));
    if (alt) {
      BT.launch(alt, x.i, ang, pw, undefined, tap); BT.runShot(alt); BT.endShot(alt);
      if (hashB(alt) !== hashes[hashes.length - 1]) fail('快照不可重現', `${tag} 第 ${shots} 發 JSON 快照後結果不同`);
    }
  }
  return { hashes, b };
}

// 定點案例：同一步裡先撞反傷敵人被反傷打死的棋子，不可再撞第二個敵人造成傷害
{
  const u = id => ({ id, star: 1, items: [], weapon: null });
  const b = BT.create({ pFront: [u('boomer')], pBack: [], eFront: [u('captain'), u('drill')], eBack: [], first: 0, seed: 3 });
  b.pillars = []; b.events = [];
  const [a, c1, c2] = b.bodies;
  [a, c1, c2].forEach(o => { o.shield = 0; o.dodge = 0; o.veil = 0; o.vx = o.vy = 0; });
  a.x = 0; a.y = 0; a.vx = 300; a.vy = -300; a.hp = 0.01;
  c1.x = a.r + c1.r - 3; c1.y = 0; c2.x = 0; c2.y = -(a.r + c2.r - 3); c2.vy = 300; // c2 被撞飛中、朝 a 飛來
  b.phase = 'moving'; b.mover = 0;
  const hp2 = c2.hp; BT.step(b);
  if (a.alive) fail('定點反傷', '反傷沒有打倒棋子（案例失效）');
  else if (c2.hp !== hp2) fail('陣亡棋子仍參與碰撞', `被反傷打倒後仍對第二個敵人造成 ${(hp2 - c2.hp).toFixed(1)} 傷害`);
}

// 定點案例：首領施放大招中被打到分裂，分身不可帶著大招狀態（分身不是首領，查不到大招資料，ultHit 會丟例外）；分身撞到敵人不當機
{
  const u = id => ({ id, star: 1, items: [], weapon: null });
  const b = BT.create({ pFront: [u('boomer'), u('drill')], pBack: [], eFront: [{ boss: true, plane: 3, variant: 0 }], eBack: [], first: 1, seed: 5, extraMoves: C.bossMovesAdd });
  b.pillars = []; b.events = [];
  const boss = b.bodies.find(o => o.boss), [p1] = b.bodies.filter(o => o.team === 0);
  if (!boss || !boss.split) fail('定點分身', '找不到會分裂的首領（案例失效）');
  else {
    b.turn = 1; b.phase = 'moving'; b.mover = boss.i; boss.ultOn = BT.ultFor(boss).type; boss.ultRestore = {}; boss.ultUsed = 1;
    boss.x = 0; boss.y = 0; boss.vx = boss.vy = 0;
    BT.dealDamage(b, boss, boss.hp - boss.maxHp * boss.split.at + 1, null, 'zap');
    const clone = b.bodies.find(o => o.name.endsWith('分身'));
    if (!clone) fail('定點分身', '首領沒有分裂（案例失效）');
    else {
      if (clone.ultOn || clone.ultRestore) fail('定點分身', `分身繼承大招狀態 ultOn=${clone.ultOn}`);
      b.bodies.forEach(o => { if (o !== clone && o !== p1) { o.x = 1e3; o.alive = false; } });
      clone.x = -b.hw / 2; clone.y = 0; clone.vx = 600; clone.vy = 0; p1.x = clone.x + clone.r + p1.r + 4; p1.y = 0; p1.vx = p1.vy = 0;
      const hp1 = p1.hp;
      try { for (let k = 0; k < 40; k++) BT.step(b); if (p1.hp === hp1) fail('定點分身', '分身沒有撞到敵人（案例失效）'); }
      catch (e) { fail('定點分身', `分身撞人丟例外：${e.message}`); }
    }
  }
}

const t0 = Date.now(); let w = [0, 0], shotsT = 0;
for (let n = 0; n < N; n++) {
  const o = scenario();
  let r1;
  try { r1 = play(o, true, '#' + n); } catch (e) { fail('例外', `#${n} ${e.stack.split('\n').slice(0, 3).join(' ')}`); continue; }
  const r2 = play(o, false, '#' + n);
  if (r1.hashes.join() !== r2.hashes.join()) fail('同輸入 hash 不同', `#${n}`);
  if (r1.b.phase === 'over') w[r1.b.winner]++;
  shotsT += r1.hashes.length;
}
console.log(`${N} 場、平均 ${(shotsT / N).toFixed(1)} 發、勝 ${w.join(':')}、${((Date.now() - t0) / 1000).toFixed(1)}s`);
const keys = Object.keys(fails);
if (!keys.length) { console.log('全部通過'); process.exit(0); }
keys.forEach(k => console.log(`✗ ${k} ×${fails[k]}：${firstFail[k]}`));
process.exit(1);
