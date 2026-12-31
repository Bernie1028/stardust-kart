# 架構說明

## 分層

```
app      流程與組裝：Game、RaceSession、輸入、存檔、幽靈車
ui       選單與 HUD（HTML / CSS）
render   畫面（Three.js）      audio   音樂與音效（Web Audio）
          └────── 只讀取 sim 的狀態，並訂閱它的事件 ──────┘
sim      比賽模擬：賽道、車輛物理、道具、AI、排名、積分
data     角色、道具、難度、賽道（純資料）
core     數學、亂數、事件匯流排、固定步長迴圈
```

相依方向只能由上往下。`sim` 不知道畫面與聲音的存在，只透過 `EventBus<SimEvent>` 對外說明發生了什麼事。

## 三條規定

由 `tests/portability.test.ts` 與 `tests/replay.test.ts` 自動檢查。

1. **`sim/` 不引用 Three.js**，向量運算也不行，並且不使用瀏覽器 API。
2. **`data/` 只放可以轉成 JSON 的純資料**，不含函式與類別。
3. **重播比對**：固定種子與輸入，軌跡必須在容許誤差內與基準檔一致。

## 核心決定

| 決定 | 原因 |
| --- | --- |
| 模擬固定 60Hz，畫面內插 | 60、120、144Hz 螢幕手感一致，結果可重現 |
| 賽道以解析式查詢（Ribbon），不做網格碰撞 | 每台車每步的成本固定，且不會卡在三角形接縫 |
| 亂數一律來自 `Rng` | 重播與測試需要可重現；只有畫面與音色的裝飾可用 `Math.random` |
| AI 只能輸出 `KartInput` | 與玩家受相同物理限制 |
| 註冊表使用 `Record<Id, …>` | 新增道具或主題時漏寫實作會編譯失敗 |

### 可變狀態的例外

設定資料、積分、存檔都是不可變的，更新時建立新物件。`Kart`、道具實體與粒子則會原地修改：它們每秒更新 60 次以上，若每次配置新物件，垃圾回收會造成掉幀。修改只發生在 `sim` 的 step 內，`render` 與 `audio` 不得寫入。

## 一個影格

1. `FixedLoop` 依經過時間執行 0 到數次 `RaceSession.step`
2. `InputManager.sample` → `RaceWorld.step`：AI、物理、碰撞、道具、排名，並發出事件
3. 事件同步觸發粒子、鏡頭晃動、音效與 HUD 提示
4. `RaceView.update(alpha)` 內插車輛位置，`Stage.render` 執行後製；影格過慢時自動降低解析度，若降低後沒有變快（例如省電模式鎖 30fps）就還原

若更新途中發生例外，`FixedLoop` 會停止並呼叫 `onError`，由 `Game.fail` 顯示重新載入的畫面；不等待的流程一律以 `Game.run` 執行，失敗時走同一條路。

## 新手教學

`app/Coach` 依車輛狀態決定此刻該提示什麼，不碰畫面；`ui/coachText` 依最後使用的裝置轉成文字。甩尾與道具各成功 2 次後不再提示，進度存在存檔的 `lessons`。賽後建議與降低難度的條件在 `app/advice`。

## 對手駕駛

`sim/ai/AiDriver` 選目標點、走線與道具；`sim/ai/DriftPlanner` 決定何時甩尾、集到第幾階與方向盤角度。難度參數在 `data/difficulty.ts`：`aiDrift` 是每個彎願意甩尾的機率，`aiSkill` 影響集氣階級與反應，`aiPace` 是極速倍率，`rubberBand` 是追趕強度。調整後用 `SKILL=賽道編號 npx vitest run --disable-console-intercept tests/skill.test.ts` 看三種程度玩家在各難度的名次。

## 大獎賽、獎盃與星星

