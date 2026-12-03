// 一局規則對規格書（「一局流程」「商店與經濟」）逐條驗證：node tests/run_rules.js（在 repo 根目錄或任何地方）
const assert = require('node:assert/strict');
const path = require('node:path'), fs = require('node:fs');
for (const f of ['data/config', 'data/units', 'data/ults', 'data/traits', 'data/items', 'data/enemies', 'data/run', 'data/meta', 'data/league', 'src/core/battle', 'src/core/ai', 'src/core/run'])
  require(path.join(__dirname, '..', f + '.js'));
const { DATA: D, run: R } = FA, C = D.config, RD = D.run;
let ok = 0;
const t = (name, fn) => { fn(); ok++; console.log('ok', name); };
const fresh = (seed = 1234, asc = 0) => { const r = R.newRun(seed, asc); r.pending = null; return r; };
const U = (id, star = 1) => ({ uid: Math.random(), id, star, items: [], weapon: null });
const ids = R.shopIds();
const byCost = c => ids.filter(i => D.units[i].cost === c);
const clear = r => ['front', 'back', 'bench'].forEach(z => r[z].fill(null));
const fakeBattle = (win, movesLeft = 0) => ({ winner: win ? 0 : 1, moves: [5, movesLeft], bodies: [], deaths: [0, 0], gold: 0 });

t('23 節點順序：9＋7＋7、投資／補給／首領／獎勵位置', () => {
  const P = RD.planes;
  assert.deepEqual(P.map(p => p.steps.length), [9, 7, 7]);
  const at = (pl, n) => P[pl - 1].steps[n - 1];
  assert.equal(at(1, 1), 'reward'); assert.equal(at(1, 2), 'reward');
  [[1, 5], [2, 3], [3, 3]].forEach(([p, n]) => assert.equal(at(p, n), 'supply', `${p}-${n} 補給`));
  [[1, 9], [2, 7], [3, 7]].forEach(([p, n]) => assert.equal(at(p, n), 'boss', `${p}-${n} 首領`));
  assert.deepEqual(P.map(p => p.invest + 1), [3, 2, 2]);
  [[1, 3], [2, 2], [3, 2]].forEach(([p, n]) => assert.equal(at(p, n), 'battle', `${p}-${n} 投資後仍要戰鬥`));
  // 補給、首領以外不出現；首領只在最後
  P.forEach(p => { assert.equal(p.steps.filter(s => s === 'boss').length, 1); assert.equal(p.steps.filter(s => s === 'supply').length, 1); });
});

t('實際走完 23 節點：投資節點先選策略再戰鬥，首領後不給策略', () => {
  const r = R.newRun(777, 0);
  R.choose(r, 0); // 環境
  assert.equal(r.pending, null);
  const seen = [], invAt = [];
  let guard = 0;
  while (!r.over && guard++ < 60) {
    const tag = `${r.plane}-${r.step + 1}`;
    R.advance(r);
    if (r.pending && r.pending.type === 'strategy') { assert(r.pending.invest, tag + ' 投資'); invAt.push(tag); R.choose(r, 0); }
    while (r.pending && r.pending.type === 'strategy') R.choose(r, 0); // 期貨等加選
    assert.equal(r.pending.type, 'path', tag);
    const node = r.pending.options[0]; seen.push(node);
    const k = R.choose(r, 0);
    if (node === 'supply') { assert.equal(k, null); if (r.pending && r.pending.type !== 'path') { while (r.pending && r.pending.type !== 'strategy' && r.pending.type !== 'path') R.choose(r, 0); } }
    else if (k === 'battle') { R.endBattle(r, fakeBattle(true)); }
    else { while (r.pending && !['strategy', 'path'].includes(r.pending.type)) { if (R.choose(r, 0) === 'battle') { R.endBattle(r, fakeBattle(true)); break; } } }
    // 首領打完：不給投資策略（除非是投資節點本身）
    if (node === 'boss' && !r.over) assert(!r.pending || r.pending.type !== 'strategy' || r.pending.invest, '首領後不給策略');
    while (r.pending && r.pending.type === 'strategy') { if (r.pending.invest) invAt.push(`${r.plane}-${r.step + 1}`); R.choose(r, 0); }
    if (r.pending && r.pending.type === 'path') r.pending = null;
  }
  assert.equal(r.over, 'win');
  assert.equal(seen.length, 23);
  assert.deepEqual(invAt, ['1-3', '2-2', '3-2']);
  assert.deepEqual(seen.slice(0, 2), ['reward', 'reward']);
});

