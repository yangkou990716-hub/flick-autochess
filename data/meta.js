// 局外解鎖與成就。數字條件代表通關指定難度，字串條件代表完成成就。
(function (g) {
  const D = g.FA.DATA;
  const achievements = [
    ['ricochet', '五連撞', '單發撞擊敵人 5 次', (_, r) => r.hits >= 5],
    // 單場擊倒上限約 4～7（敵方動數 12、每倒一隻 -3 就結束），改為單局累計
    ['tenKills', '十面埋伏', '單局累計擊倒敵人 30 次', (_, r) => r.runKills >= 30],
    ['legend', '傳說登場', '擁有 5 費 3 星角色', (_, r) => r.legend],
    ['sixBond', '六階共鳴', '啟動需要 6 個計數的羈絆階級', (_, r) => r.sixBond],
    ['noStand', '背水一戰', '全局未觸發鎖血免死並通關', (_, r) => r.cleanWin],
    ['styles', '百家爭鳴', '以每種羈絆流派各通關一次（結局隊伍最高啟動階級，同階皆計）',
      m => Object.keys(D.traits).every(id => m.styles.includes(id))],
    ['firstBoss', '首領獵人', '擊敗任一首領', m => m.bosses.length >= 1],
    ['bossAtlas', '首領圖鑑大師', '擊敗所有首領', m => m.bosses.length >= D.enemies.bosses.flat().length],
    ['firstStar', '三星新秀', '擁有任一 3 星角色', m => Object.values(m.units).some(n => n & 4)],
    ['scout', '識才之眼', '見過 20 種角色', m => Object.keys(m.units).length >= 20],
    ['roster', '用人之道', '派 15 種角色上場', m => Object.values(m.units).filter(n => n & 2).length >= 15],
    ['collector', '裝備收藏家', '收集 10 種裝備', m => m.items.length >= 10],
    ['arsenal', '兵器專家', '收集 5 種武器', m => m.weapons.length >= 5],
    ['trio', '多才多藝', '同時啟動 3 種羈絆', (_, r) => r.bonds >= 3],
    ['streak', '勢如破竹', '連勝 5 場', (_, r) => r.streak >= 5],
    ['flawless', '毫髮無傷', '未被擊倒即贏得一場一般戰鬥', (_, r) => r.flawless],
    ['bigHit', '一擊千鈞', '單次傷害達 500', (_, r) => r.hitDamage >= 500],
    ['savings', '金庫守護者', '持有 50 金', (_, r) => r.gold >= 50],
    ...D.run.ascensions.map((_, i) => ['clear' + i, '征服 A' + i, '通關 A' + i, m => m.clears.includes(i)])
  ].map(([id, name, desc, earned], i) => ({
    id, name, desc, earned,
    color: ['#753e65', '#2a756e', '#495891', '#85502e', '#7a3f3f', '#4d6644'][i % 6]
  }));

  D.meta = {
    achievements,
    unlocks: {
      asc: Object.fromEntries(D.run.ascensions.slice(1).map((_, i) => [i + 1, i])),
      opener: { scholar: 0, gambler: 'ricochet', dualwield: 1, angelinv: 2 },
      env: { rainbow: 0, longrun: 'firstBoss', silverage: 'firstStar', warfront: 1,
        insurance: 'noStand', rotation: 2, evolve: 3, secondhand: 'savings' }
    },
    conceptRequirement: 'sixBond'
  };
})(globalThis);
