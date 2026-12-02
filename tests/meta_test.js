// 局外成長正確性：node tests/meta_test.js
// 成就觸發點與 key、A1～A5 解鎖鏈、投資環境解鎖、概念股、存檔損毀重置、圖鑑三態。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');

// 假 localStorage／location：src/meta.js 在沒有 location 時視為 bypass（sim 用），這裡要測真正的解鎖邏輯。
const store = new Map();
globalThis.location = { search: '' };
globalThis.localStorage = {
  getItem: k => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: k => store.delete(k)
};
for (const f of ['data/config', 'data/units', 'data/ults', 'data/traits', 'data/items', 'data/enemies', 'data/run', 'src/core/battle', 'src/core/run', 'data/meta']) {
  require(path.join(ROOT, f + '.js'));
}
const FA = globalThis.FA, D = FA.DATA, RUN = FA.run;
const META_FILE = path.join(ROOT, 'src/meta.js');
function boot(saved) { // 重新載入 src/meta.js，模擬重開遊戲
  store.clear();
  if (saved !== undefined) store.set('fa_meta', saved);
  delete require.cache[require.resolve(META_FILE)];
  require(META_FILE);
  return FA.meta.init(null);
}
const M = () => FA.meta;
const S = () => FA.meta.state();
const has = id => S().achievements.includes(id);

let uid = 1;
const unit = (id, star = 1) => ({ uid: uid++, id, star, items: [], weapon: null });
function newRun(asc = 0) {
  const r = RUN.newRun(12345 + asc, asc, M().unlocked);
  r.meta = { achievements: [], unlocks: [], saved: false, fromStart: true };
  r.level = D.config.levels.length; // 前台／後台全開，方便擺陣
  r.front = r.front.map(() => null); r.back = r.back.map(() => null); r.bench = r.bench.map(() => null);
  return r;
}
const fakeBattle = (o = {}) => ({ bodies: o.bodies || [], deaths: o.deaths || [1, 0] });
const winRes = (node = 'battle', extra = {}) => ({ win: true, node, ...extra });
const stats = (o = {}) => ({ maxHits: 0, kills: 0, maxHit: 0, ...o });
const shop = RUN.shopIds();
const byTrait = t => shop.filter(id => D.units[id].traits.includes(t));
function place(r, ids, star = 1) {
  const fronts = ids.filter(id => D.units[id].role !== 'back'), backs = ids.filter(id => D.units[id].role === 'back');
  const nf = r.front.length, nb = r.back.length;
  const all = fronts.concat(backs);
  r.front = r.front.map(() => null); r.back = r.back.map(() => null);
  let f = 0, b = 0;
  for (const id of all) {
    if (D.units[id].role !== 'back' && f < nf) r.front[f++] = unit(id, star);
    else if (D.units[id].role !== 'front' && b < nb) r.back[b++] = unit(id, star);
    else if (f < nf) r.front[f++] = unit(id, star);
  }
}
function winRun(r) { r.over = 'win'; M().finish(r); }

const results = [];
function test(name, fn) {
  try { fn(); results.push(['ok', name]); } catch (e) { results.push(['FAIL', name, e]); }
}