t('利息：每 10 金 +1，上限 +5', () => {
  for (const [g, want] of [[0, 0], [9, 0], [10, 1], [19, 1], [20, 2], [49, 4], [50, 5], [99, 5], [300, 5]]) {
    const r = fresh(); r.step = 2; r.node = 'battle'; r.streak = 0;
    r.gold = g - 1; // 勝利 +1 金先入帳再算利息
    const res = R.endBattle(r, fakeBattle(true));
    assert.equal(res.interest, want, `${g} 金利息`);
  }
});

t('勝利 +2 血、不超過上限；血量高於上限時不倒扣', () => {
  const r = fresh(); r.node = 'battle'; r.step = 2; r.hp = 70;
  let res = R.endBattle(r, fakeBattle(true)); assert.equal(r.hp, 72); assert.equal(res.heal, 2);
  r.node = 'battle'; r.hp = r.maxHp - 1; res = R.endBattle(r, fakeBattle(true)); assert.equal(r.hp, r.maxHp); assert.equal(res.heal, 1);
  r.node = 'battle'; res = R.endBattle(r, fakeBattle(true)); assert.equal(r.hp, r.maxHp); assert.equal(res.heal, 0);
  r.node = 'battle'; r.hp = r.maxHp + 5; res = R.endBattle(r, fakeBattle(true)); assert.equal(r.hp, r.maxHp + 5, '超過上限時勝利不能扣血'); assert(res.heal >= 0);
  assert.equal(R.newRun(1, 5).maxHp, 75); assert.equal(R.newRun(1, 0).maxHp, 80);
});

t('鎖血免死：每局一次，致命扣血改為剩 1 血', () => {
  const r = fresh(); assert.equal(r.lastStand, 1);
  r.node = 'battle'; r.step = 2; r.hp = 2;
  let res = R.endBattle(r, fakeBattle(false, 20)); assert.equal(r.hp, 1); assert(res.saved); assert.equal(r.lastStand, 0); assert(!r.over);
  r.node = 'battle'; res = R.endBattle(r, fakeBattle(false, 20)); assert.equal(r.hp, 0); assert(!res.saved); assert.equal(r.over, 'lose');
  // 撲滿失敗不扣血、不動連勝
  const p = fresh(); p.node = 'reward'; p.streak = 3; p.hp = 5; R.endBattle(p, { winner: 1, bodies: [], pigGold: 0 }); assert.equal(p.hp, 5); assert.equal(p.streak, 3);
});

t('上場總人數＝等級前台上限＋後台上限（Lv1＝4），前後台格子全開', () => {
  const r = fresh();
  C.levels.forEach((L, k) => { r.level = k + 1; const l = R.lv(r); assert.equal(l.total, L.front + L.back, 'Lv' + (k + 1)); assert.equal(l.front, C.maxFront); assert.equal(l.back, C.maxBack); });
  r.level = 1; assert.equal(R.lv(r).total, 4);
  clear(r); const pick = byCost(1).concat(byCost(2)).slice(0, 6);
  pick.forEach((id, i) => { r.bench[i] = U(id); });
  // 任意分配：4 隻全放後台也可以
  for (let i = 0; i < 4; i++) assert(R.move(r, { zone: 'bench', i }, { zone: 'back', i }), '後台第 ' + (i + 1) + ' 格');
  assert(!R.move(r, { zone: 'bench', i: 4 }, { zone: 'front', i: 0 }), '第 5 隻超過上限');
  // 換位（人數不變）可以
  assert(R.move(r, { zone: 'bench', i: 4 }, { zone: 'back', i: 0 }));
  assert.equal(R.onField(r), 4);
});

