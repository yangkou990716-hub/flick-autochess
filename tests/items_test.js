// 裝備／武器資料檢查：node tests/items_test.js
// 1. 每個詞條（affix、武器 mods、武器 fx 與其子欄位）在 src/core/battle.js 真的有被讀取，且有顯示文字（沒有死欄位、沒打錯 key）
// 2. 合成表：基礎裝備任兩件（不同）都恰好合成 1 件進階裝備，進階配方只用基礎裝備
// 3. 說明文字：武器 desc 列出的數字＝實際數值；道具 desc 的數字＝實際設定
// 4. 實際裝上去：makeItem 骰出的值在範圍內，battle.create 後棋子數值有照詞條改變
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
for (const f of ['data/config', 'data/units', 'data/ults', 'data/traits', 'data/items', 'data/enemies', 'data/run', 'src/core/battle', 'src/core/run']) require(path.join(root, f + '.js'));
const { DATA: D, battle: BT } = FA;
const src = fs.readFileSync(path.join(root, 'src/core/battle.js'), 'utf8');
const items = Object.fromEntries(Object.entries(D.items).filter(([, I]) => I.tier !== 'emblem')), weapons = D.weapons, MT = D.modText;
let n = 0; const fails = []; const ok = (c, msg) => { n++; if (!c) fails.push(msg); };

// ---- 1. 詞條 key 都有被讀取 ----
const modKeys = new Set([...src.matchAll(/mods\.(\w+)/g)].map(m => m[1]));
for (const [id, I] of Object.entries(items)) {
  ok(I.name && I.icon && ['base', 'adv'].includes(I.tier), `${id} 缺 name/icon/tier`);
  for (const [k, v] of Object.entries(I.affix)) {
    ok(modKeys.has(k), `裝備 ${id} 的詞條 ${k} 在 battle.js 沒被讀取（死欄位或打錯）`);
    ok(MT[k], `裝備 ${id} 的詞條 ${k} 沒有顯示文字（data/traits.js modText）`);
    ok(Array.isArray(v) && v.length === 2 && v[0] <= v[1] && v[0] >= 0, `裝備 ${id}.${k} 範圍要是 [min,max]`);
  }
}
for (const [id, W] of Object.entries(weapons)) {
  ok(W.name && W.icon && typeof W.desc === 'string', `${id} 缺 name/icon/desc`);
  for (const k in W.mods) { ok(modKeys.has(k), `武器 ${id} 的 mods.${k} 沒被讀取`); ok(MT[k], `武器 ${id} 的 mods.${k} 沒有顯示文字`); }
  for (const [k, v] of Object.entries(W.fx)) {
    ok(new RegExp(`fx\\.${k}\\b`).test(src), `武器 ${id} 的 fx.${k} 在 battle.js 沒被讀取`);
    if (v && typeof v === 'object') {
      // 子欄位：fx.k.sub 直接讀，或 const x = ...fx.k 之後讀 x.sub
      const alias = [...src.matchAll(new RegExp(`const (\\w+) = [^;\\n]*fx\\.${k}\\b`, 'g'))].map(m => m[1]);
      for (const sub in v) ok(new RegExp(`fx\\.${k}\\.${sub}\\b`).test(src) || alias.some(a => new RegExp(`\\b${a}\\.${sub}\\b`).test(src)), `武器 ${id} 的 fx.${k}.${sub} 沒被讀取`);
    }
  }
}

// ---- 2. 合成表 ----
const base = Object.keys(items).filter(k => items[k].tier === 'base'), adv = Object.keys(items).filter(k => items[k].tier === 'adv');
ok(base.length === 4, '基礎裝備應為 4 件');
for (const a of adv) { const r = items[a].recipe; ok(r && r.length === 2 && r.every(x => base.includes(x)) && r[0] !== r[1], `進階 ${a} 配方要是 2 件不同基礎裝備`); }
for (let i = 0; i < base.length; i++) for (let j = i + 1; j < base.length; j++) {
  const hit = adv.filter(a => items[a].recipe.includes(base[i]) && items[a].recipe.includes(base[j]));
  ok(hit.length === 1, `${items[base[i]].name}＋${items[base[j]].name} 應恰好合成 1 件（現在 ${hit.length}）`);
  // 實際走 run.equip：角色身上有 i，裝 j → 合成
  const r = { rng: { s: 7 }, front: [{ id: 'shield', star: 1, items: [FA.run.makeItem({ rng: { s: 3 } }, base[i])], weapon: null }], back: [], bench: [], items: [FA.run.makeItem({ rng: { s: 5 } }, base[j])] };
  const res = FA.run.equip(r, 0, { zone: 'front', i: 0 });
  ok(res === 'combine' && r.front[0].items.length === 1 && r.front[0].items[0].id === hit[0], `run.equip 合成 ${base[i]}+${base[j]} 失敗`);
}

