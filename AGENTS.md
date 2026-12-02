# 交接說明（給 ChatGPT／Codex、Gemini 或任何接手的 AI）

最後更新：2026-12-02，版本 fa-v80（main 4ccb58b 之後）。

## 專案
彈射自走棋：貨幣戰爭的商店經營 × 豹豹碰碰大作戰的彈射碰撞，回合制，iPhone 橫屏手機網頁遊戲（PWA）。
- 線上版：https://yangkou990716-hub.github.io/flick-autochess/
- 規格以 `docs/規格書.md` 為準；要改規格先問使用者。

## 使用者的規矩
- 用繁體中文，直接、精簡，不要奉承。
- 每次先拉最新 main 再改，只改需要的檔案，不要整份重寫。
- 做新功能前先查 GitHub 有沒有現成開源專案可用。
- 介面一律照「貨幣戰爭」實際畫面排，改之前先找截圖對照；戰鬥手感照「豹豹碰碰大作戰」。
- 畫面要清爽：不放零碎說明小字，資訊收進詳情或「本局詞條」。

## 檔案地圖
- `index.html`、`style.css`、`style-art.css`：版面與樣式
- `src/main.js`：單人流程、商店、備戰、彈窗、圖鑑
- `src/core/battle.js`：物理與傷害（必須可重現，連線靠它比對 hash）
- `src/core/run.js`：一局的路線、經濟、上場規則（同名不能上場兩隻：dupOnField）
- `src/ui/render.js`：戰鬥畫面（PIECE_SCALE=1.5、果凍動畫、池畔淡化）
- `src/ui/anim.js`：介面動畫
- `src/online.js`、`src/league.js`：連線 1v1、連線自走棋（Firebase RTDB）
- `src/netmock.js`：測試用假 Firebase，會照正式規則拒絕多餘欄位
- `data/`：所有數值（config、units、ults、traits、run、meta）
- `sw.js`：改任何檔案都要把 `VERSION` 加 1（目前 'fa-v81'），新檔案要加進 FILES

## 重要規則（容易改壞）
- 碰撞傷害：只有「輪到的一方」造成傷害；力道不影響傷害（攻擊 × config.hitFlat 1.45），只有 config.speedDmgTypes 的角色照速度算。
- Firebase moves 只收 g/r、n、by、idx、angle、power、ult、tap，多一個欄位整筆被拒（以前就是這樣導致連線第二發出不了手）。
- 大招：每隻專屬（data/ults.js），能量滿自動放，沒有按鈕。

## 測試（改完一定要跑）
```
python3 -m http.server 8891   # 另開 8765、8851 給其他測試
python3 tests/full_smoke.py /tmp/out a0,ios
python3 tests/visual_qa.py          # 四種尺寸文字溢出／重疊，最小字 10px
python3 tests/online_e2e.py; python3 tests/league_e2e.py; python3 tests/touch_online_e2e.py
node sim/simulate.js 1000 1         # 平衡：角色勝率目標 45～55%
```
league_e2e 在電腦忙時可能超時，單獨重跑即可。

## 待辦
1. 美術第二步：先做風格板（線條粗細、陰影方向、配色、圓角），再照風格板重畫不統一的素材。
2. 使用者 iPhone 連線「第二發出不了手」已修（畫布 touch-action:none＋拿掉 useUlt 欄位），使用者還沒實機確認。
3. 平衡持續觀察：新碰撞規則下各角色勝率。

## 多個 AI 一起做時
- 一個任務開一個分支、一個 PR，不要直接推 main。
- 同時做的任務盡量不要改同一個檔案（尤其 src/main.js、style-art.css），避免衝突。
- 合併前先 rebase 最新 main，再跑一次測試；sw.js 的 VERSION 以合併當下最新的再加 1。
4. 戰鬥標籤：已做「靠太近往下錯開」（render.js labDy），但碰撞瞬間棋子被撞飛、或上方棋子的大招名仍可能蓋到數值；橫屏旋轉模式（V.rot）沒做避讓。