t('同名不能同時上場（前台＋後台合計）', () => {
  const r = fresh(); clear(r); r.level = 7;
  const [a, b] = byCost(1);
  r.front[0] = U(a); r.bench[0] = U(a); r.bench[1] = U(b);
  assert(!R.move(r, { zone: 'bench', i: 0 }, { zone: 'front', i: 1 }));
  assert(!R.move(r, { zone: 'bench', i: 0 }, { zone: 'back', i: 0 }));
  assert(R.move(r, { zone: 'bench', i: 0 }, { zone: 'front', i: 0 }), '同名互換可以');
  assert(R.move(r, { zone: 'bench', i: 1 }, { zone: 'back', i: 0 }));
  assert(!R.move(r, { zone: 'back', i: 0 }, { zone: 'bench', i: 0 }), '換下 b 換上第二隻 a');
  // 自動上場同名只上一隻
  const q = fresh(); clear(q); q.level = 7; q.bench[0] = U(a, 2); q.bench[1] = U(a); q.bench[2] = U(b);
  assert.equal(R.autoDeploy(q), 2);
  const on = q.front.concat(q.back).filter(Boolean).map(u => u.id); assert.equal(new Set(on).size, on.length);
  assert.equal(q.front.concat(q.back).find(u => u && u.id === a).star, 2, '星級高的先上');
});

t('3 隻同名同星自動升星，最高 3 星；倍率 生命 1/1.23/1.42、攻擊 1/1.23/1.44', () => {
  assert.deepEqual(C.starMult, [1, 1.23, 1.42]); assert.deepEqual(C.starAtk, [1, 1.23, 1.44]);
  const id = byCost(1)[0];
  const r = fresh(); clear(r); r.gold = 999;
  const buyN = n => { for (let k = 0; k < n; k++) { r.shop[0] = id; assert(R.buy(r, 0), 'buy ' + k); } };
  buyN(3);
  let all = ['front', 'back', 'bench'].flatMap(z => r[z]).filter(Boolean); assert.equal(all.length, 1); assert.equal(all[0].star, 2);
  buyN(6);
  all = ['front', 'back', 'bench'].flatMap(z => r[z]).filter(Boolean); assert.equal(all.length, 1); assert.equal(all[0].star, 3);
  buyN(9);
  all = ['front', 'back', 'bench'].flatMap(z => r[z]).filter(Boolean); assert.deepEqual(all.map(u => u.star).sort(), [3, 3], '3 星不再合成');
  // 戰鬥中的數值倍率
  const mk = star => FA.battle.create({ pFront: [U(id, star)], pBack: [], eFront: [U(id)], eBack: [], rules: [], env: {}, seed: 1 }).bodies[0];
  const b1 = mk(1), b2 = mk(2), b3 = mk(3);
  assert(Math.abs(b2.maxHp / b1.maxHp - 1.23) < 1e-9 && Math.abs(b3.maxHp / b1.maxHp - 1.42) < 1e-9);
  assert(Math.abs(b2.atk / b1.atk - 1.23) < 1e-9 && Math.abs(b3.atk / b1.atk - 1.44) < 1e-9);
  // 跨區合成：場上那隻保留
  const q = fresh(); clear(q); q.gold = 99; q.front[0] = U(id); q.bench[0] = U(id); q.shop[0] = id; R.buy(q, 0);
  assert.equal(q.front[0].star, 2); assert.equal(q.bench.filter(Boolean).length, 0);
});