// ---- 3. 說明文字數值 ----
const nums = s => (s.match(/\d+(?:\.\d+)?/g) || []).map(Number);
const pc = v => Math.round(Math.abs(v) * 100);
for (const [id, W] of Object.entries(weapons)) {
  const m = W.mods, f = W.fx, must = [], d = W.desc;
  if (m.atkPct) must.push(`攻擊+${pc(m.atkPct)}%`);
  if (m.speedPct) must.push(`速度+${pc(m.speedPct)}%`);
  if (m.massPct) must.push(`重量${m.massPct < 0 ? '-' : '+'}${pc(m.massPct)}%`);
  if (m.bounces) must.push(`+${m.bounces}`);
  if (f.everyN) must.push(`第 ${f.everyN.n} 次`);
  if (f.freezeEvery) must.push(`第 ${f.freezeEvery} 次`);
  if (f.poisonHit) must.push(`${f.poisonHit.turns} 回合`);
  if (f.chainHit) must.push(`${f.chainHit.n} 隻`);
  if (f.glide) must.push(`-${pc(1 - f.glide)}%`);
  if (f.exposeHit) must.push(`+${pc(f.exposeHit.amp)}%`, `${f.exposeHit.turns} 回合`);
  for (const s of must) ok(d.includes(s), `武器 ${id} 說明「${d}」缺「${s}」`);
  // 說明裡的每個數字都要對得上實際值
  const allowed = new Set(must.flatMap(nums));
  for (const x of nums(d)) ok(allowed.has(x), `武器 ${id} 說明「${d}」的 ${x} 對不上實際數值`);
}
for (const [id, X] of Object.entries(D.consumables)) {
  const allowed = new Set([1, X.maxCost, X.pick].filter(v => v != null && v < 99));
  for (const x of nums(X.desc)) ok(allowed.has(x), `道具 ${id} 說明「${X.desc}」的 ${x} 對不上`);
  if (X.maxCost && X.maxCost < 99) ok(X.desc.includes(`≤${X.maxCost} 費`), `道具 ${id} 說明缺費用上限`);
  if (X.pick) ok(X.desc.includes(`${X.pick} 選 1`), `道具 ${id} 說明缺 ${X.pick} 選 1`);
  ok(X.tier == null || Object.values(items).some(I => I.tier === X.tier), `道具 ${id} 的 tier ${X.tier} 沒有對應裝備`);
}

// ---- 4. 實際生效 ----
const unit = (items_, weapon) => ({ id: 'shield', star: 1, items: items_, weapon });
const body = (items_, weapon) => BT.create({ pFront: [unit(items_, weapon)], eFront: [unit([], null)], pBack: [], eBack: [], first: 0, seed: 11 }).bodies[0];
const plain = body([], null);
const field = { atkPct: ['atk', 'mul'], hpPct: ['maxHp', 'mul'], speedPct: ['speed', 'mul'], massPct: ['m', 'mul'], bounces: ['bounces', 'add'], wallAdd: ['wallAdd', 'add'], lifesteal: ['lifesteal', 'add'], blastR: ['blastR', 'set'], blastMult: ['blastMult', 'set'] };
const near = (a, b) => Math.abs(a - b) < 1e-6 * Math.max(1, Math.abs(b));
const check = (who, mods, x) => {
  for (const [k, v] of Object.entries(mods)) {
    const F = field[k]; ok(F, `${who} 的 ${k} 沒有對應的實際欄位檢查`); if (!F) continue;
    const [key, how] = F, want = how === 'mul' ? plain[key] * (1 + v) : how === 'add' ? plain[key] + v : v;
    ok(near(x[key], key === 'm' ? Math.max(0.3, want) : want), `${who} 的 ${k}=${v} 沒套到棋子（${key}: ${x[key]} ≠ ${want}）`);
  }
};
for (const id of Object.keys(items)) {
  for (let s = 1; s <= 20; s++) {
    const it = FA.run.makeItem({ rng: { s } }, id);
    for (const [k, [a, b]] of Object.entries(items[id].affix)) ok(it.rolls[k] >= a - 0.005 && it.rolls[k] <= b + 0.005, `${id}.${k} 骰出 ${it.rolls[k]} 超出範圍`);
    if (s === 1) check('裝備 ' + id, it.rolls, body([it], null));
  }
}
for (const [id, W] of Object.entries(weapons)) {
  const x = body([], id);
  check('武器 ' + id, W.mods, x);
  ok(JSON.stringify(x.fx) === JSON.stringify(W.fx), `武器 ${id} 的 fx 沒套到棋子`);
  if (W.fx.glide) ok(near(x.fricMul, plain.fricMul * W.fx.glide), `武器 ${id} glide 沒套到`);
}
if (fails.length) { console.error(fails.join('\n')); assert.fail(`items_test：${fails.length} 項失敗`); }
console.log(`items_test OK（${n} 項檢查；裝備 ${Object.keys(items).length} 件、武器 ${Object.keys(weapons).length} 把）`);