- 盃賽定義在 `data/tracks/index.ts` 的 `GRAND_PRIX`（星塵盃、奇境盃），一開始就都能玩；`TRACKS` 由它展開。`app/gpRules` 由賽程判斷進度屬於哪個盃賽，並以 `resultKey` 產生獎盃與星星的存檔鍵：星塵盃只用難度，其他為「盃賽/難度」，因此只有一個盃賽時的存檔可直接沿用。未完成的進度只保留一份，另開大獎賽並跑完第一戰後會取代。
- 每場一結束，`Game` 就把 `GrandPrix.snapshot()` 寫入存檔的 `grandPrix`；標題畫面以 `GrandPrix.restore` 接續。難度與車手存在這次大獎賽裡，不受選單目前的選擇影響。中途離開的那一戰要重新跑。
- `SaveData` 只檢查格式；賽程或車手名單改版而無法接續時，`restore` 回傳 null，視同沒有進度。
- `app/goals` 決定結算結果與下一個目標：獎盃看總名次，星星看總積分（門檻是 `data/difficulty.ts` 的 `GP_STARS`），各自保留最佳成績。
- 選單只放當下決定用得到的資訊：獎盃與下一顆星在大獎賽的難度列，計時卡片只列下一面獎牌（完整門檻在開場畫面），鏡像開關解鎖後才出現，選項說明在切換時才顯示。顏色固定：白色為已選、黃色為鍵盤焦點、紅色為主要動作。
- 頒獎典禮由 `render/PodiumView` 繪製，成績面板是 `ui/screens/race.ts` 的 `podiumScreen`。

## 上下雙層路線

高架是一條 `bridge` 岔路，路線與主線上下重疊。設計時須遵守（由 `tests/track.test.ts` 與 `tests/doubleDeck.test.ts` 檢查）：重疊處不是高度一致，就是至少相隔 8 公尺；沒有護欄的路段下方必須有主線。車輛衝出無護欄的邊緣時，`Track.updateCursor` 會改由主線接手，因此會落在下層繼續跑。

## 翻滾跑道

賽道資料的 `roll` 指定主線上哪一段繞前進方向翻滾 360 度。這只是畫面效果：模擬、AI、小地圖與紀錄都把它當成平路，因此調整它不需要更新 `revision`。

`render/track/RoadRoll.ts` 是唯一的換算來源，`frameAt` 把平路座標換成翻滾後的位置與方向。路面模型由 `bendGeometry.ts` 切細後彎曲；車輛、幽靈車、道具、粒子、胎痕與追尾鏡頭則在每幀繪製時換算。日後在路面上新增會動的東西，也要經過 `carry`、`mapPoint` 或 `frameAt`。路段須避開岔路、斷橋、無護欄處、跳台、滾動障礙與起跑區（由 `tests/roadRoll.test.ts` 檢查）。

## 路段機關

賽道資料有四種選填的路段規則，沒填的賽道行為與紀錄都不受影響：

- `flows`：水流或輸送帶，沿路推動貼地的車，不改變車速；可只佔路面一側，負值為逆向。
- `hammers`：定時落下的重錘，深海主題的外觀是由隧道拱頂降下的石柱；位置只由比賽時間決定；是否打中依錘頭實際高度判斷，與畫面一致。
- `crossings`、`burrows`：橫越路面的乳牛與隨機探頭的土撥鼠（`sim/race/animals.ts`）。土撥鼠只能設在土地上：`side` 為主線彎道內側的草地，`branch` 為泥土岔路。體型刻意放大，並在探頭前噴出高過車手的土塊；改動尺寸或位置時，要以追尾鏡頭確認一秒車程外看得清楚。時刻與位置由比賽種子決定，計時挑戰固定種子，成績才能比較。撞上會停住 `STOP_TIME` 秒，不掉金幣；飛射道具打到動物會消耗掉，炸彈則引爆（`Animals.strike`）；乳牛通道處的圍欄自動改為柵門。
- 岔路接合處的外觀由 `render/track/junction.ts` 負責：頂點帶有「在另一條路的哪個位置」，像素依此裁切路面、路肩與護欄。新增沿路鋪設的模型若會穿過路口，傳入 `join` 並以 `clipAtJoin` 包住材質。
- `gearGates`：立在斷口中央的巨大齒輪，車輛由跳台起飛後從轉動的窗口穿過；撞上實心部分會彈回並掉進斷口，在對岸重生。跳台前要鋪滿加速板，停下等待的車才飛得過去。轉角只由比賽時間決定，畫面與判定共用 `gearAngle`。對手由 `sim/ai/GearPlanner` 估計抵達時間，在助跑前選好路線或放慢等待；改動跳台或加速板的位置後，要重新量測 `RUN_TIME`。
- `lightGravity`：低重力路段，只作用於主線；甩尾小跳維持一般重力。

