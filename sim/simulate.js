// 平衡模擬器：node sim/simulate.js [場數=1000] [seed=1] [敵人詞綴=aff_jail,aff_frenzy（可省略；位面強化以第 1 位面計）]
// AI 互打，統計各角色、羈絆、裝備勝率（目標 45%～55%）
// 環境變數：THINK=1 量 AI 思考時間｜CAND=40 AI 思考深度（預設 10）｜CFG='{"hpMul":1.4}' 暫時覆蓋 config｜EXPERT=1 雙方都用「高手 AI」（會用甜蜜點、多次反彈、撞球連撞、二次操作最佳時機）
// 裝備／武器抽法：預設每隻 35% 帶裝備（其中 25% 進階，從全部進階裝備均勻抽）、25% 帶武器（11 把均勻抽）
// UNIFORM=1：裝備改從全部基礎＋進階均勻抽｜ITEMP=0.35 帶裝備機率｜WPNP=0.25 帶武器機率（調高可增加樣本）
const path = require('path');
['data/config', 'data/units', 'data/ults', 'data/traits', 'data/items', 'data/enemies', 'data/run', 'src/core/battle', 'src/core/ai', 'src/core/run']
  .forEach(f => require(path.join(__dirname, '..', f + '.js')));
const FA = globalThis.FA, D = FA.DATA;
// CFG='{"deathCost":2,"ult":{"gainLaunch":30}}'：暫時覆蓋 config 試數值（不寫檔）
if (process.env.CFG) { const o = JSON.parse(process.env.CFG); for (const k in o) D.config[k] = (o[k] && typeof o[k] === 'object' && !Array.isArray(o[k])) ? Object.assign({}, D.config[k], o[k]) : o[k]; }
const N = +process.argv[2] || 1000, rs = { s: +process.argv[3] || 1 };
const ids = Object.keys(D.units).filter(k => !D.units[k].noShop), traitIds = Object.keys(D.traits), baseItems = Object.keys(D.items).filter(k => D.items[k].tier === 'base');
const advItems = Object.keys(D.items).filter(k => D.items[k].tier === 'adv'), allItems = baseItems.concat(advItems), wpnIds = Object.keys(D.weapons);
const UNIFORM = process.env.UNIFORM === '1', ITEMP = process.env.ITEMP ? +process.env.ITEMP : 0.35, WPNP = process.env.WPNP ? +process.env.WPNP : 0.25;
if (UNIFORM || process.env.ITEMP || process.env.WPNP) console.log(`裝備：${UNIFORM ? '基礎＋進階均勻' : '基礎 75%／進階 25%'}，帶裝備 ${ITEMP}、帶武器 ${WPNP}`);

function team() {
  const main = FA.rng.pick(rs, traitIds);
  const pool = ids.filter(id => D.units[id].traits.includes(main));
  const pick = () => FA.rng.next(rs) < 0.7 ? FA.rng.pick(rs, pool) : FA.rng.pick(rs, ids);
  const mk = id => {
    const u = { id, star: FA.rng.next(rs) < 0.3 ? 2 : 1, items: [], weapon: FA.rng.next(rs) < WPNP ? FA.rng.pick(rs, wpnIds) : null };
    if (FA.rng.next(rs) < 0.08) u.items.push(FA.run.makeItem({ rng: rs }, FA.rng.pick(rs, Object.keys(D.emblems)))); // 徽章
    if (FA.rng.next(rs) < ITEMP) { const it = UNIFORM ? FA.rng.pick(rs, allItems) : FA.rng.next(rs) < 0.25 ? FA.rng.pick(rs, advItems) : FA.rng.pick(rs, baseItems); u.items.push(FA.run.makeItem({ rng: rs }, it)); }
    return u;
  };
  const front = [], back = [];
  while (front.length < 4) { const id = pick(); if (D.units[id].role !== 'back') front.push(mk(id)); }
  while (back.length < 2) { const id = pick(); if (D.units[id].role !== 'front') back.push(mk(id)); }
  return { front, back };
}

