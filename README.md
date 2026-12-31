# UTM 空域監控

給空域監控人員與塔台輔助檢視人員使用的無人機空域平台。2D 為主畫面，3D 用來看高度關係。

| | |
|---|---|
| 狀態 | **使用中**，2026-12-14 重做介面後的版本；更早的介面只留在提交紀錄 |
| 線上畫面 | <https://sungjunghung.github.io/UTM/> |
| 資料 | 民航機是即時的，**無人機與警示是模擬的** |

**和 `nchc-uav-platform`（國網中心無人機任務系統）不是新舊版：** 這裡是「監看整片空域有誰在飛」，那邊是「派自己的無人機出任務」。

## 工作區

| 工作區 | 用途 |
|---|---|
| 空域監控 `#/monitor` | 依急迫程度處理警示、查看無人機動態、碰撞演練 |
| 塔台輔助 `#/tower` | 機場周邊航機與無人機，5／10／20 浬距離圈 |
| 快速查詢 `#/lookup` | 查地點能不能飛、無人機、航班、空域與承辦窗口（按 `/` 開啟） |

規劃依據見 [docs/介面重新規劃.md](docs/介面重新規劃.md)。

## 開發

```bash
npm ci
cp .env.example .env.local   # 填入 CARTO 金鑰
npm run dev
npm run build
```

地形圖磚在 `public/terrain`，原始檔放在 `raw/dem`（不進版控）。要重建時執行：

```bash
uv run --no-project --with numpy --with pillow --with scipy python scripts/build_terrain.py
```

建物圖磚在 `public/buildings`（新竹範圍，3D 拉近才顯示），原始檔放在 `raw/osm`、`raw/dsm`、`raw/dem`。要重建時執行：

```bash
uv run --no-project --with osmium --with numpy --with pillow --with scipy --with shapely python scripts/build_buildings.py
```

介紹影片由 `tools/film` 自動操作錄製，成品放在 `影片/`（不進版控）。需要 Chrome 與 ffmpeg，先執行 `npm run dev`，再：

```bash
cd tools/film && node film.mjs && node cut.mjs
```

推送到 `main` 會自動部署 GitHub Pages。

## 資料

| 內容 | 來源 | 性質 |
|---|---|---|
| 建物（新竹 15,079 棟） | OpenStreetMap 外框；樓高 1,720 棟有標示，12,291 棟由內政部地表減地面高度推估（誤差中位約 5 公尺），1,068 棟不明 | 靜態；僅供視覺參考，老社區的外框不完整 |
| 禁限航區 | 民航局遙控無人機圖資 | 官方資料 |
| 民航機 | adsb.lol、hexdb、adsbdb | 即時，僅含開啟 ADS-B 的航機 |
| 無人機與警示 | `src/services/drone` | **模擬** |
| 地點搜尋 | OpenStreetMap Nominatim | 只在送出查詢時呼叫 |
| 地面風速 | Open-Meteo | 預報模式 |
| 底圖 | Esri、CARTO、國土測繪中心 | |
| 地形（3D） | 內政部 20 公尺數值地形，2025 版；範圍外用 Terrarium | 空載光達，已濾除建物與植被 |

## 程式

- `src/core`：共用狀態、警示案件、機場
- `src/stage`：地圖（MapLibre）與目標標牌
- `src/tasks`：三個工作區與詳細面板
- `src/ui`：頂列、地圖控制、共用元件
- `src/services`：空域、航班、模擬機隊、天氣與地點

## 已知限制

- 闖入警示只監看 3 處空域，並以圓形範圍近似，與官方邊界略有差異。
- 警示紀錄只存在瀏覽器記憶體，重新整理就清空。