// ---------- 1. 成就清單與 main.js 觸發點 ----------
test('成就 24 個、id 不重複、都有名稱說明與 earned()', () => {
  const A = D.meta.achievements;
  assert.equal(A.length, 24);
  assert.equal(new Set(A.map(a => a.id)).size, 24);
  for (const a of A) assert(a.name && a.desc && typeof a.earned === 'function' && /^#[0-9a-f]{6}$/.test(a.color), a.id);
});

test('main.js 呼叫處與統計 key 拼字（只讀）', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/main.js'), 'utf8');
  const need = [
    [/META\.init\(/, 'META.init'],
    [/META\.observe\(run\)/, '商店 observe'],
    [/startBattle\(run,\s*enemies\s*=>\s*META\.observe\(run,\s*\{\s*deployed:\s*true,\s*enemies\s*\}\)/, '開戰 observe deployed'],
    [/measured\s*=\s*bst/, '戰鬥統計交給 battleResult'],
    [/META\.battleResult\(run,\s*b,\s*res,\s*measured,\s*plane,\s*bossVar\s*\|\|\s*0\)/, 'battleResult 參數順序'],
    [/const\s*\{\s*plane,\s*bossVar\s*\}\s*=\s*run[\s\S]{0,120}RUN\.endBattle/, 'plane/bossVar 在 endBattle 前取（打完首領會換位面）'],
    [/META\.finish\(run\)/, 'finish'],
    [/bst\.maxHits\s*=\s*Math\.max\(/, 'stats.maxHits（五連撞）'],
    [/bst\.kills\+\+/, 'stats.kills（十面埋伏）'],
    [/bst\.maxHit\s*=\s*Math\.max\(/, 'stats.maxHit（一擊千鈞）'],
    [/fromStart:\s*true/, '新局 r.meta.fromStart（背水一戰）']
  ];
  for (const [re, what] of need) assert(re.test(src), 'main.js 找不到：' + what);
  // newStats 要有 kills／maxHit 初值，maxHits 由 frame 迴圈補上
  assert(/newStats\s*=\s*\(\)\s*=>\s*\(\{[^}]*maxHit:\s*0[^}]*kills:\s*0/.test(src), 'newStats 缺 maxHit／kills');
  // run.js 端：鎖血免死要回報 res.saved、連勝寫在 r.streak
  const runSrc = fs.readFileSync(path.join(ROOT, 'src/core/run.js'), 'utf8');
  assert(/res\.saved\s*=\s*true/.test(runSrc));
  assert(/r\.streak\s*=\s*win\s*\?/.test(runSrc));
});

test('資料門檻做得到（數量型成就不超過資料總數）', () => {
  assert(shop.length >= 20, '識才之眼');
  assert(shop.filter(id => D.units[id].role !== 'back' || true).length >= 15, '用人之道');
  assert(Object.keys(D.items).length >= 10, '裝備收藏家');
  assert(Object.keys(D.weapons).length >= 5, '兵器專家');
  assert(shop.some(id => D.units[id].cost === 5), '傳說登場');
  const maxSlots = D.config.levels.at(-1).front + D.config.levels.at(-1).back;
  assert(Object.entries(D.traits).some(([id, t]) => t.tiers.some(x => x.n >= 6) && byTrait(id).length >= 6 && maxSlots >= 6), '六階共鳴');
  assert(D.enemies.bosses.flat().length >= 1, '首領');
  // 單場擊倒上限：敵方動數 / deathCost（＋最後一發同時擊倒），10 次做不到，十面埋伏必須是單局累計
  const tk = D.meta.achievements.find(a => a.id === 'tenKills');
  assert(!tk.earned({}, { kills: 10 }), '十面埋伏不能用單場擊倒判定');
});

// 每個成就用真正的入口（observe／battleResult／finish）觸發一次。
const triggers = {
  ricochet: r => M().battleResult(r, fakeBattle(), winRes(), stats({ maxHits: 5 }), 1, 0),
  tenKills: r => { for (let i = 0; i < 10; i++) M().battleResult(r, fakeBattle(), winRes(), stats({ kills: 3 }), 1, 0); },
  legend: r => { place(r, [shop.find(id => D.units[id].cost === 5)], 3); M().observe(r); },
  sixBond: r => { place(r, byTrait('blast').slice(0, 6)); M().observe(r); },
  noStand: r => winRun(r),
  styles: () => {
    for (const t of Object.keys(D.traits)) {
      const r = newRun(); const t2 = D.traits[t].tiers[0].n;
      place(r, byTrait(t).filter(id => D.units[id].traits.length === 1 || true).slice(0, t2)); winRun(r);
    }
  },
  firstBoss: r => M().battleResult(r, fakeBattle({ bodies: [{ team: 1, boss: true, alive: false }] }), winRes('boss'), stats(), 1, 0),
  bossAtlas: r => D.enemies.bosses.forEach((row, p) => row.forEach((_, v) =>
    M().battleResult(r, fakeBattle({ bodies: [{ team: 1, boss: true, alive: false }] }), winRes('boss'), stats(), p + 1, v))),
  firstStar: r => { place(r, [shop[0]], 3); M().observe(r); },
  scout: r => { r.shop = shop.slice(0, 20); M().observe(r); },
  roster: r => { for (let i = 0; i < 15; i += 3) { place(r, shop.filter(id => D.units[id].role !== 'back').slice(i, i + 3)); M().observe(r, { deployed: true }); } },
  collector: r => { r.items = Object.keys(D.items).slice(0, 10).map(id => RUN.makeItem(r, id)); M().observe(r); },
  arsenal: r => { r.weapons = Object.keys(D.weapons).slice(0, 5); M().observe(r); },
  trio: r => { const ids = []; for (const t of ['wall', 'swift', 'heavy']) ids.push(...byTrait(t).filter(id => !ids.includes(id)).slice(0, 2)); place(r, ids); M().observe(r); },
  streak: r => { r.streak = 5; M().battleResult(r, fakeBattle(), winRes(), stats(), 1, 0); },
  flawless: r => M().battleResult(r, fakeBattle({ deaths: [0, 3] }), winRes('battle'), stats(), 1, 0),
  bigHit: r => M().battleResult(r, fakeBattle(), winRes(), stats({ maxHit: 500 }), 1, 0),
  savings: r => { r.gold = 50; M().observe(r); }
};
D.run.ascensions.forEach((_, i) => { triggers['clear' + i] = () => { const r = newRun(i); winRun(r); }; });

test('24 個成就各自能被觸發，且不誤觸其他成就', () => {
  assert.deepEqual(Object.keys(triggers).sort(), D.meta.achievements.map(a => a.id).sort());
  for (const a of D.meta.achievements) {
    boot();
    // A1～A5 要先開；其他成就從乾淨存檔開始
    if (/^clear\d$/.test(a.id)) for (let i = 0; i < +a.id.slice(5); i++) winRun(newRun(i));
    const before = new Set(S().achievements);
    const r = newRun(0);
    triggers[a.id](r);
    assert(has(a.id), a.id + ' 沒有被觸發');
    // 背水一戰／征服 A0 必然同時解；其他成就不該連帶解鎖
    const extra = S().achievements.filter(id => id !== a.id && !before.has(id) && !/^clear\d$/.test(id) && id !== 'noStand');
    const allowed = { roster: ['scout'], scout: [], bossAtlas: ['firstBoss'], styles: ['trio'], legend: ['firstStar'], sixBond: [], trio: [] };
    assert.deepEqual(extra.filter(id => !(allowed[a.id] || []).includes(id)), [], a.id + ' 連帶解了 ' + extra);
  }
});

test('成就不會在門檻前觸發', () => {
  boot();
  const r = newRun();
  M().battleResult(r, fakeBattle({ deaths: [1, 0] }), winRes(), stats({ maxHits: 4, kills: 29, maxHit: 499 }), 1, 0);
  r.gold = 49; r.streak = 4; place(r, byTrait('blast').slice(0, 4)); M().observe(r);
  assert.deepEqual(S().achievements, []);
});

test('鎖血免死觸發過就拿不到背水一戰；中途接手的舊局也拿不到', () => {
  boot();
  let r = newRun();
  M().battleResult(r, fakeBattle(), { win: false, node: 'battle', saved: true }, stats(), 1, 0);
  winRun(r);
  assert(has('clear0') && !has('noStand'));
  r = newRun(); r.meta.fromStart = false; winRun(r);
  assert(!has('noStand'));
});

test('結算 r.meta 只記本局新成就，重複 finish 不重複記', () => {
  boot();
  const r = newRun(); winRun(r); winRun(r);
  assert.deepEqual(r.meta.achievements.sort(), ['clear0', 'noStand']);
  assert.deepEqual(S().clears, [0]);
  assert(r.meta.unlocks.includes('asc:1'));
  assert(M().unlockNames(r.meta.unlocks).length === r.meta.unlocks.length, '新解鎖都要有名稱');
});

// ---------- 2. A1～A5 解鎖鏈 ----------
test('A1～A5 需依序通關前一級', () => {
  boot();
  assert(M().unlocked('asc', 0));
  for (let i = 1; i < D.run.ascensions.length; i++) assert(!M().unlocked('asc', i), 'A' + i + ' 一開始就開了');
  for (let i = 0; i < D.run.ascensions.length - 1; i++) {
    const r = newRun(i); r.over = 'lose'; M().finish(r);
    assert(!M().unlocked('asc', i + 1), '輸了也解鎖 A' + (i + 1));
    winRun(newRun(i));
    assert(M().unlocked('asc', i + 1), '通關 A' + i + ' 沒解鎖 A' + (i + 1));
    for (let j = i + 2; j < D.run.ascensions.length; j++) assert(!M().unlocked('asc', j), '跳級解鎖 A' + j);
    assert.equal(M().condition('asc', i + 1), '通關 A' + i);
  }
});

// ---------- 3. 投資環境 ----------
const envIds = Object.keys(D.run.envs);
test('投資環境初始 10 個（不含概念股）', () => {
  boot();
  const open = envIds.filter(id => M().unlocked('env', id));
  assert.equal(open.length, 10, open.join());
  assert(open.every(id => !D.run.envs[id].concept));
  for (let s = 1; s <= 40; s++) {
    const r = RUN.newRun(s, 0, M().unlocked);
    assert.equal(r.pending.type, 'env');
    assert(r.pending.options.every(id => open.includes(id)), '開局選項出現未解鎖環境');
  }
});

test('其餘投資環境依條件解鎖，條件文字正確', () => {
  const rules = D.meta.unlocks.env;
  for (const [env, rule] of Object.entries(rules)) {
    boot();
    assert(!M().unlocked('env', env), env);
    const want = typeof rule === 'number' ? '通關 A' + rule : '完成「' + D.meta.achievements.find(a => a.id === rule).name + '」';
    assert.equal(M().condition('env', env), want);
    const r = newRun(0);
    if (typeof rule === 'number') for (let i = 0; i <= rule; i++) winRun(newRun(i));
    else triggers[rule](r);
    assert(M().unlocked('env', env), env + ' 沒有解鎖');
  }
  // 解鎖條件指到的成就都存在
  for (const t of ['opener', 'env']) for (const rule of Object.values(D.meta.unlocks[t]))
    if (typeof rule === 'string') assert(D.meta.achievements.some(a => a.id === rule), rule);
});

test('概念股需「六階共鳴」', () => {
  boot();
  const concepts = envIds.filter(id => D.run.envs[id].concept);
  assert(concepts.length > 0);
  for (const id of concepts) assert.equal(M().condition('env', id), '完成「六階共鳴」');
  // 其他成就、通關全部都拿到，概念股還是鎖著
  for (const a of D.meta.achievements) if (a.id !== 'sixBond' && !/^clear/.test(a.id)) triggers[a.id](newRun(0));
  for (let i = 0; i < D.run.ascensions.length; i++) winRun(newRun(i));
  assert(!has('sixBond'));
  assert(concepts.every(id => !M().unlocked('env', id)));
  const r = newRun(0);
  triggers.sixBond(r);
  assert(concepts.every(id => M().unlocked('env', id)));
  assert(concepts.every(id => r.meta.unlocks.includes('env:' + id)), '結算沒列出概念股解鎖');
  // 開局選項最多 1 個概念股
  for (let s = 1; s <= 40; s++) assert(RUN.newRun(s, 0, M().unlocked).pending.options.filter(id => D.run.envs[id].concept).length <= 1);
});

test('五階以下羈絆不算六階共鳴', () => {
  boot();
  const r = newRun();
  place(r, byTrait('blast').slice(0, 5)); M().observe(r);
  assert(!has('sixBond'));
});

test('新解鎖通知只列玩家選得到的項目（開局詞綴已停用）', () => {
  boot();
  const r = newRun(0); winRun(r);
  assert(r.meta.unlocks.every(id => !id.startsWith('opener:')), r.meta.unlocks.join());
});

// ---------- 4. 存檔損毀 ----------
test('存檔損毀時重置並回報（壞 JSON、錯型別、錯版本）', () => {
  const bad = ['{oops', 'null', '[]', '"x"', JSON.stringify({ v: 2 }),
    JSON.stringify({ v: 1, clears: ['a'], units: {}, traits: {}, items: [], weapons: [], bosses: [], styles: [], achievements: [], cosmetic: '' }),
    JSON.stringify({ v: 1, clears: [99], units: {}, traits: {}, items: [], weapons: [], bosses: [], styles: [], achievements: [], cosmetic: '' }),
    JSON.stringify({ v: 1, clears: [], units: { a: -1 }, traits: {}, items: [], weapons: [], bosses: [], styles: [], achievements: [], cosmetic: '' })];
  for (const raw of bad) {
    assert.equal(boot(raw), true, raw);
    assert.deepEqual(S().achievements, []);
    assert.deepEqual(S().clears, []);
    const saved = JSON.parse(store.get('fa_meta'));
    assert.equal(saved.v, 1, '重置後要寫回乾淨存檔');
  }
});

test('正常存檔讀回不重置；缺少的圖鑑欄位補空陣列', () => {
  boot();
  winRun(newRun(0));
  const raw = store.get('fa_meta');
  const legacy = JSON.parse(raw); delete legacy.envs; delete legacy.affixes;
  assert.equal(boot(JSON.stringify(legacy)), false);
  assert(has('clear0'));
  assert.deepEqual(S().envs, []);
  assert.deepEqual(S().affixes, []);
});

test('舊單局存檔已通關：遷移成通關 A0', () => {
  store.clear();
  delete require.cache[require.resolve(META_FILE)];
  require(META_FILE);
  assert.equal(M().init({ run: { over: 'win' } }), false);
  assert(has('clear0') && M().unlocked('asc', 1));
});

// ---------- 5. 圖鑑三態 ----------
test('環境／策略／詞綴三態：鎖頭 → 問號 → 獲得', () => {
  boot();
  const st = (type, id) => !M().unlocked(type, id) ? 'lock' : M().picked(type, id) ? 'ok' : 'q';
  // 環境：鎖住的是 lock；開放的未選是 q；選過是 ok
  assert.equal(st('env', 'rainbow'), 'lock');
  assert.equal(st('env', 'ice'), 'q');
  let r = newRun(); r.env = 'ice'; M().observe(r);
  assert.equal(st('env', 'ice'), 'ok');
  // 策略：到達第一個投資節點前全 lock，之後 q，選過 ok
  const sid = Object.keys(D.run.strategies)[0];
  assert.equal(st('strategy', sid), 'lock');
  r = newRun(); r.stage = D.run.planes[0].invest; M().observe(r);
  assert.equal(st('strategy', sid), 'q');
  r.strats = [sid]; M().observe(r);
  assert.equal(st('strategy', sid), 'ok');
  // 詞綴：溫和需通關 A1、兇猛需通關 A2；遇過（affixSeen）才 ok
  const soft = Object.keys(D.enemies.affixes).find(id => D.enemies.affixes[id].tier === 'soft');
  const hard = Object.keys(D.enemies.affixes).find(id => D.enemies.affixes[id].tier !== 'soft');
  assert.equal(st('affix', soft), 'lock');
  winRun(newRun(0)); winRun(newRun(1));
  assert.equal(st('affix', soft), 'q');
  assert.equal(st('affix', hard), 'lock');
  r = newRun(2); r.affixes = [soft]; r.affixSeen = false; M().observe(r);
  assert.equal(st('affix', soft), 'q', '還沒看詞綴介紹不算遇過');
  r.affixSeen = true; M().observe(r);
  assert.equal(st('affix', soft), 'ok');
  winRun(newRun(2));
  assert.equal(st('affix', hard), 'q');
});

test('角色三態位元：見過 1、上場 2、3 星 4；首領以位面:變體記錄', () => {
  boot();
  const [a, b2, c] = shop.filter(id => D.units[id].role !== 'back');
  const r = newRun();
  r.shop = [a]; M().observe(r);
  assert.equal(S().units[a], 1);
  place(r, [b2]); M().observe(r, { deployed: true });
  assert.equal(S().units[b2], 3);
  place(r, [c], 3); M().observe(r);
  assert.equal(S().units[c], 5);
  M().observe(r, { enemies: [{ id: 'boss' }, { id: 'not-a-unit' }] });
  assert(!('boss' in S().units) && !('not-a-unit' in S().units));
  M().battleResult(r, fakeBattle({ bodies: [{ team: 1, boss: true, alive: false }] }), winRes('boss'), stats(), 2, 1);
  assert(S().bosses.includes('2:1'));
  assert(M().collection() > 0 && M().collection() < 100);
});

test('收集度 100% 做得到', () => {
  boot();
  const s = S();
  for (const id of shop) s.units[id] = 7;
  for (const [id, t] of Object.entries(D.traits)) s.traits[id] = t.tiers.at(-1).n;
  s.bosses = D.enemies.bosses.flatMap((row, p) => row.map((_, v) => (p + 1) + ':' + v));
  s.items = Object.keys(D.items); s.weapons = Object.keys(D.weapons);
  s.envs = envIds; s.strategies = Object.keys(D.run.strategies); s.affixes = Object.keys(D.enemies.affixes);
  assert.equal(M().collection(), 100);
  // 羈絆最高階要真的湊得到（含徽章）
  const slots = D.config.levels.at(-1).front + D.config.levels.at(-1).back;
  for (const [id, t] of Object.entries(D.traits)) assert(t.tiers.at(-1).n <= Math.min(slots, byTrait(id).length + 3), id);
});

test('qafast／sim（bypass）不受解鎖限制、不寫存檔', () => {
  store.clear();
  delete globalThis.location;
  delete require.cache[require.resolve(META_FILE)];
  require(META_FILE);
  assert.equal(M().bypass, true);
  assert(M().unlocked('asc', 5) && M().unlocked('env', 'c_blast'));
  M().init(null); winRun(newRun(0));
  assert(!store.has('fa_meta'));
  globalThis.location = { search: '' };
});

let fail = 0;
for (const [s, name, e] of results) {
  console.log((s === 'ok' ? '✓ ' : '✗ ') + name);
  if (e) { fail++; console.log('   ' + (e.message || e).split('\n').slice(0, 4).join('\n   ')); }
}
console.log(fail ? `\n${fail} 項失敗` : `\n全部 ${results.length} 項通過`);
process.exit(fail ? 1 : 0);