t('備戰欄滿、上場未滿：買的角色直接上場（先前台後後台；同名在場上不行）', () => {
  const r = fresh(); clear(r); r.gold = 99; r.level = 1;
  const pool = byCost(1).concat(byCost(2)), benchIds = pool.slice(0, 6), [x, y] = pool.slice(6);
  benchIds.forEach((id, i) => { r.bench[i] = U(id); });
  r.shop[0] = x; assert(R.buy(r, 0)); assert.equal(r.front[0].id, x);
  // 前台佔滿 7 格前人數已達上限：用 Lv7 測先前台後後台
  const q = fresh(); clear(q); q.gold = 99; q.level = 7; pool.slice(0, 6).forEach((id, i) => { q.bench[i] = U(id); });
  const more = pool.slice(6, 6 + 9);
  for (let k = 0; k < 7; k++) q.front[k] = U(more[k]);
  q.shop[0] = more[7]; assert(R.buy(q, 0)); assert.equal(q.back[0].id, more[7], '前台滿了放後台');
  // 同名已在場上：買不了
  const s = fresh(); clear(s); s.gold = 99; s.level = 3; benchIds.forEach((id, i) => { s.bench[i] = U(id); }); s.front[0] = U(y);
  s.shop[0] = y; const g = s.gold; assert(!R.buy(s, 0)); assert.equal(s.gold, g);
  // 人數已滿：買不了
  const f = fresh(); clear(f); f.gold = 99; f.level = 1; benchIds.forEach((id, i) => { f.bench[i] = U(id); });
  pool.slice(6, 10).forEach((id, i) => { f.front[i] = U(id); }); f.shop[0] = pool[11]; assert(!R.buy(f, 0));
  // 但會升星的照買（備戰滿也行）
  f.front[0] = U(benchIds[0]); f.bench[1] = U(benchIds[0]); f.shop[0] = benchIds[0]; assert(R.buy(f, 0));
  assert.equal(f.front[0].star, 2);
});

t('開局 8 金、備戰欄空', () => {
  const r = R.newRun(9, 0); assert.equal(r.gold, 8); assert(r.bench.every(u => !u)); assert.equal(r.level, 1);
});

t('舊存檔遷移不崩，遷移後可繼續走節點', () => {
  const dir = path.join(__dirname, 'fixtures', 'old_saves');
  const files = fs.readdirSync(dir).filter(f => f.endsWith('.json'));
  assert(files.length);
  for (const f of files) {
    const s = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    const r = R.migrate(s.run); assert(r, f);
    assert.equal(r.v, R.RUN_V);
    assert(r.step < R.steps(r).length);
    ['front', 'back', 'bench'].forEach(z => assert(Array.isArray(r[z])));
    R.lv(r); R.sfx(r);
    if (s.battle) R.battleOk(s.battle);
    if (!r.pending) R.advance(r);
    let g = 0; while (r.pending && g++ < 10) { if (R.choose(r, 0) === 'battle') break; }
    R.rollShop(r, true);
  }
  // 壞掉的存檔
  assert.equal(R.migrate(null), null); assert.equal(R.migrate([]), null);
  const bad = R.migrate({ plane: 9, step: 99, hp: 'x', front: 'no', items: [{ id: 'nope' }], strats: ['nope'], pending: { type: '??', options: [1] } });
  assert(bad && bad.plane === 3 && bad.step === 6 && bad.pending === null && bad.front.length === C.maxFront);
  // 舊存檔停在投資節點的路線選擇：清掉，下一次前進先選策略
  const old = R.newRun(5, 0); R.choose(old, 0); old.step = 2; delete old.invDone; old.pending = { type: 'path', options: ['battle'] };
  R.migrate(old); assert.equal(old.pending, null); R.advance(old); assert.equal(old.pending.type, 'strategy');
});

console.log(`run_rules: ${ok} 項全部通過`);