相關常數在 `sim/track/zones.ts`、`sim/race/hammers.ts` 與 `sim/race/gearGate.ts`，刻意不放進 `TUNING`，以免舊紀錄失效。外觀在 `render/track/MechanicProps.ts`。

奇境盃的四條賽道使用這些機關，各有專屬主題與場景（春天花田、深海遺跡、巨型鐘錶內部、太空站），音樂暫時沿用現有曲目（`audio/themeSong.ts`）。`tests/trackRules.test.ts` 檢查掉落次數、岔路秒差與機關規則。

### 主題與場景

- `render/traits.ts` 列出各主題的特性：有沒有地形、護欄樣式、水下光紋、路面花紋等。新增主題時漏填任何一處都會編譯失敗。
- 環境粒子在 `render/fx/ambient/`：位置全由時間與亂數在 GPU 推算，不逐顆更新；會避讓經過的車輛，暫停時靜止。用到 `uNoise` 的樣式（蒸汽、噴流、火焰）必須由呼叫端傳入貼圖。
- 天候效果（雪、風沙、浪花、炊煙）的樣式在 `fx/ambient/weather.ts`，擺放由 `scenery/weather.ts` 協助；數量依畫質與「減少動態效果」調整，位置不得落在岔路入口，以免洩漏捷徑。貼地的風沙與吹雪是沿路面鋪設的薄層（`groundDrift.ts`），不是粒子。
- 輪胎煙塵由 `kart/tyreSpray.ts` 依行駛距離產生，種類由路面決定；新場地可在該檔加上專屬顏色，否則使用地面色。
- 齒輪一律經由 `scenery/gears.ts`：半徑由齒數換算（`fitRadius`），節距才會一致；從動輪轉角用 `meshedAngle` 推算，保證齒對齒槽。`tests/gears.test.ts` 檢查咬合、轉向與轉速比。
- 深海隧道的石塊由 `abyssTunnel.ts` 產生，`tests/abyssTunnel.test.ts` 檢查不會伸進車輛與鏡頭的空間。

## 鏡像賽道

鏡像賽道由 `data/tracks/mirror.ts` 從原賽道換算（座標、左右側與橫向位置反轉），不另外維護資料；`revision` 與獎牌門檻沿用原賽道，紀錄與幽靈車則以 `-mirror` 編號分開保存。任一盃賽、任一難度拿到金盃就解鎖，由獎盃推算（`app/goals.ts`），沒有額外存檔欄位。賽道資料新增與左右有關的欄位時，`mirrorOf` 也要一起處理。

## 計時挑戰的獎牌與示範車

門檻在 `data/medals.ts`，獎牌由最佳時間換算，不另外存檔。示範幽靈車由 `app/demoGhost` 在載入時以熟練的電腦車手跑出走線，再調整播放速度，剛好在目標獎牌的時間抵達，因此不必隨手感或賽道改版重錄。`tests/medals.test.ts` 以不同程度的車手檢查門檻，失敗時重訂數值。

## 計時紀錄的版本

紀錄與幽靈車附有「手感版本.賽道版本」，與目前不符就不採用，並在下次開啟遊戲時由 `SaveStore` 從玩家的設備刪除；設定與獎盃不受影響。超過 `RETENTION_DAYS`（180 天）沒開啟遊戲，下次開啟時所有本機資料都會刪除；localStorage 沒有內建期限，玩家不再開啟就無法清除。清理只處理 `stardust-kart/` 開頭的鍵，因為同網域可能有其他網站的資料。改動路線或場上物件時把該賽道的 `revision` 加 1；改動手感時把 `HANDLING_REVISION` 加 1。`tests/revision.test.ts` 會在內容變了卻忘記更新時失敗。

