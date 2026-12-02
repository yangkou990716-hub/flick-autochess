// 獨立於單局存檔。單局欄位只保留結算通知與跨戰鬥條件。
(function (g) {
  const FA = g.FA, D = FA.DATA, M = D.meta, KEY = 'fa_meta';
  const bypass = typeof location === 'undefined' || new URLSearchParams(location.search).get('qafast') === '1';
  const lists = ['clears', 'items', 'weapons', 'bosses', 'styles', 'achievements'];
  const maps = ['units', 'traits'];
  const fresh = () => ({ v: 1, clears: [], units: {}, traits: {}, items: [], weapons: [],
    bosses: [], styles: [], achievements: [], cosmetic: '', envs: [], openers: [], strategies: [], affixes: [] });
  const discoveries = { env: 'envs', opener: 'openers', strategy: 'strategies', affix: 'affixes' };
  const norm = m => {
    for (const key of Object.values(discoveries)) {
      m[key] = Array.isArray(m[key]) ? m[key].filter(id => typeof id === 'string') : [];
    }
    return m;
  };
  const record = x => x && typeof x === 'object' && !Array.isArray(x);
  const valid = m => record(m) && m.v === 1 &&
    lists.every(k => Array.isArray(m[k]) && m[k].every(v => k === 'clears'
      ? Number.isInteger(v) && v >= 0 && v < D.run.ascensions.length : typeof v === 'string')) &&
    maps.every(k => record(m[k]) && Object.values(m[k]).every(n => Number.isInteger(n) && n >= 0)) &&
    typeof m.cosmetic === 'string';
  let state = fresh(), warning = false;
  let storage;
  try { storage = g.localStorage; } catch (e) { }
  function persist() {
    try { storage?.setItem(KEY, JSON.stringify(state)); } catch (e) { }
  }
  function add(list, id) { if (!list.includes(id)) list.push(id); }

  function read() {
    try { return storage?.getItem(KEY); } catch (e) { return null; }
  }

  function sync() {
    try {
      const latest = JSON.parse(read());
      if (valid(latest)) state = norm(latest);
    } catch (e) { }
  }

  function init(legacy) {
    if (bypass) return false;
    const raw = read();
    if (raw != null) {
      try {
        const saved = JSON.parse(raw);
        if (!valid(saved)) throw new Error('fa_meta');
        state = norm(saved);
      } catch (e) { state = fresh(); warning = true; }
    } else if (legacy?.run?.over === 'win' || (Array.isArray(legacy?.hs?.players) && legacy.hs.players.some(p => p?.run?.over === 'win'))) {
      state.clears.push(0);
      state.achievements.push('clear0');
      state.cosmetic = 'clear0';
    }
    persist();
    return warning;
  }

  function requirement(type, id) {
    const rule = M.unlocks[type]?.[id];
    if (type === 'affix') return D.enemies.affixes[id].tier === 'soft' ? 1 : 2;
    return rule ?? (type === 'env' && D.run.envs[id]?.concept ? M.conceptRequirement : null);
  }
  function unlocked(type, id) {
    if (type === 'strategy') return bypass || !!state.strategyAccess || state.strategies.includes(id);
    const rule = requirement(type, id);
    return bypass || rule == null || (typeof rule === 'number' ? state.clears.includes(rule) : state.achievements.includes(rule));
  }
  function condition(type, id) {
    if (type === 'strategy') return '到達第一個投資節點';
    const rule = requirement(type, id);
    return typeof rule === 'number' ? '通關 A' + rule : '完成「' + M.achievements.find(a => a.id === rule)?.name + '」';
  }
  const catalogs = { asc: D.run.ascensions, opener: D.run.openers, env: D.run.envs };
  function available() { // 開局詞綴已停用（v1.5），不列入「新解鎖」通知
    return Object.entries(catalogs).filter(([type]) => type !== 'opener').flatMap(([type, catalog]) => Object.keys(catalog)
      .filter(id => requirement(type, id) != null && unlocked(type, id)).map(id => type + ':' + id));
  }

  function unlockNames(ids) {
    if (!Array.isArray(ids)) return [];
    return ids.filter(id => typeof id === 'string').map(id => {
      const [type, key] = id.split(':');
      return catalogs[type]?.[key]?.name;
    }).filter(Boolean);
  }

  function update(r, facts, collect) {
    if (bypass) return;
    sync();
    const before = JSON.stringify(state), open = available();
    if (!Array.isArray(r.meta?.achievements) || !Array.isArray(r.meta?.unlocks)) {
      r.meta = { achievements: [], unlocks: [], saved: false, fromStart: false };
    }
    const progress = r.meta;
    collect(state, progress);
    for (const a of M.achievements) {
      if (state.achievements.includes(a.id) || !a.earned(state, facts)) continue;
      state.achievements.push(a.id);
      progress.achievements.push(a.id);
      if (!state.cosmetic) state.cosmetic = a.id;
    }
    progress.unlocks.push(...available().filter(name => !open.includes(name)));
    if (before !== JSON.stringify(state)) persist();
  }

  const observeUnit = (m, id, bits) => {
    if (Object.hasOwn(D.units, id) && !D.units[id].noShop) m.units[id] = (m.units[id] || 0) | 1 | bits;
  };
  function observe(r, { deployed = false, enemies = [] } = {}) {
    if (bypass) return;
    const team = FA.run.teamUnits(r), owned = r.front.concat(r.back, r.bench).filter(Boolean);
    const tiers = FA.battle.traitTiers(team.map(u => u.id), FA.battle.emblemMap(team)).active;
    const active = Object.entries(tiers).filter(([, tier]) => tier);
    update(r, {
      legend: owned.some(u => u.star >= 3 && D.units[u.id].cost === 5),
      sixBond: active.some(([, tier]) => tier.n >= 6), bonds: active.length, gold: r.gold
    }, m => {
      if (r.env && typeof r.env === 'string') add(m.envs, r.env);
      if (r.opener && typeof r.opener === 'string') add(m.openers, r.opener);
      r.shop.forEach(id => observeUnit(m, id, 0));
      enemies.forEach(u => observeUnit(m, u.id, 0));
      if (r.stage >= D.run.planes[0].invest || r.strats.length) m.strategyAccess = true;
      r.strats.forEach(id => add(m.strategies, id));
      if (r.affixSeen) r.affixes.forEach(id => add(m.affixes, id));
      owned.forEach(u => observeUnit(m, u.id, u.star >= 3 ? 4 : 0));
      if (deployed) team.forEach(u => observeUnit(m, u.id, 2));
      for (const [id, tier] of active) m.traits[id] = Math.max(m.traits[id] || 0, tier.n);
      r.items.concat(...owned.map(u => u.items)).forEach(it => add(m.items, it.id));
      r.weapons.concat(owned.map(u => u.weapon).filter(Boolean)).forEach(id => add(m.weapons, id));
    });
  }

  function battleResult(r, b, res, stats, plane, variant) {
    observe(r, { deployed: true, enemies: b.bodies.filter(u => u.team === 1 && !u.temp) });
    const facts = {
      hits: stats?.maxHits || 0, kills: stats?.kills || 0, hitDamage: stats?.maxHit || 0,
      streak: r.streak, flawless: res.win && res.node === 'battle' && b.deaths[0] === 0
    };
    update(r, facts, (m, progress) => {
      progress.saved ||= !!res.saved;
      facts.runKills = progress.kills = (Number.isInteger(progress.kills) ? progress.kills : 0) + (Number(stats?.kills) | 0);
      if (b.bodies.some(u => u.team === 1 && u.boss && !u.alive)) add(m.bosses, plane + ':' + variant);
    });
  }

  function finish(r) {
    const win = r.over === 'win';
    update(r, { cleanWin: win && r.meta?.fromStart && !r.meta.saved }, m => {
      if (!win || r.meta.legacyComplete) return;
      add(m.clears, r.asc || 0);
      const team = FA.run.teamUnits(r);
      const active = Object.entries(FA.battle.traitTiers(team.map(u => u.id), FA.battle.emblemMap(team)).active)
        .filter(([, tier]) => tier);
      const top = Math.max(0, ...active.map(([, tier]) => tier.n));
      for (const [id, tier] of active) if (tier.n === top) add(m.styles, id);
    });
  }

  function cosmetic() {
    return M.achievements.find(a => a.id === state.cosmetic && state.achievements.includes(a.id));
  }
  function equip(id) {
    sync();
    if (!state.achievements.includes(id)) return;
    state.cosmetic = id;
    persist();
  }

  function collection() {
    const units = FA.run.shopIds();
    const traits = Object.entries(D.traits);
    const bosses = D.enemies.bosses.flatMap((row, p) => row.map((_, v) => (p + 1) + ':' + v));
    const goals = [
      ...units.flatMap(id => [1, 2, 4].map(bit => !!(state.units[id] & bit))),
      ...traits.map(([id, t]) => state.traits[id] >= t.tiers.at(-1).n),
      ...bosses.map(id => state.bosses.includes(id)),
      ...Object.keys(D.items).map(id => state.items.includes(id)),
      ...Object.keys(D.weapons).map(id => state.weapons.includes(id)),
      ...Object.keys(D.run.envs).map(id => state.envs.includes(id)),
      ...Object.keys(D.run.strategies).map(id => state.strategies.includes(id)),
      ...Object.keys(D.enemies.affixes).map(id => state.affixes.includes(id))
    ];
    return Math.floor(100 * goals.filter(Boolean).length / goals.length);
  }

  if (!bypass && g.addEventListener) {
    g.addEventListener('storage', e => { if (e.key === KEY) sync(); });
  }
  FA.meta = { init, unlocked, condition, unlockNames, bypass, observe, battleResult, finish, cosmetic, equip, collection, state: () => state,
    picked: (type, id) => bypass || (state[discoveries[type]] || []).includes(id) };
})(globalThis);
