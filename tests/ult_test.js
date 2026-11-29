const assert = require('node:assert/strict');
const path = require('node:path');
for (const f of ['data/config', 'data/units', 'data/ults', 'data/traits', 'data/items', 'data/enemies', 'data/run', 'src/core/battle']) require(path.join(__dirname, '..', f + '.js'));
const { DATA: D, battle: BT } = FA;
const unit = id => ({ id, star: 1, items: [], weapon: null });
const create = id => BT.create({ pFront: [unit(id)], eFront: [unit('shield'), unit('drill')], pBack: [], eBack: [], first: 0, seed: 52 });
assert.deepEqual(Object.keys(D.units).sort(), Object.keys(D.ults).sort());
assert(new Set(Object.values(D.ults).map(u => u.type)).size >= 25);
for (const [id, u] of Object.entries(D.ults)) {
  if (D.units[id].role === 'back') {
    const b = BT.create({ pFront: [unit('shield')], eFront: [unit('shield')], pBack: [unit(id)], eBack: [], first: 0, seed: 52 });
    b.sides[0].supportUlts[0].energy = 100;
    b.shotCount = 1;
    assert(BT.launch(b, 0, -Math.PI / 2, 1, false));
    assert(b.events.some(e => e.t === 'ult' && e.id === id && e.desc === u.desc));
    assert.equal(b.sides[0].supportUlts[0].energy, 0);
    continue;
  }
  const b = create(id);
  const x = b.bodies[0];
  b.pillars = [];
  b.events = [];
  x.energy = 100;
  assert(BT.launch(b, 0, -Math.PI / 2, 0.8, true));
  assert(!b.events.some(e => e.t === 'ult'), '開場首發不可放大招');
  const next = create(id);
  next.shotCount = 1;
  next.pillars = [];
  next.bodies[0].energy = 100;
  const copy = JSON.parse(JSON.stringify(next));
  const angle = Math.atan2(next.bodies[1].y - next.bodies[0].y, next.bodies[1].x - next.bodies[0].x);
  assert(BT.launch(next, 0, angle, 0.8, false));
  assert(BT.launch(copy, 0, angle, 0.8, true));
  assert(next.events.some(e => e.t === 'ult' && e.id === id && e.desc === u.desc));
  assert.equal(next.bodies[0].energy, 0);
  if (id === 'archer') assert.equal(next.bodies.filter(o => o.ultArrow).length, 2);
  if (id === 'ironball') assert.equal(next.bodies[0].m, x.m * 3);
  if (id === 'drummer') assert.equal(next.bodies[0].stacks, next.bodies[0].ab.max);
  for (const battle of [next, copy]) { BT.runShot(battle); BT.endShot(battle); }
  assert.deepEqual(next, copy);
  assert(next.bodies.every(o => [o.hp, o.energy, o.x, o.y, o.m].every(Number.isFinite)));
  if (id === 'ironball') assert.equal(next.bodies[0].m, x.m);
}
console.log('47 隻大招驗證通過，舊旗標不影響戰鬥結果');