const st = { unit: {}, trait: {}, faction: {}, item: {}, weapon: {} };
const rec = (k, key, w) => { const o = st[k][key] = st[k][key] || [0, 0]; o[0]++; if (w) o[1]++; };
const diff = { aimNoise: 0.06, candidates: +process.env.CAND || 10, expert: process.env.EXPERT === '1' };
if (diff.expert) console.log('高手 AI 模式'); // CAND=40：模擬高難度 AI 思考深度
// ---- 敵人詞綴 ----（第 3 參數，套在 B 隊）
const AFF = process.argv[4] ? FA.run.affixExt(process.argv[4].split(','), { plane: 1 }) : null;
if (process.argv[4]) console.log('敵人詞綴（B 隊）：' + (AFF ? AFF.ids.map(id => D.enemies.affixes[id].name).join('、') : '無有效詞綴'));
const t0 = Date.now(); let aWin = 0, wipes = 0, shotsT = 0, ultT = 0, unitsT = 0, deathsT = 0, simT = 0, longest = 0, thinkN = 0, thinks = [];
const TH = +process.env.THINK || 0; // THINK=1：量 AI 思考時間
for (let n = 0; n < N; n++) {
  const A = team(), B = team();
  const b = FA.battle.create({ pFront: A.front, pBack: A.back, eFront: B.front, eBack: B.back, seed: FA.rng.int(rs, 1e9), eExt: AFF ? { affix: AFF } : {}, rules: AFF ? AFF.rules : [] });
  let guard = 0;
  while (b.phase !== 'over' && guard++ < 40) {
    const tt0 = TH ? process.hrtime.bigint() : 0;
    const ch = FA.ai.choose(b, b.turn, diff, b.rng);
    if (TH) thinks.push(Number(process.hrtime.bigint() - tt0) / 1e6);
    if (!ch) break;
    FA.battle.launch(b, ch.idx, ch.angle, ch.power, undefined, ch.tap);
    ultT += b.events.filter(e => e.t === 'ult').length;
    b.events = []; shotsT++;
    FA.battle.runShot(b); simT += b.simT; FA.battle.endShot(b); b.events = [];
  }
  longest = Math.max(longest, guard); unitsT += A.front.length + B.front.length + b.sides.reduce((sum, side) => sum + side.supportUlts.length, 0); deathsT += b.deaths[0] + b.deaths[1];
  if (b.phase === 'over') wipes++; if (b.winner === 0) aWin++;
  [A, B].forEach((T, side) => {
    const hp = t => b.bodies.filter(o => o.team === t).reduce((s, o) => s + o.hp / o.maxHp, 0);
    const ws = b.winner === 0 ? 0 : 1;
    const w = ws === side, all = T.front.concat(T.back);
    new Set(all.map(u => u.id)).forEach(id => rec('unit', D.units[id].name, w));
    const tt = FA.battle.traitTiers(all.map(u => u.id), FA.battle.emblemMap(all));
    for (const k in tt.active) if (tt.active[k]) rec('trait', D.traits[k].name + tt.active[k].n, w);
    const ft = FA.battle.factionTiers(all.map(u => u.id));
    for (const k in ft.active) if (ft.active[k]) rec('faction', D.factions[k].name + ft.active[k].n, w);
    new Set(all.flatMap(u => u.items.map(i => i.id))).forEach(id => rec('item', D.items[id].name, w));
    new Set(all.map(u => u.weapon).filter(Boolean)).forEach(id => rec('weapon', D.weapons[id].name, w));
  });
}
const out = {};
for (const k in st) {
  out[k] = Object.entries(st[k]).map(([name, [n, w]]) => ({ name, n, rate: +(w / n * 100).toFixed(1) })).sort((a, b) => b.rate - a.rate);
  console.log('\n== ' + k + ' ==');
  out[k].forEach(x => console.log(`${x.name.padEnd(6, '　')} ${String(x.rate).padStart(5)}%  (${x.n})${x.rate > 55 || x.rate < 45 ? '  ⚠' : ''}`));
}
console.log(`\n每場平均 ${(shotsT / N).toFixed(1)} 發（最長 ${longest}）、物理 ${(simT / N).toFixed(1)} 秒、陣亡 ${(deathsT / N).toFixed(2)} 次；大招 ${(ultT / N).toFixed(2)} 次/場＝每隻 ${(ultT / unitsT).toFixed(2)} 次/場`);
if (TH) { thinks.sort((a, b) => a - b); console.log(`AI 思考 p50 ${thinks[thinks.length >> 1].toFixed(1)}ms、p95 ${thinks[Math.floor(thinks.length * 0.95)].toFixed(1)}ms、max ${thinks[thinks.length - 1].toFixed(1)}ms`); }
console.log(`A 方（玩家側）勝率 ${(aWin / N * 100).toFixed(1)}%`);
console.log(`\n分出勝負 ${(wipes / N * 100).toFixed(1)}%｜${N} 場，${((Date.now() - t0) / 1000).toFixed(1)}s`);
