# Stardust Kart 星塵卡丁

**線上試玩：<https://bernie1028.github.io/stardust-kart/>**

單機道具競速賽車遊戲。TypeScript、Three.js、Vite，所有模型、貼圖、音樂與音效都由程式產生，沒有外部素材。

## 執行

```bash
npm install
npm run dev        # 開發，網址會顯示在終端機
npm run build      # 產出 dist/，可放在任何靜態網站空間
npm run preview    # 預覽正式版
```

需要支援 WebGL 2 的瀏覽器，可用鍵盤、標準配置的手把或觸控操作。手機與平板建議橫放；在桌面瀏覽器網址加上 `?touch=1` 可檢視觸控介面。

## 內容

- 大獎賽（兩個盃賽各四場積分，可中途離開再繼續；各盃賽與難度有獎盃與三顆星，賽後有頒獎典禮）、單場競速、計時挑戰（含自己的幽靈車）
- 八條賽道，各有岔路與獨立主題；任一盃賽奪冠後開放左右相反的鏡像賽道；八名能力不同的車手；十種道具；三種難度
- 三段甩尾集氣、起跑加速、尾流、跳台特技、金幣

## 操作

| 動作 | 鍵盤 | 手把 | 觸控 |
| --- | --- | --- | --- |
| 加速 / 煞車倒車 | ↑ W / ↓ S | A、RT / B、LT | 自動加速 / 「煞車」 |
| 起跑加速 | 倒數「1」後踩油門 | 同左 | 倒數「1」後按住「起跑」 |
| 轉向 | ← → / A D | 左類比 | 搖桿往左右推 |
| 小跳、甩尾、空中特技 | 空白鍵、Shift | RB | 「甩尾」 |
| 使用道具（按住煞車則往後） | E、X、Enter | X、LB | 點道具鈕；往下滑再放開則往後 |
| 看後方 | Q、C | Y | 道具鈕往下滑並按住 |
| 暫停 | Esc、P | Start | 右上角按鈕 |

觸控介面依最後使用的裝置自動顯示或隱藏。設定可調整轉向靈敏度，以及對調左右手。支援震動的手把與手機會有震動回饋，可在設定中關閉。

## 測試

```bash
npm test                 # 全部測試，含重播比對
npm run coverage         # 覆蓋率，core / data / sim 門檻 80%
npm run build && npm run e2e   # 以已安裝的 Chrome 實際開啟正式版（SOFTWARE=1 可重現 CI 的軟體繪圖）
bash tests/report.sh     # 各賽道的平衡報表（勝率、撞牆、道具使用）
SKILL=coral-bay npx vitest run tests/skill.test.ts --disable-console-intercept   # 各程度玩家的名次
BALANCE=1 npx vitest run tests/balance.test.ts --disable-console-intercept      # 手感與平衡數據
```

刻意修改手感後，重播基準需要更新：

```bash
UPDATE_REPLAY=1 npx vitest run tests/replay.test.ts
```

推到 main 或開 PR 時，GitHub Actions 會執行單元測試與瀏覽器測試；全部通過後，main 才會自動部署。

架構、擴充方式與移植說明請見 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)。
