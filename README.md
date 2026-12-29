# 牽光 — 四盞賣剩的花燈
1–4 人連線合作網頁遊戲（單人時由夥伴燈籠補位），約 13–15 分鐘。
- 玩：雙擊 `牽光.html`（單一檔案，不必安裝）。開房間 → 把 5 位數房號給朋友，朋友也打開同一個檔案輸入房號。
- 建置：`npm i --ignore-scripts esbuild peerjs peer @napi-rs/canvas werift`，`pip install fonttools brotli`，字型放 assets/fonts，`node tools/build.mjs` → dist/index.html（單檔）、dist/site/（靜態網站，可直接放 GitHub Pages）。
- 測試（Node，不需瀏覽器）：`node tools/play.mjs solo|four|screens`、`node tools/net-test.mjs`、`node tools/sim-test.mjs`、`node tools/moments.mjs out.png 關:段:秒 ...`
- 設計與接口：DESIGN.md；文字與劇本：src/shared/content.js
- 尚未驗證：真實瀏覽器／手機的幀率與觸控、聲音實際聽感、不同家用網路之間的連線。

線上版放在 `docs/`（GitHub Pages）。字型原檔不放進版本庫：LXGW WenKai TC、Noto Serif TC，都是 SIL OFL 1.1 授權，可從 Google Fonts 取得。連線使用 PeerJS（MIT）。