## 輸入

鍵盤、手把與觸控都由 `InputManager` 轉成同一個 `KartInput`，`sim` 不知道輸入來自哪裡。

- `TouchInput` 只處理手勢運算，不碰 DOM，因此可以直接測試；`TouchControls` 負責畫面元件，並把指標事件轉交給它。
- `InputAssist` 是玩家專用的按鍵容錯：提早按下的道具保留 0.25 秒，跳台上按下的甩尾留到離地時做特技。它只整理輸入、不改規則，因此對手、重播與計時紀錄不受影響。
- `InputMode` 依最後使用的裝置切換介面。桌面瀏覽器可用 `?touch=1` 強制顯示觸控介面。

## 聲音與震動

- 音訊執行緒來不及計算時，所有聲音會一起消失，而瀏覽器仍回報播放中，`PlaybackKeeper` 偵測不到，因此運算量要壓低：`music/NoteBank` 在換曲時把每種音符先合成一次，之後只播放片段，準備好之前才即時合成；聽不到的引擎聲會停止運算；觸控裝置使用較大的音訊緩衝。新增樂器時，`SEND_LEVEL` 與 `TAIL` 要一起填。
- `raceBus`（引擎與比賽音效）→ `sfxBus`（加上介面音效）→ 限幅器。暫停時只靜音 `raceBus` 並調低配樂；離開頁面才停止整個 `AudioContext`。
- 遊戲只透過 `GameAudio` 使用聲音。聲音可有可無：無法建立音訊時改為無聲，播放途中故障則略過那個聲音，都不會中斷比賽。
- 切換耳機、來電或系統通知可能打斷音訊，`PlaybackKeeper` 會定期檢查並自動恢復；恢復播放一律經過它，不要直接呼叫 `context.resume()`。
- `RaceAudio` 處理一次性事件，`StatusCues` 處理玩家身上持續中的狀態（稜鏡、彗星、泡泡盾、尾流、逆向）。
- 完賽與號角的短樂句以 C 大調撰寫，播放時依 `tonicOffset` 移到該曲主音。
- `app/Haptics` 的 `rumbleFor` 決定哪些事件要震動與強弱，再依最後使用的裝置送到手把或手機。iPhone 的瀏覽器沒有震動功能，設定中不顯示該選項。

## 光影

- `render/shading.ts` 是修改 Three.js 內建著色器的唯一入口：限制最高亮度、讓霧氣朝太陽染色、車輛輪廓光與淡出。升級 Three.js 時先檢查這個檔案。
- 碰撞回饋一律透過 `sim/impacts` 的 `onImpact` 訂閱：貼著摩擦時模擬每步都會發事件，它只放行每次接觸的開頭與突然變重的瞬間，畫面、聲音與震動才會同步。車身晃動在 `render/kart/ImpactSway`，只改外觀，不影響位置、朝向與計時紀錄。
- 每條賽道的光影風格（輪廓光、補光、反射、光束、調色）集中在 `render/look.ts`，與玩法和計時紀錄無關。天空、霧與主光顏色仍在 `data/tracks` 的 `theme`。
- 後製順序由 `render/Stage.ts` 組成：場景 → `AtmosphereEffect`（光束與遠景柔焦，依深度避開近處）→ `SpeedEffect`（只在加速或閃光時執行）→ 泛光、色調映射、`GradeEffect` 調色。各畫質的取樣數在 `render/quality.ts`；低畫質沒有光束、柔焦與速度模糊，但保留速度線和閃光。
- 擋在鏡頭與玩家之間的對手由 `render/kart/occlusion.ts` 決定淡出程度，以多重取樣覆蓋率呈現，不需要透明排序。
- 表面細節集中在 `render/surface.ts`：毛流、織紋、皮革、岩石、木紋等法線紋理由 `render/relief.ts` 以程式產生（可重複排列，每種只產生一次），再依面的朝向投影，不需要貼圖座標。`GRAIN` 表定義每種表面使用的紋理、大小與凹凸；角色頭部的表面由 `KartModel` 的 `SKIN` 對應表決定；一般材質用 `withGrain`，已有自訂著色器的材質在其中呼叫 `applyGrain`。
- 速度模糊依加速種類分強弱，數值在 `render/fx/speedBlur.ts`。
- 縫隙陰影以 `bakeOcclusion` 直接烘進頂點色，不增加執行成本；車底另有 `ContactShadow`。
- 霓虹賽道的發光物以「亮度」設定（`render/glow.ts` 的 `glowing`），粉紅、紫色才會和青色一樣產生泛光；不要改用調低全域泛光門檻，否則車身也會發亮。紅色只用在會掉落的邊緣。
- 霓虹賽道的夜色要靠暗的天空、霧與補光撐出來，亮度留給發光物。招牌在 `scenery/neonSigns.ts`，全息投影與探照燈在 `scenery/skyLights.ts`；位置由樓群與路面距離推算，原版與鏡像都由測試確認不壓路。
- 自訂著色器使用 `pow` 時，底數必須先以 `max(…, 0.0)` 保護。負數會產生無效像素，再被泛光擴散成整片色塊。

