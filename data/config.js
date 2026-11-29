// 全域設定（數值都在這裡調）
(function (g) {
  const FA = g.FA = g.FA || {}; FA.DATA = FA.DATA || {};
  FA.DATA.config = {
    arenaR: 300, dt: 1 / 120, friction: 0.62, linDecel: 28, stopV: 6, maxSimSec: 12,
    maxLaunch: 1000, dmgSpeedRef: 400, hitFlat: 1.45, speedDmgTypes: ['heavyPush', 'glide'], speedDmgMul: 1.3, hpMul: 1.6, minHitSpeed: 60, wallBonusPer: 0.25, baseBounces: 2,
    // hpMul：全體（含首領）生命倍率，拉長每場發數
    restitution: 1.0, wallRest: 0.97,
    // 碰撞手感（v1.4）：完全彈性＋動量守恆；massExp 壓縮輕重差距（有效質量＝m^massExp），輕棋子撞重棋子也推得動，被撞的飛得更遠
    massExp: 0.6,
    fullPowerAt: 0.95, fullPowerBonus: 0.15, // 力道：拉滿 95% 以上為「全力」，速度 +15%
    turnsEach: 5, roundsEach: 2, bossRoundsAdd: 1,
    // 戰鬥規則（參考豹豹碰碰大作戰）：一輪內雙方交替、每隻都動一次才換輪；雙方各有總動數，每彈一次 -1，
    // 棋子被打倒在出生點滿血復活但該方動數再扣 deathCost；對方動數先歸零就贏
    movesEach: 12, bossMovesAdd: 4, deathCost: 3, bossDeathCost: 6, spikeWall: 0.04, // spikeWall：牆面尖刺規則每次撞牆扣最大生命比例
    arena: { w: 560, h: 840 }, // 直式長方形場地（世界座標）
    // 障礙柱：[x(半寬比例), y(半高比例), 半徑(半寬比例), ring 泳圈柱加速加攻 / spike 尖刺柱受傷]
    pillarLayouts: [
      [[-0.55, 0, 0.08, 'ring'], [0.55, 0, 0.08, 'ring']],
      [[0, 0, 0.1, 'spike'], [-0.6, -0.22, 0.07, 'ring'], [0.6, 0.22, 0.07, 'ring']],
      [[-0.5, 0, 0.08, 'spike'], [0.5, 0, 0.08, 'spike'], [0, 0, 0.08, 'ring']],
      [[0, -0.2, 0.07, 'ring'], [0, 0.2, 0.07, 'ring'], [-0.65, 0, 0.06, 'spike'], [0.65, 0, 0.06, 'spike']]
    ],
    // 大招：能量滿 100 可發動（彈射時、撞到敵人、被撞都會充能）
    ult: { max: 100, start: 38, gainLaunch: 32, gainHit: 11, gainHurt: 21, gainSupport: 21 }, // start 開場能量
    squadHp: 80, winHeal: 2, lastStand: 1, // 開局 80 血；贏 +2（上限 80）；一次鎖一血免死
    startGold: 8, baseIncome: 5, interestPer: 10, interestMax: 5,
    streak: [[2, 1], [4, 2], [6, 3]],
    rerollCost: 2, xpCost: 4, xpGain: 4, xpPerRound: 2,
    // 等級（C7）：7 級，前台 3→6、後台 1→4；odds 每列對應一級（1～5 費機率，合計 100）
    levels: [
      { xp: 0, front: 3, back: 1 },
      { xp: 4, front: 3, back: 2 },
      { xp: 10, front: 4, back: 2 },
      { xp: 20, front: 4, back: 3 },
      { xp: 34, front: 5, back: 3 },
      { xp: 52, front: 6, back: 3 },
      { xp: 76, front: 6, back: 4 }
    ],
    odds: [[75, 25, 0, 0, 0], [60, 30, 10, 0, 0], [45, 33, 20, 2, 0], [30, 38, 25, 7, 0], [20, 30, 33, 15, 2], [15, 22, 30, 25, 8], [10, 15, 25, 32, 18]],
    maxBack: 4, // ---- 經濟擴充 ----：後台格數（舊存檔 back 只有 3 格，lv() 會補齊）
    // ---- 經濟擴充 ----：商店道具格（每節點 chance 機率出現 1 格，pool：道具 id → 價格）
    shopCons: null, // 商店道具格（原本 10% 出冶金爐 3 金）：使用者決定不在商店賣；要恢復改回 { chance: 0.1, pool: { furnace: 3 } }
    // 升星生命沿用 starMult，攻擊可用 starAtk 覆蓋；舊設定兩者共用 starMult。
    starMult: [1, 1.23, 1.42], starAtk: [1, 1.23, 1.44],
    shopSize: 5, benchSize: 6, maxItems: 3, maxFront: 7,
    lossDamage: { base: 3, perEnemy: 2, perStage: 0.4 }, // 舊公式；落敗扣血改依敵方剩餘動數（見 run.endBattle）
    dropChance: 0.35,
    farCap: 5, dodgeCap: 0.5 // 狙擊：助跑加成最多 5 段（500 距離）；幽影：閃避上限
  };
})(globalThis);