## 擴充

**角色**：在 `data/characters.ts` 加一筆。新的耳型或車型需在 `render/kart/` 的對應表補上造型。

**賽道**：在 `data/tracks/` 新增檔案並加入 `index.ts` 的某個盃賽，接著補上 `data/medals.ts` 的門檻、`tests/revision.test.ts` 的指紋與重播基準。控制點編號 `at` 可為小數，`lane` 為 -1（左）到 1（右）。執行賽道測試會檢查彎道半徑、岔路接合與 AI 是否能完賽；`MAP=輸出.svg npx vitest run tests/map.test.ts` 可輸出俯視圖。岔路兩端會自動順著主線方向銜接，並貼合主線的高度與傾斜（`sim/track/joinBranch.ts`）；`ROUTE=1 npx vitest run --disable-console-intercept --reporter=verbose tests/route.test.ts` 會比較岔路與主線每圈的秒差。銜接方式（`spline.ts`、`joinBranch.ts`、`Track.ts`）改變也會改變路線，但指紋測不到，須自行把各賽道的 `revision` 加 1。

**道具**：在 `data/types.ts` 的 `ItemId` 與 `data/items.ts` 加入定義，接著依編譯錯誤補上：`sim/items/behaviors`（效果與 AI 使用時機）、`render/items/models`（圖示）、`audio/RaceAudio`（音效）。

**樂曲**：在 `audio/music/songs.ts` 以文字樂譜撰寫，測試會檢查小節長度與和聲。

**手感**：全部集中在 `sim/kart/tuning.ts`。改完請跑 `tests/drift-reward.test.ts`（甩尾必須比不甩尾快 4% 以上）、平衡報表，並更新重播基準。轉向反應、受擊損失、彗星超車數與金幣持有量的門檻在 `tests/balance.test.ts`，完整數據以 `BALANCE=1 npx vitest run tests/balance.test.ts --disable-console-intercept` 列出。

**道具抽選**：`ItemSystem.itemRow` 依名次與「和第一名的距離」各半決定使用權重表的哪一列，第一名固定用領先列。

## 移植到 Unity 或其他引擎

| 部分 | 做法 |
| --- | --- |
| `data` | 匯出成 JSON 直接使用 |
| `core`、`sim` | 規則、公式與結構可逐檔翻譯成 C#，不需要重新設計 |
| `tests/fixtures/replay.json` | 餵入相同輸入並比對軌跡，確認翻譯後手感一致 |
| `render`、`audio`、`ui`、`app` | 需要重寫，仍以相同事件清單接上 |

注意事項：

- 本專案為 y 向上，前進方向 `(sin yaw, cos yaw)`，右方 `(-cos yaw, sin yaw)`，屬右手座標。Unity 為左手座標，匯入時需翻轉一個水平軸。
- JavaScript 為雙精度浮點數，C# 若改用 `float` 會有微小差異，因此重播比對採容許誤差。
- 沿用本專案的車輛公式，不要改用 WheelCollider，否則手感會不同。
